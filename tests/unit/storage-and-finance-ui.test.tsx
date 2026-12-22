import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../app/(protected)/finance/actions", () => ({
  createStudentBill: vi.fn(),
  generateClassBills: vi.fn(),
  recordPayment: vi.fn(),
  voidPayment: vi.fn(),
  voidStudentBill: vi.fn(),
  recordCashTransaction: vi.fn(),
  voidCashTransaction: vi.fn(),
}));

vi.mock("../../app/(protected)/inventory/actions", () => ({
  saveInventoryItem: vi.fn(),
  recordMaintenanceLog: vi.fn(),
}));

import { FinanceCashView } from "../../components/finance/finance-cash-view";
import { FinanceSppView } from "../../components/finance/finance-spp-view";
import { FinanceView } from "../../components/finance/finance-view";
import { ReceiptView } from "../../components/finance/receipt-view";
import { InventoryView } from "../../components/inventory/inventory-view";
import { RphAttachmentsPanel } from "../../components/rph/rph-attachments";
import { db } from "../../lib/core/db";
import { formatRupiah } from "../../lib/finance/finance";
import {
  formatBytesLabel,
  getSchoolStorageUsage,
  persistSchoolFile,
  readSchoolFileBuffer,
} from "../../lib/core/storage";

describe("Storage policy, Finance UI, and Inventory UI", () => {
  const tempDirs: string[] = [];
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  const originalRoot = process.env.FILE_STORAGE_ROOT;

  afterEach(async () => {
    process.env.FILE_STORAGE_ROOT = originalRoot;
    for (const dir of tempDirs) {
      await rm(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;

    if (schoolIds.length > 0) {
      await db.fileAsset.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await db.schoolMembership.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await db.school.deleteMany({ where: { id: { in: schoolIds } } });
      schoolIds.length = 0;
    }
    if (userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
      userIds.length = 0;
    }
  });

  it("enforces file type, max upload size, and 80% / 100% school storage quota", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sekolah-storage-"));
    tempDirs.push(dir);
    process.env.FILE_STORAGE_ROOT = dir;

    const suffix = crypto.randomUUID();
    const school = await db.school.create({
      data: {
        name: "TK Kuota",
        slug: `tk-kuota-${suffix}`,
        storageQuotaBytes: BigInt(1000),
        maxUploadBytes: 600,
      },
    });
    schoolIds.push(school.id);

    const user = await db.user.create({
      data: {
        email: `uploader-${suffix}@example.test`,
        name: "Uploader",
        activeSchoolId: school.id,
      },
    });
    userIds.push(user.id);
    const membership = await db.schoolMembership.create({
      data: { userId: user.id, schoolId: school.id, role: "TEACHER" },
    });

    await expect(
      persistSchoolFile({
        schoolId: school.id,
        uploaderMembershipId: membership.id,
        scope: "RPH_ATTACHMENT",
        originalName: "malware.exe",
        mimeType: "application/x-msdownload",
        buffer: Buffer.from("bad"),
      }),
    ).rejects.toMatchObject({ code: "FILE_TYPE_NOT_ALLOWED" });

    await expect(
      persistSchoolFile({
        schoolId: school.id,
        uploaderMembershipId: membership.id,
        scope: "RPH_ATTACHMENT",
        originalName: "besar.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.alloc(700),
      }),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });

    const saved = await persistSchoolFile({
      schoolId: school.id,
      uploaderMembershipId: membership.id,
      scope: "RPH_ATTACHMENT",
      originalName: "modul.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(500),
    });
    const savedRow = await db.fileAsset.findUniqueOrThrow({ where: { id: saved.id } });
    const bytes = await readSchoolFileBuffer(savedRow.storageKey);
    expect(bytes.byteLength).toBe(500);

    await persistSchoolFile({
      schoolId: school.id,
      uploaderMembershipId: membership.id,
      scope: "RPH_ATTACHMENT",
      originalName: "foto.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.alloc(350),
    });

    const usage = await getSchoolStorageUsage(school.id);
    expect(usage.percentUsed).toBe(85);
    expect(usage.nearQuotaWarning).toBe(true);

    await expect(
      persistSchoolFile({
        schoolId: school.id,
        uploaderMembershipId: membership.id,
        scope: "RPH_ATTACHMENT",
        originalName: "penuh.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.alloc(200),
      }),
    ).rejects.toMatchObject({ code: "SCHOOL_QUOTA_EXCEEDED" });
  });

  it("renders FinanceView, ReceiptView, InventoryView, and RphAttachmentsPanel cleanly", () => {
    expect(formatRupiah(250000)).toContain("250.000");
    expect(formatBytesLabel(2048)).toBe("2.0 KB");

    const financeSummary = {
      unpaidBillsCount: 1,
      outstandingAmount: 250000,
      sppCollectedAmount: 250000,
      cashInTotal: 0,
      cashOutTotal: 85000,
      cashBalance: 165000,
    };

    const financeHtml = renderToStaticMarkup(
      <FinanceView
        billsCount={1}
        canManageFinance={false}
        cashCount={1}
        summary={financeSummary}
      />,
    );
    expect(financeHtml).toContain("SPP dan Keuangan Sekolah");
    expect(financeHtml).toContain("/finance/spp");
    expect(financeHtml).toContain("/finance/cash");
    expect(financeHtml).not.toContain("Buat tagihan SPP");

    const sppHtml = renderToStaticMarkup(
      <FinanceSppView
        bills={[]}
        canManageFinance={false}
        classes={[]}
        defaultMonth={7}
        defaultYear={2026}
        filters={{}}
        students={[]}
        summary={financeSummary}
        today="2026-07-10"
      />,
    );
    expect(sppHtml).toContain("Tagihan &amp; Pembayaran SPP");
    expect(sppHtml).not.toContain("Buat tagihan SPP");

    const cashHtml = renderToStaticMarkup(
      <FinanceCashView
        canManageFinance={false}
        cashTransactions={[]}
        summary={financeSummary}
        today="2026-07-10"
      />,
    );
    expect(cashHtml).toContain("Buku Kas Sekolah");
    expect(cashHtml).not.toContain("Catat transaksi kas");

    const receiptHtml = renderToStaticMarkup(
      <ReceiptView
        receipt={{
          id: "rec-1",
          receiptNumber: "KW-2026-0001",
          issuedAt: "2026-07-08",
          schoolName: "TK Ceria",
          amount: 250000,
          paidAt: "2026-07-08",
          method: "CASH",
          note: "Tunai",
          status: "POSTED",
          voidReason: null,
          recordedByName: "Kepala Sekolah",
          studentName: "Alya Putri",
          studentNumber: "2026-001",
          guardianName: "Siti Rahma",
          billTitle: "SPP Juli 2026",
          billAmount: 250000,
        }}
      />,
    );
    expect(receiptHtml).toContain("KW-2026-0001");
    expect(receiptHtml).toContain("Cetak / Simpan PDF");

    const invHtml = renderToStaticMarkup(
      <InventoryView
        canManageInventory={false}
        categories={["Mebel"]}
        filters={{}}
        items={[]}
        summary={{
          totalItems: 2,
          totalQuantity: 6,
          goodCount: 1,
          maintenanceCount: 1,
          damagedCount: 0,
        }}
      />,
    );
    expect(invHtml).toContain("Inventaris dan Sarana-Prasarana");
    expect(invHtml).not.toContain("Tambah barang inventaris");

    const rphAttachHtml = renderToStaticMarkup(
      <RphAttachmentsPanel
        canEdit={true}
        initialAttachments={[]}
        initialUsage={{
          usedBytes: 850,
          quotaBytes: 1000,
          maxUploadBytes: 600,
          percentUsed: 85,
          nearQuotaWarning: true,
        }}
        planId="plan-1"
      />,
    );
    expect(rphAttachHtml).toContain("85%");
    expect(rphAttachHtml).toContain("Peringatan");

    const inlineAttachHtml = renderToStaticMarkup(
      <RphAttachmentsPanel
        canEdit={true}
        initialAttachments={[
          {
            id: "att-inline",
            fileId: "file-inline",
            originalName: "foto-inti.webp",
            mimeType: "image/webp",
            sizeBytes: 12000,
            inlineActivity: true,
          },
          {
            id: "att-regular",
            fileId: "file-regular",
            originalName: "panduan.pdf",
            mimeType: "application/pdf",
            sizeBytes: 24000,
            inlineActivity: false,
          },
        ]}
        initialUsage={{
          usedBytes: 36000,
          quotaBytes: 1_000_000,
          maxUploadBytes: 500_000,
          percentUsed: 4,
          nearQuotaWarning: false,
        }}
        planId="plan-1"
      />,
    );
    expect(inlineAttachHtml).toContain("Dipakai di Kegiatan inti");
    expect(inlineAttachHtml).toContain("Hapus lewat Kegiatan inti");
    expect(inlineAttachHtml).toContain(">Hapus</button>");
    const deleteButtons = inlineAttachHtml.match(/>Hapus<\/button>/g) ?? [];
    expect(deleteButtons).toHaveLength(1);
  });
});
