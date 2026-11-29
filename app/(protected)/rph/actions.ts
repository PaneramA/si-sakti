"use server";

import { Prisma, type RphPlanStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "../../../lib/audit";
import { db } from "../../../lib/db";
import { normalizeAssessmentTechniques, parseAssessmentTechniques } from "../../../lib/rph-techniques";
import {
  RphAuthorizationError,
  RphPlanArchivedError,
  RphPlanConflictError,
  RphPlanStatusTransitionError,
  RphPlanValidationError,
  RphRecordNotFoundError,
  requireRphContext,
} from "../../../lib/rph";

const idSchema = z.string().trim().min(1).max(128);
const shortTextSchema = z.string().trim().max(160);
const longTextSchema = z.string().trim().max(12_000);
const techniquesSchema = z.string().trim().max(1_000)
  .refine((value) => parseAssessmentTechniques(value).unknown.length === 0, "Pilih teknik asesmen yang tersedia.")
  .transform(normalizeAssessmentTechniques);
const sessionSchema = z.string().trim().min(1).max(40).default("Pagi");
const planLabelSchema = z.enum(["RPH", "RPPH", "MODUL_AJAR"]);
const editableStatusSchema = z.enum(["DRAFT", "READY", "DONE"]);
const objectiveElementSchema = z.enum([
  "NILAI_AGAMA_DAN_BUDI_PEKERTI",
  "JATI_DIRI",
  "DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI",
]);

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus memakai format YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Tanggal tidak valid.")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const optionalIdSchema = z
  .union([idSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => value || null);

const optionalRecordIdSchema = z
  .union([idSchema, z.literal("")])
  .optional()
  .transform((value) => value || undefined);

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
  opening: longTextSchema,
  mainActivities: longTextSchema,
  closing: longTextSchema,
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
    .refine((ids) => new Set(ids).size === ids.length, "Tujuan pembelajaran tidak boleh ganda."),
});

const duplicateSchema = z.object({
  planId: idSchema,
  date: dateSchema.optional(),
  session: sessionSchema,
});

const statusSchema = z.object({
  planId: idSchema,
  status: z.enum(["READY", "DONE"]),
});

const archiveSchema = z.object({ planId: idSchema });

const groupSchema = z.object({
  id: optionalRecordIdSchema,
  name: z.string().trim().min(1).max(120),
  ageBand: z.string().trim().min(1).max(80),
});

const objectiveSchema = z.object({
  id: optionalRecordIdSchema,
  element: objectiveElementSchema,
  code: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(240),
  description: longTextSchema,
  active: z.boolean(),
});

const templateSchema = z.object({
  id: optionalRecordIdSchema,
  name: z.string().trim().min(1).max(160),
  planLabel: planLabelSchema,
  theme: shortTextSchema,
  subtheme: shortTextSchema,
  opening: longTextSchema,
  mainActivities: longTextSchema,
  closing: longTextSchema,
  materials: longTextSchema,
  assessmentFocus: longTextSchema,
  assessmentTechniques: techniquesSchema,
});

export type SaveRphPlanInput = z.input<typeof planSchema>;
export type SaveLearningGroupInput = z.input<typeof groupSchema>;
export type SaveLearningObjectiveInput = z.input<typeof objectiveSchema>;
export type SaveRphTemplateInput = z.input<typeof templateSchema>;

async function requirePlanManager(client: Prisma.TransactionClient = db) {
  const context = await requireRphContext(client);
  if (!context.canManagePlan) {
    throw new RphAuthorizationError(
      "RPH_MANAGE_REQUIRED",
      "Izin kelola RPH diperlukan untuk mengubah rencana pembelajaran.",
    );
  }
  return context;
}

async function requireSettingsManager(client: Prisma.TransactionClient = db) {
  const context = await requireRphContext(client);
  if (!context.canManageSettings) {
    throw new RphAuthorizationError(
      "RPH_SETTINGS_REQUIRED",
      "Hanya kepala sekolah yang dapat mengelola pengaturan RPH.",
    );
  }
  return context;
}

function refreshRph(planId?: string) {
  revalidatePath("/rph");
  revalidatePath("/rph/settings");
  revalidatePath("/dashboard");
  if (planId) revalidatePath(`/rph/${planId}`);
}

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
    assessmentFocus: string;
    objectives: Array<{ active: boolean }>;
  },
) {
  if (
    status !== "DRAFT" &&
    (input.objectives.length === 0 ||
      !input.objectives.some((objective) => objective.active) ||
      input.mainActivities.trim().length === 0 ||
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
          where: { id: input.templateId, schoolId, ...(input.templateId === existingTemplateId ? {} : { archivedAt: null }) },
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
  const parsed = planSchema.parse(input);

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
        mainActivities: parsed.mainActivities,
        closing: parsed.closing,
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

function localDateOnly(now = new Date()): Date {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return new Date(`${year}-${month}-${day}T00:00:00.000Z`);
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
          creatorMembershipId: actor.membershipId,
        },
        include: { objectives: { select: { objectiveId: true } } },
      });
      if (!source) throw new RphRecordNotFoundError();

      const duplicate = await tx.rphPlan.create({
        data: {
          schoolId,
          learningGroupId: source.learningGroupId,
          creatorMembershipId: actor.membershipId,
          templateId: source.templateId,
          date: parsed.date ?? localDateOnly(),
          session: parsed.session,
          planLabel: source.planLabel,
          theme: source.theme,
          subtheme: source.subtheme,
          durationMinutes: source.durationMinutes,
          opening: source.opening,
          mainActivities: source.mainActivities,
          closing: source.closing,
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
          metadata: { sourcePlanId: source.id },
        },
        tx,
      );
      return duplicate;
    }),
  );

  refreshRph(result.id);
  return result;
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
        assessmentFocus: true,
        objectives: { select: { objective: { select: { active: true } } } },
      },
    });
    if (!plan) throw new RphRecordNotFoundError();
    if (plan.status === "ARCHIVED") throw new RphPlanArchivedError();
    assertPlanStatusTransition(plan.status, parsed.status);

    assertCompletePlan(parsed.status, {
      mainActivities: plan.mainActivities,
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

export async function saveLearningGroup(
  input: SaveLearningGroupInput,
): Promise<{ id: string }> {
  await requireSettingsManager();
  const parsed = groupSchema.parse(input);

  const result = await db.$transaction(async (tx) => {
    const actor = await requireSettingsManager(tx);
    const schoolId = actor.membership.schoolId;
    const existing = parsed.id
      ? await tx.learningGroup.findFirst({ where: { id: parsed.id, schoolId } })
      : null;
    if (parsed.id && !existing) throw new RphRecordNotFoundError();

    const group = existing
      ? await tx.learningGroup.update({
          where: { schoolId_id: { schoolId, id: existing.id } },
          data: { name: parsed.name, ageBand: parsed.ageBand },
          select: { id: true },
        })
      : await tx.learningGroup.create({
          data: { schoolId, name: parsed.name, ageBand: parsed.ageBand },
          select: { id: true },
        });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_GROUP_SAVED",
        entityType: "LearningGroup",
        entityId: group.id,
        metadata: {},
      },
      tx,
    );
    return group;
  });

  refreshRph();
  return result;
}

export async function saveLearningObjective(
  input: SaveLearningObjectiveInput,
): Promise<{ id: string }> {
  await requireSettingsManager();
  const parsed = objectiveSchema.parse(input);

  const result = await db.$transaction(async (tx) => {
    const actor = await requireSettingsManager(tx);
    const schoolId = actor.membership.schoolId;
    const existing = parsed.id
      ? await tx.learningObjective.findFirst({ where: { id: parsed.id, schoolId } })
      : null;
    if (parsed.id && !existing) throw new RphRecordNotFoundError();

    const data = {
      element: parsed.element,
      code: parsed.code,
      title: parsed.title,
      description: parsed.description,
      active: parsed.active,
    };
    const objective = existing
      ? await tx.learningObjective.update({
          where: { schoolId_id: { schoolId, id: existing.id } },
          data,
          select: { id: true },
        })
      : await tx.learningObjective.create({
          data: { ...data, schoolId },
          select: { id: true },
        });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_OBJECTIVE_SAVED",
        entityType: "LearningObjective",
        entityId: objective.id,
        metadata: { active: String(parsed.active) },
      },
      tx,
    );
    return objective;
  });

  refreshRph();
  return result;
}

export async function saveRphTemplate(
  input: SaveRphTemplateInput,
): Promise<{ id: string }> {
  await requireSettingsManager();
  const parsed = templateSchema.parse(input);

  const result = await db.$transaction(async (tx) => {
    const actor = await requireSettingsManager(tx);
    const schoolId = actor.membership.schoolId;
    const existing = parsed.id
      ? await tx.rphTemplate.findFirst({ where: { id: parsed.id, schoolId, archivedAt: null } })
      : null;
    if (parsed.id && !existing) throw new RphRecordNotFoundError();

    const data = {
      name: parsed.name,
      planLabel: parsed.planLabel,
      theme: parsed.theme,
      subtheme: parsed.subtheme,
      opening: parsed.opening,
      mainActivities: parsed.mainActivities,
      closing: parsed.closing,
      materials: parsed.materials,
      assessmentFocus: parsed.assessmentFocus,
      assessmentTechniques: parsed.assessmentTechniques,
    };
    const template = existing
      ? await tx.rphTemplate.update({
          where: { schoolId_id: { schoolId, id: existing.id } },
          data,
          select: { id: true },
        })
      : await tx.rphTemplate.create({
          data: { ...data, schoolId },
          select: { id: true },
        });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_TEMPLATE_SAVED",
        entityType: "RphTemplate",
        entityId: template.id,
        metadata: { planLabel: parsed.planLabel },
      },
      tx,
    );
    return template;
  });

  refreshRph();
  return result;
}

export async function archiveRphTemplate(input: { templateId: string }): Promise<void> {
  await requireSettingsManager();
  const templateId = idSchema.parse(input.templateId);
  await db.$transaction(async (tx) => {
    const actor = await requireSettingsManager(tx);
    const schoolId = actor.membership.schoolId;
    const template = await tx.rphTemplate.findFirst({ where: { id: templateId, schoolId, archivedAt: null }, select: { id: true } });
    if (!template) throw new RphRecordNotFoundError();
    await tx.rphTemplate.update({ where: { schoolId_id: { schoolId, id: templateId } }, data: { archivedAt: new Date() } });
    await recordAudit({ actorUserId: actor.membership.userId, schoolId, action: "RPH_TEMPLATE_ARCHIVED", entityType: "RphTemplate", entityId: templateId, metadata: {} }, tx);
  });
  refreshRph();
}
