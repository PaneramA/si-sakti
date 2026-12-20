"use client";

import Link from "next/link";
import { useState } from "react";

import type { SchoolGeneralSettingsData } from "../../lib/core/school-settings";
import { SchoolIdentityForm } from "../rph/letterhead-form";
import {
  ArrowRightIcon,
  RphIcon,
  SchoolBrandIcon,
  StorageIcon,
  StudentsIcon,
} from "../ui/icons";
import { UsersPanel } from "../users/users-view";
import { AccountSettingsForm } from "./account-settings-form";

export type SchoolSettingsTab = "profil" | "pengguna" | "lainnya";

function formatStorage(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function SchoolSettingsView({
  data,
  initialTab = "profil",
}: {
  data: SchoolGeneralSettingsData;
  initialTab?: SchoolSettingsTab;
}) {
  const [activeTab, setActiveTab] = useState<SchoolSettingsTab>(initialTab);

  if (data.role === "TEACHER") {
    return (
      <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
        <div className="w-full space-y-5">
          <header className="space-y-1">
            <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/dashboard">
              ← Dashboard
            </Link>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Pengaturan akun
            </h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Kelola nama tampilan, kata sandi akun Anda, dan lihat identitas sekolah aktif.
            </p>
          </header>

          <section className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
            {data.schoolLogoFile ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt={`Logo ${data.schoolName}`}
                className="size-12 shrink-0 rounded-xl border border-stone-200 bg-white object-contain p-1"
                src={`/api/files/${encodeURIComponent(data.schoolLogoFile.id)}`}
              />
            ) : (
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-teal-50 text-[#0F5C58]">
                <SchoolBrandIcon className="size-6" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Sekolah aktif
              </p>
              <p className="text-lg font-bold text-slate-900">{data.schoolName}</p>
              <p className="text-xs text-stone-600">
                Peran: Guru · Pengaturan identitas sekolah dikelola Kepala Sekolah.
              </p>
            </div>
          </section>

          <section aria-label="Akun saya">
            <h2 className="mb-3 text-xl font-bold text-slate-900">Akun saya</h2>
            <AccountSettingsForm user={data.user} />
          </section>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: SchoolSettingsTab; label: string }> = [
    { id: "profil", label: "Profil & Logo" },
    { id: "pengguna", label: "Pengguna & Akun" },
    { id: "lainnya", label: "Lainnya" },
  ];

  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-5">
        <header className="space-y-1">
          <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/dashboard">
            ← Dashboard
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Pengaturan sekolah
          </h1>
          <p className="text-xs text-stone-600 sm:text-sm">
            Kelola nama &amp; logo sekolah, pengguna dan reset kata sandi, keamanan akun Anda, serta preferensi modul.
          </p>
        </header>

        <nav
          aria-label="Bagian pengaturan sekolah"
          className="flex flex-wrap gap-2 border-b border-stone-200 pb-3"
          role="tablist"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                aria-selected={active}
                className={`min-h-10 cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  active
                    ? "bg-gradient-to-r from-[#0F5C58] to-[#17857E] text-white shadow-xs"
                    : "border border-stone-200 bg-white text-slate-700 hover:bg-stone-50"
                }`}
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                role="tab"
                type="button"
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {activeTab === "profil" && data.letterhead && (
          <section aria-label="Profil dan logo sekolah">
            <SchoolIdentityForm letterhead={data.letterhead} />
          </section>
        )}

        {activeTab === "pengguna" && (
          <div className="space-y-8">
            <UsersPanel
              canManage
              embedded
              schoolId={data.schoolId}
              schoolName={data.schoolName}
              teachers={data.teachers}
            />

            <section
              aria-label="Akun saya"
              className="space-y-3 border-t border-stone-200 pt-6"
            >
              <div>
                <h2 className="text-xl font-bold text-slate-900">Akun saya</h2>
                <p className="mt-0.5 text-sm text-stone-600">
                  Perbarui nama akun Kepala Sekolah dan ubah kata sandi Anda sendiri.
                </p>
              </div>
              <AccountSettingsForm user={data.user} />
            </section>
          </div>
        )}

        {activeTab === "lainnya" && (
          <div className="grid gap-5 lg:grid-cols-2">
            {data.storageUsage && (
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-stone-100 text-slate-700">
                    <StorageIcon className="size-5" />
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      data.storageUsage.nearQuotaWarning
                        ? "bg-amber-100 text-amber-800"
                        : "bg-stone-100 text-stone-700"
                    }`}
                  >
                    Kuota Sekolah
                  </span>
                </div>
                <h2 className="mt-4 text-lg font-bold text-slate-900">
                  Penyimpanan berkas
                </h2>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#0F5C58] tabular-nums">
                  {data.storageUsage.percentUsed}% terpakai
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  {formatStorage(data.storageUsage.usedBytes)} dari{" "}
                  {formatStorage(data.storageUsage.quotaBytes)} ({data.storageUsage.fileCount} berkas aktif)
                </p>
                <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className={`h-full rounded-full ${
                      data.storageUsage.nearQuotaWarning ? "bg-amber-500" : "bg-[#0F5C58]"
                    }`}
                    style={{ width: `${data.storageUsage.percentUsed}%` }}
                  />
                </div>
              </section>
            )}

            <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <h2 className="text-lg font-bold text-slate-900">
                Pengaturan operasional modul
              </h2>
              <p className="text-sm text-stone-600">
                Konfigurasi khusus kurikulum pembelajaran dan struktur tahun ajaran dikelola pada halaman berikut:
              </p>

              <Link
                className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-[#FAF8F5] p-4 transition hover:border-teal-300 hover:bg-teal-50/60"
                href="/rph/settings"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
                    <RphIcon className="size-5" />
                  </span>
                  <div>
                    <p className="font-bold text-slate-900">Pengaturan RPH &amp; Kurikulum</p>
                    <p className="text-xs text-stone-600">
                      Kelompok belajar, bank tujuan Fase Fondasi, dan template kegiatan.
                    </p>
                  </div>
                </div>
                <ArrowRightIcon className="size-4 shrink-0 text-[#0F5C58]" />
              </Link>

              <Link
                className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-[#FAF8F5] p-4 transition hover:border-teal-300 hover:bg-teal-50/60"
                href="/students/classes"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-[#0F5C58]">
                    <StudentsIcon className="size-5" />
                  </span>
                  <div>
                    <p className="font-bold text-slate-900">Tahun ajaran &amp; kelas</p>
                    <p className="text-xs text-stone-600">
                      Tahun ajaran aktif, rombel kelas, dan penugasan guru kelas.
                    </p>
                  </div>
                </div>
                <ArrowRightIcon className="size-4 shrink-0 text-[#0F5C58]" />
              </Link>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
