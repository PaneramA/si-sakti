import crypto from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { compare, hash } from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: "",
  userEmail: "",
  sessionId: null as string | null,
  schoolIds: [] as string[],
  userIds: [] as string[],
  tempDirs: [] as string[],
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/core/auth", () => ({
  requireSession: vi.fn(async () => ({
    user: { id: state.userId, email: state.userEmail },
  })),
  getOptionalSessionId: vi.fn(async () => state.sessionId),
}));

import { db } from "../../lib/core/db";
import { getDashboardModel } from "../../lib/core/dashboard";
import {
  changeOwnPassword,
  getSchoolGeneralSettings,
  saveSchoolProfile,
  SchoolSettingsAuthorizationError,
  SchoolSettingsNotFoundError,
  updateOwnProfile,
} from "../../lib/core/school-settings";
import { persistSchoolFile } from "../../lib/core/storage";
import { getSchoolLetterhead } from "../../lib/rph/rph";

describe("School general settings domain service & security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.sessionId = null;
  });

  afterEach(async () => {
    if (state.userIds.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: state.userIds } } });
      await db.session.deleteMany({ where: { userId: { in: state.userIds } } });
    }
    if (state.schoolIds.length > 0) {
      await db.school.updateMany({
        where: { id: { in: state.schoolIds } },
        data: { logoFileId: null },
      });
      await db.school.deleteMany({ where: { id: { in: state.schoolIds } } });
      state.schoolIds.length = 0;
    }
    if (state.userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: state.userIds } } });
      state.userIds.length = 0;
    }
    while (state.tempDirs.length > 0) {
      await rm(state.tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it("lets principal update school name & logo across branding/kop, while rejecting teachers & foreign logos", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sekolah-settings-"));
    state.tempDirs.push(dir);
    process.env.FILE_STORAGE_ROOT = dir;

    const suffix = crypto.randomUUID();
    const schoolA = await db.school.create({
      data: { name: "TK Lama", slug: `tk-lama-${suffix}` },
    });
    const schoolB = await db.school.create({
      data: { name: "TK Asing", slug: `tk-asing-${suffix}` },
    });
    state.schoolIds.push(schoolA.id, schoolB.id);

    const principal = await db.user.create({
      data: { email: `p-${suffix}@test.local`, name: "Kepala Lama", activeSchoolId: schoolA.id },
    });
    const teacher = await db.user.create({
      data: { email: `t-${suffix}@test.local`, name: "Guru A", activeSchoolId: schoolA.id },
    });
    const principalB = await db.user.create({
      data: { email: `pb-${suffix}@test.local`, name: "Kepala B", activeSchoolId: schoolB.id },
    });
    state.userIds.push(principal.id, teacher.id, principalB.id);

    const mPrincipal = await db.schoolMembership.create({
      data: { userId: principal.id, schoolId: schoolA.id, role: "PRINCIPAL" },
    });
    await db.schoolMembership.create({
      data: { userId: teacher.id, schoolId: schoolA.id, role: "TEACHER" },
    });
    const mPrincipalB = await db.schoolMembership.create({
      data: { userId: principalB.id, schoolId: schoolB.id, role: "PRINCIPAL" },
    });

    const logoA = await persistSchoolFile({
      schoolId: schoolA.id,
      uploaderMembershipId: mPrincipal.id,
      scope: "SCHOOL_LOGO",
      originalName: "logo-baru.png",
      mimeType: "image/png",
      buffer: Buffer.from("fake-png-a"),
    });
    const logoB = await persistSchoolFile({
      schoolId: schoolB.id,
      uploaderMembershipId: mPrincipalB.id,
      scope: "SCHOOL_LOGO",
      originalName: "logo-b.png",
      mimeType: "image/png",
      buffer: Buffer.from("fake-png-b"),
    });

    state.userId = principal.id;
    state.userEmail = principal.email;

    await saveSchoolProfile({
      schoolName: "TK Permata Baru",
      letterheadSubtitle: "YAYASAN PERMATA",
      address: "Jl. Mawar No. 9",
      phone: "022-888999",
      email: "admin@permata.sch.id",
      npsn: "20288888",
      principalName: "Ibu Kepala, S.Pd.",
      logoFileId: logoA.id,
    });

    await expect(getSchoolLetterhead(schoolA.id)).resolves.toMatchObject({
      schoolName: "TK Permata Baru",
      letterheadSubtitle: "YAYASAN PERMATA",
      logoFile: { id: logoA.id, originalName: "logo-baru.png" },
    });
    await expect(
      getDashboardModel({ userId: principal.id, schoolId: schoolA.id, role: "PRINCIPAL" }),
    ).resolves.toMatchObject({
      kind: "school",
      schoolName: "TK Permata Baru",
      schoolLogoFileId: logoA.id,
    });

    const settingsForPrincipal = await getSchoolGeneralSettings();
    expect(settingsForPrincipal.role).toBe("PRINCIPAL");
    expect(settingsForPrincipal.schoolName).toBe("TK Permata Baru");
    expect(settingsForPrincipal.teachers).toHaveLength(1);
    expect(settingsForPrincipal.storageUsage).not.toBeNull();

    // Removing logo reverts sidebar/kop logo back to null
    await saveSchoolProfile({
      schoolName: "TK Permata Baru",
      letterheadSubtitle: "YAYASAN PERMATA",
      address: "Jl. Mawar No. 9",
      phone: "022-888999",
      email: "admin@permata.sch.id",
      npsn: "20288888",
      principalName: "Ibu Kepala, S.Pd.",
      logoFileId: null,
    });
    await expect(
      getDashboardModel({ userId: principal.id, schoolId: schoolA.id, role: "PRINCIPAL" }),
    ).resolves.toMatchObject({
      schoolLogoFileId: null,
    });

    await expect(
      saveSchoolProfile({
        schoolName: "Hack",
        letterheadSubtitle: "",
        address: "",
        phone: "",
        email: "",
        npsn: "",
        principalName: "",
        logoFileId: logoB.id,
      }),
    ).rejects.toBeInstanceOf(SchoolSettingsNotFoundError);

    state.userId = teacher.id;
    state.userEmail = teacher.email;
    await expect(
      saveSchoolProfile({
        schoolName: "Diubah Guru",
        letterheadSubtitle: "",
        address: "",
        phone: "",
        email: "",
        npsn: "",
        principalName: "",
        logoFileId: null,
      }),
    ).rejects.toBeInstanceOf(SchoolSettingsAuthorizationError);

    const settingsForTeacher = await getSchoolGeneralSettings();
    expect(settingsForTeacher.role).toBe("TEACHER");
    expect(settingsForTeacher.teachers).toEqual([]);
    expect(settingsForTeacher.storageUsage).toBeNull();
  });

  it("lets teachers and principals update own name & change password while preserving current session and revoking others", async () => {
    const suffix = crypto.randomUUID();
    const school = await db.school.create({
      data: { name: "TK Akun", slug: `tk-akun-${suffix}` },
    });
    state.schoolIds.push(school.id);

    const oldPassword = "SandiLamaAman123!";
    const oldHash = await hash(oldPassword, 10);
    const teacher = await db.user.create({
      data: {
        email: `guru-akun-${suffix}@test.local`,
        name: "Guru Semula",
        passwordHash: oldHash,
        activeSchoolId: school.id,
      },
    });
    state.userIds.push(teacher.id);

    await db.account.create({
      data: {
        userId: teacher.id,
        accountId: teacher.id,
        providerId: "credential",
        password: oldHash,
      },
    });
    await db.schoolMembership.create({
      data: { userId: teacher.id, schoolId: school.id, role: "TEACHER" },
    });

    const currentSession = await db.session.create({
      data: {
        userId: teacher.id,
        token: `tok-current-${suffix}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const otherSession = await db.session.create({
      data: {
        userId: teacher.id,
        token: `tok-other-${suffix}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    state.userId = teacher.id;
    state.userEmail = teacher.email;
    state.sessionId = currentSession.id;

    await updateOwnProfile({ name: "Ibu Guru Baru" });
    await expect(
      db.user.findUniqueOrThrow({ where: { id: teacher.id }, select: { name: true } }),
    ).resolves.toEqual({ name: "Ibu Guru Baru" });

    await expect(
      changeOwnPassword({
        currentPassword: "SalahPassword123!",
        newPassword: "SandiBaruAman123!",
        confirmPassword: "SandiBaruAman123!",
      }),
    ).rejects.toThrow(/Kata sandi saat ini tidak sesuai/);

    await expect(
      changeOwnPassword({
        currentPassword: oldPassword,
        newPassword: "SandiBaruAman123!",
        confirmPassword: "BedaKonfirmasi123!",
      }),
    ).rejects.toThrow();

    const newPassword = "SandiBaruAman123!";
    await changeOwnPassword({
      currentPassword: oldPassword,
      newPassword,
      confirmPassword: newPassword,
    });

    const updatedUser = await db.user.findUniqueOrThrow({
      where: { id: teacher.id },
      select: { passwordHash: true },
    });
    const updatedAccount = await db.account.findUniqueOrThrow({
      where: { providerId_accountId: { providerId: "credential", accountId: teacher.id } },
      select: { password: true },
    });
    expect(await compare(newPassword, updatedUser.passwordHash ?? "")).toBe(true);
    expect(updatedAccount.password).toBe(updatedUser.passwordHash);

    const remainingSessions = await db.session.findMany({
      where: { userId: teacher.id },
      select: { id: true },
    });
    expect(remainingSessions.map(({ id }) => id)).toEqual([currentSession.id]);
    expect(remainingSessions.some(({ id }) => id === otherSession.id)).toBe(false);

    const audit = await db.auditLog.findFirstOrThrow({
      where: { actorUserId: teacher.id, action: "OWN_PASSWORD_CHANGED" },
    });
    expect(JSON.stringify(audit)).not.toContain(oldPassword);
    expect(JSON.stringify(audit)).not.toContain(newPassword);
  });
});
