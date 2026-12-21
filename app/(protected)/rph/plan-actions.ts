"use server";

import { Prisma, type RphPlanStatus } from "@prisma/client";
import { z } from "zod";

import { recordAudit } from "../../../lib/core/audit";
import { db } from "../../../lib/core/db";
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
  normalizeActivitySections,
  resolveActivityItems,
  withResolvedActivityItems,
  type RphActivityItem,
} from "../../../lib/rph/activities";
import {
  RphPlanArchivedError,
  RphPlanConflictError,
  RphPlanStatusTransitionError,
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

const archiveSchema = z.object({ planId: idSchema });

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
  input: z.output<typeof planSchema>,
  existingTemplateId?: string | null,
) {
  const [group, template, objectives] = await Promise.all([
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
  ]);

  if (
    !group ||
    (input.templateId && !template) ||
    objectives.length !== input.objectiveIds.length
  ) {
    throw new RphRecordNotFoundError();
  }

  assertCompletePlan(input.status, {
    mainActivities: input.mainActivities,
    mainActivityItems: input.mainActivityItems,
    assessmentFocus: input.assessmentFocus,
    objectives,
  });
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
): Promise<{ id: string; status: RphPlanStatus }> {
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
            select: { id: true, templateId: true, status: true },
          })
        : null;
      if (parsed.id && !existing) throw new RphRecordNotFoundError();
      if (existing?.status === "ARCHIVED") throw new RphPlanArchivedError();
      assertPlanStatusTransition(existing?.status ?? null, parsed.status);
      await validatePlanReferences(tx, schoolId, parsed, existing?.templateId);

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

      return { id: plan.id, status: parsed.status };
    }),
  );

  refreshRph(result.id);
  return result;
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
        include: { objectives: { select: { objectiveId: true } } },
      });
      if (!source) throw new RphRecordNotFoundError();

      const sourceActivities = withResolvedActivityItems(source);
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
          mainActivityItems: sourceActivities.mainActivityItems,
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
        select: { id: true, learningGroupId: true },
      }),
      tx.learningGroup.findFirst({
        where: { id: parsed.learningGroupId, schoolId },
        select: { id: true },
      }),
    ]);

    if (!plan || !targetGroup) {
      throw new RphRecordNotFoundError();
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
        mainActivities: true,
        mainActivityItems: true,
        assessmentFocus: true,
        objectives: { select: { objective: { select: { active: true } } } },
      },
    });
    if (!plan) throw new RphRecordNotFoundError();
    if (plan.status === "ARCHIVED") throw new RphPlanArchivedError();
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

export async function archiveRphPlan(input: { planId: string }): Promise<void> {
  await requirePlanManager();
  const parsed = archiveSchema.parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requirePlanManager(tx);
    const schoolId = actor.membership.schoolId;
    const plan = await tx.rphPlan.findFirst({
      where: {
        id: parsed.planId,
        schoolId,
        creatorMembershipId: actor.membershipId,
      },
      select: { id: true, status: true },
    });
    if (!plan) throw new RphRecordNotFoundError();
    if (plan.status === "ARCHIVED") throw new RphPlanArchivedError();

    await tx.rphPlan.update({
      where: { schoolId_id: { schoolId, id: plan.id } },
      data: { status: "ARCHIVED" },
    });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_PLAN_ARCHIVED",
        entityType: "RphPlan",
        entityId: plan.id,
        metadata: { from: plan.status },
      },
      tx,
    );
  });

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

