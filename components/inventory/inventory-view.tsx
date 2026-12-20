"use client";

import Link from "next/link";
import { useState } from "react";
import type { InventoryCondition } from "@prisma/client";

import type { InventoryItemDTO } from "../../lib/inventory/inventory";
import { PlusIcon } from "../ui/icons";
import { CollapsibleFilter, MobileActionBar } from "../ui/mobile-controls";
import { Modal, StatusBanner } from "../ui/modal";
import {
  conditionLabels,
  InventoryItemForm,
  MaintenanceLogForm,
} from "./inventory-forms";

const fieldClass =
  "mt-1 min-h-9 w-full rounded-lg border border-stone-300 bg-[#FAF8F5]/70 px-3 py-1.5 text-sm text-slate-900 outline-none transition focus:border-[#0F5C58] focus:bg-white";

type InventoryModal =
  | { kind: "create" }
  | { kind: "edit"; item: InventoryItemDTO }
  | { kind: "maintenance"; item: InventoryItemDTO }
  | null;

export function InventoryView({
  canManageInventory,
  summary,
  categories,
  items,
  filters,
}: {
  canManageInventory: boolean;
  summary: {
    totalItems: number;
    totalQuantity: number;
    goodCount: number;
    maintenanceCount: number;
    damagedCount: number;
  };
  categories: string[];
  items: InventoryItemDTO[];
  filters: {
    condition?: InventoryCondition;
    category?: string;
    query?: string;
  };
}) {
  const [modal, setModal] = useState<InventoryModal>(null);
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
            <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/dashboard">
              ← Beranda
            </Link>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Inventaris dan Sarana-Prasarana
            </h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Pantau barang sekolah, kondisi terkini, lokasi, serta riwayat perawatan.
            </p>
          </div>
          {canManageInventory && (
            <button
              className="hidden min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105 sm:inline-flex sm:text-sm"
              onClick={() => setModal({ kind: "create" })}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Tambah barang</span>
            </button>
          )}
        </header>

        <StatusBanner message={banner} onDismiss={() => setBanner("")} />

        <section
          aria-label="Ringkasan inventaris"
          className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 md:grid md:grid-cols-4 md:overflow-visible md:pb-0"
        >
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Jenis / unit</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#0F5C58] tabular-nums">
              {summary.totalItems} / {summary.totalQuantity}
            </p>
          </div>
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Kondisi baik</p>
            <p className="mt-0.5 text-lg font-extrabold text-emerald-700 tabular-nums">{summary.goodCount}</p>
          </div>
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Perlu perawatan</p>
            <p className="mt-0.5 text-lg font-extrabold text-amber-700 tabular-nums">{summary.maintenanceCount}</p>
          </div>
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Rusak</p>
            <p className="mt-0.5 text-lg font-extrabold text-rose-700 tabular-nums">{summary.damagedCount}</p>
          </div>
        </section>

        <CollapsibleFilter
          activeCount={[filters.query, filters.category, filters.condition].filter(Boolean).length}
          title="Filter & cari barang"
        >
          <form
            action="/inventory"
            aria-label="Filter inventaris"
            className="grid items-end gap-2.5 rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-4"
            method="get"
          >
          <label className="text-sm font-medium text-slate-800">
            Cari kode / nama / lokasi
            <input
              className={fieldClass}
              defaultValue={filters.query ?? ""}
              name="query"
              placeholder="INV-001, meja, atau ruang"
            />
          </label>
          <label className="text-sm font-medium text-slate-800">
            Kategori
            <select className={fieldClass} defaultValue={filters.category ?? ""} name="category">
              <option value="">Semua kategori</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-800">
            Kondisi
            <select className={fieldClass} defaultValue={filters.condition ?? ""} name="condition">
              <option value="">Semua kondisi</option>
              {(Object.keys(conditionLabels) as InventoryCondition[]).map((condition) => (
                <option key={condition} value={condition}>
                  {conditionLabels[condition]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex min-h-11 items-center gap-3">
            <button
              className="min-h-11 cursor-pointer rounded-xl bg-[#0F5C58] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#0C4B48]"
              type="submit"
            >
              Terapkan
            </button>
            <Link className="text-sm font-semibold text-[#0F5C58] hover:underline" href="/inventory">
              Reset
            </Link>
          </div>
          </form>
        </CollapsibleFilter>

        <section aria-label="Daftar inventaris" className="space-y-2.5">
          <p className="text-xs font-medium text-stone-500">{items.length} barang ditampilkan.</p>
          {items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">
              Belum ada barang inventaris sesuai filter.
            </p>
          ) : (
            <div className="space-y-2.5 lg:grid lg:grid-cols-[11rem_minmax(0,1.7fr)_6rem_9.5rem_14.5rem] lg:space-y-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-stone-300 lg:bg-white lg:shadow-xs">
              <div
                aria-hidden="true"
                className="hidden border-b border-stone-300 bg-stone-100/90 text-[11px] font-bold uppercase tracking-wider text-stone-700 lg:col-span-full lg:grid lg:grid-cols-subgrid lg:divide-x lg:divide-stone-300/80"
              >
                <span className="px-3.5 py-2.5">Kode & Lokasi</span>
                <span className="px-3.5 py-2.5">Barang & Riwayat</span>
                <span className="px-3.5 py-2.5">Jumlah</span>
                <span className="px-3.5 py-2.5">Kondisi</span>
                <span className="px-3.5 py-2.5">Aksi</span>
              </div>
              {items.map((item) => (
                <article
                  key={item.id}
                  className="grid gap-2.5 rounded-xl border border-stone-300 bg-white p-3.5 shadow-xs transition even:lg:bg-[#FAF8F5]/80 hover:bg-teal-50/25 lg:col-span-full lg:grid-cols-subgrid lg:gap-0 lg:divide-x lg:divide-stone-200 lg:rounded-none lg:border-0 lg:border-b lg:border-stone-200 last:lg:border-b-0 lg:p-0 lg:shadow-none"
                >
                    <div className="lg:px-3.5 lg:py-3">
                      <p className="font-mono text-xs font-semibold text-[#0F5C58]">{item.code}</p>
                      <p className="mt-0.5 text-xs text-stone-600">
                        {item.category} · {item.location}
                      </p>
                    </div>
                    <div className="min-w-0 lg:px-3.5 lg:py-3">
                      <h3 className="text-sm font-bold text-slate-900">{item.name}</h3>
                      {item.acquiredAt && (
                        <p className="text-xs text-stone-500">Diperoleh {item.acquiredAt}</p>
                      )}
                      {item.notes && <p className="mt-1 text-xs text-slate-700">{item.notes}</p>}
                      {item.photo && (
                        <a
                          className="mt-1 inline-block text-xs font-semibold text-[#0F5C58] underline"
                          href={`/api/files/${item.photo.id}`}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Lihat foto: {item.photo.originalName}
                        </a>
                      )}
                      {item.maintenanceLogs.length > 0 && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                            Riwayat kondisi & perawatan ({item.maintenanceLogs.length})
                          </summary>
                          <ul className="mt-1.5 space-y-1 border-l-2 border-stone-200 pl-2.5 text-xs text-stone-600">
                            {item.maintenanceLogs.map((log) => (
                              <li key={log.id}>
                                <span className="font-semibold text-slate-800">{log.recordedAt}</span> ·{" "}
                                {conditionLabels[log.previousCondition]} →{" "}
                                <strong className="font-semibold">{conditionLabels[log.newCondition]}</strong>:{" "}
                                {log.note} ({log.recordedByName})
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-800 tabular-nums lg:px-3.5 lg:py-3">
                      {item.quantity} unit
                    </p>
                    <div className="lg:px-3.5 lg:py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          item.condition === "GOOD"
                            ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300/80"
                            : item.condition === "NEEDS_MAINTENANCE"
                              ? "bg-amber-50 text-amber-800 ring-1 ring-amber-300/80"
                              : "bg-rose-50 text-rose-800 ring-1 ring-rose-300/80"
                        }`}
                      >
                        {conditionLabels[item.condition]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 lg:px-3.5 lg:py-3">
                      {canManageInventory ? (
                        <>
                          <button
                            className="min-h-8 cursor-pointer rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50"
                            onClick={() => setModal({ kind: "edit", item })}
                            type="button"
                          >
                            Ubah barang
                          </button>
                          <button
                            className="min-h-8 cursor-pointer rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-semibold text-[#0F5C58] ring-1 ring-teal-200 transition hover:bg-teal-100"
                            onClick={() => setModal({ kind: "maintenance", item })}
                            type="button"
                          >
                            Catat perawatan
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-stone-400">Lihat saja</span>
                      )}
                    </div>
                  </article>
                ))}
            </div>
          )}
        </section>

        {canManageInventory && (
          <>
            <MobileActionBar>
              <button
                className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-sm font-semibold text-white shadow-sm"
                onClick={() => setModal({ kind: "create" })}
                type="button"
              >
                <PlusIcon className="size-4" />
                <span>Tambah barang</span>
              </button>
            </MobileActionBar>
            <Modal
              description="Gunakan kode inventaris unik untuk setiap jenis barang di sekolah."
              onClose={() => setModal(null)}
              open={modal?.kind === "create" || modal?.kind === "edit"}
              size="xl"
              title={modal?.kind === "edit" ? `Ubah barang: ${modal.item.name}` : "Tambah barang inventaris"}
            >
              {(modal?.kind === "create" || modal?.kind === "edit") && (
                <InventoryItemForm
                  key={modal.kind === "edit" ? modal.item.id : "new-item"}
                  onDone={handleSuccess}
                  record={modal.kind === "edit" ? modal.item : undefined}
                />
              )}
            </Modal>

            <Modal
              description={
                modal?.kind === "maintenance"
                  ? `Kode ${modal.item.code} · Lokasi ${modal.item.location}`
                  : undefined
              }
              onClose={() => setModal(null)}
              open={modal?.kind === "maintenance"}
              size="md"
              title={modal?.kind === "maintenance" ? `Catat perawatan: ${modal.item.name}` : ""}
            >
              {modal?.kind === "maintenance" && (
                <MaintenanceLogForm
                  currentCondition={modal.item.condition}
                  itemId={modal.item.id}
                  onDone={handleSuccess}
                />
              )}
            </Modal>
          </>
        )}
      </div>
    </div>
  );
}
