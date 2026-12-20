// @vitest-environment node
import { expect, it, vi } from "vitest";

vi.stubEnv("BETTER_AUTH_SECRET", "endpoint-policy-test-secret-with-more-than-32-characters");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
// Real Better Auth HTTP dispatch; a throwing persistence boundary ensures denied
// requests never create accounts, inspect sessions, or mutate credentials.
vi.mock("../../lib/core/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { db: new PrismaClient().$extends({ query: { $allModels: { async $allOperations() { throw new Error("Denied endpoint reached persistence"); } } } }) };
});
import { auth, resolveTrustedOrigins } from "../../lib/core/auth";

it.each(["/sign-up/email", "/change-password", "/set-password", "/reset-password", "/request-password-reset"])("blocks public credential mutation at %s before persistence", async (path) => {
  const response = await auth.handler(new Request(`http://localhost:3000/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ name: "Uninvited", email: "uninvited@example.test", password: "Password123!", currentPassword: "Password123!", newPassword: "Replacement123!", token: "test" }),
  }));
  expect(response.status).toBe(404);
  expect(response.headers.get("set-cookie")).toBeNull();
});

it("permits same-host LAN origins locally while excluding untrusted domains", () => {
  const lanOrigins = resolveTrustedOrigins(
    new Request("http://192.168.100.15:3000/api/auth/sign-in/email", {
      headers: { host: "192.168.100.15:3000" },
    }),
  );
  expect(lanOrigins).toContain("http://localhost:3000");
  expect(lanOrigins).toContain("http://192.168.100.15:3000");

  const foreignOrigins = resolveTrustedOrigins(
    new Request("http://evil.com/api/auth/sign-in/email", {
      headers: { host: "evil.com" },
    }),
  );
  expect(foreignOrigins).not.toContain("http://evil.com");
  expect(foreignOrigins).not.toContain("https://evil.com");

  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_URL", "https://si-sakti.sekolah.id");
  const prodOrigins = resolveTrustedOrigins(
    new Request("https://si-sakti.sekolah.id/api/auth/sign-in/email", {
      headers: { host: "192.168.100.15:3000" },
    }),
  );
  expect(prodOrigins).toEqual(["https://si-sakti.sekolah.id"]);

  vi.stubEnv("BETTER_AUTH_URL", "http://203.0.113.10:3000");
  const publicIpOrigins = resolveTrustedOrigins(
    new Request("http://203.0.113.10:3000/api/auth/sign-in/email", {
      headers: { host: "203.0.113.10:3000" },
    }),
  );
  expect(publicIpOrigins).toEqual(["http://203.0.113.10:3000"]);
  vi.unstubAllEnvs();
});

it("configures sign-in rate limit generously for shared school WiFi", () => {
  expect(auth.options.rateLimit).toEqual({
    window: 60,
    max: 120,
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 30,
      },
    },
  });
});
