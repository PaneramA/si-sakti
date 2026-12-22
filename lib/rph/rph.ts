import type { Prisma, RphPlanStatus, RphTemplate } from "@prisma/client";
import { z } from "zod";

import { db } from "../core/db";
import { resolveModuleContext } from "../core/guards";
import type { ActiveMembership } from "../core/permissions";
import {
  deleteUnreferencedStorageFiles,
  getSchoolStorageUsage,
  unlinkStorageFiles,
} from "../core/storage";
import { withResolvedActivityItems } from "./activities";

export const RPH_TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type RphAccess = {
  membership: ActiveMembership;
  membershipId: string;
  level: "VIEW" | "MANAGE";
  canManagePlan: boolean;
  canManageSettings: boolean;
};

export class RphAuthorizationError extends Error {
  constructor(
    readonly code: "RPH_ACCESS_DENIED" | "RPH_MANAGE_REQUIRED" | "RPH_SETTINGS_REQUIRED",
    message: string,
  ) {
    super(message);
    this.name = "RphAuthorizationError";
  }
}

export class RphRecordNotFoundError extends Error {
  readonly code = "RPH_RECORD_NOT_FOUND";

  constructor() {
    super("Data RPH tidak tersedia di sekolah aktif.");
    this.name = "RphRecordNotFoundError";
  }
}

export class RphPlanValidationError extends Error {
  readonly code = "RPH_PLAN_INCOMPLETE";

  constructor() {
    super(
      "RPH siap atau selesai harus memiliki tujuan aktif, kegiatan inti, dan fokus asesmen.",
    );
    this.name = "RphPlanValidationError";
  }
}

export class RphPlanConflictError extends Error {
  readonly code = "RPH_PLAN_CONFLICT";

  constructor(
    message = "RPH untuk kelompok, tanggal, dan sesi tersebut sudah ada. Pilih sesi lain.",
  ) {
    super(message);
    this.name = "RphPlanConflictError";
  }
}

export class RphPlanTrashedError extends Error {
  readonly code = "RPH_PLAN_TRASHED";

  constructor() {
    super("RPH berada di Tempat Sampah. Pulihkan terlebih dahulu untuk mengubahnya.");
    this.name = "RphPlanTrashedError";
  }
}

/** @deprecated Replaced by RphPlanTrashedError during Task 4 rollout. */
export const RphPlanArchivedError = RphPlanTrashedError;

export class RphPlanStatusTransitionError extends Error {
  readonly code = "RPH_INVALID_STATUS_TRANSITION";

  constructor() {
    super("Status RPH harus mengikuti urutan Draf → Siap digunakan → Selesai.");
    this.name = "RphPlanStatusTransitionError";
  }
}

export type SchoolLetterheadDTO = {
  schoolName: string;
  letterheadSubtitle: string;
  address: string;
  phone: string;
  email: string;
  npsn: string;
  principalName: string;
  logoFile: { id: string; originalName: string } | null;
};

export async function getSchoolLetterhead(
  schoolId: string,
  client: Prisma.TransactionClient = db,
): Promise<SchoolLetterheadDTO> {
  const school = await client.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: {
      name: true,
      letterheadSubtitle: true,
      address: true,
      phone: true,
      email: true,
      npsn: true,
      principalName: true,
      logoFile: {
        select: {
          id: true,
          originalName: true,
          archivedAt: true,
        },
      },
    },
  });

  return {
    schoolName: school.name,
    letterheadSubtitle: school.letterheadSubtitle ?? "",
    address: school.address ?? "",
    phone: school.phone ?? "",
    email: school.email ?? "",
    npsn: school.npsn ?? "",
    principalName: school.principalName ?? "",
    logoFile:
      school.logoFile && !school.logoFile.archivedAt
        ? { id: school.logoFile.id, originalName: school.logoFile.originalName }
        : null,
  };
}

export type RphContext = RphAccess;

export async function requireRphContext(
  client: Prisma.TransactionClient = db,
): Promise<RphContext> {
  const ctx = await resolveModuleContext(
    "RPH",
    client,
    (message) => new RphAuthorizationError("RPH_ACCESS_DENIED", message),
  );
  const isPrincipal = ctx.membership.role === "PRINCIPAL";
  return {
    membership: ctx.membership,
    membershipId: ctx.membershipId,
    level: ctx.level,
    canManagePlan: !isPrincipal && ctx.canManage,
    canManageSettings: isPrincipal,
  };
}

export async function getRphAccess(): Promise<RphAccess> {
  const context = await requireRphContext();
  return {
    membership: context.membership,
    membershipId: context.membershipId,
    level: context.level,
    canManagePlan: context.canManagePlan,
    canManageSettings: context.canManageSettings,
  };
}

export async function purgeExpiredTrashedRphPlans(
  schoolId: string,
  now = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - RPH_TRASH_RETENTION_DAYS * DAY_MS);

  const { purgedCount, storageKeysToUnlink } = await db.$transaction(async (tx) => {
    const expiredPlans = await tx.rphPlan.findMany({
      where: {
        schoolId,
        trashedAt: { lte: cutoff },
      },
      select: {
        id: true,
        attachments: { select: { fileId: true } },
      },
    });
    if (expiredPlans.length === 0) {
      return { purgedCount: 0, storageKeysToUnlink: [] as string[] };
    }

    const planIds = expiredPlans.map(({ id }) => id);
    const candidateFileIds = expiredPlans.flatMap(({ attachments }) =>
      attachments.map(({ fileId }) => fileId),
    );

    await tx.rphPlan.deleteMany({
      where: { schoolId, id: { in: planIds } },
    });

    const keys = await deleteUnreferencedStorageFiles(
      tx,
      schoolId,
      candidateFileIds,
    );

    return { purgedCount: planIds.length, storageKeysToUnlink: keys };
  });

  await unlinkStorageFiles(storageKeysToUnlink);
  return purgedCount;
}

const listInputSchema = z
  .object({
    status: z.enum(["DRAFT", "READY", "DONE"]).optional(),
    learningGroupId: z.string().trim().min(1).max(128).optional(),
    from: z.date().refine((value) => !Number.isNaN(value.getTime())).optional(),
    to: z.date().refine((value) => !Number.isNaN(value.getTime())).optional(),
    scope: z.enum(["all", "mine"]).optional(),
  })
  .optional();

export async function listRphPlans(input?: {
  status?: Exclude<RphPlanStatus, "ARCHIVED">;
  learningGroupId?: string;
  from?: Date;
  to?: Date;
  scope?: "all" | "mine";
}) {
  const parsed = listInputSchema.parse(input) ?? {};
  const context = await requireRphContext();
  await purgeExpiredTrashedRphPlans(context.membership.schoolId);
  const date = parsed.from || parsed.to
    ? { gte: parsed.from, lte: parsed.to }
    : undefined;

  return db.rphPlan.findMany({
    where: {
      schoolId: context.membership.schoolId,
      trashedAt: null,
      creatorMembershipId:
        parsed.scope === "mine" ? context.membershipId : undefined,
      status: parsed.status ?? { not: "ARCHIVED" },
      learningGroupId: parsed.learningGroupId,
      date,
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      date: true,
      session: true,
      planLabel: true,
      theme: true,
      subtheme: true,
      status: true,
      creatorMembershipId: true,
      updatedAt: true,
      learningGroup: {
        select: { id: true, name: true, ageBand: true },
      },
      creatorMembership: {
        select: { user: { select: { id: true, name: true } } },
      },
    },
  });
}

export type RphGroupSummary = {
  id: string;
  name: string;
  ageBand: string;
  totalPlans: number;
  draftCount: number;
  readyCount: number;
  doneCount: number;
};

export async function listRphGroups(): Promise<Array<{ id: string; name: string }>> {
  const context = await requireRphContext();
  return db.learningGroup.findMany({
    where: { schoolId: context.membership.schoolId },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function listRphGroupsWithStats(): Promise<RphGroupSummary[]> {
  const context = await requireRphContext();
  const schoolId = context.membership.schoolId;
  await purgeExpiredTrashedRphPlans(schoolId);
  const [groups, counts] = await Promise.all([
    db.learningGroup.findMany({
      where: { schoolId },
      select: { id: true, name: true, ageBand: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    db.rphPlan.groupBy({
      by: ["learningGroupId", "status"],
      where: { schoolId, trashedAt: null, status: { not: "ARCHIVED" } },
      _count: { _all: true },
    }),
  ]);

  const statsByGroup = new Map<
    string,
    Pick<
      RphGroupSummary,
      "totalPlans" | "draftCount" | "readyCount" | "doneCount"
    >
  >();

  for (const row of counts) {
    const entry = statsByGroup.get(row.learningGroupId) ?? {
      totalPlans: 0,
      draftCount: 0,
      readyCount: 0,
      doneCount: 0,
    };
    const count = row._count._all;
    entry.totalPlans += count;
    if (row.status === "DRAFT") entry.draftCount += count;
    else if (row.status === "READY") entry.readyCount += count;
    else if (row.status === "DONE") entry.doneCount += count;
    statsByGroup.set(row.learningGroupId, entry);
  }

  return groups.map((group) => ({
    ...group,
    ...(statsByGroup.get(group.id) ?? {
      totalPlans: 0,
      draftCount: 0,
      readyCount: 0,
      doneCount: 0,
    }),
  }));
}

export type TrashedRphPlanSummary = {
  id: string;
  theme: string;
  subtheme: string;
  date: string;
  session: string;
  groupName: string;
  creatorMembershipId: string;
  creatorName: string;
  previousStatus: Exclude<RphPlanStatus, "ARCHIVED">;
  trashedAt: string;
  daysRemaining: number;
};

export async function countTrashedRphPlans(): Promise<number> {
  const context = await requireRphContext();
  if (!context.canManagePlan && !context.canManageSettings) {
    return 0;
  }
  const schoolId = context.membership.schoolId;
  await purgeExpiredTrashedRphPlans(schoolId);
  return db.rphPlan.count({
    where: {
      schoolId,
      trashedAt: { not: null },
      creatorMembershipId: context.canManageSettings
        ? undefined
        : context.membershipId,
    },
  });
}

export async function listTrashedRphPlans(
  now = new Date(),
): Promise<TrashedRphPlanSummary[]> {
  const context = await requireRphContext();
  if (!context.canManagePlan && !context.canManageSettings) {
    throw new RphAuthorizationError(
      "RPH_MANAGE_REQUIRED",
      "Izin kelola RPH atau Kepala Sekolah diperlukan untuk membuka tempat sampah.",
    );
  }
  const schoolId = context.membership.schoolId;
  await purgeExpiredTrashedRphPlans(schoolId, now);

  const rows = await db.rphPlan.findMany({
    where: {
      schoolId,
      trashedAt: { not: null },
      creatorMembershipId: context.canManageSettings
        ? undefined
        : context.membershipId,
    },
    orderBy: [{ trashedAt: "desc" }, { updatedAt: "desc" }],
    select: {
      id: true,
      theme: true,
      subtheme: true,
      date: true,
      session: true,
      creatorMembershipId: true,
      previousStatus: true,
      trashedAt: true,
      learningGroup: { select: { name: true } },
      creatorMembership: { select: { user: { select: { name: true } } } },
    },
  });

  return rows.map((row) => {
    const trashedAt = row.trashedAt ?? now;
    const expiresAtMs = trashedAt.getTime() + RPH_TRASH_RETENTION_DAYS * DAY_MS;
    const daysRemaining = Math.max(
      0,
      Math.ceil((expiresAtMs - now.getTime()) / DAY_MS),
    );
    const previousStatus =
      row.previousStatus && row.previousStatus !== "ARCHIVED"
        ? row.previousStatus
        : "DRAFT";

    return {
      id: row.id,
      theme: row.theme,
      subtheme: row.subtheme,
      date: row.date.toISOString().slice(0, 10),
      session: row.session,
      groupName: row.learningGroup.name,
      creatorMembershipId: row.creatorMembershipId,
      creatorName: row.creatorMembership.user.name,
      previousStatus,
      trashedAt: trashedAt.toISOString(),
      daysRemaining,
    };
  });
}

export async function getRphEditorData(planId?: string) {
  const context = await requireRphContext();
  const id = planId
    ? z.string().trim().min(1).max(128).parse(planId)
    : undefined;
  const schoolId = context.membership.schoolId;
  const loadGroups = context.canManagePlan || context.canManageSettings;
  const loadEditorCatalog = context.canManagePlan;

  const [groups, objectives, templates, plan, letterhead] = await Promise.all([
    loadGroups
      ? db.learningGroup.findMany({
          where: { schoolId },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        })
      : Promise.resolve([]),
    loadEditorCatalog
      ? db.learningObjective.findMany({
          where: { schoolId, active: true },
          orderBy: [{ code: "asc" }, { id: "asc" }],
        })
      : Promise.resolve([]),
    loadEditorCatalog
      ? db.rphTemplate.findMany({
          where: { schoolId, archivedAt: null },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        })
      : Promise.resolve([] as RphTemplate[]),
    id
      ? db.rphPlan.findFirst({
          where: {
            id,
            schoolId,
            trashedAt: null,
          },
          include: {
            learningGroup: true,
            template: true,
            creatorMembership: {
              select: { user: { select: { id: true, name: true } } },
            },
            objectives: { include: { objective: true } },
            attachments: {
              where: { file: { archivedAt: null } },
              orderBy: { createdAt: "desc" },
              include: {
                file: {
                  select: {
                    id: true,
                    originalName: true,
                    mimeType: true,
                    sizeBytes: true,
                  },
                },
              },
            },
          },
        })
      : Promise.resolve(null),
    getSchoolLetterhead(schoolId),
  ]);

  if (id && !plan) {
    throw new RphRecordNotFoundError();
  }

  const canEditPlan =
    context.canManagePlan &&
    (!plan ||
      (plan.creatorMembershipId === context.membershipId &&
        plan.trashedAt === null &&
        plan.status !== "ARCHIVED"));
  const storageUsage = id && canEditPlan ? await getSchoolStorageUsage(schoolId) : null;

  return {
    access: {
      membership: context.membership,
      membershipId: context.membershipId,
      level: context.level,
      canManagePlan: context.canManagePlan,
      canManageSettings: context.canManageSettings,
    } satisfies RphAccess,
    groups,
    objectives,
    templates: templates.map(withResolvedActivityItems),
    plan: plan ? withResolvedActivityItems(plan) : null,
    letterhead,
    storageUsage,
    canEditPlan,
  };
}

export async function getRphSettingsData() {
  const context = await requireRphContext();
  if (!context.canManageSettings) {
    throw new RphAuthorizationError(
      "RPH_SETTINGS_REQUIRED",
      "Hanya kepala sekolah yang dapat mengelola pengaturan RPH.",
    );
  }

  const schoolId = context.membership.schoolId;
  const [groups, objectives, templates, letterhead] = await Promise.all([
    db.learningGroup.findMany({
      where: { schoolId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    db.learningObjective.findMany({
      where: { schoolId },
      orderBy: [{ element: "asc" }, { code: "asc" }, { id: "asc" }],
    }),
    db.rphTemplate.findMany({
      where: { schoolId, archivedAt: null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    getSchoolLetterhead(schoolId),
  ]);

  return {
    groups,
    objectives,
    templates: templates.map(withResolvedActivityItems),
    letterhead,
  };
}
