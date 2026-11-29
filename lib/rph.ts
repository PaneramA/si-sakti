import type { Prisma, RphPlanStatus } from "@prisma/client";
import { z } from "zod";

import { db } from "./db";
import {
  type ActiveMembership,
  type PermissionLevel,
  canAccess,
} from "./permissions";
import { requireActiveMembership } from "./school-context";

export type RphAccess = {
  membership: ActiveMembership;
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

  constructor() {
    super("RPH untuk kelompok, tanggal, dan sesi tersebut sudah ada. Pilih sesi lain.");
    this.name = "RphPlanConflictError";
  }
}

export class RphPlanArchivedError extends Error {
  readonly code = "RPH_PLAN_ARCHIVED";

  constructor() {
    super("RPH yang sudah diarsipkan hanya dapat dilihat dan dicetak.");
    this.name = "RphPlanArchivedError";
  }
}

export class RphPlanStatusTransitionError extends Error {
  readonly code = "RPH_INVALID_STATUS_TRANSITION";

  constructor() {
    super("Status RPH harus mengikuti urutan Draf → Siap digunakan → Selesai.");
    this.name = "RphPlanStatusTransitionError";
  }
}

export type RphContext = RphAccess & { membershipId: string };

export async function requireRphContext(
  client: Prisma.TransactionClient = db,
): Promise<RphContext> {
  const membership = await requireActiveMembership(client);
  const persistedMembership = await client.schoolMembership.findFirst({
    where: {
      userId: membership.userId,
      schoolId: membership.schoolId,
    },
    select: {
      id: true,
      permissions: {
        where: { module: "RPH" },
        select: { level: true },
        take: 1,
      },
    },
  });

  if (!persistedMembership || membership.role === "SUPERUSER") {
    throw new RphAuthorizationError(
      "RPH_ACCESS_DENIED",
      "Pengguna tidak memiliki akses ke modul RPH di sekolah aktif.",
    );
  }

  if (membership.role === "PRINCIPAL") {
    return {
      membership,
      membershipId: persistedMembership.id,
      level: "MANAGE",
      canManagePlan: false,
      canManageSettings: true,
    };
  }

  const level: PermissionLevel = persistedMembership.permissions[0]?.level ?? "NONE";
  if (level !== "VIEW" && level !== "MANAGE") {
    throw new RphAuthorizationError(
      "RPH_ACCESS_DENIED",
      "Pengguna tidak memiliki akses ke modul RPH di sekolah aktif.",
    );
  }

  return {
    membership,
    membershipId: persistedMembership.id,
    level,
    canManagePlan: canAccess(level, "MANAGE"),
    canManageSettings: false,
  };
}

export async function getRphAccess(): Promise<RphAccess> {
  const context = await requireRphContext();
  return {
    membership: context.membership,
    level: context.level,
    canManagePlan: context.canManagePlan,
    canManageSettings: context.canManageSettings,
  };
}

const listInputSchema = z
  .object({
    status: z.enum(["DRAFT", "READY", "DONE", "ARCHIVED"]).optional(),
    learningGroupId: z.string().trim().min(1).max(128).optional(),
    from: z.date().refine((value) => !Number.isNaN(value.getTime())).optional(),
    to: z.date().refine((value) => !Number.isNaN(value.getTime())).optional(),
  })
  .optional();

export async function listRphPlans(input?: {
  status?: RphPlanStatus;
  learningGroupId?: string;
  from?: Date;
  to?: Date;
}) {
  const parsed = listInputSchema.parse(input) ?? {};
  const context = await requireRphContext();
  const date = parsed.from || parsed.to
    ? { gte: parsed.from, lte: parsed.to }
    : undefined;

  return db.rphPlan.findMany({
    where: {
      schoolId: context.membership.schoolId,
      creatorMembershipId:
        context.membership.role === "TEACHER" ? context.membershipId : undefined,
      status: parsed.status,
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

export async function getRphEditorData(planId?: string) {
  const context = await requireRphContext();
  const id = planId
    ? z.string().trim().min(1).max(128).parse(planId)
    : undefined;
  const schoolId = context.membership.schoolId;
  const teacherPlanScope =
    context.membership.role === "TEACHER" ? context.membershipId : undefined;

  const [groups, objectives, templates, plan] = await Promise.all([
    db.learningGroup.findMany({
      where: { schoolId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    db.learningObjective.findMany({
      where: { schoolId, active: true },
      orderBy: [{ code: "asc" }, { id: "asc" }],
    }),
    db.rphTemplate.findMany({
      where: { schoolId, archivedAt: null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    id
      ? db.rphPlan.findFirst({
          where: {
            id,
            schoolId,
            creatorMembershipId: teacherPlanScope,
          },
          include: {
            learningGroup: true,
            template: true,
            creatorMembership: {
              select: { user: { select: { id: true, name: true } } },
            },
            objectives: { include: { objective: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  if (id && !plan) {
    throw new RphRecordNotFoundError();
  }

  return {
    access: {
      membership: context.membership,
      level: context.level,
      canManagePlan: context.canManagePlan,
      canManageSettings: context.canManageSettings,
    } satisfies RphAccess,
    groups,
    objectives,
    templates,
    plan,
    canEditPlan:
      context.canManagePlan &&
      (!plan ||
        (plan.creatorMembershipId === context.membershipId &&
          plan.status !== "ARCHIVED")),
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
  const [groups, objectives, templates] = await Promise.all([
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
  ]);

  return { groups, objectives, templates };
}
