import { networkInterfaces } from "node:os";
import { cache } from "react";
import { compare, hash } from "bcryptjs";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { db } from "./db";

function isPrivateOrLocalHostname(rawHost: string): boolean {
  const hostname = rawHost.replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 10 ||
    a === 127 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31)
  );
}

function getLocalLanOrigins(port = process.env.PORT || "3000"): string[] {
  const origins = new Set<string>([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
  ]);
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        origins.add(`http://${entry.address}:${port}`);
      }
    }
  }
  return [...origins];
}

function getConfiguredOrigins(): string[] {
  const origins = new Set<string>();
  const rawList = [
    process.env.BETTER_AUTH_URL,
    ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "").split(","),
  ];
  for (const raw of rawList) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed env entries
    }
  }
  return [...origins];
}

function isLocalHttpDeployment(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  const baseUrl = process.env.BETTER_AUTH_URL?.trim();
  if (!baseUrl) return true;
  try {
    const parsed = new URL(baseUrl);
    return parsed.protocol === "http:" && isPrivateOrLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function resolveTrustedOrigins(request?: Request): string[] {
  const origins = new Set<string>(getConfiguredOrigins());
  const allowLan = isLocalHttpDeployment();

  if (allowLan) {
    for (const origin of getLocalLanOrigins()) {
      origins.add(origin);
    }
    const hostHeader = request?.headers.get("host")?.trim();
    if (hostHeader && isPrivateOrLocalHostname(hostHeader)) {
      origins.add(`http://${hostHeader}`);
    }
  }

  return [...origins];
}

function resolveAuthSecret(): string | undefined {
  const configured = process.env.BETTER_AUTH_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return "next-production-build-placeholder-secret-32c";
  }
  return undefined;
}

export const auth = betterAuth({
  secret: resolveAuthSecret(),
  baseURL:
    process.env.BETTER_AUTH_URL ??
    (process.env.NODE_ENV === "production" ? undefined : "http://localhost:3000"),
  trustedOrigins: (request) => resolveTrustedOrigins(request),
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 60,
    },
  },
  rateLimit: {
    window: 60,
    max: 120,
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 30,
      },
    },
  },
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
      hash: (password) => hash(password, 10),
      verify: ({ hash: passwordHash, password }) =>
        compare(password, passwordHash),
    },
  },
});

const getCachedSession = cache(async () =>
  auth.api.getSession({
    headers: await headers(),
  }),
);

export async function getOptionalSessionId(): Promise<string | null> {
  try {
    const session = await getCachedSession();
    return session?.session?.id ?? null;
  } catch {
    return null;
  }
}

export async function requireSession(): Promise<{
  user: { id: string; email: string };
}> {
  const session = await getCachedSession();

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
