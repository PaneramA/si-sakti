import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";

import { db } from "../../lib/core/db";

test("Principal imports an Excel sheet with custom columns that render dynamically in Students table", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 6);
  const nis = `XLS-${suffix}`;
  const studentName = `Impor Murid ${suffix}`;
  const nickname = `Pgl${suffix}`;
  const customColumnName = `Alergi_${suffix}`;
  const customColumnValue = `Debu ${suffix}`;

  const school = await db.school.findUniqueOrThrow({ where: { slug: "tk-ceria" } });
  const originalColumns = school.studentCustomColumns;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Murid Baru");
  sheet.addRow(["NIS", "Nama Lengkap", "Nama Wali", "Kontak Darurat", "Nama Panggilan", customColumnName]);
  sheet.addRow([nis, studentName, "Ibu Impor", "081234567888", nickname, customColumnValue]);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("principal@tk-ceria.test");
    await page.getByLabel("Kata sandi", { exact: true }).fill("SandiAman123!");
    await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page
      .getByRole("navigation", { name: "Navigasi utama" })
      .getByRole("link", { name: "Data murid", exact: true })
      .click();
    await expect(page).toHaveURL(/\/students$/);

    await page.getByRole("button", { name: "Import Excel" }).click();
    const dialog = page.getByRole("dialog", { name: "Import data murid dari Excel" });
    await expect(dialog).toBeVisible();

    await dialog.locator('input[type="file"]').setInputFiles({
      name: `murid-${suffix}.xlsx`,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer,
    });

    await expect(dialog.getByText(/Terbaca 1 baris murid/i)).toBeVisible();
    await expect(dialog.getByText(customColumnValue)).toBeVisible();

    await dialog.getByRole("button", { name: /Mulai impor 1 murid/i }).click();

    await expect(page.getByRole("status")).toContainText("Impor Excel selesai");
    await expect(page.getByRole("heading", { name: studentName })).toBeVisible();
    await expect(page.getByText(customColumnValue)).toBeVisible();
    await expect(page.getByText(nickname)).toBeVisible();
  } finally {
    try {
      await db.studentClassEnrollment.deleteMany({
        where: { schoolId: school.id, student: { studentNumber: nis } },
      });
      await db.student.deleteMany({
        where: { schoolId: school.id, studentNumber: nis },
      });
      await db.school.update({
        where: { id: school.id },
        data: { studentCustomColumns: originalColumns ?? [] },
      });
    } catch {
      // ignore cleanup failures
    }
  }
});
