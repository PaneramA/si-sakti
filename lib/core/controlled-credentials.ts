import type { Prisma } from "@prisma/client";

export class SharedAccountResetDeniedError extends Error {
  constructor() {
    super("Reset hanya tersedia untuk akun dengan satu keanggotaan sekolah dan peran yang sesuai.");
    this.name = "SharedAccountResetDeniedError";
  }
}

export async function requireSingleSchoolResetTarget(
  tx: Prisma.TransactionClient,
  userId: string,
  schoolId: string,
  role: "PRINCIPAL" | "TEACHER",
) {
  // Credentials are global. No school administrator may reset a shared account,
  // even if its other memberships have the same or a lower role.
  const memberships = await tx.schoolMembership.findMany({
    where: { userId }, select: { schoolId: true, role: true },
  });
  if (memberships.length !== 1 || memberships[0].schoolId !== schoolId || memberships[0].role !== role) {
    throw new SharedAccountResetDeniedError();
  }
}

export async function replaceControlledCredential(
  tx: Prisma.TransactionClient,
  userId: string,
  passwordHash: string,
  options?: { preserveSessionId?: string | null },
) {
  // The legacy User mirror and canonical Better Auth credential are always
  // changed in the caller's authorized, audited transaction using one hash.
  await tx.user.update({ where: { id: userId }, data: { passwordHash } });
  await tx.account.upsert({
    where: { providerId_accountId: { providerId: "credential", accountId: userId } },
    create: { userId, accountId: userId, providerId: "credential", password: passwordHash },
    update: { password: passwordHash },
  });
  await tx.session.deleteMany({
    where: {
      userId,
      ...(options?.preserveSessionId ? { id: { not: options.preserveSessionId } } : {}),
    },
  });
}
