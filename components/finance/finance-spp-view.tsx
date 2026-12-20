"use client";

import Link from "next/link";
import { useState } from "react";
import type { BillStatus } from "@prisma/client";

import type { FinanceBillItem } from "../../lib/finance/finance";
import { formatRupiah } from "../../lib/core/format";
import { PlusIcon } from "../ui/icons";
import { CollapsibleFilter, MobileActionBar } from "../ui/mobile-controls";
import { Modal, StatusBanner } from "../ui/modal";
import {
  CreateStudentBillForm,
  GenerateClassBillsForm,
  RecordPaymentForm,
  VoidTransactionForm,
} from "./finance-forms";

const billStatusLabels: Record<BillStatus, string> = {
  UNPAID: "Belum lunas",
  PARTIAL: "Sebagian",
  PAID: "Lunas",
  VOID: "Dibatalkan",
};

const billStatusPillClass: Record<BillStatus, string> = {
  UNPAID: "bg-amber-50 text-amber-800 ring-1 ring-amber-300/80",
  PARTIAL: "bg-teal-50 text-[#0F5C58] ring-1 ring-teal-300/80",
  PAID: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300/80",
  VOID: "bg-rose-50 text-rose-800 ring-1 ring-rose-300/80",
};

const fieldClass =
  "mt-1 min-h-9 w-full rounded-lg border border-stone-300 bg-[#FAF8F5]/70 px-3 py-1.5 text-sm text-slate-900 outline-none transition focus:border-[#0F5C58] focus:bg-white";

type SppModal =
  | { kind: "create-bill" }
  | { kind: "class-bills" }
  | { kind: "payment"; bill: FinanceBillItem }
  | { kind: "void"; targetKind: "payment" | "bill"; targetId: string; title: string; label: string }
  | null;

export function FinanceSppView({
  canManageFinance,
  summary,
  bills,
  students,
  classes,
  filters,
  today,
  defaultMonth,
  defaultYear,
}: {
  canManageFinance: boolean;
  summary: {
    unpaidBillsCount: number;
    outstandingAmount: number;
    sppCollectedAmount: number;
  };
  bills: FinanceBillItem[];
  students: Array<{ id: string; studentNumber: string; name: string }>;
  classes: Array<{
    id: string;
    name: string;
    academicYearName: string;
    activeStudentCount: number;
  }>;
  filters: {
    status?: BillStatus;
    periodYear?: number;
    periodMonth?: number;
    query?: string;
  };
  today: string;
  defaultMonth: number;
  defaultYear: number;
}) {
  const [modal, setModal] = useState<SppModal>(null);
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
              <Link className="text-stone-600 hover:text-[#0F5C58] hover:underline" href="/finance/cash">
                Buku Kas →
              </Link>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Tagihan & Pembayaran SPP
            </h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Kelola tagihan SPP murid, catat pembayaran, dan cetak kuitansi resmi.
            </p>
          </div>
          {canManageFinance && (
            <div className="hidden flex-wrap items-center gap-2 sm:flex">
              <button
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105 sm:text-sm"
                onClick={() => setModal({ kind: "create-bill" })}
                type="button"
              >
                <PlusIcon className="size-4" />
                <span>Buat tagihan SPP</span>
              </button>
              <button
                className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 sm:text-sm"
                onClick={() => setModal({ kind: "class-bills" })}
                type="button"
              >
                Tagihan satu kelas
              </button>
            </div>
          )}
        </header>

        <StatusBanner message={banner} onDismiss={() => setBanner("")} />

        <section
          aria-label="Ringkasan SPP"
          className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0"
        >
          <article className="min-w-[11rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3.5 shadow-xs sm:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              Tunggakan ({summary.unpaidBillsCount})
            </p>
            <p className="mt-1 text-lg font-extrabold text-amber-700 tabular-nums">
              {formatRupiah(summary.outstandingAmount)}
            </p>
          </article>
          <article className="min-w-[11rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3.5 shadow-xs sm:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              SPP terkumpul
            </p>
            <p className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
              {formatRupiah(summary.sppCollectedAmount)}
            </p>
          </article>
          <article className="min-w-[11rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3.5 shadow-xs sm:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              Tagihan ditampilkan
            </p>
            <p className="mt-1 text-lg font-extrabold text-[#0F5C58] tabular-nums">
              {bills.length}
            </p>
          </article>
        </section>

        <CollapsibleFilter
          activeCount={[filters.query, filters.status, filters.periodMonth, filters.periodYear].filter(Boolean).length}
          title="Filter tagihan SPP"
        >
          <form
            action="/finance/spp"
            aria-label="Filter tagihan SPP"
            className="grid items-end gap-2.5 rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-5"
            method="get"
          >
            <label className="text-xs font-semibold text-slate-700">
              Cari murid / judul
              <input
                className={fieldClass}
                defaultValue={filters.query ?? ""}
                name="query"
                placeholder="Nama, NIS, atau SPP"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Status
              <select className={fieldClass} defaultValue={filters.status ?? ""} name="status">
                <option value="">Semua status</option>
                {(Object.keys(billStatusLabels) as BillStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {billStatusLabels[status]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Bulan
              <input
                className={fieldClass}
                defaultValue={filters.periodMonth ?? ""}
                max={12}
                min={1}
                name="periodMonth"
                placeholder="1–12"
                type="number"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Tahun
              <input
                className={fieldClass}
                defaultValue={filters.periodYear ?? ""}
                max={2100}
                min={2000}
                name="periodYear"
                placeholder="2026"
                type="number"
              />
            </label>
            <div className="flex min-h-9 items-center gap-2.5">
              <button
                className="min-h-9 cursor-pointer rounded-lg bg-[#0F5C58] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0C4B48]"
                type="submit"
              >
                Terapkan
              </button>
              <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/finance/spp">
                Reset
              </Link>
            </div>
          </form>
        </CollapsibleFilter>

        <section aria-label="Tagihan SPP murid">
          {bills.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">
              Belum ada tagihan SPP sesuai filter.
            </p>
          ) : (
            <div className="space-y-2.5 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.1fr)_9.5rem_minmax(0,1.5fr)_7rem_9.5rem] lg:space-y-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-stone-300 lg:bg-white lg:shadow-xs">
              <div
                aria-hidden="true"
                className="hidden border-b border-stone-300 bg-stone-100/90 text-[11px] font-bold uppercase tracking-wider text-stone-700 lg:col-span-full lg:grid lg:grid-cols-subgrid lg:divide-x lg:divide-stone-300/80"
              >
                <span className="px-3.5 py-2.5">Murid & Kelas</span>
                <span className="px-3.5 py-2.5">Tagihan & Periode</span>
                <span className="px-3.5 py-2.5">Nominal / Sisa</span>
                <span className="px-3.5 py-2.5">Riwayat Pembayaran</span>
                <span className="px-3.5 py-2.5">Status</span>
                <span className="px-3.5 py-2.5">Aksi</span>
              </div>

              {bills.map((bill) => (
                <article
                  key={bill.id}
                  className="grid gap-3 rounded-xl border border-stone-300 bg-white p-3.5 shadow-xs transition even:lg:bg-[#FAF8F5]/80 hover:bg-teal-50/25 lg:col-span-full lg:grid-cols-subgrid lg:gap-0 lg:divide-x lg:divide-stone-200 lg:rounded-none lg:border-0 lg:border-b lg:border-stone-200 last:lg:border-b-0 lg:p-0 lg:shadow-none"
                >
                    <div className="min-w-0 lg:px-3.5 lg:py-3">
                      <p className="font-mono text-xs font-semibold text-[#0F5C58]">
                        {bill.studentNumber}
                      </p>
                      <h3 className="font-bold text-slate-900">{bill.studentName}</h3>
                      <p className="text-xs text-stone-500">{bill.className ?? "Tanpa kelas"}</p>
                    </div>

                    <div className="min-w-0 lg:px-3.5 lg:py-3">
                      <p className="text-sm font-semibold text-slate-900">{bill.title}</p>
                      <p className="text-xs text-stone-600">
                        Periode {String(bill.periodMonth).padStart(2, "0")}/{bill.periodYear}
                        {bill.dueDate ? ` · Tempo ${bill.dueDate}` : ""}
                      </p>
                      {bill.voidReason && (
                        <p className="mt-1 text-xs text-rose-700">Void: {bill.voidReason}</p>
                      )}
                    </div>

                    <div className="tabular-nums lg:px-3.5 lg:py-3">
                      <p className="text-sm font-extrabold text-slate-900">
                        {formatRupiah(bill.amount)}
                      </p>
                      <p className="text-xs text-stone-600">
                        Bayar: {formatRupiah(bill.paidAmount)}
                      </p>
                      <p className="text-xs font-semibold text-amber-700">
                        Sisa: {formatRupiah(bill.remainingAmount)}
                      </p>
                    </div>

                    <div className="min-w-0 lg:px-3.5 lg:py-3">
                      {bill.payments.length === 0 ? (
                        <span className="text-xs text-stone-400">Belum ada pembayaran</span>
                      ) : (
                        <ul className="space-y-1.5">
                          {bill.payments.map((payment) => (
                            <li
                              key={payment.id}
                              className="rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="tabular-nums">
                                  <strong className={payment.status === "VOID" ? "line-through text-stone-400" : "text-slate-900"}>
                                    {formatRupiah(payment.amount)}
                                  </strong>{" "}
                                  · {payment.method === "CASH" ? "Tunai" : "Transfer"} · {payment.paidAt}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {payment.receipt && (
                                    <Link
                                      className="rounded-md border border-teal-200 bg-white px-2 py-0.5 font-semibold text-[#0F5C58] hover:bg-teal-50"
                                      href={`/finance/receipts/${payment.receipt.id}`}
                                    >
                                      Kuitansi {payment.receipt.receiptNumber}
                                    </Link>
                                  )}
                                  {payment.status === "VOID" && (
                                    <span className="font-semibold text-rose-700">VOID</span>
                                  )}
                                  {canManageFinance && payment.status === "POSTED" && (
                                    <button
                                      className="cursor-pointer rounded-md border border-rose-200 bg-white px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50"
                                      onClick={() =>
                                        setModal({
                                          kind: "void",
                                          targetKind: "payment",
                                          targetId: payment.id,
                                          title: "Koreksi / Void pembayaran",
                                          label: `Void pembayaran ${payment.id}`,
                                        })
                                      }
                                      type="button"
                                    >
                                      Void
                                    </button>
                                  )}
                                </div>
                              </div>
                              {payment.voidReason && (
                                <p className="mt-0.5 text-rose-700">Void: {payment.voidReason}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="lg:px-3.5 lg:py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${billStatusPillClass[bill.status]}`}
                      >
                        {billStatusLabels[bill.status]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 lg:flex-col lg:items-stretch lg:px-3.5 lg:py-3">
                      {canManageFinance &&
                        (bill.status === "UNPAID" || bill.status === "PARTIAL") &&
                        bill.remainingAmount > 0 && (
                          <button
                            className="min-h-9 cursor-pointer rounded-lg bg-[#0F5C58] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0C4B48]"
                            onClick={() => setModal({ kind: "payment", bill })}
                            type="button"
                          >
                            Catat pembayaran
                          </button>
                        )}
                      {canManageFinance &&
                        bill.status !== "VOID" &&
                        !bill.payments.some((payment) => payment.status === "POSTED") && (
                          <button
                            className="min-h-9 cursor-pointer rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                            onClick={() =>
                              setModal({
                                kind: "void",
                                targetKind: "bill",
                                targetId: bill.id,
                                title: `Batalkan tagihan: ${bill.studentName}`,
                                label: `Void tagihan ${bill.id}`,
                              })
                            }
                            type="button"
                          >
                            Batalkan tagihan
                          </button>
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
                className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-3 py-2 text-xs font-semibold text-white shadow-sm"
                onClick={() => setModal({ kind: "create-bill" })}
                type="button"
              >
                <PlusIcon className="size-3.5 shrink-0" />
                <span>Buat tagihan SPP</span>
              </button>
              <button
                className="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F5C58]"
                onClick={() => setModal({ kind: "class-bills" })}
                type="button"
              >
                Tagihan satu kelas
              </button>
            </MobileActionBar>

            <Modal
              description="Terbitkan tagihan SPP untuk satu murid aktif."
              onClose={() => setModal(null)}
              open={modal?.kind === "create-bill"}
              size="lg"
              title="Buat tagihan SPP murid"
            >
              <CreateStudentBillForm
                defaultMonth={defaultMonth}
                defaultYear={defaultYear}
                onDone={handleSuccess}
                students={students}
              />
            </Modal>

            <Modal
              description="Terbitkan tagihan serentak bagi seluruh murid aktif dalam satu kelas."
              onClose={() => setModal(null)}
              open={modal?.kind === "class-bills"}
              size="lg"
              title="Terbitkan tagihan satu kelas"
            >
              <GenerateClassBillsForm
                classes={classes}
                defaultMonth={defaultMonth}
                defaultYear={defaultYear}
                onDone={handleSuccess}
              />
            </Modal>

            <Modal
              description={
                modal?.kind === "payment"
                  ? `${modal.bill.title} · Sisa tagihan ${formatRupiah(modal.bill.remainingAmount)}`
                  : undefined
              }
              onClose={() => setModal(null)}
              open={modal?.kind === "payment"}
              size="lg"
              title={modal?.kind === "payment" ? `Catat pembayaran: ${modal.bill.studentName}` : ""}
            >
              {modal?.kind === "payment" && (
                <RecordPaymentForm
                  billId={modal.bill.id}
                  onDone={handleSuccess}
                  remainingAmount={modal.bill.remainingAmount}
                  today={today}
                />
              )}
            </Modal>

            <Modal
              description="Transaksi yang dibatalkan tetap tercatat di riwayat audit tanpa dihapus."
              onClose={() => setModal(null)}
              open={modal?.kind === "void"}
              size="md"
              title={modal?.kind === "void" ? modal.title : ""}
            >
              {modal?.kind === "void" && (
                <VoidTransactionForm
                  kind={modal.targetKind}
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
