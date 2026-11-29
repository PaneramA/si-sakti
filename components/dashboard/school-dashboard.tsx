import Link from "next/link";

import { DashboardShell } from "./dashboard-shell";
import type { ModuleKey } from "../../lib/permissions";

type SchoolDashboardModel = {
  kind: "school";
  schoolName: string;
  role: "PRINCIPAL" | "TEACHER";
  allowedModules: ModuleKey[];
};

const moduleLabels: Record<ModuleKey, string> = {
  DASHBOARD: "Dashboard",
  STUDENTS: "Data murid",
  RPH: "RPH",
  FINANCE: "Keuangan",
  INVENTORY: "Inventaris",
  USERS: "Pengguna",
};

export function SchoolDashboard({ model }: { model: SchoolDashboardModel }) {
  const navigation = model.allowedModules.map((module) => ({
    label: moduleLabels[module],
    href: module === "DASHBOARD"
      ? "/dashboard"
      : module === "USERS" && model.role === "PRINCIPAL"
        ? "/school/users"
        : module === "RPH"
          ? "/rph"
          : undefined,
  }));

  return (
    <DashboardShell title={model.schoolName} navigation={navigation}>
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        <header className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-blue-700">
            {model.role === "PRINCIPAL" ? "Operasional sekolah" : "Ruang kerja guru"}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
            Dashboard {model.schoolName}
          </h1>
          <p className="mt-3 text-slate-600">
            Ringkasan untuk sekolah aktif Anda. Modul ditampilkan sesuai izin keanggotaan yang tersimpan.
          </p>
        </header>

        {model.role === "PRINCIPAL" ? (
          <section aria-label="Kontrol kepala sekolah" className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <article className="rounded-[6px] border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Kehadiran dan kelas</h2>
              <p className="mt-2 text-sm text-slate-600">Ringkasan operasional akan tersedia pada tahap berikutnya.</p>
            </article>
            <article className="rounded-[6px] border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Agenda sekolah</h2>
              <p className="mt-2 text-sm text-slate-600">Belum ada agenda yang perlu ditindaklanjuti.</p>
            </article>
            <article className="rounded-[6px] border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Pengguna</h2>
              <p className="mt-2 text-sm text-slate-600">Buat akun guru dan atur izin modul sekolah aktif.</p>
              <Link className="mt-4 inline-flex rounded-[5px] bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-2 text-sm font-semibold text-white" href="/school/users">
                Pengguna
              </Link>
            </article>
          </section>
        ) : (
          <section className="mt-7 rounded-[6px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-xl font-semibold">Modul yang dapat diakses</h2>
            <p className="mt-1 text-sm text-slate-600">Pilih modul dari navigasi untuk melanjutkan pekerjaan Anda.</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {model.allowedModules.map((module) => (
                <li className="min-w-0 rounded-[5px] border border-blue-100 bg-blue-50 px-4 py-3 font-medium text-blue-950" key={module}>
                  {moduleLabels[module]}
                  {module !== "DASHBOARD" && module !== "RPH" ? <span className="mt-1 block text-xs font-normal text-blue-700">Belum tersedia</span> : null}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </DashboardShell>
  );
}
