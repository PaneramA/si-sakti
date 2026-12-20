"use client";

import Link from "next/link";

import { formatRupiah } from "../../lib/core/format";
import { ArrowRightIcon, FinanceIcon } from "../ui/icons";

export function FinanceView({
  canManageFinance,
  summary,
  billsCount,
  cashCount,
}: {
  canManageFinance: boolean;
  summary: {
    unpaidBillsCount: number;
    outstandingAmount: number;
    sppCollectedAmount: number;
    cashInTotal: number;
    cashOutTotal: number;
    cashBalance: number;
  };
  billsCount?: number;
  cashCount?: number;
}) {
  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-5">
        <header className="space-y-1">
          <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/dashboard">
            ← Beranda
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            SPP dan Keuangan Sekolah
          </h1>
          <p className="text-xs text-stone-600 sm:text-sm">
            Rekapan keuangan sekolah aktif. Pilih menu SPP atau Buku Kas untuk melihat rincian dan mencatat transaksi.
          </p>
        </header>

        <section
          aria-label="Ringkasan keuangan"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <article className="rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              Tunggakan SPP ({summary.unpaidBillsCount} tagihan)
            </p>
            <p className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums">
              {formatRupiah(summary.outstandingAmount)}
            </p>
          </article>
          <article className="rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              SPP terkumpul
            </p>
            <p className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
              {formatRupiah(summary.sppCollectedAmount)}
            </p>
          </article>
          <article className="rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              Kas masuk / keluar lain
            </p>
            <p className="mt-1.5 text-sm font-bold text-slate-800 tabular-nums">
              + {formatRupiah(summary.cashInTotal)} / − {formatRupiah(summary.cashOutTotal)}
            </p>
          </article>
          <article className="rounded-xl border border-teal-800/20 bg-gradient-to-br from-[#0F5C58] to-[#17857E] p-4 text-white shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-100">
              Perkiraan saldo kas
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums">
              {formatRupiah(summary.cashBalance)}
            </p>
          </article>
        </section>

        <section aria-label="Menu keuangan" className="grid gap-4 md:grid-cols-2">
          <article className="flex flex-col justify-between rounded-2xl border border-stone-300/90 bg-white p-5 shadow-xs transition hover:border-teal-400/70">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-xl bg-teal-50 text-[#0F5C58] ring-1 ring-teal-200/70">
                    <FinanceIcon className="size-4" />
                  </span>
                  <h2 className="text-lg font-bold text-slate-900">Tagihan & Pembayaran SPP</h2>
                </div>
                {typeof billsCount === "number" && (
                  <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-semibold text-stone-700 tabular-nums">
                    {billsCount} tagihan
                  </span>
                )}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-stone-600">
                Kelola tagihan SPP per murid atau per kelas, catat pembayaran tunai/transfer, terbitkan kuitansi cetak, serta koreksi void.
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-stone-200 bg-[#FAF8F5]/80 p-3 text-xs">
                <div>
                  <dt className="font-semibold uppercase tracking-wide text-stone-500">Belum lunas</dt>
                  <dd className="mt-0.5 text-sm font-bold text-amber-700 tabular-nums">
                    {summary.unpaidBillsCount} ({formatRupiah(summary.outstandingAmount)})
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold uppercase tracking-wide text-stone-500">Terkumpul</dt>
                  <dd className="mt-0.5 text-sm font-bold text-emerald-700 tabular-nums">
                    {formatRupiah(summary.sppCollectedAmount)}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="mt-4 pt-1">
              <Link
                className="inline-flex min-h-10 w-full items-center justify-between rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:brightness-105"
                href="/finance/spp"
              >
                <span>Buka Tagihan SPP</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </div>
          </article>

          <article className="flex flex-col justify-between rounded-2xl border border-stone-300/90 bg-white p-5 shadow-xs transition hover:border-teal-400/70">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70">
                    <FinanceIcon className="size-4" />
                  </span>
                  <h2 className="text-lg font-bold text-slate-900">Buku Kas Sekolah</h2>
                </div>
                {typeof cashCount === "number" && (
                  <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-semibold text-stone-700 tabular-nums">
                    {cashCount} catatan
                  </span>
                )}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-stone-600">
                Catat pemasukan non-SPP dan pengeluaran operasional harian sekolah lengkap dengan unggahan bukti nota/struk.
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-stone-200 bg-[#FAF8F5]/80 p-3 text-xs">
                <div>
                  <dt className="font-semibold uppercase tracking-wide text-stone-500">Kas masuk lain</dt>
                  <dd className="mt-0.5 text-sm font-bold text-emerald-700 tabular-nums">
                    + {formatRupiah(summary.cashInTotal)}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold uppercase tracking-wide text-stone-500">Kas keluar</dt>
                  <dd className="mt-0.5 text-sm font-bold text-rose-700 tabular-nums">
                    − {formatRupiah(summary.cashOutTotal)}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="mt-4 pt-1">
              <Link
                className="inline-flex min-h-10 w-full items-center justify-between rounded-xl border border-stone-300 bg-[#FAF8F5] px-4 py-2 text-sm font-semibold text-[#0F5C58] transition hover:border-teal-400 hover:bg-teal-50"
                href="/finance/cash"
              >
                <span>Buka Buku Kas</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </div>
          </article>
        </section>

        {!canManageFinance && (
          <p className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs text-stone-500">
            Mode lihat saja: Anda dapat meninjau rekapan dan riwayat transaksi tanpa mengubah data.
          </p>
        )}
      </div>
    </div>
  );
}
