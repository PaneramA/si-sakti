import { compare, hash } from "bcryptjs";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { db } from "./db";

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL:
    process.env.BETTER_AUTH_URL ??
    (process.env.NODE_ENV === "production" ? undefined : "http://localhost:3000"),
  trustedOrigins:
    process.env.NODE_ENV === "production"
      ? []
      : ["http://localhost:3000", "http://127.0.0.1:3000"],
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  // Account provisioning and credential changes belong to authorized actions.
  disabledPaths: ["/sign-up/email", "/change-password", "/set-password", "/reset-password", "/request-password-reset"],
  user: {
    additionalFields: {
      activeSchoolId: {
        type: "string",
        required: false,
        input: false,
        returned: false,
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    password: {
      hash: (password) => hash(password, 12),
      verify: ({ hash: passwordHash, password }) =>
        compare(password, passwordHash),
    },
  },
});

export async function requireSession(): Promise<{
  user: { id: string; email: string };
}> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/login");
  }

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
    },
  };
}
