"use server";

import { Prisma, type RphPlanStatus } from "@prisma/client";
import { z } from "zod";

import { recordAudit } from "../../../lib/core/audit";
import { db } from "../../../lib/core/db";
import {
  deleteUnreferencedStorageFiles,
  unlinkStorageFiles,
} from "../../../lib/core/storage";
import {
  idSchema,
  jakartaDateOnly,
  longTextSchema,
  objectiveElementSchema,
  optionalIdSchema,
  optionalRecordIdSchema,
  planLabelSchema,
  refreshRph,
  requirePlanManager,
  requireSettingsManager,
  shortTextSchema,
  techniquesSchema,
} from "../../../lib/rph/action-shared";
import {
  activityListSchema,
  collectActivityImageFileIds,
  normalizeActivitySections,
  resolveActivityItems,
  withResolvedActivityItems,
  type RphActivityItem,
} from "../../../lib/rph/activities";
import {
  requireRphContext,
  RphAuthorizationError,
  RphPlanConflictError,
  RphPlanStatusTransitionError,
  RphPlanTrashedError,
  RphPlanValidationError,
  RphRecordNotFoundError,
} from "../../../lib/rph/rph";
import { normalizeAssessmentTechniques } from "../../../lib/rph/techniques";

const sessionSchema = z.string().trim().min(1).max(40).default("Pagi");
const editableStatusSchema = z.enum(["DRAFT", "READY", "DONE"]);

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus memakai format YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Tanggal tidak valid.")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const nullableLongTextSchema = z
  .union([longTextSchema, z.null()])
  .optional()
  .transform((value) => value?.trim() || null);

const planSchema = z.object({
  id: optionalRecordIdSchema,
  learningGroupId: idSchema,
  templateId: optionalIdSchema,
  date: dateSchema,
  session: sessionSchema,
  planLabel: planLabelSchema,
  theme: shortTextSchema,
  subtheme: shortTextSchema,
  durationMinutes: z.number().int().min(1).max(1_440),
  opening: longTextSchema.default(""),
  openingItems: activityListSchema.optional(),
  mainActivities: longTextSchema.default(""),
  mainActivityItems: activityListSchema.optional(),
  closing: longTextSchema.default(""),
  closingItems: activityListSchema.optional(),
  materials: longTextSchema,
  assessmentFocus: longTextSchema,
  assessmentTechniques: techniquesSchema,
  status: editableStatusSchema,
  reflectionSuccess: nullableLongTextSchema,
  reflectionResponse: nullableLongTextSchema,
  reflectionFollowUp: nullableLongTextSchema,
  objectiveIds: z
    .array(idSchema)
    .max(100)
    .default([])
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Tujuan pembelajaran tidak boleh ganda.",
    ),
});

const duplicateSchema = z.object({
  planId: idSchema,
  date: dateSchema.optional(),
  session: z.string().trim().min(1).max(40).optional(),
});

const reassignGroupSchema = z.object({
  planId: idSchema,
  learningGroupId: idSchema,
});

const statusSchema = z.object({
  planId: idSchema,
  status: z.enum(["READY", "DONE"]),
});

const planIdInputSchema = z.object({ planId: idSchema });

const teacherObjectiveSchema = z.object({
  element: objectiveElementSchema,
  code: z.string().trim().min(1, "Kode tujuan wajib diisi.").max(80),
  title: z.string().trim().min(3, "Judul tujuan minimal 3 karakter.").max(240),
  description: longTextSchema.default(""),
});

export type SaveRphPlanInput = Omit<
  z.input<typeof planSchema>,
  "openingItems" | "mainActivityItems" | "closingItems"
> & {
  openingItems?: RphActivityItem[] | Prisma.JsonValue;
  mainActivityItems?: RphActivityItem[] | Prisma.JsonValue;
  closingItems?: RphActivityItem[] | Prisma.JsonValue;
};
export type CreateTeacherLearningObjectiveInput = z.input<typeof teacherObjectiveSchema>;
export type ReassignRphGroupInput = z.input<typeof reassignGroupSchema>;

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function withPlanConflictMessage<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isUniqueConflict(error)) throw new RphPlanConflictError();
    throw error;
  }
}

function assertCompletePlan(
  status: "DRAFT" | "READY" | "DONE",
  input: {
    mainActivities: string;
    mainActivityItems?: Array<{ activity: string }>;
    assessmentFocus: string;
    objectives: Array<{ active: boolean }>;
  },
) {
  const hasMainActivities =
    input.mainActivities.trim().length > 0 ||
    Boolean(input.mainActivityItems?.some((item) => item.activity.trim().length > 0));
  if (
    status !== "DRAFT" &&
    (input.objectives.length === 0 ||
      !input.objectives.some((objective) => objective.active) ||
      !hasMainActivities ||
      input.assessmentFocus.trim().length === 0)
  ) {
    throw new RphPlanValidationError();
  }
}

function assertPlanStatusTransition(
  from: RphPlanStatus | null,
  to: "DRAFT" | "READY" | "DONE",
) {
  const allowed =
    from === null
      ? to === "DRAFT" || to === "READY"
      : from === "DRAFT"
        ? to === "DRAFT" || to === "READY"
        : from === "READY"
          ? to === "READY" || to === "DONE"
          : from === "DONE" && to === "DONE";

  if (!allowed) throw new RphPlanStatusTransitionError();
}

async function validatePlanReferences(
  tx: Prisma.TransactionClient,
  schoolId: string,
  actorMembershipId: string,
  input: z.output<typeof planSchema> & { mainActivityItems: RphActivityItem[] },
  existingPlanId?: string,
  existingTemplateId?: string | null,
) {
  const referencedImageIds = collectActivityImageFileIds(input.mainActivityItems);
  const [group, template, objectives, validImages] = await Promise.all([
    tx.learningGroup.findFirst({
      where: { id: input.learningGroupId, schoolId },
      select: { id: true },
    }),
    input.templateId
      ? tx.rphTemplate.findFirst({
          where: {
            id: input.templateId,
            schoolId,
            ...(input.templateId === existingTemplateId ? {} : { archivedAt: null }),
          },
          select: { id: true },
        })
      : Promise.resolve(null),
    tx.learningObjective.findMany({
      where: { id: { in: input.objectiveIds }, schoolId },
      select: { id: true, active: true },
    }),
    referencedImageIds.length > 0
      ? tx.fileAsset.findMany({
          where: {
            id: { in: referencedImageIds },
            schoolId,
            scope: "RPH_ATTACHMENT",
            archivedAt: null,
            OR: [
              { uploaderMembershipId: actorMembershipId },
              ...(existingPlanId
                ? [{ rphAttachments: { some: { planId: existingPlanId } } }]
                : []),
              {
                rphAttachments: {
                  some: {
                    plan: {
                      schoolId,
                      trashedAt: null,
                      status: { not: "ARCHIVED" },
                    },
                  },
                },
              },
            ],
          },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  if (
    !group ||
    (input.templateId && !template) ||
    objectives.length !== input.objectiveIds.length ||
    validImages.length !== referencedImageIds.length
  ) {
    throw new RphRecordNotFoundError();
  }

  assertCompletePlan(input.status, {
    mainActivities: input.mainActivities,
    mainActivityItems: input.mainActivityItems,
    assessmentFocus: input.assessmentFocus,
    objectives,
  });

  return referencedImageIds;
}

async function reconcileInlineActivityAttachments(
  tx: Prisma.TransactionClient,
  schoolId: string,
  planId: string,
  referencedImageIds: string[],
): Promise<string[]> {
  const existingAttachments = await tx.rphAttachment.findMany({
    where: { schoolId, planId },
    select: { id: true, fileId: true, inlineActivity: true },
  });

  const existingByFileId = new Map(existingAttachments.map((att) => [att.fileId, att]));
  const referencedSet = new Set(referencedImageIds);

  const staleInlineFileIds = existingAttachments
    .filter((att) => att.inlineActivity && !referencedSet.has(att.fileId))
    .map((att) => att.fileId);

  const toPromoteIds = existingAttachments
    .filter((att) => !att.inlineActivity && referencedSet.has(att.fileId))
    .map((att) => att.id);

  const toCreateFileIds = referencedImageIds.filter((fileId) => !existingByFileId.has(fileId));

  if (toPromoteIds.length > 0) {
    await tx.rphAttachment.updateMany({
      where: { schoolId, id: { in: toPromoteIds } },
      data: { inlineActivity: true },
    });
  }

  if (toCreateFileIds.length > 0) {
    await tx.rphAttachment.createMany({
      data: toCreateFileIds.map((fileId) => ({
        schoolId,
        planId,
        fileId,
        inlineActivity: true,
      })),
      skipDuplicates: true,
    });
  }

  if (staleInlineFileIds.length === 0) return [];

  await tx.rphAttachment.deleteMany({
    where: {
      schoolId,
      planId,
      inlineActivity: true,
      fileId: { in: staleInlineFileIds },
    },
  });

  return deleteUnreferencedStorageFiles(tx, schoolId, staleInlineFileIds);
}

async function replaceObjectives(
  tx: Prisma.TransactionClient,
  schoolId: string,
  planId: string,
  objectiveIds: string[],
) {
  await tx.rphPlanObjective.deleteMany({ where: { schoolId, planId } });
  if (objectiveIds.length > 0) {
    await tx.rphPlanObjective.createMany({
      data: objectiveIds.map((objectiveId) => ({ schoolId, planId, objectiveId })),
    });
  }
}

export async function saveRphPlan(
  input: SaveRphPlanInput,
  options?: { skipRevalidate?: boolean },
): Promise<{ id: string; status: "DRAFT" | "READY" | "DONE" }> {
  await requirePlanManager();
  const rawParsed = planSchema.parse(input);
  const parsed = {
    ...rawParsed,
    ...normalizeActivitySections(rawParsed),
  };

  const result = await withPlanConflictMessage(() =>
    db.$transaction(async (tx) => {
      const actor = await requirePlanManager(tx);
      const schoolId = actor.membership.schoolId;
      const existing = parsed.id
        ? await tx.rphPlan.findFirst({
            where: {
              id: parsed.id,
              schoolId,
              creatorMembershipId: actor.membershipId,
            },
            select: { id: true, templateId: true, status: true, trashedAt: true },
          })
        : null;
      if (parsed.id && !existing) throw new RphRecordNotFoundError();
      if (existing && (existing.trashedAt !== null || existing.status === "ARCHIVED")) {
        throw new RphPlanTrashedError();
      }
      assertPlanStatusTransition(existing?.status ?? null, parsed.status);
      const referencedImageIds = await validatePlanReferences(
        tx,
        schoolId,
        actor.membershipId,
        parsed,
        existing?.id,
        existing?.templateId,
      );

      const data = {
        learningGroupId: parsed.learningGroupId,
        templateId: parsed.templateId,
        date: parsed.date,
        session: parsed.session,
        planLabel: parsed.planLabel,
        theme: parsed.theme,
        subtheme: parsed.subtheme,
        durationMinutes: parsed.durationMinutes,
        opening: parsed.opening,
        openingItems: parsed.openingItems,
        mainActivities: parsed.mainActivities,
        mainActivityItems: parsed.mainActivityItems,
        closing: parsed.closing,
        closingItems: parsed.closingItems,
        materials: parsed.materials,
        assessmentFocus: parsed.assessmentFocus,
        assessmentTechniques: parsed.assessmentTechniques,
        status: parsed.status,
        reflectionSuccess: parsed.reflectionSuccess,
        reflectionResponse: parsed.reflectionResponse,
        reflectionFollowUp: parsed.reflectionFollowUp,
      };

      const plan = existing
        ? await tx.rphPlan.update({
            where: { schoolId_id: { schoolId, id: existing.id } },
            data,
            select: { id: true, status: true },
          })
        : await tx.rphPlan.create({
            data: {
              ...data,
              schoolId,
              creatorMembershipId: actor.membershipId,
            },
            select: { id: true, status: true },
          });

      await replaceObjectives(tx, schoolId, plan.id, parsed.objectiveIds);
      const storageKeysToUnlink = await reconcileInlineActivityAttachments(
        tx,
        schoolId,
        plan.id,
        referencedImageIds,
      );
      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: existing ? "RPH_PLAN_UPDATED" : "RPH_PLAN_CREATED",
          entityType: "RphPlan",
          entityId: plan.id,
          metadata: {
            status: plan.status,
            learningGroupId: parsed.learningGroupId,
            date: parsed.date.toISOString().slice(0, 10),
            session: parsed.session,
          },
        },
        tx,
      );

      return { id: plan.id, status: parsed.status, storageKeysToUnlink };
    }),
  );

  await unlinkStorageFiles(result.storageKeysToUnlink);
  if (!(options?.skipRevalidate && result.status === "DRAFT")) {
    refreshRph(result.id);
  }
  return { id: result.id, status: result.status };
}

export async function duplicateRphPlan(input: {
  planId: string;
  date?: string;
  session?: string;
}): Promise<{ id: string }> {
  await requirePlanManager();
  const parsed = duplicateSchema.parse(input);

  const result = await withPlanConflictMessage(() =>
    db.$transaction(async (tx) => {
      const actor = await requirePlanManager(tx);
      const schoolId = actor.membership.schoolId;
      const source = await tx.rphPlan.findFirst({
        where: {
          id: parsed.planId,
          schoolId,
        },
        include: {
          objectives: { select: { objectiveId: true } },
          attachments: {
            where: {
              inlineActivity: true,
              file: { schoolId, scope: "RPH_ATTACHMENT", archivedAt: null },
            },
            select: { fileId: true },
          },
        },
      });
      if (!source) throw new RphRecordNotFoundError();
      if (source.trashedAt !== null || source.status === "ARCHIVED") {
        throw new RphPlanTrashedError();
      }

      const validFileIds = new Set(source.attachments.map(({ fileId }) => fileId));
      const sourceActivities = withResolvedActivityItems(source);
      const clonedMainItems: RphActivityItem[] = sourceActivities.mainActivityItems
        .map((item) => {
          if (item.imageFileId && validFileIds.has(item.imageFileId)) {
            return item;
          }
          return { time: item.time, activity: item.activity };
        })
        .filter(
          (item) =>
            item.time !== "" ||
            item.activity !== "" ||
            Boolean(item.imageFileId),
        );
      const clonedImageIds = collectActivityImageFileIds(clonedMainItems);

      const duplicate = await tx.rphPlan.create({
        data: {
          schoolId,
          learningGroupId: source.learningGroupId,
          creatorMembershipId: actor.membershipId,
          templateId: source.templateId,
          date: parsed.date ?? jakartaDateOnly(),
          session: parsed.session ?? (source.session || "Pagi"),
          planLabel: source.planLabel,
          theme: source.theme,
          subtheme: source.subtheme,
          durationMinutes: source.durationMinutes,
          opening: sourceActivities.opening,
          openingItems: sourceActivities.openingItems,
          mainActivities: sourceActivities.mainActivities,
          mainActivityItems: clonedMainItems,
          closing: sourceActivities.closing,
          closingItems: sourceActivities.closingItems,
          materials: source.materials,
          assessmentFocus: source.assessmentFocus,
          assessmentTechniques: normalizeAssessmentTechniques(source.assessmentTechniques),
          status: "DRAFT",
          reflectionSuccess: null,
          reflectionResponse: null,
          reflectionFollowUp: null,
        },
        select: { id: true },
      });
      await replaceObjectives(
        tx,
        schoolId,
        duplicate.id,
        source.objectives.map(({ objectiveId }) => objectiveId),
      );
      if (clonedImageIds.length > 0) {
        await tx.rphAttachment.createMany({
          data: clonedImageIds.map((fileId) => ({
            schoolId,
            planId: duplicate.id,
            fileId,
            inlineActivity: true,
          })),
          skipDuplicates: true,
        });
      }
      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: "RPH_PLAN_DUPLICATED",
          entityType: "RphPlan",
          entityId: duplicate.id,
          metadata: {
            sourcePlanId: source.id,
            sourceCreatorMembershipId: source.creatorMembershipId,
          },
        },
        tx,
      );
      return duplicate;
    }),
  );

  refreshRph(result.id);
  return result;
}

export async function reassignRphLearningGroup(
  input: ReassignRphGroupInput,
): Promise<{ id: string; learningGroupId: string }> {
  await requireSettingsManager();
  const parsed = reassignGroupSchema.parse(input);

  const result = await db.$transaction(async (tx) => {
    const actor = await requireSettingsManager(tx);
    const schoolId = actor.membership.schoolId;

    const [plan, targetGroup] = await Promise.all([
      tx.rphPlan.findFirst({
        where: { id: parsed.planId, schoolId },
        select: { id: true, learningGroupId: true, status: true, trashedAt: true },
      }),
      tx.learningGroup.findFirst({
        where: { id: parsed.learningGroupId, schoolId },
        select: { id: true },
      }),
    ]);

    if (!plan || !targetGroup) {
      throw new RphRecordNotFoundError();
    }
    if (plan.trashedAt !== null || plan.status === "ARCHIVED") {
      throw new RphPlanTrashedError();
    }

    if (plan.learningGroupId === targetGroup.id) {
      return { id: plan.id, learningGroupId: targetGroup.id, changed: false };
    }

    await tx.rphPlan.update({
      where: { schoolId_id: { schoolId, id: plan.id } },
      data: { learningGroupId: targetGroup.id },
    });

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_PLAN_GROUP_REASSIGNED",
        entityType: "RphPlan",
        entityId: plan.id,
        metadata: {
          fromLearningGroupId: plan.learningGroupId,
          toLearningGroupId: targetGroup.id,
        },
      },
      tx,
    );

    return { id: plan.id, learningGroupId: targetGroup.id, changed: true };
  });

  if (result.changed) {
    refreshRph(result.id);
  }

  return { id: result.id, learningGroupId: result.learningGroupId };
}

export async function updateRphStatus(input: {
  planId: string;
  status: "READY" | "DONE";
}): Promise<void> {
  await requirePlanManager();
  const parsed = statusSchema.parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requirePlanManager(tx);
    const schoolId = actor.membership.schoolId;
    const plan = await tx.rphPlan.findFirst({
      where: {
        id: parsed.planId,
        schoolId,
        creatorMembershipId: actor.membershipId,
      },
      select: {
        id: true,
        status: true,
        trashedAt: true,
        mainActivities: true,
        mainActivityItems: true,
        assessmentFocus: true,
        objectives: { select: { objective: { select: { active: true } } } },
      },
    });
    if (!plan) throw new RphRecordNotFoundError();
    if (plan.trashedAt !== null || plan.status === "ARCHIVED") {
      throw new RphPlanTrashedError();
    }
    assertPlanStatusTransition(plan.status, parsed.status);

    assertCompletePlan(parsed.status, {
      mainActivities: plan.mainActivities,
      mainActivityItems: resolveActivityItems(
        plan.mainActivityItems,
        plan.mainActivities,
      ),
      assessmentFocus: plan.assessmentFocus,
      objectives: plan.objectives.map(({ objective }) => objective),
    });
    await tx.rphPlan.update({
      where: { schoolId_id: { schoolId, id: plan.id } },
      data: { status: parsed.status },
    });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_PLAN_STATUS_CHANGED",
        entityType: "RphPlan",
        entityId: plan.id,
        metadata: { from: plan.status, to: parsed.status },
      },
      tx,
    );
  });

  refreshRph(parsed.planId);
}

export async function trashRphPlan(input: { planId: string }): Promise<void> {
  await requirePlanManager();
  const parsed = planIdInputSchema.parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requirePlanManager(tx);
    const schoolId = actor.membership.schoolId;
    const plan = await tx.rphPlan.findFirst({
      where: {
        id: parsed.planId,
        schoolId,
        creatorMembershipId: actor.membershipId,
      },
      select: { id: true, status: true, trashedAt: true },
    });
    if (!plan) throw new RphRecordNotFoundError();
    if (plan.trashedAt !== null || plan.status === "ARCHIVED") {
      throw new RphPlanTrashedError();
    }

    await tx.rphPlan.update({
      where: { schoolId_id: { schoolId, id: plan.id } },
      data: {
        trashedAt: new Date(),
        previousStatus: plan.status,
      },
    });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_PLAN_TRASHED",
        entityType: "RphPlan",
        entityId: plan.id,
        metadata: { previousStatus: plan.status },
      },
      tx,
    );
  });

  refreshRph(parsed.planId);
}

export async function restoreTrashedRphPlan(input: { planId: string }): Promise<void> {
  const initialContext = await requireRphContext();
  if (!initialContext.canManagePlan && !initialContext.canManageSettings) {
    throw new RphAuthorizationError(
      "RPH_MANAGE_REQUIRED",
      "Izin kelola RPH atau Kepala Sekolah diperlukan untuk memulihkan rencana.",
    );
  }
  const parsed = planIdInputSchema.parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requireRphContext(tx);
    if (!actor.canManagePlan && !actor.canManageSettings) {
      throw new RphAuthorizationError(
        "RPH_MANAGE_REQUIRED",
        "Izin kelola RPH atau Kepala Sekolah diperlukan untuk memulihkan rencana.",
      );
    }
    const schoolId = actor.membership.schoolId;
    const plan = await tx.rphPlan.findFirst({
      where: {
        id: parsed.planId,
        schoolId,
        trashedAt: { not: null },
        ...(actor.canManageSettings ? {} : { creatorMembershipId: actor.membershipId }),
      },
      select: { id: true, previousStatus: true },
    });
    if (!plan) throw new RphRecordNotFoundError();

    const restoredStatus: RphPlanStatus =
      plan.previousStatus && plan.previousStatus !== "ARCHIVED"
        ? plan.previousStatus
        : "DRAFT";

    await tx.rphPlan.update({
      where: { schoolId_id: { schoolId, id: plan.id } },
      data: {
        status: restoredStatus,
        trashedAt: null,
        previousStatus: null,
      },
    });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_PLAN_RESTORED",
        entityType: "RphPlan",
        entityId: plan.id,
        metadata: { restoredStatus },
      },
      tx,
    );
  });

  refreshRph(parsed.planId);
}

export async function permanentlyDeleteTrashedRphPlan(input: {
  planId: string;
}): Promise<void> {
  const initialContext = await requireRphContext();
  if (!initialContext.canManagePlan && !initialContext.canManageSettings) {
    throw new RphAuthorizationError(
      "RPH_MANAGE_REQUIRED",
      "Izin kelola RPH atau Kepala Sekolah diperlukan untuk menghapus permanen RPH.",
    );
  }
  const parsed = planIdInputSchema.parse(input);

  const storageKeysToUnlink = await db.$transaction(async (tx) => {
    const actor = await requireRphContext(tx);
    if (!actor.canManagePlan && !actor.canManageSettings) {
      throw new RphAuthorizationError(
        "RPH_MANAGE_REQUIRED",
        "Izin kelola RPH atau Kepala Sekolah diperlukan untuk menghapus permanen RPH.",
      );
    }
    const schoolId = actor.membership.schoolId;
    const plan = await tx.rphPlan.findFirst({
      where: {
        id: parsed.planId,
        schoolId,
        trashedAt: { not: null },
        ...(actor.canManageSettings ? {} : { creatorMembershipId: actor.membershipId }),
      },
      select: {
        id: true,
        attachments: { select: { fileId: true } },
      },
    });
    if (!plan) throw new RphRecordNotFoundError();

    const candidateFileIds = plan.attachments.map(({ fileId }) => fileId);
    await tx.rphPlan.deleteMany({ where: { schoolId, id: plan.id } });
    const keys = await deleteUnreferencedStorageFiles(tx, schoolId, candidateFileIds);

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_PLAN_PERMANENTLY_DELETED",
        entityType: "RphPlan",
        entityId: plan.id,
        metadata: {
          removedAttachmentCount: String(candidateFileIds.length),
          unlinkedFileCount: String(keys.length),
        },
      },
      tx,
    );

    return keys;
  });

  await unlinkStorageFiles(storageKeysToUnlink);
  refreshRph(parsed.planId);
}

export async function createTeacherLearningObjective(
  input: CreateTeacherLearningObjectiveInput,
) {
  await requirePlanManager();
  const parsed = teacherObjectiveSchema.parse(input);

  const created = await db.$transaction(async (tx) => {
    const actor = await requirePlanManager(tx);
    const schoolId = actor.membership.schoolId;

    const existingDuplicate = await tx.learningObjective.findFirst({
      where: {
        schoolId,
        OR: [
          { code: { equals: parsed.code, mode: "insensitive" } },
          { title: { equals: parsed.title, mode: "insensitive" } },
        ],
      },
      select: { code: true, title: true },
    });

    if (existingDuplicate) {
      if (existingDuplicate.code.toLowerCase() === parsed.code.toLowerCase()) {
        throw new RphPlanConflictError(
          `Kode tujuan "${parsed.code}" sudah terdaftar di bank tujuan sekolah.`,
        );
      }
      throw new RphPlanConflictError(
        `Tujuan "${parsed.title}" sudah ada dengan kode ${existingDuplicate.code}.`,
      );
    }

    const objective = await tx.learningObjective.create({
      data: {
        schoolId,
        element: parsed.element,
        code: parsed.code,
        title: parsed.title,
        description: parsed.description,
        active: true,
      },
      select: {
        id: true,
        element: true,
        code: true,
        title: true,
        description: true,
      },
    });

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_OBJECTIVE_CREATED_BY_TEACHER",
        entityType: "LearningObjective",
        entityId: objective.id,
        metadata: { element: parsed.element, code: parsed.code },
      },
      tx,
    );

    return objective;
  });

  refreshRph();
  return created;
}

