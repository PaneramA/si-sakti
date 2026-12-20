"use server";

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "../../../../lib/core/audit";
import { db } from "../../../../lib/core/db";
import { hashControlledPassword, passwordSchema } from "../../../../lib/core/password-policy";
import { replaceControlledCredential, requireSingleSchoolResetTarget } from "../../../../lib/core/controlled-credentials";
import { requireSuperuser } from "../../../../lib/core/school-context";

const principalSchema = z.object({
  principalName: z.string().trim().min(1).max(120),
  principalEmail: z.string().trim().toLowerCase().email().max(254),
  temporaryPassword: passwordSchema,
});
const schoolSchema = principalSchema.extend({ schoolName: z.string().trim().min(1).max(160) });
const modules = ["DASHBOARD", "STUDENTS", "RPH", "FINANCE", "INVENTORY", "USERS"] as const;

function refreshControls() {
  revalidatePath("/superuser/schools");
  revalidatePath("/dashboard");
}

async function persistPrincipal(
  tx: Prisma.TransactionClient,
  schoolId: string,
  actorUserId: string,
  input: z.infer<typeof principalSchema>,
  passwordHash: string,
) {
  const principal = await tx.user.create({ data: {
    name: input.principalName,
    email: input.principalEmail,
    activeSchoolId: schoolId,
    passwordHash,
    memberships: { create: { schoolId, role: "PRINCIPAL", permissions: {
      create: modules.map((module) => ({ module, level: "MANAGE" })),
    } } },
  } });
  await tx.account.create({ data: {
    userId: principal.id, accountId: principal.id, providerId: "credential", password: passwordHash,
  } });
  await recordAudit({ actorUserId, schoolId, action: "PRINCIPAL_CREATED", entityType: "User", entityId: principal.id, metadata: {} }, tx);
  return principal.id;
}

export async function createSchoolAndPrincipal(input: { schoolName: string; principalName: string; principalEmail: string; temporaryPassword: string }): Promise<{ schoolId: string; principalUserId: string }> {
  await requireSuperuser();
  const parsed = schoolSchema.parse(input);
  const passwordHash = await hashControlledPassword(parsed.temporaryPassword);
  const result = await db.$transaction(async (tx) => {
    // Re-read authorization inside the same transaction as every write.
    const actor = await requireSuperuser(tx);
    const school = await tx.school.create({ data: { name: parsed.schoolName, slug: `school-${randomUUID()}` } });
    const principalUserId = await persistPrincipal(tx, school.id, actor.userId, parsed, passwordHash);
    await tx.schoolMembership.create({ data: {
      userId: actor.userId, schoolId: school.id, role: "SUPERUSER",
      permissions: { create: modules.map((module) => ({ module, level: "MANAGE" })) },
    } });
    await recordAudit({ actorUserId: actor.userId, schoolId: school.id, action: "SCHOOL_CREATED", entityType: "School", entityId: school.id, metadata: {} }, tx);
    await recordAudit({ actorUserId: actor.userId, schoolId: school.id, action: "SUPERUSER_ASSIGNED", entityType: "User", entityId: actor.userId, metadata: {} }, tx);
    await tx.user.update({ where: { id: actor.userId }, data: { activeSchoolId: school.id } });
    await recordAudit({ actorUserId: actor.userId, schoolId: school.id, action: "ACTIVE_SCHOOL_CHANGED", entityType: "User", entityId: actor.userId, metadata: {} }, tx);
    return { schoolId: school.id, principalUserId };
  });
  refreshControls();
  return result;
}

export async function addPrincipal(input: { principalName: string; principalEmail: string; temporaryPassword: string }): Promise<{ principalUserId: string }> {
  await requireSuperuser();
  const parsed = principalSchema.parse(input);
  const passwordHash = await hashControlledPassword(parsed.temporaryPassword);
  const result = await db.$transaction(async (tx) => {
    const actor = await requireSuperuser(tx);
    return { principalUserId: await persistPrincipal(tx, actor.schoolId, actor.userId, parsed, passwordHash) };
  });
  refreshControls();
  return result;
}

export async function resetPrincipalPassword(input: { principalUserId: string; newPassword: string }): Promise<void> {
  await requireSuperuser();
  const parsed = z.object({ principalUserId: z.string().min(1).max(128), newPassword: passwordSchema }).parse(input);
  const passwordHash = await hashControlledPassword(parsed.newPassword);
  await db.$transaction(async (tx) => {
    const actor = await requireSuperuser(tx);
    const principal = await tx.user.findFirst({ where: {
      id: parsed.principalUserId,
      memberships: {
        some: { schoolId: actor.schoolId, role: "PRINCIPAL" },
        none: { role: "SUPERUSER" },
      },
    }, select: { id: true } });
    if (!principal) throw new Error("Kepala sekolah tidak tersedia di sekolah aktif.");
    await requireSingleSchoolResetTarget(tx, principal.id, actor.schoolId, "PRINCIPAL");
    await replaceControlledCredential(tx, principal.id, passwordHash);
    await recordAudit({ actorUserId: actor.userId, schoolId: actor.schoolId, action: "PRINCIPAL_PASSWORD_RESET", entityType: "User", entityId: principal.id, metadata: {} }, tx);
  }, { isolationLevel: "Serializable" });
  refreshControls();
}

export async function selectSchool(schoolId: string): Promise<void> {
  await requireSuperuser();
  const id = z.string().min(1).max(128).parse(schoolId);
  await db.$transaction(async (tx) => {
    const actor = await requireSuperuser(tx);
    const target = await tx.schoolMembership.findFirst({ where: { userId: actor.userId, schoolId: id, role: "SUPERUSER" }, select: { schoolId: true } });
    if (!target) throw new Error("Sekolah tidak tersedia untuk pengguna ini.");
    await tx.user.update({ where: { id: actor.userId }, data: { activeSchoolId: target.schoolId } });
    await recordAudit({ actorUserId: actor.userId, schoolId: target.schoolId, action: "ACTIVE_SCHOOL_CHANGED", entityType: "User", entityId: actor.userId, metadata: {} }, tx);
  });
  refreshControls();
}
