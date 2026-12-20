import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { db } from "../../lib/core/db";
import {
  type ActiveMembership,
  listSchoolMembers,
  permissionFor,
} from "../../lib/core/permissions";

describe("school data isolation", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolA: { id: string };
  let schoolB: { id: string };
  let membershipA: { id: string };
  let membershipB: { id: string };
  let activeMembershipA: ActiveMembership;

  beforeEach(async () => {
    schoolIds.length = 0;
    userIds.length = 0;

    const suffix = crypto.randomUUID();
    schoolA = await db.school.create({
      data: { name: "School A", slug: `school-a-${suffix}` },
    });
    schoolIds.push(schoolA.id);

    schoolB = await db.school.create({
      data: { name: "School B", slug: `school-b-${suffix}` },
    });
    schoolIds.push(schoolB.id);

    const userA = await db.user.create({
      data: {
        email: `school-a-${suffix}@example.test`,
        name: "School A User",
        passwordHash: "test-hash",
      },
    });
    userIds.push(userA.id);

    membershipA = await db.schoolMembership.create({
      data: {
        schoolId: schoolA.id,
        userId: userA.id,
        role: "TEACHER",
        permissions: {
          create: { module: "STUDENTS", level: "VIEW" },
        },
      },
    });
    membershipB = await db.schoolMembership.create({
      data: {
        schoolId: schoolB.id,
        userId: userA.id,
        role: "TEACHER",
        permissions: {
          create: { module: "STUDENTS", level: "MANAGE" },
        },
      },
    });
    activeMembershipA = {
      userId: userA.id,
      schoolId: schoolA.id,
      role: "TEACHER",
    };
  });

  afterEach(async () => {
    if (schoolIds.length > 0) {
      await db.auditLog.deleteMany({
        where: { schoolId: { in: schoolIds } },
      });
      await db.modulePermission.deleteMany({
        where: { membership: { schoolId: { in: schoolIds } } },
      });
      await db.schoolMembership.deleteMany({
        where: { schoolId: { in: schoolIds } },
      });
      await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    }

    if (userIds.length > 0) {
      await db.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
  });

  it("never returns another school's memberships", async () => {
    expect(await listSchoolMembers(schoolA.id)).toEqual([
      expect.objectContaining({ schoolId: schoolA.id }),
    ]);
    expect(await listSchoolMembers(schoolA.id)).not.toContainEqual(
      expect.objectContaining({ schoolId: schoolB.id }),
    );
  });

  it("returns the configured permission for the active membership", async () => {
    await expect(
      permissionFor(activeMembershipA, membershipA.id, "STUDENTS"),
    ).resolves.toBe("VIEW");
  });

  it("defaults a missing module permission to NONE", async () => {
    await expect(
      permissionFor(activeMembershipA, membershipA.id, "FINANCE"),
    ).resolves.toBe("NONE");
  });

  it("denies permission lookup for a membership from another school", async () => {
    await expect(
      permissionFor(activeMembershipA, membershipB.id, "STUDENTS"),
    ).rejects.toMatchObject({
      name: "SchoolAuthorizationError",
      code: "MEMBERSHIP_CONTEXT_MISMATCH",
    });
  });
});
