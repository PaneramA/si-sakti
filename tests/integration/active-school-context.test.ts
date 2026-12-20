import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({
  requireSession: requireSessionMock,
}));

import { auditActionsForCurrentSession } from "../../lib/core/audit";
import { db } from "../../lib/core/db";
import {
  requireActiveMembership,
  requireModulePermission,
} from "../../lib/core/school-context";

describe("active school context", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let userId: string;
  let activeSchoolId: string;

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const firstSchool = await db.school.create({
      data: { name: "First School", slug: `first-${suffix}` },
    });
    schoolIds.push(firstSchool.id);

    const activeSchool = await db.school.create({
      data: { name: "Active School", slug: `active-${suffix}` },
    });
    schoolIds.push(activeSchool.id);
    activeSchoolId = activeSchool.id;

    const user = await db.user.create({
      data: {
        email: `active-school-${suffix}@example.test`,
        emailVerified: true,
        name: "Multi School User",
        activeSchoolId,
      },
    });
    userIds.push(user.id);
    userId = user.id;

    await db.schoolMembership.create({
      data: {
        userId,
        schoolId: firstSchool.id,
        role: "TEACHER",
        permissions: {
          create: { module: "FINANCE", level: "NONE" },
        },
      },
    });

    await db.schoolMembership.create({
      data: {
        userId,
        schoolId: activeSchoolId,
        role: "PRINCIPAL",
        permissions: {
          create: { module: "FINANCE", level: "MANAGE" },
        },
      },
    });

    requireSessionMock.mockResolvedValue({
      user: { id: userId, email: user.email },
    });
  });

  afterEach(async () => {
    requireSessionMock.mockReset();
    await db.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
    await db.modulePermission.deleteMany({
      where: { membership: { schoolId: { in: schoolIds } } },
    });
    await db.schoolMembership.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    schoolIds.length = 0;
    userIds.length = 0;
  });

  it("resolves membership and permissions from the persisted active school", async () => {
    await expect(requireActiveMembership()).resolves.toMatchObject({
      userId,
      schoolId: activeSchoolId,
      role: "PRINCIPAL",
    });
    await expect(
      requireModulePermission("FINANCE", "MANAGE"),
    ).resolves.toMatchObject({ schoolId: activeSchoolId });
  });

  it("returns audit actions only for the persisted active school", async () => {
    const otherSchoolId = schoolIds.find((schoolId) => schoolId !== activeSchoolId);
    if (!otherSchoolId) {
      throw new Error("Expected a second school fixture.");
    }

    await db.auditLog.createMany({
      data: [
        {
          actorUserId: userId,
          schoolId: otherSchoolId,
          action: "OTHER_SCHOOL_ACTION",
          entityType: "School",
          entityId: otherSchoolId,
          metadata: {},
        },
        {
          actorUserId: userId,
          schoolId: activeSchoolId,
          action: "ACTIVE_SCHOOL_ACTION",
          entityType: "School",
          entityId: activeSchoolId,
          metadata: {},
        },
      ],
    });

    await expect(auditActionsForCurrentSession()).resolves.toEqual([
      "ACTIVE_SCHOOL_ACTION",
    ]);
  });

  it("does not fall back to another membership when no active school is selected", async () => {
    await db.user.update({ where: { id: userId }, data: { activeSchoolId: null } });

    await expect(requireActiveMembership()).rejects.toMatchObject({
      name: "MembershipRequiredError",
    });
    await expect(auditActionsForCurrentSession()).rejects.toMatchObject({
      name: "MembershipRequiredError",
    });
  });

  it("denies membership and audit access after active-school membership is removed", async () => {
    await db.schoolMembership.delete({
      where: { userId_schoolId: { userId, schoolId: activeSchoolId } },
    });

    await expect(requireActiveMembership()).rejects.toMatchObject({
      name: "MembershipRequiredError",
    });
    await expect(auditActionsForCurrentSession()).rejects.toMatchObject({
      name: "MembershipRequiredError",
    });
  });
});
