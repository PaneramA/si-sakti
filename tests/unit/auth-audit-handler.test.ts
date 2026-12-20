// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const { findFirst, create } = vi.hoisted(() => ({
  findFirst: vi.fn(),
  create: vi.fn(),
}));

vi.mock("../../lib/core/db", () => ({
  db: {
    user: { findFirst },
    auditLog: { create },
  },
}));

import { auditEmailSignInAttempt, withEmailSignInAudit } from "../../lib/core/auth-audit";

beforeEach(() => {
  findFirst.mockReset();
  create.mockReset();
});

it("records a school-scoped sign-in result for an existing active member without credentials", async () => {
  findFirst.mockResolvedValue({
    id: "user-1",
    activeSchoolId: "school-1",
    memberships: [{ schoolId: "school-1" }],
  });

  await auditEmailSignInAttempt("USER@EXAMPLE.TEST", false);

  expect(findFirst).toHaveBeenCalledWith({
    where: { email: "user@example.test", activeSchoolId: { not: null } },
    select: {
      id: true,
      activeSchoolId: true,
      memberships: { select: { schoolId: true } },
    },
  });
  expect(create).toHaveBeenCalledWith({ data: {
    actorUserId: "user-1",
    schoolId: "school-1",
    action: "SIGN_IN_FAILED",
    entityType: "User",
    entityId: "user-1",
    metadata: {},
  } });
  expect(JSON.stringify(create.mock.calls)).not.toContain("USER@EXAMPLE.TEST");
});

it("records a successful sign-in with the same session-derived school scope", async () => {
  findFirst.mockResolvedValue({
    id: "user-1",
    activeSchoolId: "school-1",
    memberships: [{ schoolId: "school-1" }],
  });

  await auditEmailSignInAttempt("user@example.test", true);

  expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({
    actorUserId: "user-1",
    schoolId: "school-1",
    action: "SIGN_IN_SUCCEEDED",
  }) });
});

it("audits only the email sign-in endpoint and preserves its response", async () => {
  const handler = vi.fn().mockResolvedValue(new Response("denied", { status: 401 }));
  const audit = vi.fn().mockResolvedValue(undefined);
  const wrapped = withEmailSignInAudit(handler, audit);
  const request = new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "member@example.test", password: "NeverLogThis123!" }),
  });

  const response = await wrapped(request);

  expect(response.status).toBe(401);
  expect(audit).toHaveBeenCalledWith("member@example.test", false);
  expect(handler).toHaveBeenCalledWith(request);
});
