import { compare } from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  createTeacher,
  resetTeacherPassword,
  updateModulePermission,
} from "../../app/(protected)/school/users/actions";
import { auditActionsForCurrentSession } from "../../lib/core/audit";
import { db } from "../../lib/core/db";
import { permissionFor } from "../../lib/core/permissions";

describe("Principal teacher actions", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let principalUserId: string;
  let activeSchoolId: string;
  let teacher: { id: string; userId: string };
  let otherSchoolTeacher: { id: string; userId: string };

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const activeSchool = await db.school.create({
      data: { name: "TK Aktif", slug: `tk-aktif-${suffix}` },
    });
    const otherSchool = await db.school.create({
      data: { name: "TK Lain", slug: `tk-lain-${suffix}` },
    });
    activeSchoolId = activeSchool.id;
    schoolIds.push(activeSchool.id, otherSchool.id);

    const principal = await db.user.create({
      data: {
        name: "Kepala Sekolah",
        email: `principal-${suffix}@example.test`,
        activeSchoolId,
        memberships: {
          create: { schoolId: activeSchoolId, role: "PRINCIPAL" },
        },
      },
    });
    principalUserId = principal.id;
    userIds.push(principal.id);

    const teacherUser = await db.user.create({
      data: {
        name: "Guru Aktif",
        email: `teacher-${suffix}@example.test`,
        activeSchoolId,
      },
    });
    userIds.push(teacherUser.id);
    teacher = await db.schoolMembership.create({
      data: {
        userId: teacherUser.id,
        schoolId: activeSchoolId,
        role: "TEACHER",
        permissions: { create: { module: "FINANCE", level: "NONE" } },
      },
      select: { id: true, userId: true },
    });

    const otherTeacherUser = await db.user.create({
      data: {
        name: "Guru Sekolah Lain",
        email: `other-teacher-${suffix}@example.test`,
        activeSchoolId: otherSchool.id,
      },
    });
    userIds.push(otherTeacherUser.id);
    otherSchoolTeacher = await db.schoolMembership.create({
      data: {
        userId: otherTeacherUser.id,
        schoolId: otherSchool.id,
        role: "TEACHER",
        permissions: { create: { module: "FINANCE", level: "NONE" } },
      },
      select: { id: true, userId: true },
    });

    requireSessionMock.mockResolvedValue({
      user: { id: principal.id, email: principal.email },
    });
  });

  afterEach(async () => {
    requireSessionMock.mockReset();
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: userIds } },
          { schoolId: { in: schoolIds } },
        ],
      },
    });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    schoolIds.length = 0;
    userIds.length = 0;
  });

  it("lets a Principal grant Teacher Finance management and audits the change", async () => {
    await updateModulePermission({
      membershipId: teacher.id,
      module: "FINANCE",
      level: "MANAGE",
    });

    await expect(
      permissionFor(
        { userId: teacher.userId, schoolId: activeSchoolId },
        teacher.id,
        "FINANCE",
      ),
    ).resolves.toBe("MANAGE");
    await expect(auditActionsForCurrentSession()).resolves.toContain(
      "MODULE_PERMISSION_CHANGED",
    );
  });

  it("creates a Teacher with a hashed credential and the Guru permission preset", async () => {
    const suffix = crypto.randomUUID();
    const email = `new-teacher-${suffix}@example.test`;
    const temporaryPassword = "SandiGuruBaru123!";

    const result = await createTeacher({
      name: "Guru Baru",
      email,
      temporaryPassword,
      schoolId: activeSchoolId,
    });

    const membership = await db.schoolMembership.findUniqueOrThrow({
      where: { id: result.membershipId },
      include: {
        permissions: true,
        user: { include: { accounts: true } },
      },
    });
    userIds.push(membership.userId);
    expect(membership).toMatchObject({
      schoolId: activeSchoolId,
      role: "TEACHER",
      user: {
        name: "Guru Baru",
        email,
        activeSchoolId,
      },
    });
    expect(
      membership.permissions.map(({ module, level }) => [module, level]).sort(),
    ).toEqual([
      ["DASHBOARD", "VIEW"],
      ["FINANCE", "NONE"],
      ["INVENTORY", "VIEW"],
      ["RPH", "MANAGE"],
      ["STUDENTS", "VIEW"],
      ["USERS", "NONE"],
    ]);
    expect(await compare(temporaryPassword, membership.user.passwordHash!)).toBe(true);
    expect(await compare(temporaryPassword, membership.user.accounts[0].password!)).toBe(true);
    await expect(auditActionsForCurrentSession()).resolves.toContain(
      "TEACHER_CREATED",
    );
  });

  it("rejects a Teacher creating users without writing", async () => {
    await db.schoolMembership.update({
      where: {
        userId_schoolId: { userId: principalUserId, schoolId: activeSchoolId },
      },
      data: { role: "TEACHER" },
    });
    const email = `denied-${crypto.randomUUID()}@example.test`;

    await expect(
      createTeacher({
        name: "Tidak Boleh Dibuat",
        email,
        temporaryPassword: "SandiGuruBaru123!",
        schoolId: activeSchoolId,
      }),
    ).rejects.toMatchObject({ name: "PrincipalRequiredError" });
    expect(await db.user.count({ where: { email } })).toBe(0);
    expect(await db.auditLog.count({ where: { actorUserId: principalUserId } })).toBe(0);
  });

  it("does not trust createTeacher schoolId browser input", async () => {
    const email = `cross-school-${crypto.randomUUID()}@example.test`;

    await expect(
      createTeacher({
        name: "Target Sekolah Lain",
        email,
        temporaryPassword: "SandiGuruBaru123!",
        schoolId: schoolIds[1],
      }),
    ).rejects.toMatchObject({ name: "ActiveSchoolMismatchError" });
    expect(await db.user.count({ where: { email } })).toBe(0);
    expect(await db.auditLog.count({ where: { actorUserId: principalUserId } })).toBe(0);
  });

  it("resets both Teacher credential hashes, revokes sessions, and audits", async () => {
    const newPassword = "SandiGuruPengganti123!";
    await db.session.create({
      data: {
        userId: teacher.userId,
        token: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await resetTeacherPassword({
      membershipId: teacher.id,
      newPassword,
    });

    const updated = await db.user.findUniqueOrThrow({
      where: { id: teacher.userId },
      include: { accounts: true, sessions: true },
    });
    expect(await compare(newPassword, updated.passwordHash!)).toBe(true);
    expect(await compare(newPassword, updated.accounts[0].password!)).toBe(true);
    expect(updated.passwordHash).not.toBe(newPassword);
    expect(updated.accounts[0].password).not.toBe(newPassword);
    expect(updated.sessions).toHaveLength(0);
    await expect(auditActionsForCurrentSession()).resolves.toContain(
      "TEACHER_PASSWORD_RESET",
    );
  });

  it("rejects a Teacher resetting Teacher passwords without writing", async () => {
    await db.schoolMembership.update({
      where: {
        userId_schoolId: { userId: principalUserId, schoolId: activeSchoolId },
      },
      data: { role: "TEACHER" },
    });

    await expect(
      resetTeacherPassword({
        membershipId: teacher.id,
        newPassword: "SandiGuruPengganti123!",
      }),
    ).rejects.toMatchObject({ name: "PrincipalRequiredError" });
    expect(await db.auditLog.count({ where: { actorUserId: principalUserId } })).toBe(0);
  });

  it("rejects a Teacher changing module permissions without writing", async () => {
    await db.schoolMembership.update({
      where: {
        userId_schoolId: { userId: principalUserId, schoolId: activeSchoolId },
      },
      data: { role: "TEACHER" },
    });

    await expect(
      updateModulePermission({
        membershipId: teacher.id,
        module: "FINANCE",
        level: "MANAGE",
      }),
    ).rejects.toMatchObject({ name: "PrincipalRequiredError" });
    await expect(
      permissionFor(
        { userId: teacher.userId, schoolId: activeSchoolId },
        teacher.id,
        "FINANCE",
      ),
    ).resolves.toBe("NONE");
    expect(await db.auditLog.count({ where: { actorUserId: principalUserId } })).toBe(0);
  });

  it("rejects changing a Teacher membership from another school", async () => {
    await expect(
      updateModulePermission({
        membershipId: otherSchoolTeacher.id,
        module: "FINANCE",
        level: "MANAGE",
      }),
    ).rejects.toMatchObject({ name: "TeacherMembershipRequiredError" });
    await expect(
      resetTeacherPassword({
        membershipId: otherSchoolTeacher.id,
        newPassword: "SandiGuruPengganti123!",
      }),
    ).rejects.toMatchObject({ name: "TeacherMembershipRequiredError" });
    await expect(
      permissionFor(
        {
          userId: otherSchoolTeacher.userId,
          schoolId: schoolIds[1],
        },
        otherSchoolTeacher.id,
        "FINANCE",
      ),
    ).resolves.toBe("NONE");
    expect(await db.auditLog.count({ where: { actorUserId: principalUserId } })).toBe(0);
  });
});
