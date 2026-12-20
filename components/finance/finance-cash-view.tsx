"use client";

import Link from "next/link";
import { useState } from "react";

import type { FinanceCashItem } from "../../lib/finance/finance";
import { formatRupiah } from "../../lib/core/format";
import { PlusIcon } from "../ui/icons";
import { MobileActionBar } from "../ui/mobile-controls";
import { Modal, StatusBanner } from "../ui/modal";
import { CashTransactionForm, VoidTransactionForm } from "./finance-forms";

type CashModal =
  | { kind: "cash" }
  | { kind: "void"; targetId: string; label: string }
  | null;

export function FinanceCashView({
  canManageFinance,
  summary,
  cashTransactions,
  today,
}: {
  canManageFinance: boolean;
  summary: {
    cashInTotal: number;
    cashOutTotal: number;
    cashBalance: number;
  };
  cashTransactions: FinanceCashItem[];
  today: string;
}) {
  const [modal, setModal] = useState<CashModal>(null);
  const [banner, setBanner] = useState("");

  function handleSuccess(message: string) {
    setModal(null);
    setBanner(message);
  }

  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Link className="text-[#0F5C58] hover:underline" href="/finance">
                ← Ringkasan Keuangan
              </Link>
              <span aria-hidden="true" className="text-stone-300">/</span>
              <Link className="text-stone-600 hover:text-[#0F5C58] hover:underline" href="/finance/spp">
                Tagihan SPP →
              </Link>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Buku Kas Sekolah
            </h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Catat pemasukan non-SPP dan pengeluaran operasional lengkap dengan bukti transaksi.
            </p>
          </div>
          {canManageFinance && (
            <button
              className="hidden min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105 sm:inline-flex sm:text-sm"
              onClick={() => setModal({ kind: "cash" })}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Catat transaksi kas</span>
            </button>
          )}
        </header>

        <StatusBanner message={banner} onDismiss={() => setBanner("")} />

        <section
          aria-label="Ringkasan kas"
          className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0"
        >
          <article className="min-w-[11rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3.5 shadow-xs sm:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Kas masuk lain</p>
            <p className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
              + {formatRupiah(summary.cashInTotal)}
            </p>
          </article>
          <article className="min-w-[11rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3.5 shadow-xs sm:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Kas keluar</p>
            <p className="mt-1 text-lg font-extrabold text-rose-700 tabular-nums">
              − {formatRupiah(summary.cashOutTotal)}
            </p>
          </article>
          <article className="min-w-[11rem] shrink-0 snap-start rounded-xl border border-teal-800/20 bg-gradient-to-br from-[#0F5C58] to-[#17857E] p-3.5 text-white shadow-sm sm:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-100">Perkiraan saldo kas</p>
            <p className="mt-1 text-lg font-extrabold tabular-nums">
              {formatRupiah(summary.cashBalance)}
            </p>
          </article>
        </section>

        <section aria-label="Buku kas sekolah">
          {cashTransactions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">
              Belum ada catatan kas.
            </p>
          ) : (
            <div className="space-y-2.5 md:grid md:grid-cols-[8.5rem_minmax(0,1.6fr)_minmax(0,1.1fr)_9rem_5.5rem] md:space-y-0 md:overflow-hidden md:rounded-xl md:border md:border-stone-300 md:bg-white md:shadow-xs">
              <div
                aria-hidden="true"
                className="hidden border-b border-stone-300 bg-stone-100/90 text-[11px] font-bold uppercase tracking-wider text-stone-700 md:col-span-full md:grid md:grid-cols-subgrid md:divide-x md:divide-stone-300/80"
              >
                <span className="px-3.5 py-2.5">Tanggal & Jenis</span>
                <span className="px-3.5 py-2.5">Kategori & Keterangan</span>
                <span className="px-3.5 py-2.5">Petugas & Bukti</span>
                <span className="px-3.5 py-2.5 text-right">Nominal</span>
                <span className="px-3.5 py-2.5">Aksi</span>
              </div>

              {cashTransactions.map((tx) => (
                <article
                  key={tx.id}
                  className="grid gap-2.5 rounded-xl border border-stone-300 bg-white p-3.5 shadow-xs transition even:md:bg-[#FAF8F5]/80 hover:bg-teal-50/25 md:col-span-full md:grid-cols-subgrid md:gap-0 md:divide-x md:divide-stone-200 md:rounded-none md:border-0 md:border-b md:border-stone-200 last:md:border-b-0 md:p-0 md:shadow-none"
                >
                    <div className="md:px-3.5 md:py-3">
                      <p className="font-mono text-xs font-semibold text-slate-800">{tx.occurredAt}</p>
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          tx.direction === "IN"
                            ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                            : "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
                        }`}
                      >
                        {tx.direction === "IN" ? "Kas masuk" : "Kas keluar"}
                      </span>
                    </div>

                    <div className="min-w-0 md:px-3.5 md:py-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-[#0F5C58]">
                        {tx.category}
                      </p>
                      <h3 className="mt-0.5 text-sm font-bold text-slate-900">{tx.description}</h3>
                      {tx.voidReason && (
                        <p className="mt-0.5 text-xs text-rose-700">Alasan void: {tx.voidReason}</p>
                      )}
                    </div>

                    <div className="min-w-0 text-xs text-stone-600 md:px-3.5 md:py-3">
                      <p>Oleh {tx.recordedByName}</p>
                      {tx.attachment && (
                        <a
                          className="mt-1 inline-block font-semibold text-[#0F5C58] underline"
                          href={`/api/files/${tx.attachment.id}`}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Lihat bukti: {tx.attachment.originalName}
                        </a>
                      )}
                    </div>

                    <div className="md:flex md:items-center md:justify-end md:px-3.5 md:py-3 md:text-right">
                      <p
                        className={`text-sm font-extrabold tabular-nums ${
                          tx.status === "VOID"
                            ? "line-through text-stone-400"
                            : tx.direction === "IN"
                              ? "text-emerald-700"
                              : "text-rose-700"
                        }`}
                      >
                        {tx.direction === "IN" ? "+" : "−"} {formatRupiah(tx.amount)}
                      </p>
                    </div>

                    <div className="md:flex md:items-center md:px-3.5 md:py-3">
                      {tx.status === "VOID" ? (
                        <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                          VOID
                        </span>
                      ) : canManageFinance ? (
                        <button
                          className="min-h-8 cursor-pointer rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                          onClick={() =>
                            setModal({
                              kind: "void",
                              targetId: tx.id,
                              label: `Void kas ${tx.id}`,
                            })
                          }
                          type="button"
                        >
                          Void
                        </button>
                      ) : (
                        <span className="text-xs text-stone-400">Sah</span>
                      )}
                    </div>
                  </article>
                ))}
            </div>
          )}
        </section>

        {canManageFinance && (
          <>
            <MobileActionBar>
              <button
                className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-xs font-semibold text-white shadow-sm"
                onClick={() => setModal({ kind: "cash" })}
                type="button"
              >
                <PlusIcon className="size-4" />
                <span>Catat transaksi kas</span>
              </button>
            </MobileActionBar>

            <Modal
              description="Catat pemasukan non-SPP atau pengeluaran operasional sekolah beserta bukti."
              onClose={() => setModal(null)}
              open={modal?.kind === "cash"}
              size="lg"
              title="Catat transaksi kas"
            >
              <CashTransactionForm onDone={handleSuccess} today={today} />
            </Modal>

            <Modal
              description="Transaksi yang dibatalkan tetap tercatat di riwayat audit tanpa dihapus."
              onClose={() => setModal(null)}
              open={modal?.kind === "void"}
              size="md"
              title="Koreksi / Void transaksi kas"
            >
              {modal?.kind === "void" && (
                <VoidTransactionForm
                  kind="cash"
                  label={modal.label}
                  onDone={handleSuccess}
                  targetId={modal.targetId}
                />
              )}
            </Modal>
          </>
        )}
      </div>
    </div>
  );
}
