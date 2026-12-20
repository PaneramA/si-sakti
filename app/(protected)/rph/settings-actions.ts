"use server";

import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { recordAudit } from "../../../lib/core/audit";
import { db } from "../../../lib/core/db";
import {
  saveSchoolProfile,
  SchoolSettingsAuthorizationError,
  SchoolSettingsNotFoundError,
} from "../../../lib/core/school-settings";
import {
  idSchema,
  longTextSchema,
  objectiveElementSchema,
  optionalRecordIdSchema,
  planLabelSchema,
  refreshRph,
  requireSettingsManager,
  shortTextSchema,
  techniquesSchema,
} from "../../../lib/rph/action-shared";
import {
  activityListSchema,
  normalizeActivitySections,
  type RphActivityItem,
} from "../../../lib/rph/activities";
import {
  RphAuthorizationError,
  RphRecordNotFoundError,
} from "../../../lib/rph/rph";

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
  opening: longTextSchema.default(""),
  openingItems: activityListSchema.optional(),
  mainActivities: longTextSchema.default(""),
  mainActivityItems: activityListSchema.optional(),
  closing: longTextSchema.default(""),
  closingItems: activityListSchema.optional(),
  materials: longTextSchema,
  assessmentFocus: longTextSchema,
  assessmentTechniques: techniquesSchema,
});

export type SaveLearningGroupInput = z.input<typeof groupSchema>;
export type SaveLearningObjectiveInput = z.input<typeof objectiveSchema>;
export type SaveRphTemplateInput = Omit<
  z.input<typeof templateSchema>,
  "openingItems" | "mainActivityItems" | "closingItems"
> & {
  openingItems?: RphActivityItem[] | Prisma.JsonValue;
  mainActivityItems?: RphActivityItem[] | Prisma.JsonValue;
  closingItems?: RphActivityItem[] | Prisma.JsonValue;
};
export type SaveSchoolLetterheadInput = {
  schoolName?: string;
  letterheadSubtitle: string;
  address: string;
  phone: string;
  email: string;
  npsn: string;
  principalName: string;
  logoFileId: string | null;
};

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
  const rawParsed = templateSchema.parse(input);
  const parsed = {
    ...rawParsed,
    ...normalizeActivitySections(rawParsed),
  };

  const result = await db.$transaction(async (tx) => {
    const actor = await requireSettingsManager(tx);
    const schoolId = actor.membership.schoolId;
    const existing = parsed.id
      ? await tx.rphTemplate.findFirst({
          where: { id: parsed.id, schoolId, archivedAt: null },
        })
      : null;
    if (parsed.id && !existing) throw new RphRecordNotFoundError();

    const data = {
      name: parsed.name,
      planLabel: parsed.planLabel,
      theme: parsed.theme,
      subtheme: parsed.subtheme,
      opening: parsed.opening,
      openingItems: parsed.openingItems,
      mainActivities: parsed.mainActivities,
      mainActivityItems: parsed.mainActivityItems,
      closing: parsed.closing,
      closingItems: parsed.closingItems,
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
    const template = await tx.rphTemplate.findFirst({
      where: { id: templateId, schoolId, archivedAt: null },
      select: { id: true },
    });
    if (!template) throw new RphRecordNotFoundError();
    await tx.rphTemplate.update({
      where: { schoolId_id: { schoolId, id: templateId } },
      data: { archivedAt: new Date() },
    });
    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "RPH_TEMPLATE_ARCHIVED",
        entityType: "RphTemplate",
        entityId: templateId,
        metadata: {},
      },
      tx,
    );
  });
  refreshRph();
}

export async function saveSchoolLetterhead(
  input: SaveSchoolLetterheadInput,
): Promise<{ id: string }> {
  try {
    const result = await saveSchoolProfile(input);
    refreshRph();
    return { id: result.id };
  } catch (error) {
    if (error instanceof SchoolSettingsAuthorizationError) {
      throw new RphAuthorizationError(
        "RPH_SETTINGS_REQUIRED",
        "Hanya kepala sekolah yang dapat mengelola pengaturan RPH.",
      );
    }
    if (error instanceof SchoolSettingsNotFoundError) {
      throw new RphRecordNotFoundError();
    }
    throw error;
  }
}

