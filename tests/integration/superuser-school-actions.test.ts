import { compare } from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({ requireSessionMock: vi.fn() }));
vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  addPrincipal,
  createSchoolAndPrincipal,
  resetPrincipalPassword,
  selectSchool,
} from "../../app/(protected)/superuser/schools/actions";
import { auditActionsForCurrentSession } from "../../lib/core/audit";
import { db } from "../../lib/core/db";
import { requireActiveMembership } from "../../lib/core/school-context";

describe("Superuser school actions", () => {
  let actorId: string;
  let originalSchoolId: string;
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  const input = {
    schoolName: "TK Pelangi",
    principalName: "Ibu Dina",
    principalEmail: "dina@tk-pelangi.test",
    temporaryPassword: "SandiAman123!",
  };

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const school = await db.school.create({ data: { name: "Original", slug: `original-${suffix}` } });
    originalSchoolId = school.id;
    schoolIds.push(school.id);
    const actor = await db.user.create({ data: {
      name: "Superuser", email: `superuser-${suffix}@example.test`, activeSchoolId: school.id,
      memberships: { create: { schoolId: school.id, role: "SUPERUSER" } },
    } });
    actorId = actor.id;
    userIds.push(actor.id);
    requireSessionMock.mockResolvedValue({ user: { id: actor.id, email: actor.email } });
  });

  afterEach(async () => {
    // Include records created by the action, even when a later assertion fails.
    const created = await db.auditLog.findMany({ where: { actorUserId: { in: userIds } }, select: { schoolId: true } });
    schoolIds.push(...created.flatMap((row) => row.schoolId ? [row.schoolId] : []));
    const members = await db.schoolMembership.findMany({ where: { schoolId: { in: schoolIds } }, select: { userId: true } });
    userIds.push(...members.map((row) => row.userId));
    await db.auditLog.deleteMany({ where: { OR: [{ actorUserId: { in: userIds } }, { schoolId: { in: schoolIds } }] } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    userIds.length = 0;
    schoolIds.length = 0;
    requireSessionMock.mockReset();
  });

  it("creates a school and principal with an audit visible in the authoritative active school", async () => {
    await expect(createSchoolAndPrincipal({ schoolName: "TK Pelangi", principalName: "Ibu Dina", principalEmail: "dina@tk-pelangi.test", temporaryPassword: "SandiAman123!" })).resolves.toEqual(expect.objectContaining({ schoolId: expect.any(String) }));
    expect(await auditActionsForCurrentSession()).toContain("SCHOOL_CREATED");
    const principal = await db.user.findUniqueOrThrow({ where: { email: input.principalEmail }, include: { accounts: true, memberships: { include: { permissions: true } } } });
    expect(await compare(input.temporaryPassword, principal.passwordHash!)).toBe(true);
    expect(await compare(input.temporaryPassword, principal.accounts[0].password!)).toBe(true);
    expect(principal.memberships).toHaveLength(1);
    expect(principal.memberships[0].role).toBe("PRINCIPAL");
    expect(principal.memberships[0].permissions.map((p) => [p.module, p.level]).sort()).toEqual([
      ["DASHBOARD", "MANAGE"], ["FINANCE", "MANAGE"], ["INVENTORY", "MANAGE"], ["RPH", "MANAGE"], ["STUDENTS", "MANAGE"], ["USERS", "MANAGE"],
    ]);
    const context = await requireActiveMembership();
    expect(context.schoolId).toBe(principal.activeSchoolId);
    expect(context.role).toBe("SUPERUSER");
    const audits = await db.auditLog.findMany({ where: { actorUserId: actorId, schoolId: context.schoolId } });
    expect(audits.map((row) => row.action)).toEqual(expect.arrayContaining(["SCHOOL_CREATED", "PRINCIPAL_CREATED"]));
    expect(JSON.stringify(audits)).not.toContain(input.temporaryPassword);
    expect(JSON.stringify(audits)).not.toContain(principal.passwordHash);
  });

  it.each(["PRINCIPAL", "TEACHER"] as const)("rejects %s before writing even with a Superuser membership elsewhere", async (role) => {
    const elsewhere = await db.school.create({ data: { name: "Elsewhere", slug: crypto.randomUUID() } });
    schoolIds.push(elsewhere.id);
    await db.schoolMembership.create({ data: { userId: actorId, schoolId: elsewhere.id, role: "SUPERUSER" } });
    await db.schoolMembership.update({ where: { userId_schoolId: { userId: actorId, schoolId: originalSchoolId } }, data: { role } });
    const schoolCount = await db.school.count({ where: { name: input.schoolName } });
    const userCount = await db.user.count({ where: { email: input.principalEmail } });
    await expect(createSchoolAndPrincipal(input)).rejects.toMatchObject({ name: "SuperuserRequiredError" });
    await expect(addPrincipal(input)).rejects.toMatchObject({ name: "SuperuserRequiredError" });
    await expect(resetPrincipalPassword({ principalUserId: actorId, newPassword: "Replacement123!" })).rejects.toMatchObject({ name: "SuperuserRequiredError" });
    await expect(selectSchool(elsewhere.id)).rejects.toMatchObject({ name: "SuperuserRequiredError" });
    expect(await db.school.count({ where: { name: input.schoolName } })).toBe(schoolCount);
    expect(await db.user.count({ where: { email: input.principalEmail } })).toBe(userCount);
    expect(await db.auditLog.count({ where: { actorUserId: actorId } })).toBe(0);
  });

  it("rolls back the school and context when the principal email already exists", async () => {
    await db.user.update({ where: { id: actorId }, data: { email: input.principalEmail } });
    const count = await db.school.count({ where: { name: input.schoolName } });
    await expect(createSchoolAndPrincipal(input)).rejects.toThrow();
    expect(await db.school.count({ where: { name: input.schoolName } })).toBe(count);
    expect((await requireActiveMembership()).schoolId).toBe(originalSchoolId);
    expect(await db.auditLog.count({ where: { actorUserId: actorId } })).toBe(0);
  });

  it("adds a principal to the active school and resets both credential stores while revoking sessions", async () => {
    const { principalUserId } = await addPrincipal(input);
    await db.session.create({ data: { userId: principalUserId, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 60_000) } });
    await resetPrincipalPassword({ principalUserId, newPassword: "Replacement123!" });
    const principal = await db.user.findUniqueOrThrow({ where: { id: principalUserId }, include: { accounts: true, memberships: true, sessions: true } });
    expect(principal.activeSchoolId).toBe(originalSchoolId);
    expect(principal.memberships[0]).toMatchObject({ schoolId: originalSchoolId, role: "PRINCIPAL" });
    expect(await compare("Replacement123!", principal.passwordHash!)).toBe(true);
    expect(await compare("Replacement123!", principal.accounts[0].password!)).toBe(true);
    expect(await compare(input.temporaryPassword, principal.accounts[0].password!)).toBe(false);
    expect(principal.sessions).toHaveLength(0);
    expect(await auditActionsForCurrentSession()).toContain("PRINCIPAL_PASSWORD_RESET");
  });

  it("rejects another school's principal and non-principal reset targets", async () => {
    const { principalUserId, schoolId } = await createSchoolAndPrincipal(input);
    await selectSchool(originalSchoolId);
    await expect(resetPrincipalPassword({ principalUserId, newPassword: "Replacement123!" })).rejects.toThrow();
    await expect(resetPrincipalPassword({ principalUserId: actorId, newPassword: "Replacement123!" })).rejects.toThrow();
    expect(await auditActionsForCurrentSession()).not.toContain("SCHOOL_CREATED");
    expect(await db.auditLog.count({ where: { schoolId, action: "PRINCIPAL_PASSWORD_RESET" } })).toBe(0);
  });

  it("cannot select a school without the current user's Superuser membership", async () => {
    const other = await db.school.create({ data: { name: "Other", slug: crypto.randomUUID() } });
    schoolIds.push(other.id);
    await expect(selectSchool(other.id)).rejects.toThrow();
    expect((await requireActiveMembership()).schoolId).toBe(originalSchoolId);
  });

  it("rejects malformed inputs and overlong bcrypt passwords without writes", async () => {
    for (const invalid of [{ ...input, schoolName: " " }, { ...input, principalEmail: "invalid" }, { ...input, temporaryPassword: "short" }, { ...input, temporaryPassword: "é".repeat(40) }]) {
      await expect(createSchoolAndPrincipal(invalid)).rejects.toThrow();
    }
    expect(await db.school.count({ where: { name: input.schoolName } })).toBe(0);
    expect(await db.auditLog.count({ where: { actorUserId: actorId } })).toBe(0);
  });
});
