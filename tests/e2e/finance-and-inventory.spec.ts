import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { db } from "../../lib/core/db";

test("Principal uses Finance (with printable receipt) and Inventory; Teacher respects module permissions", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const billTitle = `SPP E2E ${suffix}`;
  const cashDesc = `Kas E2E ${suffix}`;
  const itemCode = `INV-E2E-${suffix}`;
  const itemName = `Barang E2E ${suffix}`;
  const school = await db.school.findUniqueOrThrow({ where: { slug: "tk-ceria" } });

  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("principal@tk-ceria.test");
    await page.getByLabel("Kata sandi", { exact: true }).fill("SandiAman123!");
    await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("link", { name: "Buka Keuangan" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Buka Inventaris" })).toBeVisible();
    await expect(
      page.evaluate(() => document.documentElement.scrollWidth),
    ).resolves.toBeLessThanOrEqual(390);

    await page.getByRole("link", { name: "Buka Keuangan" }).click();
    await expect(page).toHaveURL(/\/finance$/);
    await expect(page.getByRole("heading", { name: "SPP dan Keuangan Sekolah" })).toBeVisible();

    await page.getByRole("link", { name: "Buka Tagihan SPP" }).click();
    await expect(page).toHaveURL(/\/finance\/spp$/);

    await page.getByRole("button", { name: "Buat tagihan SPP" }).click();
    const billForm = page.getByRole("form", { name: "Buat tagihan murid" });
    await billForm.getByLabel("Judul tagihan").fill(billTitle);
    await billForm.getByLabel("Bulan").fill("11");
    await billForm.getByLabel("Tahun").fill("2026");
    await billForm.getByLabel("Nominal (Rp)").fill("275000");
    await billForm.getByRole("button", { name: "Buat tagihan" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");

    const billCard = page.getByRole("article").filter({ hasText: billTitle });
    await expect(billCard).toBeVisible();
    await billCard.getByRole("button", { name: "Catat pembayaran" }).click();
    const paymentDialog = page.getByRole("dialog");
    await paymentDialog.getByRole("button", { name: "Simpan pembayaran & buat kuitansi" }).click();
    await expect(billCard.getByRole("link", { name: /Kuitansi KW-/ })).toBeVisible();

    await billCard.getByRole("link", { name: /Kuitansi KW-/ }).click();
    await expect(page).toHaveURL(/\/finance\/receipts\/[^/]+$/);
    await expect(page.getByRole("heading", { name: "Kuitansi Pembayaran" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cetak / Simpan PDF" })).toBeEnabled();

    await page.getByRole("link", { name: "← Kembali ke Tagihan SPP" }).click();
    await expect(page).toHaveURL(/\/finance\/spp$/);

    await page.getByRole("link", { name: "Buku Kas →" }).click();
    await expect(page).toHaveURL(/\/finance\/cash$/);

    await page.getByRole("button", { name: "Catat transaksi kas" }).click();
    const cashForm = page.getByRole("form", { name: "Catat transaksi kas" });
    await cashForm.getByLabel("Kategori").fill("ATK");
    await cashForm.getByLabel("Nominal (Rp)").fill("45000");
    await cashForm.getByLabel("Keterangan").fill(cashDesc);
    await cashForm.getByRole("button", { name: "Simpan catatan kas" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");
    await expect(page.getByRole("heading", { name: cashDesc })).toBeVisible();

    await page.goto("/inventory");
    await expect(page.getByRole("heading", { name: "Inventaris dan Sarana-Prasarana" })).toBeVisible();
    await page.getByRole("button", { name: "Tambah barang" }).click();
    const invForm = page.getByRole("form", { name: "Tambah barang inventaris" });
    await invForm.getByLabel("Kode inventaris").fill(itemCode);
    await invForm.getByLabel("Nama barang").fill(itemName);
    await invForm.getByLabel("Kategori").fill("APE");
    await invForm.getByLabel("Lokasi").fill("Gudang");
    await invForm.getByLabel("Jumlah").fill("5");
    await invForm.getByRole("button", { name: "Simpan barang" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil");

    const invCard = page.getByRole("article").filter({ hasText: itemCode });
    await expect(invCard).toBeVisible();
    await invCard.getByRole("button", { name: "Catat perawatan" }).click();
    const maintenanceDialog = page.getByRole("dialog");
    await maintenanceDialog.getByLabel("Kondisi baru").selectOption("NEEDS_MAINTENANCE");
    await maintenanceDialog.getByLabel("Catatan perawatan").fill("Perlu cek berkala");
    await maintenanceDialog.getByRole("button", { name: "Catat perawatan" }).click();
    await expect(invCard.getByText("Riwayat kondisi & perawatan (1)")).toBeVisible();
    await expect(invCard.locator("span").filter({ hasText: /^Perlu perawatan$/ }).first()).toBeVisible();

    const teacherContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const teacherPage = await teacherContext.newPage();
      await teacherPage.goto("/login");
      await teacherPage.getByLabel("Email", { exact: true }).fill("teacher@tk-ceria.test");
      await teacherPage.getByLabel("Kata sandi", { exact: true }).fill("SandiGuru123!");
      await teacherPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(teacherPage).toHaveURL(/\/dashboard$/);

      await teacherPage.goto("/finance");
      await expect(teacherPage).toHaveURL(/\/dashboard$/);

      await teacherPage
        .getByRole("navigation", { name: "Navigasi utama" })
        .getByRole("link", { name: "Inventaris", exact: true })
        .click();
      await expect(teacherPage).toHaveURL(/\/inventory$/);
      await expect(teacherPage.getByRole("heading", { name: itemName })).toBeVisible();
      await expect(teacherPage.getByRole("button", { name: "Simpan barang" })).toHaveCount(0);
    } finally {
      await teacherContext.close();
    }
  } finally {
    try {
      const bills = await db.studentBill.findMany({
        where: { schoolId: school.id, title: billTitle },
        select: { id: true },
      });
      const billIds = bills.map(({ id }) => id);
      if (billIds.length > 0) {
        const payments = await db.payment.findMany({
          where: { schoolId: school.id, billId: { in: billIds } },
          select: { id: true },
        });
        await db.receiptRecord.deleteMany({
          where: { schoolId: school.id, paymentId: { in: payments.map(({ id }) => id) } },
        });
        await db.payment.deleteMany({ where: { id: { in: payments.map(({ id }) => id) } } });
        await db.studentBill.deleteMany({ where: { id: { in: billIds } } });
      }
      await db.cashTransaction.deleteMany({
        where: { schoolId: school.id, description: cashDesc },
      });
      await db.inventoryMaintenanceLog.deleteMany({
        where: { schoolId: school.id, item: { code: itemCode } },
      });
      await db.inventoryItem.deleteMany({
        where: { schoolId: school.id, code: itemCode },
      });
    } catch (error) {
      if (!String(error).includes("Can't reach database server")) {
        throw error;
      }
    }
  }
});
