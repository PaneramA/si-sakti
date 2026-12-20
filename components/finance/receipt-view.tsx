"use client";

import Link from "next/link";

import { formatRupiah } from "../../lib/core/format";

export type ReceiptDetailView = {
  id: string;
  receiptNumber: string;
  issuedAt: string;
  schoolName: string;
  schoolLogoFileId?: string | null;
  amount: number;
  paidAt: string;
  method: "CASH" | "TRANSFER";
  note: string;
  status: "POSTED" | "VOID";
  voidReason: string | null;
  recordedByName: string;
  studentName: string;
  studentNumber: string;
  guardianName: string;
  billTitle: string;
  billAmount: number;
};

export function ReceiptView({ receipt }: { receipt: ReceiptDetailView }) {
  return (
    <div className="rph-page px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <nav className="flex flex-wrap items-center justify-between gap-3" data-print-hidden>
          <div className="flex flex-wrap items-center gap-3 text-sm font-semibold text-[#0F5C58]">
            <Link className="hover:underline" href="/finance/spp">
              ← Kembali ke Tagihan SPP
            </Link>
            <span aria-hidden="true" className="text-stone-300">/</span>
            <Link className="text-stone-600 hover:text-[#0F5C58] hover:underline" href="/finance">
              Ringkasan Keuangan
            </Link>
          </div>
          <button
            className="min-h-11 cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
            onClick={() => window.print()}
            type="button"
          >
            Cetak / Simpan PDF
          </button>
        </nav>

        <article className="rph-document space-y-6 rounded-3xl border border-stone-200/90 bg-white p-6 shadow-sm sm:p-8">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5">
            <div className="flex items-start gap-3">
              {receipt.schoolLogoFileId && (
                // Authenticated /api/files endpoint + print compatibility require native <img>.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt={`Logo ${receipt.schoolName}`}
                  className="h-12 w-12 shrink-0 rounded-lg border border-stone-200 bg-white object-contain p-1"
                  src={`/api/files/${encodeURIComponent(receipt.schoolLogoFileId)}`}
                />
              )}
              <div>
                <p className="text-sm font-bold uppercase tracking-wide text-[#0F5C58]">
                  {receipt.schoolName}
                </p>
                <h1 className="mt-1 text-2xl font-extrabold text-slate-900">Kuitansi Pembayaran</h1>
                <p className="mt-1 font-mono text-sm text-stone-600">No. {receipt.receiptNumber}</p>
              </div>
            </div>
            <div className="text-right text-sm">
              <p className="font-semibold text-slate-800">
                Status: {receipt.status === "VOID" ? "DIBATALKAN (VOID)" : "SAH"}
              </p>
              <p className="text-slate-600">Terbit: {receipt.issuedAt}</p>
            </div>
          </header>

          {receipt.voidReason && (
            <p className="rounded-[5px] border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              Kuitansi ini tidak berlaku karena transaksi dibatalkan: {receipt.voidReason}
            </p>
          )}

          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Nama murid</dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {receipt.studentName} ({receipt.studentNumber})
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Wali murid</dt>
              <dd className="mt-1 font-medium text-slate-900">{receipt.guardianName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Untuk pembayaran</dt>
              <dd className="mt-1 font-medium text-slate-900">{receipt.billTitle}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Tanggal & metode</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {receipt.paidAt} · {receipt.method === "CASH" ? "Tunai" : "Transfer"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Jumlah dibayar</dt>
              <dd className="mt-1 text-xl font-extrabold text-[#0F5C58] tabular-nums">
                {formatRupiah(receipt.amount)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Petugas penerima</dt>
              <dd className="mt-1 font-medium text-slate-900">{receipt.recordedByName}</dd>
            </div>
          </dl>

          {receipt.note && (
            <section className="border-t border-slate-100 pt-4 text-sm">
              <h2 className="font-semibold text-slate-800">Catatan</h2>
              <p className="mt-1 text-slate-600">{receipt.note}</p>
            </section>
          )}

          <footer className="border-t border-stone-200 pt-3 text-xs text-stone-500">
            SI-SAKTI – Sistem Informasi Sekolah Aktif, Kreatif, dan Terintegrasi
          </footer>
        </article>
      </div>
    </div>
  );
}
