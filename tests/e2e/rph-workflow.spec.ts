import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { db } from "../../lib/core/db";
import { unlinkStorageFiles } from "../../lib/core/storage";

test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1, name: /^Dashboard / })).toBeVisible();
}

async function expectReadOnly(page: Page) {
  await expect(page.getByRole("region", { name: "Editor RPH" })).toHaveCount(0);
  await expect(page.getByRole("button", {
    name: /Simpan draf|Tandai siap digunakan|Tandai selesai|Simpan refleksi|Duplikasi RPH|Duplikat|Hapus RPH/,
  })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buat RPH", exact: true })).toHaveCount(0);
}

const tinyPngBuffer = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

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
      await expect(navigation.getByRole("link", { name: "Data murid", exact: true })).toHaveAttribute("href", "/students");
      if (viewport.width < 768) {
        await navigation.getByText("Menu", { exact: true }).click();
        await expect(navigation.getByRole("link", { name: "Keuangan", exact: true })).toBeVisible();
        await expect(navigation.getByRole("link", { name: "Inventaris", exact: true })).toBeVisible();
        await expect(navigation.getByRole("link", { name: "Pengaturan" })).toBeVisible();
        await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
        await navigation.getByText("Menu", { exact: true }).click();
      } else {
        await expect(navigation.getByRole("link", { name: "Keuangan", exact: true })).toHaveAttribute("href", "/finance");
        await expect(navigation.getByRole("link", { name: "Inventaris", exact: true })).toHaveAttribute("href", "/inventory");
      }
      await navigation.getByRole("link", { name: "RPH", exact: true }).click();
      await expect(page).toHaveURL(/\/rph$/);
      await page.getByRole("link", { name: "Pengaturan RPH" }).click();
      await expect(page.getByRole("heading", { name: "Pengaturan RPH", exact: true })).toBeVisible();
      for (const name of ["Kelompok belajar", "Tujuan pembelajaran", "Template RPH"]) {
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      }

      await page.getByRole("link", { name: "Atur di Pengaturan Sekolah" }).click();
      await expect(page).toHaveURL(/\/school\/settings\?tab=profil$/);
      const letterheadForm = page.getByRole("form", {
        name: "Profil, logo, dan kop surat sekolah",
      });
      await letterheadForm.getByLabel("Alamat lengkap sekolah").fill(`Jl. Ceria E2E ${suffix}`);
      await letterheadForm.getByLabel("Nomor telepon").fill("022-777888");
      await letterheadForm
        .getByLabel("Nama kepala sekolah (untuk tanda tangan PDF)")
        .fill(`Ibu Kepsek ${suffix}`);
      await letterheadForm.getByRole("button", { name: "Simpan profil & logo sekolah" }).click();
      await expect(page.getByRole("status")).toContainText("berhasil disimpan");
      await page.goto("/rph/settings");

      await page.getByRole("button", { name: "Kelompok belajar baru" }).click();
      const groupForm = page.getByRole("form", { name: "Kelompok belajar baru" });
      await groupForm.getByLabel("Nama kelompok").fill(groupName);
      await groupForm.getByLabel("Rentang usia").fill("5–6 tahun");
      await groupForm.getByRole("button", { name: "Simpan kelompok" }).click();
      await expect(page.getByRole("status")).toContainText("berhasil");

      await page.getByRole("button", { name: "Tujuan pembelajaran baru" }).click();
      const objectiveForm = page.getByRole("form", { name: "Tujuan pembelajaran baru" });
      await objectiveForm.getByLabel("Elemen Fase Fondasi").selectOption("JATI_DIRI");
      await objectiveForm.getByLabel("Kode tujuan").fill(`OBJ-${suffix}`);
      await objectiveForm.getByLabel("Judul tujuan").fill(objectiveTitle);
      await objectiveForm.getByRole("button", { name: "Simpan tujuan" }).click();
      await expect(page.getByRole("status")).toContainText("berhasil");

      await page.getByRole("button", { name: "Template RPH baru" }).click();
      const templateForm = page.getByRole("form", { name: "Template RPH baru" });
      await templateForm.getByLabel("Nama template").fill(templateName);
      await templateForm.getByLabel("Tema", { exact: true }).fill("Kebun sekolah");
      await templateForm.getByLabel("Jam Kegiatan pembuka 1").selectOption("07:30");
      await templateForm.getByLabel("Uraian Kegiatan pembuka 1").fill("Bernyanyi bersama.");
      await templateForm.getByLabel("Jam Kegiatan inti 1").selectOption("08:00");
      await templateForm.getByLabel("Uraian Kegiatan inti 1").fill("Menanam bibit bersama.");
      await templateForm.getByLabel("Fokus asesmen").fill("Kerja sama saat menanam.");
      await templateForm.getByRole("checkbox", { name: "Observasi", exact: true }).check();
      await templateForm.getByRole("checkbox", { name: "Hasil karya", exact: true }).check();
      await templateForm.getByRole("button", { name: "Simpan template" }).click();
      await expect(page.getByRole("status")).toContainText("berhasil");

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
      await objectiveCard.getByRole("button", { name: "Ubah tujuan", exact: true }).click();
      const objectiveEditReopened = page.getByRole("form", { name: "Ubah tujuan pembelajaran" });
      await objectiveEditReopened.getByLabel("Tujuan aktif").check();
      await objectiveEditReopened.getByRole("button", { name: "Simpan tujuan" }).click();
      await expect(objectiveCard.getByText("Aktif", { exact: true })).toBeVisible();

      const templateCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: templateName, exact: true }) });
      await templateCard.getByRole("button", { name: "Ubah template", exact: true }).click();
      const templateEdit = page.getByRole("form", { name: "Ubah template RPH" });
      await expect(templateEdit.getByLabel("Jam Kegiatan inti 1")).toHaveValue("08:00");
      await expect(templateEdit.getByLabel("Uraian Kegiatan inti 1")).toHaveValue("Menanam bibit bersama.");
      await templateEdit.getByLabel("Uraian Kegiatan pembuka 1").fill("Bernyanyi lalu berdoa.");
      await templateEdit.getByRole("button", { name: "Simpan template" }).click();
      await expect(page.getByRole("status")).toContainText("berhasil");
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
      await expect(editor.getByRole("group", { name: "1. Identitas", exact: true })).toBeVisible();
      if (viewport.width < 640) {
        await expect(teacherPage.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
        const nextBox = await editor.getByRole("button", { name: "Lanjut" }).boundingBox();
        expect(nextBox).not.toBeNull();
        expect(nextBox!.x + nextBox!.width).toBeLessThanOrEqual(viewport.width);
        expect(nextBox!.y + nextBox!.height).toBeLessThanOrEqual(viewport.height - 60);
      }
      await editor.getByRole("combobox", { name: /^Kelompok/ }).selectOption({ label: groupName });
      await editor.getByLabel("Tanggal", { exact: true }).fill("2026-09-22");
      await editor.getByLabel("Sesi", { exact: true }).fill(session);
      await editor.getByLabel("Template kegiatan").selectOption({ label: templateName });
      await expect(editor.getByLabel("Sesi", { exact: true })).toHaveValue(session);
      await editor.getByLabel("Tema", { exact: true }).fill(theme);

      await editor.getByRole("button", { name: "Lanjut" }).click();
      await expect(editor.getByRole("group", { name: "2. Tujuan", exact: true })).toBeVisible();
      const teacherObjectiveTitle = `Tujuan Guru E2E ${suffix}`;
      await editor.getByRole("button", { name: "Tambah tujuan", exact: true }).click();
      const objectiveDialog = teacherPage.getByRole("dialog", { name: "Tambah tujuan pembelajaran" });
      await expect(objectiveDialog).toBeVisible();
      await objectiveDialog.getByLabel("Judul / kalimat tujuan").fill(teacherObjectiveTitle);
      await objectiveDialog.getByRole("button", { name: "Simpan & pilih tujuan" }).click();
      await expect(objectiveDialog).toHaveCount(0);
      await expect(editor.getByRole("checkbox", { name: new RegExp(teacherObjectiveTitle) })).toBeChecked();
      await editor.getByRole("checkbox", { name: new RegExp(objectiveTitle) }).check();
      await expect(editor.getByRole("checkbox", { name: new RegExp(objectiveTitle) })).toBeChecked();

      await editor.getByRole("button", { name: "Lanjut" }).click();
      await expect(editor.getByRole("group", { name: "3. Kegiatan", exact: true })).toBeVisible();
      await expect(editor.getByLabel("Jam Kegiatan pembuka 1")).toHaveValue("07:30");
      await expect(editor.getByLabel("Uraian Kegiatan pembuka 1")).toHaveValue("Bernyanyi lalu berdoa.");
      if (viewport.width < 640) {
        await editor
          .getByRole("group", { name: "Subbagian kegiatan RPH" })
          .getByRole("button", { name: /Inti/ })
          .click();
      }
      await editor.getByLabel("Uraian Kegiatan inti 1").fill("Anak bergiliran menanam dan menyiram bibit.");
      await editor.getByLabel("Unggah foto Kegiatan inti 1").setInputFiles({
        name: "alat-kebun.png",
        mimeType: "image/png",
        buffer: tinyPngBuffer,
      });
      await expect(editor.getByRole("img", { name: "Foto Kegiatan inti 1" })).toBeVisible();
      await editor.getByRole("group", { name: "Kegiatan inti", exact: true }).getByRole("button", { name: "Tambah baris" }).click();
      await editor.getByLabel("Jam Kegiatan inti 2").selectOption("08:45");
      await editor.getByLabel("Uraian Kegiatan inti 2").fill("Membereskan peralatan berkebun.");
      if (viewport.width < 640) {
        await teacherPage.evaluate(() => window.scrollTo(0, 120));
        await expect(teacherPage.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
        const stickyBox = await editor.getByRole("button", { name: "Lanjut" }).boundingBox();
        expect(stickyBox).not.toBeNull();
        expect(stickyBox!.x + stickyBox!.width).toBeLessThanOrEqual(viewport.width);
        expect(stickyBox!.y).toBeGreaterThanOrEqual(0);
        expect(stickyBox!.y + stickyBox!.height).toBeLessThanOrEqual(viewport.height - 60);
      }

      await editor.getByRole("button", { name: "Lanjut" }).click();
      await expect(editor.getByRole("group", { name: "4. Asesmen", exact: true })).toBeVisible();
      await expect(editor.getByRole("checkbox", { name: "Observasi", exact: true })).toBeChecked();
      await expect(editor.getByRole("checkbox", { name: "Hasil karya", exact: true })).toBeChecked();
      await editor.getByRole("checkbox", { name: "Hasil karya", exact: true }).uncheck();
      await editor.getByLabel("Fokus asesmen").fill("Mengamati anak berbagi alat dan menunggu giliran.");
      await editor.getByRole("checkbox", { name: "Observasi", exact: true }).check();

      await editor.getByRole("button", { name: "Lanjut" }).click();
      await expect(editor.getByRole("group", { name: "5. Tinjau & simpan", exact: true })).toBeVisible();
      await expect(teacherPage.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
      await editor.getByRole("button", { name: "Simpan draf", exact: true }).click();
      await expect(teacherPage).toHaveURL(/\/rph\/(?!new$)[^/]+$/);
      await expect(teacherPage.getByText(/Lampiran & foto RPH/)).toBeVisible();
      const detailUrl = teacherPage.url();
      const detail = teacherPage.getByRole("article");
      if (viewport.width < 1280) {
        await expect(teacherPage.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Pratinjau", exact: true })
          .click();
        await expect(teacherPage.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(viewport.width);
      }
      await expect(detail.getByText("Draf", { exact: true })).toBeVisible();
      await teacherPage.reload();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await expect(editor.getByRole("checkbox", { name: "Hasil karya", exact: true })).not.toBeChecked();
      await expect(editor.getByRole("checkbox", { name: "Observasi", exact: true })).toBeChecked();

      await templateCard.getByRole("button", { name: "Arsipkan template", exact: true }).click();
      await expect(templateCard).toHaveCount(0);
      await teacherPage.reload();
      await expect(editor.getByLabel("Template kegiatan").getByRole("option", { name: templateName, exact: true })).toHaveCount(0);
      await expect(editor.getByLabel("Template kegiatan").getByRole("option", { name: "Template asal (diarsipkan)", exact: true })).toHaveJSProperty("disabled", true);
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await expect(editor.getByLabel("Uraian Kegiatan pembuka 1")).toHaveValue("Bernyanyi lalu berdoa.");
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Tandai siap digunakan" }).click();
      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Pratinjau", exact: true })
          .click();
      }
      await expect(detail.getByText("Siap digunakan", { exact: true })).toBeVisible();
      await expect(detail.getByText("07:30", { exact: true })).toBeVisible();
      await expect(detail.getByText("08:45", { exact: true })).toBeVisible();
      await expect(detail.getByText("Membereskan peralatan berkebun.", { exact: true })).toBeVisible();
      await expect(detail.getByRole("img", { name: /Dokumentasi 2\. Kegiatan inti 1/ })).toBeVisible();
      const uploadedWebp = await db.fileAsset.findFirst({
        where: { schoolId: school.id, originalName: "alat-kebun.webp", mimeType: "image/webp" },
        orderBy: { createdAt: "desc" },
        select: { id: true, mimeType: true },
      });
      expect(uploadedWebp).toMatchObject({ mimeType: "image/webp" });

      // Verify RPH Group Hub opens first, leads into group RPH list with creator & Duplikat, and READY opens preview first
      await teacherPage.goto("/rph");
      const teacherGroupCard = teacherPage
        .getByRole("article")
        .filter({ has: teacherPage.getByRole("heading", { name: groupName, exact: true }) });
      await expect(teacherGroupCard).toBeVisible();
      await teacherGroupCard.getByRole("link", { name: "Buka daftar RPH" }).click();
      await expect(teacherPage).toHaveURL(/\/rph\?learningGroupId=/);

      const readyCard = teacherPage.getByRole("article").filter({ has: teacherPage.getByRole("heading", { name: theme, exact: true }) });
      await expect(readyCard).toContainText("Guru TK Ceria");
      await expect(readyCard).toContainText("Anda");
      await expect(readyCard.getByRole("button", { name: "Duplikat", exact: true })).toBeVisible();
      await expect(readyCard.getByRole("link", { name: "Lihat", exact: true })).toBeVisible();
      await readyCard.getByRole("link", { name: "Lihat", exact: true }).click();
      await expect(teacherPage).toHaveURL(detailUrl);
      await expect(editor).toHaveCount(0);
      await detail.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(editor).toBeVisible();
      await editor.getByLabel("Subtema").fill("Bibit sehat siap tanam");
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Lanjut" }).click();
      await editor.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Pratinjau", exact: true })
          .click();
      }
      await expect(detail.getByText("Bibit sehat siap tanam", { exact: true })).toBeVisible();

      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Edit RPH", exact: true })
          .click();
      }
      await editor.getByRole("button", { name: "Tandai selesai", exact: true }).click();
      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Pratinjau", exact: true })
          .click();
      }
      await expect(detail.getByText("Selesai", { exact: true })).toBeVisible();
      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Edit RPH", exact: true })
          .click();
      }
      await editor.getByLabel("Yang berjalan baik").fill("Anak berbagi alat dengan mandiri.");
      await editor.getByLabel("Respons anak").fill("Anak antusias mengamati bibit.");
      await editor.getByLabel("Tindak lanjut").fill("Amati pertumbuhan besok.");
      await editor.getByRole("button", { name: "Simpan refleksi" }).click();
      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Pratinjau", exact: true })
          .click();
      }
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
      await expect(detail.getByText(`Jl. Ceria E2E ${suffix}`)).toBeVisible();
      await expect(detail.getByText(`Ibu Kepsek ${suffix}`)).toBeVisible();
      await teacherPage.emulateMedia({ media: "screen" });

      // Principal browses Group Hub -> enters group -> sees creator -> reassigns RPH to Kelompok B
      await page.goto("/rph");
      await expectReadOnly(page);
      const principalGroupCard = page
        .getByRole("article")
        .filter({ has: page.getByRole("heading", { name: groupName, exact: true }) });
      await expect(principalGroupCard).toBeVisible();
      await principalGroupCard.getByRole("link", { name: "Buka daftar RPH" }).click();

      const planCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: theme, exact: true }) });
      await expect(planCard).toContainText("Guru TK Ceria");
      await planCard.getByRole("button", { name: "Pindah kelompok", exact: true }).click();
      const reassignDialog = page.getByRole("dialog", { name: "Pindah kelompok belajar RPH" });
      await expect(reassignDialog).toBeVisible();
      await reassignDialog.getByLabel("Kelompok belajar tujuan").selectOption({ label: "Kelompok B" });
      await reassignDialog.getByRole("button", { name: "Simpan kelompok" }).click();
      await expect(reassignDialog).toHaveCount(0);
      await expect(planCard).toHaveCount(0);

      await page.getByRole("link", { name: "← Semua kelompok" }).click();
      const kelompokBCard = page
        .getByRole("article")
        .filter({ has: page.getByRole("heading", { name: "Kelompok B", exact: true }) });
      await kelompokBCard.getByRole("link", { name: "Buka daftar RPH" }).click();

      const movedPlanCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: theme, exact: true }) });
      await expect(movedPlanCard).toContainText("Guru TK Ceria");
      await movedPlanCard.getByRole("link", { name: "Lihat", exact: true }).click();
      await expect(page).toHaveURL(detailUrl);
      await expect(page.getByRole("article").getByText("Amati pertumbuhan besok.", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Cetak / Simpan PDF" })).toBeEnabled();
      await expectReadOnly(page);

      // Quick 1-click duplicate from teacher detail view opens a fresh DRAFT in editor
      await teacherPage.reload();
      await teacherPage.getByRole("article").getByRole("button", { name: "Duplikat", exact: true }).click();
      await expect(teacherPage).not.toHaveURL(detailUrl);
      await expect(teacherPage).toHaveURL(/\/rph\/(?!new$)[^/]+$/);
      await expect(teacherPage.getByRole("region", { name: "Editor RPH" })).toBeVisible();
      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Pratinjau", exact: true })
          .click();
      }
      await expect(teacherPage.getByRole("article").getByText("Draf", { exact: true })).toBeVisible();
      if (viewport.width < 1280) {
        await teacherPage
          .getByRole("group", { name: "Tampilan workspace RPH mobile" })
          .getByRole("button", { name: "Edit RPH", exact: true })
          .click();
      }
      await teacherPage.getByRole("button", { name: /Kegiatan/ }).click();
      if (viewport.width < 640) {
        await teacherPage
          .getByRole("group", { name: "Subbagian kegiatan RPH" })
          .getByRole("button", { name: /Inti/ })
          .click();
      }
      await expect(teacherPage.getByRole("img", { name: "Foto Kegiatan inti 1" })).toBeVisible();

      // Move duplicated plan to Trash -> restore from /rph/trash -> trash again & permanently delete
      await teacherPage.locator("details summary", { hasText: "Opsi lanjutan" }).click();
      await teacherPage.getByRole("button", { name: "Hapus RPH", exact: true }).click();
      await teacherPage.getByRole("button", { name: "Ya, hapus", exact: true }).click();
      await expect(teacherPage).toHaveURL(/\/rph$/);

      await teacherPage.getByRole("link", { name: /Tempat Sampah/ }).click();
      await expect(teacherPage).toHaveURL(/\/rph\/trash$/);
      const trashedCard = teacherPage.getByRole("article").filter({ has: teacherPage.getByRole("heading", { name: theme, exact: true }) }).first();
      await expect(trashedCard).toBeVisible();
      await expect(trashedCard).toContainText(/Sisa \d+ hari/);
      await trashedCard.getByRole("button", { name: "Pulihkan", exact: true }).click();
      await expect(trashedCard).toHaveCount(0);

      await teacherPage.goto("/rph?scope=mine");
      const restoredCard = teacherPage
        .getByRole("article")
        .filter({ has: teacherPage.getByRole("heading", { name: theme, exact: true }) })
        .filter({ hasText: "Draf" });
      await expect(restoredCard).toBeVisible();
      await restoredCard.getByRole("button", { name: "Hapus", exact: true }).click();
      await restoredCard.getByRole("button", { name: "Ya, hapus", exact: true }).click();
      await expect(restoredCard).toHaveCount(0);

      await teacherPage.goto("/rph/trash");
      const trashAgainCard = teacherPage.getByRole("article").filter({ has: teacherPage.getByRole("heading", { name: theme, exact: true }) }).first();
      await trashAgainCard.getByRole("button", { name: "Hapus permanen", exact: true }).click();
      await trashAgainCard.getByRole("button", { name: "Ya, hapus permanen", exact: true }).click();
      await expect(trashAgainCard).toHaveCount(0);

      // Original plan's shared WebP image must remain readable after deleting the duplicate copy
      const stillReadable = await teacherPage.request.get(`/api/files/${uploadedWebp!.id}`);
      expect(stillReadable.status()).toBe(200);
    } finally {
      const plans = await db.rphPlan.findMany({ where: { schoolId: school.id, session }, select: { id: true } });
      const groups = await db.learningGroup.findMany({ where: { schoolId: school.id, name: groupName }, select: { id: true } });
      const objectives = await db.learningObjective.findMany({ where: { schoolId: school.id, title: { in: [objectiveTitle, `Tujuan Guru E2E ${suffix}`] } }, select: { id: true } });
      const templates = await db.rphTemplate.findMany({ where: { schoolId: school.id, name: templateName }, select: { id: true } });
      const attachments = await db.rphAttachment.findMany({
        where: { schoolId: school.id, planId: { in: plans.map(({ id }) => id) } },
        select: { fileId: true, file: { select: { storageKey: true } } },
      });
      await db.auditLog.deleteMany({ where: { schoolId: school.id, entityId: { in: [...plans, ...groups, ...objectives, ...templates].map(({ id }) => id) } } });
      await db.rphPlan.deleteMany({ where: { id: { in: plans.map(({ id }) => id) } } });
      await db.fileAsset.deleteMany({ where: { schoolId: school.id, id: { in: attachments.map(({ fileId }) => fileId) } } });
      await unlinkStorageFiles(attachments.map(({ file }) => file.storageKey));
      await db.rphTemplate.deleteMany({ where: { id: { in: templates.map(({ id }) => id) } } });
      await db.learningObjective.deleteMany({ where: { id: { in: objectives.map(({ id }) => id) } } });
      await db.learningGroup.deleteMany({ where: { id: { in: groups.map(({ id }) => id) } } });
      await db.school.update({
        where: { id: school.id },
        data: {
          address: school.address,
          phone: school.phone,
          principalName: school.principalName,
          letterheadSubtitle: school.letterheadSubtitle,
          email: school.email,
          npsn: school.npsn,
          logoFileId: school.logoFileId,
        },
      });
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
        await expect(page.getByRole("heading", { level: 1, name: /^Dashboard / })).toBeVisible();
      }
    } finally {
      await db.auditLog.deleteMany({ where: { actorUserId: userId } });
      await db.user.deleteMany({ where: { id: userId } });
    }
  });
}

test("auto-draft protects offline local edits and syncs to PostgreSQL on reconnect", async ({ context, page }) => {
  const suffix = randomUUID();
  const autoTheme = `Offline AutoDraft ${suffix}`;
  let createdPlanId: string | undefined;

  try {
    await signIn(page, "teacher@tk-ceria.test", "SandiGuru123!");
    await page.goto("/rph/new");
    const editor = page.getByRole("region", { name: "Editor RPH" });
    await expect(editor.getByLabel("Tema", { exact: true })).toBeVisible();

    await context.setOffline(true);
    await editor.getByLabel("Tema", { exact: true }).fill(autoTheme);
    await expect(editor.getByText("Offline — tersimpan di perangkat", { exact: true })).toBeVisible();

    await context.setOffline(false);
    await expect(page).toHaveURL(/\/rph\/(?!new$)[^/]+$/);
    createdPlanId = page.url().split("/").pop();
    await expect(editor.getByText("Tersimpan otomatis", { exact: true })).toBeVisible();

    await page.reload();
    await expect(editor.getByLabel("Tema", { exact: true })).toHaveValue(autoTheme);
  } finally {
    if (createdPlanId) {
      await db.auditLog.deleteMany({ where: { entityId: createdPlanId } });
      await db.rphPlan.deleteMany({ where: { id: createdPlanId } });
    }
  }
});
