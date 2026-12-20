import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { db } from "../../lib/core/db";

test("Superuser creates a school, adds a Principal, and resets that Principal's login", async ({ page, browser }) => {
  const suffix = randomUUID();
  const schoolName = `TK Pelangi ${suffix}`;
  const email = `dina-${suffix}@example.test`;
  const secondEmail = `principal-${suffix}@example.test`;
  const password = `Initial-${randomUUID()}!`;
  const replacement = `Reset-${randomUUID()}!`;
  const actor = await db.user.findUniqueOrThrow({ where: { email: "superuser@platform.test" }, select: { id: true, activeSchoolId: true } });
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill("superuser@platform.test");
    await page.getByLabel("Kata sandi", { exact: true }).fill("SandiSuperuser123!");
    await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard Superuser" })).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Kelola sekolah", exact: true }).click();
    await page.getByRole("button", { name: "Tambah sekolah" }).click();
    const schoolForm = page.getByRole("form", { name: "Tambah sekolah" });
    await schoolForm.getByLabel("Nama sekolah").fill(schoolName);
    await schoolForm.getByLabel("Nama kepala sekolah").fill("Ibu Dina");
    await schoolForm.getByLabel("Email kepala sekolah").fill(email);
    await schoolForm.getByLabel("Kata sandi sementara").fill(password);
    await schoolForm.getByRole("button", { name: "Simpan sekolah" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");
    await expect(page.getByRole("heading", { name: `Sekolah aktif: ${schoolName}` })).toBeVisible();
    await page.getByRole("button", { name: "Tambah kepala sekolah" }).click();
    const addForm = page.getByRole("form", { name: "Tambah kepala sekolah" });
    await addForm.getByLabel("Nama kepala sekolah").fill("Ibu Rani");
    await addForm.getByLabel("Email kepala sekolah").fill(secondEmail);
    await addForm.getByLabel("Kata sandi sementara").fill(password);
    await addForm.getByRole("button", { name: "Simpan kepala sekolah" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");
    await page.getByRole("article").filter({ has: page.getByText(email, { exact: true }) }).getByRole("button", { name: "Reset kata sandi kepala sekolah", exact: true }).click();
    const resetForm = page.getByRole("form", { name: `Reset kata sandi ${email}` });
    await resetForm.getByLabel("Kata sandi baru").fill(replacement);
    await resetForm.getByRole("button", { name: "Reset kata sandi", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");
    await page.reload();
    await expect(page.getByText(secondEmail, { exact: true })).toBeVisible();
    const context = await browser.newContext();
    try {
      const principalPage = await context.newPage();
      await principalPage.goto("/login");
      await principalPage.getByLabel("Email").fill(email);
      await principalPage.getByLabel("Kata sandi", { exact: true }).fill(password);
      await principalPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(principalPage.getByRole("alert")).toBeVisible();
      await principalPage.getByLabel("Kata sandi", { exact: true }).fill(replacement);
      await principalPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(principalPage.getByRole("heading", { name: `Dashboard ${schoolName}` })).toBeVisible();
      await principalPage.goto("/superuser/schools");
      await expect(principalPage).toHaveURL(/\/dashboard$/);
      await expect(principalPage.getByRole("form", { name: "Tambah sekolah" })).toHaveCount(0);
    } finally { await context.close(); }
  } finally {
    await db.user.update({ where: { id: actor.id }, data: { activeSchoolId: actor.activeSchoolId } });
    const schools = await db.school.findMany({ where: { name: schoolName }, select: { id: true } });
    const ids = schools.map((school) => school.id);
    await db.auditLog.deleteMany({ where: { schoolId: { in: ids } } });
    await db.user.deleteMany({ where: { email: { in: [email, secondEmail] } } });
    await db.school.deleteMany({ where: { id: { in: ids } } });
  }
});

test("anonymous visitor cannot access school controls", async ({ page }) => {
  await page.goto("/superuser/schools");
  await expect(page).toHaveURL(/\/login$/);
});
