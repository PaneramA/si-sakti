import Link from "next/link";

import type { SchoolDashboardStats } from "../../lib/core/dashboard";
import { buildSchoolNavigation, moduleHref, moduleLabels } from "../../lib/core/navigation";
import type { ModuleKey } from "../../lib/core/permissions";
import {
  ArrowRightIcon,
  FinanceIcon,
  InventoryIcon,
  RphIcon,
  SettingsIcon,
  StorageIcon,
  StudentsIcon,
} from "../ui/icons";
import { DashboardShell } from "./dashboard-shell";

type SchoolDashboardModel = {
  kind: "school";
  schoolName: string;
  schoolLogoFileId?: string | null;
  role: "PRINCIPAL" | "TEACHER";
  allowedModules: ModuleKey[];
};

function formatStorage(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const cardClass =
  "animate-enter flex flex-col justify-between rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md";

export function SchoolDashboard({
  model,
  stats,
  withShell = true,
}: {
  model: SchoolDashboardModel;
  stats?: SchoolDashboardStats;
  withShell?: boolean;
}) {
  const navigation = buildSchoolNavigation(model.allowedModules, model.role);
  const content = (
      <div className="w-full space-y-5 px-3.5 py-4 sm:px-5 lg:px-6">
        <header className="animate-enter relative overflow-hidden rounded-2xl border border-teal-900/10 bg-gradient-to-br from-[#0F5C58] via-[#136E69] to-[#19857E] p-5 text-white shadow-md shadow-teal-950/10 sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-amber-300/20 blur-2xl"
          />
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-50 ring-1 ring-white/20">
            SI-SAKTI · {model.role === "PRINCIPAL" ? "Operasional sekolah" : "Ruang kerja guru"}
          </p>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Dashboard {model.schoolName}
          </h1>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-teal-50/90 sm:text-sm">
            Ringkasan langsung untuk sekolah aktif Anda pada Sistem Informasi Sekolah Aktif, Kreatif, dan Terintegrasi.
          </p>
        </header>

        <section aria-label="Pintasan cepat mobile" className="md:hidden">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-stone-500">
            Aksi cepat SI-SAKTI
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {navigation
              .filter((item) => item.href && item.href !== "/dashboard")
              .map((item) => (
                <Link
                  aria-label={`Pintasan ${item.label}`}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-stone-200/90 bg-white px-3.5 py-3 text-sm font-bold text-slate-900 shadow-xs transition active:scale-[0.99] hover:border-teal-300"
                  href={item.href!}
                  key={item.label}
                >
                  <span className="truncate">{item.label}</span>
                  <ArrowRightIcon className="size-4 shrink-0 text-[#0F5C58]" />
                </Link>
              ))}
          </div>
        </section>

        {model.role === "PRINCIPAL" ? (
          <section
            aria-label="Kontrol kepala sekolah"
            className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <article className={cardClass}>
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-teal-50 text-[#0F5C58]">
                    <StudentsIcon className="size-5" />
                  </span>
                  <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-[#0F5C58]">
                    Aktif
                  </span>
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900">Murid dan kelas</h2>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                  {stats ? `${stats.activeStudentCount} murid` : "Aktif"}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  {stats
                    ? `${stats.classCount} kelas terdaftar di sekolah aktif.`
                    : "Kelola data murid dan kelas."}
                </p>
              </div>
              <Link
                className="mt-5 inline-flex items-center justify-between rounded-xl border border-stone-200 bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:border-teal-300 hover:bg-teal-50"
                href="/students"
              >
                <span>Buka Data murid</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </article>

            <article className={cardClass}>
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-700">
                    <RphIcon className="size-5" />
                  </span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                    Kurikulum
                  </span>
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900">
                  Rencana Pembelajaran (RPH)
                </h2>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                  {stats ? `${stats.rphReadyOrDoneCount} siap / selesai` : "Aktif"}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  {stats
                    ? `${stats.rphDraftCount} draf tersimpan.`
                    : "Lihat rencana dan atur template."}
                </p>
              </div>
              <Link
                className="mt-5 inline-flex items-center justify-between rounded-xl border border-stone-200 bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:border-teal-300 hover:bg-teal-50"
                href="/rph"
              >
                <span>Buka RPH</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </article>

            <article className={cardClass}>
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-orange-50 text-orange-700">
                    <FinanceIcon className="size-5" />
                  </span>
                  <span className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-800">
                    SPP & Kas
                  </span>
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900">SPP dan Keuangan</h2>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-amber-700 tabular-nums">
                  {stats?.unpaidBillsCount !== null && stats?.unpaidBillsCount !== undefined
                    ? `${stats.unpaidBillsCount} belum lunas`
                    : "Aktif"}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  Tagihan SPP manual, kas masuk/keluar, dan kuitansi cetak.
                </p>
              </div>
              <Link
                className="mt-5 inline-flex items-center justify-between rounded-xl border border-stone-200 bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:border-teal-300 hover:bg-teal-50"
                href="/finance"
              >
                <span>Buka Keuangan</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </article>

            <article className={cardClass}>
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                    <InventoryIcon className="size-5" />
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                    Sarpras
                  </span>
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900">Inventaris sekolah</h2>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                  {stats?.inventoryAttentionCount !== null &&
                  stats?.inventoryAttentionCount !== undefined
                    ? `${stats.inventoryAttentionCount} perlu perhatian`
                    : "Aktif"}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  Barang dengan kondisi perlu perawatan atau rusak.
                </p>
              </div>
              <Link
                className="mt-5 inline-flex items-center justify-between rounded-xl border border-stone-200 bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:border-teal-300 hover:bg-teal-50"
                href="/inventory"
              >
                <span>Buka Inventaris</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </article>

            <article className={cardClass}>
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-teal-50 text-[#0F5C58]">
                    <SettingsIcon className="size-5" />
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700">
                    Sekolah &amp; Akun
                  </span>
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900">Pengaturan Sekolah</h2>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">
                  Ubah nama &amp; logo sekolah, kelola guru, izin modul, reset sandi, dan akun Anda.
                </p>
              </div>
              <Link
                className="mt-5 inline-flex items-center justify-between rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
                href="/school/settings"
              >
                <span>Buka Pengaturan</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </article>

            {stats?.storageUsage && (
              <article className={cardClass}>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="grid size-10 place-items-center rounded-xl bg-stone-100 text-slate-700">
                      <StorageIcon className="size-5" />
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        stats.storageUsage.nearQuotaWarning
                          ? "bg-amber-100 text-amber-800"
                          : "bg-stone-100 text-stone-700"
                      }`}
                    >
                      Kuota Sekolah
                    </span>
                  </div>
                  <h2 className="mt-4 text-base font-bold text-slate-900">Penyimpanan berkas</h2>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#0F5C58] tabular-nums">
                    {stats.storageUsage.percentUsed}% terpakai
                  </p>
                  <p className="mt-1 text-sm text-stone-600">
                    {formatStorage(stats.storageUsage.usedBytes)} dari{" "}
                    {formatStorage(stats.storageUsage.quotaBytes)}
                  </p>
                  <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className={`h-full rounded-full transition-all ${
                        stats.storageUsage.nearQuotaWarning ? "bg-amber-500" : "bg-[#0F5C58]"
                      }`}
                      style={{ width: `${Math.max(4, stats.storageUsage.percentUsed)}%` }}
                    />
                  </div>
                  {stats.storageUsage.nearQuotaWarning && (
                    <p className="mt-2 text-xs font-semibold text-amber-700">
                      Peringatan: pemakaian kuota mencapai 80% atau lebih.
                    </p>
                  )}
                </div>
              </article>
            )}
          </section>
        ) : (
          <section className="mt-7 space-y-6">
            {stats && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <article className="rounded-2xl border border-stone-200/85 bg-white p-5 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Kelas ditugaskan
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-[#0F5C58] tabular-nums">
                    {stats.classCount}
                  </p>
                </article>
                <article className="rounded-2xl border border-stone-200/85 bg-white p-5 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Murid di kelas saya
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-[#0F5C58] tabular-nums">
                    {stats.activeStudentCount}
                  </p>
                </article>
                <article className="rounded-2xl border border-stone-200/85 bg-white p-5 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    RPH siap / selesai
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-emerald-700 tabular-nums">
                    {stats.rphReadyOrDoneCount}
                  </p>
                </article>
                <article className="rounded-2xl border border-stone-200/85 bg-white p-5 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Draf RPH
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-slate-800 tabular-nums">
                    {stats.rphDraftCount}
                  </p>
                </article>
              </div>
            )}

            <div className="rounded-3xl border border-stone-200/85 bg-white p-6 shadow-xs sm:p-7">
              <h2 className="text-xl font-bold text-slate-900">Modul yang dapat diakses</h2>
              <p className="mt-1 text-sm text-stone-600">
                Pilih modul di bawah ini atau lewat menu samping untuk melanjutkan pekerjaan Anda.
              </p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {model.allowedModules.map((module) => {
                  const href = moduleHref(module, model.role);
                  return (
                    <li
                      className="min-w-0 rounded-2xl border border-stone-200 bg-[#FAF8F5] transition hover:border-teal-300 hover:bg-teal-50/60"
                      key={module}
                    >
                      {href ? (
                        <Link
                          className="flex items-center justify-between px-4 py-3.5 text-sm font-bold text-[#0F5C58]"
                          href={href}
                        >
                          <span>{moduleLabels[module]}</span>
                          <ArrowRightIcon className="size-4" />
                        </Link>
                      ) : (
                        <span className="block px-4 py-3.5 text-sm font-semibold text-slate-700">
                          {moduleLabels[module]}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}
      </div>
  );

  if (!withShell) {
    return content;
  }

  return (
    <DashboardShell
      logoFileId={model.schoolLogoFileId ?? null}
      navigation={navigation}
      subtitle={model.role === "PRINCIPAL" ? "Kepala Sekolah" : "Ruang Guru"}
      title={model.schoolName}
    >
      {content}
    </DashboardShell>
  );
}
