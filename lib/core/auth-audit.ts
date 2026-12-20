import { db } from "./db";

type AuthPostHandler = (request: Request) => Promise<Response>;
type SignInAuditor = (email: string, succeeded: boolean) => Promise<void>;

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

export function withEmailSignInAudit(
  handler: AuthPostHandler,
  audit: SignInAuditor = auditEmailSignInAttempt,
): AuthPostHandler {
  return async (request) => {
    const isEmailSignIn = new URL(request.url).pathname === "/api/auth/sign-in/email";
    if (!isEmailSignIn) return handler(request);

    let email: string | undefined;
    try {
      const body = await request.clone().json() as { email?: unknown };
      if (typeof body.email === "string") email = body.email;
    } catch {
      // Better Auth remains authoritative for malformed-request responses.
    }

    const response = await handler(request);
    if (email) {
      try {
        await audit(email, response.ok);
      } catch (error) {
        console.error("Unable to record email sign-in audit event.", error);
      }
    }
    return response;
  };
}
