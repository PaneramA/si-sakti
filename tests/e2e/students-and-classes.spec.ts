import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { db } from "../../lib/core/db";

test("Principal configures class/teacher and manages students visible to the assigned teacher", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const yearName = `TA-${suffix}`;
  const className = `Kelas-${suffix}`;
  const studentNumber = `NIS-${suffix}`;
  const studentName = `Murid ${suffix}`;

  const school = await db.school.findUniqueOrThrow({ where: { slug: "tk-ceria" } });

  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("principal@tk-ceria.test");
    await page.getByLabel("Kata sandi", { exact: true }).fill("SandiAman123!");
    await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page
      .getByRole("navigation", { name: "Navigasi mobile" })
      .getByRole("link", { name: "Data murid", exact: true })
      .click();
    await expect(page).toHaveURL(/\/students$/);
    await expect(page.getByRole("heading", { name: "Data murid dan kelas" })).toBeVisible();

    await page.getByRole("link", { name: "Kelola tahun ajaran & kelas" }).click();
    await expect(page).toHaveURL(/\/students\/classes$/);

    await page.getByRole("button", { name: "Tambah tahun ajaran" }).click();
    const yearForm = page.getByRole("form", { name: "Tahun ajaran baru" });
    await yearForm.getByLabel("Nama tahun ajaran").fill(yearName);
    await yearForm.getByRole("button", { name: "Simpan tahun ajaran" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");

    await page.getByRole("button", { name: "Tambah kelas" }).click();
    const classForm = page.getByRole("form", { name: "Kelas baru" });
    await classForm.getByLabel("Tahun ajaran").selectOption({ label: `${yearName} (Aktif)` });
    await classForm.getByLabel("Nama kelas").fill(className);
    await classForm.getByLabel("Rentang usia").fill("4–5 tahun");
    await classForm.getByRole("button", { name: "Simpan kelas" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");

    const assignForm = page.getByRole("form", { name: `Penugasan guru ${className}` });
    await assignForm.getByLabel("Guru TK Ceria").check();
    await assignForm.getByRole("button", { name: "Simpan guru kelas" }).click();
    await expect(assignForm.getByRole("status")).toContainText("berhasil");

    await page.getByRole("link", { name: "← Kembali ke Data murid" }).click();
    await expect(page).toHaveURL(/\/students$/);

    await page.getByRole("button", { name: "Tambah murid" }).click();
    const studentForm = page.getByRole("form", { name: "Tambah murid baru" });
    await studentForm.getByLabel("Nomor induk").fill(studentNumber);
    await studentForm.getByLabel("Nama lengkap murid").fill(studentName);
    await studentForm.getByLabel("Tanggal lahir").fill("2021-07-01");
    await studentForm.getByLabel("Nama wali").fill("Ibu Test");
    await studentForm.getByLabel("Kontak darurat wali").fill("08123450000");
    await studentForm.getByLabel("Kelas aktif").selectOption({ label: `${className} (${yearName})` });
    await studentForm.getByRole("button", { name: "Simpan murid" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");
    await expect(page.getByRole("heading", { name: studentName })).toBeVisible();
    await expect(
      page.evaluate(() => document.documentElement.scrollWidth),
    ).resolves.toBeLessThanOrEqual(390);

    const teacherContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const teacherPage = await teacherContext.newPage();
      await teacherPage.goto("/login");
      await teacherPage.getByLabel("Email", { exact: true }).fill("teacher@tk-ceria.test");
      await teacherPage.getByLabel("Kata sandi", { exact: true }).fill("SandiGuru123!");
      await teacherPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(teacherPage).toHaveURL(/\/dashboard$/);

      await teacherPage
        .getByRole("navigation", { name: "Navigasi utama" })
        .getByRole("link", { name: "Data murid", exact: true })
        .click();
      await expect(teacherPage).toHaveURL(/\/students$/);
      await expect(teacherPage.getByRole("heading", { name: studentName })).toBeVisible();
      await expect(teacherPage.getByRole("link", { name: "Kelola tahun ajaran & kelas" })).toHaveCount(0);
    } finally {
      await teacherContext.close();
    }
  } finally {
    try {
      await db.studentClassEnrollment.deleteMany({
        where: { schoolId: school.id, student: { studentNumber } },
      });
      await db.student.deleteMany({
        where: { schoolId: school.id, studentNumber },
      });
      await db.classTeacher.deleteMany({
        where: { schoolId: school.id, schoolClass: { name: className } },
      });
      await db.schoolClass.deleteMany({
        where: { schoolId: school.id, name: className },
      });
      await db.academicYear.deleteMany({
        where: { schoolId: school.id, name: yearName },
      });
      await db.academicYear.updateMany({
        where: { id: "seed-academic-year-tk-ceria-2026" },
        data: { isActive: true },
      });
    } catch (error) {
      if (!String(error).includes("Can't reach database server")) {
        throw error;
      }
    }
  }
});
