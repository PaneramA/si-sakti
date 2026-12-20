import { beforeEach, expect, it, vi } from "vitest";

const { requireSuperuser, findMany } = vi.hoisted(() => ({
  requireSuperuser: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("../../lib/core/school-context", () => ({ requireSuperuser }));
vi.mock("../../lib/core/db", () => ({ db: { auditLog: { findMany } } }));

import { recentAuditForManagedSchools } from "../../lib/core/audit";

beforeEach(() => {
  requireSuperuser.mockReset();
  findMany.mockReset();
  requireSuperuser.mockResolvedValue({
    userId: "superuser-1",
    schoolId: "active-school",
    role: "SUPERUSER",
  });
  findMany.mockResolvedValue([]);
});

it("reads recent events only from schools managed by the session Superuser", async () => {
  await recentAuditForManagedSchools();

  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      school: {
        memberships: {
          some: { userId: "superuser-1", role: "SUPERUSER" },
        },
      },
    },
    take: 10,
  }));
});

it("denies a non-Superuser before reading any audit event", async () => {
  requireSuperuser.mockRejectedValue(Object.assign(new Error("denied"), {
    name: "SuperuserRequiredError",
  }));

  await expect(recentAuditForManagedSchools()).rejects.toMatchObject({
    name: "SuperuserRequiredError",
  });
  expect(findMany).not.toHaveBeenCalled();
});
