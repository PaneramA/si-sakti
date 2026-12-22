import { compare, getRounds, hash } from "bcryptjs";

import { db } from "./db";

type AuthPostHandler = (request: Request) => Promise<Response>;
type SignInAuditor = (email: string, succeeded: boolean) => Promise<void>;
type LegacyPasswordUpgrader = (email: string, plainPassword: string) => Promise<void>;

export async function auditEmailSignInAttempt(email: string, succeeded: boolean) {
  const user = await db.user.findFirst({
    where: { email: email.trim().toLowerCase(), activeSchoolId: { not: null } },
    select: {
      id: true,
      activeSchoolId: true,
      memberships: { select: { schoolId: true } },
    },
  });

  if (!user?.activeSchoolId || !user.memberships.some(({ schoolId }) => schoolId === user.activeSchoolId)) {
    return;
  }

  await db.auditLog.create({
    data: {
      actorUserId: user.id,
      schoolId: user.activeSchoolId,
      action: succeeded ? "SIGN_IN_SUCCEEDED" : "SIGN_IN_FAILED",
      entityType: "User",
      entityId: user.id,
      metadata: {},
    },
  });
}

export async function rehashLegacyPasswordIfNeeded(
  email: string,
  plainPassword: string,
) {
  if (!plainPassword || Buffer.byteLength(plainPassword, "utf8") > 72) {
    return;
  }

  const user = await db.user.findFirst({
    where: { email: email.trim().toLowerCase() },
    select: {
      id: true,
      passwordHash: true,
      accounts: {
        where: { providerId: "credential" },
        select: { password: true },
        take: 1,
      },
    },
  });

  const accountHash = user?.accounts[0]?.password;
  const currentHash = accountHash ?? user?.passwordHash;
  if (!user || !currentHash) {
    return;
  }

  let rounds = 0;
  try {
    rounds = getRounds(currentHash);
  } catch {
    return;
  }
  if (rounds <= 10) {
    return;
  }

  if (!(await compare(plainPassword, currentHash))) {
    return;
  }

  const nextHash = await hash(plainPassword, 10);
  await db.$transaction(async (tx) => {
    if (accountHash) {
      const updatedAccount = await tx.account.updateMany({
        where: { userId: user.id, providerId: "credential", password: currentHash },
        data: { password: nextHash },
      });
      if (updatedAccount.count === 0) return;

      await tx.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: nextHash },
      });
      return;
    }

    await tx.user.updateMany({
      where: { id: user.id, passwordHash: currentHash },
      data: { passwordHash: nextHash },
    });
  });
}

export function withEmailSignInAudit(
  handler: AuthPostHandler,
  audit: SignInAuditor = auditEmailSignInAttempt,
  onLegacyUpgrade: LegacyPasswordUpgrader | undefined = audit === auditEmailSignInAttempt
    ? rehashLegacyPasswordIfNeeded
    : undefined,
): AuthPostHandler {
  return async (request) => {
    const isEmailSignIn = new URL(request.url).pathname === "/api/auth/sign-in/email";
    if (!isEmailSignIn) return handler(request);

    let email: string | undefined;
    let password: string | undefined;
    try {
      const body = (await request.clone().json()) as {
        email?: unknown;
        password?: unknown;
      };
      if (typeof body.email === "string") email = body.email;
      if (typeof body.password === "string") password = body.password;
    } catch {
      // Better Auth remains authoritative for malformed-request responses.
    }

    const response = await handler(request);
    if (email) {
      try {
        void Promise.resolve(audit(email, response.ok)).catch((error) => {
          console.error("Unable to record email sign-in audit event.", error);
        });
      } catch (error) {
        console.error("Unable to record email sign-in audit event.", error);
      }

      if (response.ok && password && onLegacyUpgrade) {
        try {
          void Promise.resolve(onLegacyUpgrade(email, password)).catch((error) => {
            console.error("Unable to upgrade legacy password hash.", error);
          });
        } catch (error) {
          console.error("Unable to upgrade legacy password hash.", error);
        }
      }
    }
    return response;
  };
}
