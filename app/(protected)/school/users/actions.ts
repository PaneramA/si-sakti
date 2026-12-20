"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "../../../../lib/core/audit";
import { db } from "../../../../lib/core/db";
import { hashControlledPassword, passwordSchema } from "../../../../lib/core/password-policy";
import { replaceControlledCredential, requireSingleSchoolResetTarget } from "../../../../lib/core/controlled-credentials";
import {
  MODULE_KEYS,
  TEACHER_DEFAULT_PERMISSIONS,
  type ModuleKey,
  type PermissionLevel,
} from "../../../../lib/core/permissions";
import { requireActiveMembership } from "../../../../lib/core/school-context";

const moduleSchema = z.enum(MODULE_KEYS);
const permissionLevelSchema = z.enum(["NONE", "VIEW", "MANAGE"]);
const membershipIdSchema = z.string().min(1).max(128);
const teacherSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  temporaryPassword: passwordSchema,
  schoolId: z.string().min(1).max(128),
});

class PrincipalRequiredError extends Error {
  constructor() {
    super("Hanya kepala sekolah yang dapat mengelola akun guru.");
    this.name = "PrincipalRequiredError";
  }
}

class TeacherMembershipRequiredError extends Error {
  constructor() {
    super("Guru tidak tersedia di sekolah aktif.");
    this.name = "TeacherMembershipRequiredError";
  }
}

class ActiveSchoolMismatchError extends Error {
  constructor() {
    super("Sekolah yang diminta bukan sekolah aktif pengguna.");
    this.name = "ActiveSchoolMismatchError";
  }
}

async function requirePrincipal(client: Prisma.TransactionClient = db) {
  const membership = await requireActiveMembership(client);
  if (membership.role !== "PRINCIPAL") {
    throw new PrincipalRequiredError();
  }

  return membership;
}

function refreshTeacherControls() {
  revalidatePath("/school/users");
  revalidatePath("/school/settings");
  revalidatePath("/dashboard");
}

export async function createTeacher(input: {
  name: string;
  email: string;
  temporaryPassword: string;
  schoolId: string;
}): Promise<{ membershipId: string }> {
  const initialActor = await requirePrincipal();
  const parsed = teacherSchema.parse(input);
  if (parsed.schoolId !== initialActor.schoolId) {
    throw new ActiveSchoolMismatchError();
  }
  const passwordHash = await hashControlledPassword(parsed.temporaryPassword);

  const result = await db.$transaction(async (tx) => {
    const actor = await requirePrincipal(tx);
    if (parsed.schoolId !== actor.schoolId) {
      throw new ActiveSchoolMismatchError();
    }

    const teacher = await tx.user.create({
      data: {
        name: parsed.name,
        email: parsed.email,
        activeSchoolId: actor.schoolId,
        passwordHash,
      },
      select: { id: true },
    });
    await tx.account.create({
      data: {
        userId: teacher.id,
        accountId: teacher.id,
        providerId: "credential",
        password: passwordHash,
      },
    });
    const membership = await tx.schoolMembership.create({
      data: {
        userId: teacher.id,
        schoolId: actor.schoolId,
        role: "TEACHER",
        permissions: {
          create: MODULE_KEYS.map((module) => ({
            module,
            level: TEACHER_DEFAULT_PERMISSIONS[module],
          })),
        },
      },
      select: { id: true },
    });
    await recordAudit(
      {
        actorUserId: actor.userId,
        schoolId: actor.schoolId,
        action: "TEACHER_CREATED",
        entityType: "SchoolMembership",
        entityId: membership.id,
        metadata: { userId: teacher.id },
      },
      tx,
    );

    return { membershipId: membership.id };
  });

  refreshTeacherControls();
  return result;
}

export async function updateModulePermission(input: {
  membershipId: string;
  module: ModuleKey;
  level: PermissionLevel;
}): Promise<void> {
  await requirePrincipal();
  const parsed = z
    .object({
      membershipId: membershipIdSchema,
      module: moduleSchema,
      level: permissionLevelSchema,
    })
    .parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requirePrincipal(tx);
    const target = await tx.schoolMembership.findFirst({
      where: {
        id: parsed.membershipId,
        schoolId: actor.schoolId,
        role: "TEACHER",
      },
      select: { id: true },
    });

    if (!target) {
      throw new TeacherMembershipRequiredError();
    }

    await tx.modulePermission.upsert({
      where: {
        membershipId_module: {
          membershipId: target.id,
          module: parsed.module,
        },
      },
      create: {
        membershipId: target.id,
        module: parsed.module,
        level: parsed.level,
      },
      update: { level: parsed.level },
    });
    await recordAudit(
      {
        actorUserId: actor.userId,
        schoolId: actor.schoolId,
        action: "MODULE_PERMISSION_CHANGED",
        entityType: "SchoolMembership",
        entityId: target.id,
        metadata: { module: parsed.module, level: parsed.level },
      },
      tx,
    );
  });

  refreshTeacherControls();
}

export async function resetTeacherPassword(input: {
  membershipId: string;
  newPassword: string;
}): Promise<void> {
  await requirePrincipal();
  const parsed = z
    .object({ membershipId: membershipIdSchema, newPassword: passwordSchema })
    .parse(input);
  const passwordHash = await hashControlledPassword(parsed.newPassword);

  await db.$transaction(async (tx) => {
    const actor = await requirePrincipal(tx);
    const target = await tx.schoolMembership.findFirst({
      where: {
        id: parsed.membershipId,
        schoolId: actor.schoolId,
        role: "TEACHER",
      },
      select: { id: true, userId: true },
    });

    if (!target) {
      throw new TeacherMembershipRequiredError();
    }

    await requireSingleSchoolResetTarget(tx, target.userId, actor.schoolId, "TEACHER");
    await replaceControlledCredential(tx, target.userId, passwordHash);
    await recordAudit(
      {
        actorUserId: actor.userId,
        schoolId: actor.schoolId,
        action: "TEACHER_PASSWORD_RESET",
        entityType: "SchoolMembership",
        entityId: target.id,
        metadata: { userId: target.userId },
      },
      tx,
    );
  }, { isolationLevel: "Serializable" });

  refreshTeacherControls();
}
