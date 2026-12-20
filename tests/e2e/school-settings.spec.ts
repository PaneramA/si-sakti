import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { db } from "../../lib/core/db";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test("Principal renames school & uploads logo visible in sidebar/header; Teacher manages own account password safely", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const suffix = randomUUID().slice(0, 8);
  const school = await db.school.findUniqueOrThrow({ where: { slug: "tk-ceria" } });
  const originalSchoolName = school.name;
  const originalLogoId = school.logoFileId;
  const originalSubtitle = school.letterheadSubtitle;
  const originalAddress = school.address;
  const originalPhone = school.phone;
  const originalEmail = school.email;
  const originalNpsn = school.npsn;
  const originalPrincipalName = school.principalName;

  const teacherEmail = `akun-guru-${suffix}@example.test`;
  const tempPassword = `AwalAman-${suffix}!`;
  const changedPassword = `BaruAman-${suffix}!`;
  let uploadedFileId: string | null = null;
  let tempUserId: string | null = null;

  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/login");
    await page.getByLabel("Email").fill("principal@tk-ceria.test");
    await page.getByLabel("Kata sandi", { exact: true }).fill("SandiAman123!");
    await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page
      .getByRole("navigation", { name: "Navigasi utama" })
      .getByRole("link", { name: "Pengaturan", exact: true })
      .click();
    await expect(page).toHaveURL(/\/school\/settings$/);

    const profileForm = page.getByRole("form", {
      name: "Profil, logo, dan kop surat sekolah",
    });
    const newSchoolName = `TK Nusantara ${suffix}`;
    await profileForm.getByLabel("Nama sekolah").fill(newSchoolName);
    await profileForm.locator('input[type="file"]').setInputFiles({
      name: "logo-e2e.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await expect(profileForm.getByRole("button", { name: "Hapus logo" })).toBeVisible();
    await profileForm
      .getByRole("button", { name: "Simpan profil & logo sekolah" })
      .click();
    await expect(
      profileForm.getByText(/Profil, logo, dan kop surat sekolah berhasil disimpan/),
    ).toBeVisible();

    const updatedSchool = await db.school.findUniqueOrThrow({
      where: { id: school.id },
      select: { name: true, logoFileId: true },
    });
    expect(updatedSchool.name).toBe(newSchoolName);
    expect(updatedSchool.logoFileId).toBeTruthy();
    uploadedFileId = updatedSchool.logoFileId;

    await page.reload();
    await expect(
      page.getByRole("img", { name: `Logo ${newSchoolName}` }).first(),
    ).toBeVisible();
    await expect(page.locator("aside").getByText(newSchoolName)).toBeVisible();

    await page.getByRole("tab", { name: "Lainnya" }).click();
    await expect(page.getByRole("link", { name: /Pengaturan RPH/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Tahun ajaran & kelas/ })).toBeVisible();

    await page.getByRole("tab", { name: "Pengguna & Akun" }).click();
    await page.getByRole("button", { name: "Tambah guru", exact: true }).click();
    const createForm = page.getByRole("form", { name: "Tambah guru" });
    await createForm.getByLabel("Nama guru").fill("Guru Akun E2E");
    await createForm.getByLabel("Email guru").fill(teacherEmail);
    await createForm.getByLabel("Kata sandi sementara").fill(tempPassword);
    await createForm.getByRole("button", { name: "Simpan guru" }).click();
    await expect(page.getByRole("status").first()).toContainText("berhasil");

    const createdUser = await db.user.findUniqueOrThrow({
      where: { email: teacherEmail },
      select: { id: true },
    });
    tempUserId = createdUser.id;

    const teacherContext = await browser.newContext({
      viewport: { width: 360, height: 800 },
    });
    try {
      const teacherPage = await teacherContext.newPage();
      await teacherPage.goto("/login");
      await teacherPage.getByLabel("Email").fill(teacherEmail);
      await teacherPage.getByLabel("Kata sandi", { exact: true }).fill(tempPassword);
      await teacherPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(teacherPage).toHaveURL(/\/dashboard$/);

      const mobileNav = teacherPage.getByRole("navigation", {
        name: "Navigasi mobile",
      });
      await mobileNav.getByText("Menu", { exact: true }).click();
      await mobileNav.getByRole("link", { name: "Pengaturan", exact: true }).click();
      await expect(teacherPage).toHaveURL(/\/school\/settings$/);
      await expect(teacherPage.getByRole("main").getByText(newSchoolName)).toBeVisible();
      await expect(
        teacherPage.getByRole("banner").getByRole("img", { name: `Logo ${newSchoolName}` }),
      ).toBeVisible();
      await expect(
        teacherPage.getByRole("form", { name: "Profil, logo, dan kop surat sekolah" }),
      ).toHaveCount(0);
      await expect(
        teacherPage.evaluate(() => document.documentElement.scrollWidth),
      ).resolves.toBeLessThanOrEqual(360);

      const passwordForm = teacherPage.getByRole("form", {
        name: "Ubah kata sandi akun saya",
      });
      await passwordForm.getByLabel("Kata sandi saat ini").fill(tempPassword);
      await passwordForm.getByLabel("Kata sandi baru", { exact: true }).fill(changedPassword);
      await passwordForm.getByLabel("Konfirmasi kata sandi baru").fill(changedPassword);
      await passwordForm.getByRole("button", { name: "Ubah kata sandi" }).click();
      await expect(passwordForm.getByRole("status")).toContainText("berhasil diubah");

      await teacherPage.getByRole("button", { name: "Keluar" }).click();
      await expect(teacherPage).toHaveURL(/\/login$/);

      await teacherPage.getByLabel("Email").fill(teacherEmail);
      await teacherPage.getByLabel("Kata sandi", { exact: true }).fill(tempPassword);
      await teacherPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(teacherPage.getByRole("alert")).toBeVisible();

      await teacherPage.getByLabel("Kata sandi", { exact: true }).fill(changedPassword);
      await teacherPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(teacherPage).toHaveURL(/\/dashboard$/);
    } finally {
      await teacherContext.close();
    }
  } finally {
    await db.school
      .update({
        where: { id: school.id },
        data: {
          name: originalSchoolName,
          logoFileId: originalLogoId,
          letterheadSubtitle: originalSubtitle,
          address: originalAddress,
          phone: originalPhone,
          email: originalEmail,
          npsn: originalNpsn,
          principalName: originalPrincipalName,
        },
      })
      .catch(() => {});

    if (uploadedFileId) {
      await db.fileAsset.deleteMany({ where: { id: uploadedFileId } }).catch(() => {});
    }
    if (tempUserId) {
      await db.auditLog
        .deleteMany({
          where: { OR: [{ actorUserId: tempUserId }, { entityId: tempUserId }] },
        })
        .catch(() => {});
      await db.user.deleteMany({ where: { id: tempUserId } }).catch(() => {});
    }
    await db.auditLog
      .deleteMany({
        where: { schoolId: school.id, action: "SCHOOL_PROFILE_UPDATED" },
      })
      .catch(() => {});
  }
});
