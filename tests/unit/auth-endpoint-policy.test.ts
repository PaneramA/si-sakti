// @vitest-environment node
import { expect, it, vi } from "vitest";

vi.stubEnv("BETTER_AUTH_SECRET", "endpoint-policy-test-secret-with-more-than-32-characters");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
// Real Better Auth HTTP dispatch; a throwing persistence boundary ensures denied
// requests never create accounts, inspect sessions, or mutate credentials.
vi.mock("../../lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { db: new PrismaClient().$extends({ query: { $allModels: { async $allOperations() { throw new Error("Denied endpoint reached persistence"); } } } }) };
});
import { auth } from "../../lib/auth";

it.each(["/sign-up/email", "/change-password", "/set-password", "/reset-password", "/request-password-reset"])("blocks public credential mutation at %s before persistence", async (path) => {
  const response = await auth.handler(new Request(`http://localhost:3000/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ name: "Uninvited", email: "uninvited@example.test", password: "Password123!", currentPassword: "Password123!", newPassword: "Replacement123!", token: "test" }),
  }));
  expect(response.status).toBe(404);
  expect(response.headers.get("set-cookie")).toBeNull();
});
