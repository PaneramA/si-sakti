import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { db } from "../../lib/db";

test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard TK Ceria" })).toBeVisible();
}

async function expectReadOnly(page: Page) {
  await expect(page.getByRole("region", { name: "Editor RPH" })).toHaveCount(0);
  await expect(page.getByRole("button", {
    name: /Simpan draf|Tandai siap digunakan|Tandai selesai|Simpan refleksi|Duplikasi RPH|Arsipkan RPH/,
  })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buat RPH", exact: true })).toHaveCount(0);
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 360, height: 800 }]) {
  test(`RPH settings and teacher lifecycle remain accessible at ${viewport.width}px`, async ({ page, browser }) => {
    test.setTimeout(120_000);
    const suffix = randomUUID();
    const session = `E2E-${suffix}`;
    const groupName = `Kelompok ${suffix}`;
    const objectiveTitle = `Bekerja sama ${suffix}`;
    const templateName = `Template ${suffix}`;
    const theme = `Kebun ${suffix}`;
    const school = await db.school.findUniqueOrThrow({ where: { slug: "tk-ceria" } });
    const teacherContext = await browser.newContext({ viewport });

    try {
      await page.setViewportSize(viewport);
      await signIn(page, "principal@tk-ceria.test", "SandiAman123!");
      const navigation = page.getByRole("navigation", {
        name: viewport.width < 768 ? "Navigasi mobile" : "Navigasi utama",
      });
      await expect(navigation.getByRole("link", { name: "RPH", exact: true })).toHaveAttribute("href", "/rph");
      await expect(navigation.getByRole("link", { name: /Data murid|Keuangan|Inventaris/ })).toHaveCount(0);
      if (viewport.width < 768) {
        await navigation.getByText("Menu", { exact: true }).click();
        await expect(navigation.getByRole("link", { name: "Pengguna" })).toBeVisible();
        await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
        await navigation.getByText("Menu", { exact: true }).click();
      }
      await navigation.getByRole("link", { name: "RPH", exact: true }).click();
      await expect(page).toHaveURL(/\/rph$/);
      await page.getByRole("link", { name: "Pengaturan RPH" }).click();
      await expect(page.getByRole("heading", { name: "Pengaturan RPH", exact: true })).toBeVisible();
      for (const name of ["Kelompok belajar", "Tujuan pembelajaran", "Template RPH"]) {
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      }

      const groupForm = page.getByRole("form", { name: "Kelompok belajar baru" });
      await groupForm.getByLabel("Nama kelompok").fill(groupName);
      await groupForm.getByLabel("Rentang usia").fill("5–6 tahun");
      await groupForm.getByRole("button", { name: "Simpan kelompok" }).click();
      await expect(groupForm.getByRole("status")).toContainText("berhasil");

      const objectiveForm = page.getByRole("form", { name: "Tujuan pembelajaran baru" });
      await objectiveForm.getByLabel("Elemen Fase Fondasi").selectOption("JATI_DIRI");
      await objectiveForm.getByLabel("Kode tujuan").fill(`OBJ-${suffix}`);
      await objectiveForm.getByLabel("Judul tujuan").fill(objectiveTitle);
      await objectiveForm.getByRole("button", { name: "Simpan tujuan" }).click();
      await expect(objectiveForm.getByRole("status")).toContainText("berhasil");

      const templateForm = page.getByRole("form", { name: "Template RPH baru" });
      await templateForm.getByLabel("Nama template").fill(templateName);
      await templateForm.getByLabel("Tema", { exact: true }).fill("Kebun sekolah");
      await templateForm.getByLabel("Kegiatan pembuka").fill("Bernyanyi bersama.");
      await templateForm.getByLabel("Kegiatan inti").fill("Menanam bibit bersama.");
      await templateForm.getByLabel("Fokus asesmen").fill("Kerja sama saat menanam.");
      await templateForm.getByRole("checkbox", { name: "Observasi", exact: true }).check();
      await templateForm.getByRole("checkbox", { name: "Hasil karya", exact: true }).check();
      await templateForm.getByRole("button", { name: "Simpan template" }).click();
      await expect(templateForm.getByRole("status")).toContainText("berhasil");

      const groupCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: groupName, exact: true }) });
      await groupCard.getByRole("button", { name: "Ubah kelompok", exact: true }).click();
      const groupEdit = page.getByRole("form", { name: "Ubah kelompok belajar" });
      await expect(groupEdit.getByLabel("Nama kelompok")).toHaveValue(groupName);
      await groupEdit.getByLabel("Rentang usia").fill("4–6 tahun");
      await groupEdit.getByRole("button", { name: "Simpan kelompok" }).click();
      await expect(groupCard.getByText("4–6 tahun", { exact: true })).toBeVisible();

      const objectiveCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: objectiveTitle, exact: true }) });
      await objectiveCard.getByRole("button", { name: "Ubah tujuan", exact: true }).click();
      const objectiveEdit = page.getByRole("form", { name: "Ubah tujuan pembelajaran" });
      await expect(objectiveEdit.getByLabel("Elemen Fase Fondasi")).toHaveValue("JATI_DIRI");
      await objectiveEdit.getByLabel("Tujuan aktif").uncheck();
      await objectiveEdit.getByRole("button", { name: "Simpan tujuan" }).click();
      await expect(objectiveCard.getByText("Nonaktif", { exact: true })).toBeVisible();
      await objectiveEdit.getByLabel("Tujuan aktif").check();
      await objectiveEdit.getByRole("button", { name: "Simpan tujuan" }).click();
      await expect(objectiveCard.getByText("Aktif", { exact: true })).toBeVisible();

      const templateCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: templateName, exact: true }) });
      await templateCard.getByRole("button", { name: "Ubah template", exact: true }).click();
      const templateEdit = page.getByRole("form", { name: "Ubah template RPH" });
      await expect(templateEdit.getByLabel("Kegiatan inti")).toHaveValue("Menanam bibit bersama.");
      await templateEdit.getByLabel("Kegiatan pembuka").fill("Bernyanyi lalu berdoa.");
      await templateEdit.getByRole("button", { name: "Simpan template" }).click();
      await expect(templateEdit.getByRole("status")).toContainText("berhasil");
      expect(await db.learningGroup.count({ where: { schoolId: school.id, name: groupName } })).toBe(1);
      expect(await db.learningObjective.count({ where: { schoolId: school.id, title: objectiveTitle } })).toBe(1);
      expect(await db.rphTemplate.count({ where: { schoolId: school.id, name: templateName } })).toBe(1);

      const teacherPage = await teacherContext.newPage();
      await signIn(teacherPage, "teacher@tk-ceria.test", "SandiGuru123!");
      await teacherPage.getByRole("navigation", {
        name: viewport.width < 768 ? "Navigasi mobile" : "Navigasi utama",
      }).getByRole("link", { name: "RPH", exact: true }).click();
      await expect(teacherPage).toHaveURL(/\/rph$/);
      await expect(teacherPage.getByRole("link", { name: "Pengaturan RPH" })).toHaveCount(0);
      await teacherPage.getByRole("link", { name: "Buat RPH", exact: true }).click();
      const editor = teacherPage.getByRole("region", { name: "Editor RPH" });
      await expect(editor.getByRole("heading", { name: "RPH baru" })).toBeVisible();
      for (const name of ["1. Identitas", "2. Tujuan", "3. Kegiatan", "4. Asesmen", "5. Tinjau"]) {
        await expect(editor.getByRole("group", { name, exact: true })).toBeVisible();
      }
      await editor.getByRole("combobox", { name: /^Kelompok/ }).selectOption({ label: groupName });
      await editor.getByLabel("Tanggal", { exact: true }).fill("2026-09-22");
      await editor.getByLabel("Sesi", { exact: true }).fill(session);
      await editor.getByRole("checkbox", { name: new RegExp(objectiveTitle) }).check();
      await editor.getByLabel("Template kegiatan").selectOption({ label: templateName });
      await expect(editor.getByLabel("Sesi", { exact: true })).toHaveValue(session);
      await expect(editor.getByRole("checkbox", { name: new RegExp(objectiveTitle) })).toBeChecked();
      await expect(editor.getByLabel("Kegiatan pembuka")).toHaveValue("Bernyanyi lalu berdoa.");
      await expect(editor.getByRole("checkbox", { name: "Observasi", exact: true })).toBeChecked();
      await expect(editor.getByRole("checkbox", { name: "Hasil karya", exact: true })).toBeChecked();
      await editor.getByRole("checkbox", { name: "Hasil karya", exact: true }).uncheck();
      await editor.getByLabel("Tema", { exact: true }).fill(theme);
      await editor.getByLabel("Kegiatan inti").fill("Anak bergiliran menanam dan menyiram bibit.");
      await editor.getByLabel("Fokus asesmen").fill("Mengamati anak berbagi alat dan menunggu giliran.");
      await editor.getByRole("checkbox", { name: "Observasi", exact: true }).check();
      await expect(teacherPage.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
      await editor.getByRole("button", { name: "Simpan draf", exact: true }).click();
      await expect(teacherPage).toHaveURL(/\/rph\/(?!new$)[^/]+$/);
      const detailUrl = teacherPage.url();
      const detail = teacherPage.getByRole("article");
      await expect(detail.getByText("Draf", { exact: true })).toBeVisible();
      await teacherPage.reload();
      await expect(editor.getByRole("checkbox", { name: "Hasil karya", exact: true })).not.toBeChecked();
      await expect(editor.getByRole("checkbox", { name: "Observasi", exact: true })).toBeChecked();

      await templateCard.getByRole("button", { name: "Arsipkan template", exact: true }).click();
      await expect(templateCard).toHaveCount(0);
      await teacherPage.reload();
      await expect(editor.getByLabel("Kegiatan pembuka")).toHaveValue("Bernyanyi lalu berdoa.");
      await expect(editor.getByLabel("Template kegiatan").getByRole("option", { name: templateName, exact: true })).toHaveCount(0);
      await expect(editor.getByLabel("Template kegiatan").getByRole("option", { name: "Template asal (diarsipkan)", exact: true })).toHaveJSProperty("disabled", true);
      await editor.getByRole("button", { name: "Tandai siap digunakan" }).click();
      await expect(detail.getByText("Siap digunakan", { exact: true })).toBeVisible();
      await editor.getByRole("button", { name: "Tandai selesai", exact: true }).click();
      await expect(detail.getByText("Selesai", { exact: true })).toBeVisible();
      await editor.getByLabel("Yang berjalan baik").fill("Anak berbagi alat dengan mandiri.");
      await editor.getByLabel("Respons anak").fill("Anak antusias mengamati bibit.");
      await editor.getByLabel("Tindak lanjut").fill("Amati pertumbuhan besok.");
      await editor.getByRole("button", { name: "Simpan refleksi" }).click();
      await expect(detail.getByText("Amati pertumbuhan besok.", { exact: true })).toBeVisible();
      await teacherPage.reload();
      await expect(detail.getByRole("heading", { name: "Rencana Pembelajaran", exact: true })).toBeVisible();
      for (const text of [groupName, session, theme, "Guru TK Ceria", objectiveTitle, "Anak bergiliran menanam dan menyiram bibit.", "Mengamati anak berbagi alat dan menunggu giliran.", "Anak berbagi alat dengan mandiri.", "Anak antusias mengamati bibit.", "Amati pertumbuhan besok."]) {
        await expect(detail.getByText(text, { exact: text !== objectiveTitle })).toBeVisible();
      }
      await expect(detail.getByRole("button", { name: "Cetak / Simpan PDF" })).toBeEnabled();
      await teacherPage.emulateMedia({ media: "print" });
      await expect(editor).toBeHidden();
      await expect(detail.getByRole("button", { name: "Cetak / Simpan PDF" })).toBeHidden();
      await expect(detail.getByRole("heading", { name: "Rencana Pembelajaran", exact: true })).toBeVisible();
      await teacherPage.emulateMedia({ media: "screen" });

      await page.goto("/rph");
      await expectReadOnly(page);
      const planCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: theme, exact: true }) });
      await planCard.getByRole("link", { name: "Lihat RPH" }).click();
      await expect(page).toHaveURL(detailUrl);
      await expect(page.getByRole("article").getByText("Amati pertumbuhan besok.", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Cetak / Simpan PDF" })).toBeEnabled();
      await expectReadOnly(page);
    } finally {
      const plans = await db.rphPlan.findMany({ where: { schoolId: school.id, session }, select: { id: true } });
      const groups = await db.learningGroup.findMany({ where: { schoolId: school.id, name: groupName }, select: { id: true } });
      const objectives = await db.learningObjective.findMany({ where: { schoolId: school.id, title: objectiveTitle }, select: { id: true } });
      const templates = await db.rphTemplate.findMany({ where: { schoolId: school.id, name: templateName }, select: { id: true } });
      await db.auditLog.deleteMany({ where: { schoolId: school.id, entityId: { in: [...plans, ...groups, ...objectives, ...templates].map(({ id }) => id) } } });
      await db.rphPlan.deleteMany({ where: { id: { in: plans.map(({ id }) => id) } } });
      await db.rphTemplate.deleteMany({ where: { id: { in: templates.map(({ id }) => id) } } });
      await db.learningObjective.deleteMany({ where: { id: { in: objectives.map(({ id }) => id) } } });
      await db.learningGroup.deleteMany({ where: { id: { in: groups.map(({ id }) => id) } } });
      await teacherContext.close();
    }
  });
}

for (const level of ["VIEW", "NONE"] as const) {
  test(`teacher with RPH ${level} receives the correct navigation and route access`, async ({ page }) => {
    const seededTeacher = await db.user.findUniqueOrThrow({ where: { email: "teacher@tk-ceria.test" }, include: { accounts: true } });
    const school = await db.school.findUniqueOrThrow({ where: { slug: "tk-ceria" } });
    const userId = randomUUID();
    const email = `rph-${userId}@example.test`;
    try {
      // Copy only the local fixture credential; never change a shared seeded user's permissions.
      await db.user.create({ data: {
        id: userId, email, name: "Guru uji izin RPH", emailVerified: true,
        activeSchoolId: school.id, passwordHash: seededTeacher.passwordHash,
        accounts: { create: { providerId: "credential", accountId: userId, password: seededTeacher.accounts.find(({ providerId }) => providerId === "credential")!.password } },
        memberships: { create: { schoolId: school.id, role: "TEACHER", permissions: { create: [
          { module: "DASHBOARD", level: "VIEW" }, { module: "RPH", level },
        ] } } },
      } });
      await signIn(page, email, "SandiGuru123!");
      const navigation = page.getByRole("navigation", { name: "Navigasi utama" });
      if (level === "VIEW") {
        await navigation.getByRole("link", { name: "RPH", exact: true }).click();
        await expect(page).toHaveURL(/\/rph$/);
        await expect(page.getByRole("heading", { name: "Rencana Pembelajaran" })).toBeVisible();
        await expectReadOnly(page);
        await expect(page.getByRole("link", { name: "Pengaturan RPH" })).toHaveCount(0);
        await page.goto("/rph/new");
        await expect(page).toHaveURL(/\/rph$/);
        await expectReadOnly(page);
      } else {
        await expect(page.getByRole("link", { name: "RPH", exact: true })).toHaveCount(0);
        await page.goto("/rph");
        await expect(page).toHaveURL(/\/dashboard$/);
        await expect(page.getByRole("heading", { name: "Dashboard TK Ceria" })).toBeVisible();
      }
    } finally {
      await db.auditLog.deleteMany({ where: { actorUserId: userId } });
      await db.user.deleteMany({ where: { id: userId } });
    }
  });
}
