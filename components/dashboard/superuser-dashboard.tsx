import Link from "next/link";

import { recentAuditForManagedSchools } from "../../lib/core/audit";
import { ArrowRightIcon, SchoolBrandIcon, StudentsIcon, UsersIcon } from "../ui/icons";
import { DashboardShell } from "./dashboard-shell";

const auditLabels: Record<string, string> = {
  SCHOOL_CREATED: "Sekolah ditambahkan",
  PRINCIPAL_CREATED: "Kepala sekolah ditambahkan",
  PRINCIPAL_PASSWORD_RESET: "Kata sandi kepala sekolah direset",
  SUPERUSER_ASSIGNED: "Pengelola sekolah ditetapkan",
  ACTIVE_SCHOOL_CHANGED: "Sekolah aktif dipilih",
  TEACHER_CREATED: "Guru ditambahkan",
  MODULE_PERMISSION_CHANGED: "Izin modul guru diubah",
  TEACHER_PASSWORD_RESET: "Kata sandi guru direset",
  SCHOOL_PROFILE_UPDATED: "Profil & logo sekolah diperbarui",
  OWN_PROFILE_UPDATED: "Nama akun diperbarui",
  OWN_PASSWORD_CHANGED: "Kata sandi akun diubah",
  SIGN_IN_SUCCEEDED: "Berhasil masuk",
  SIGN_IN_FAILED: "Percobaan masuk gagal",
  ACADEMIC_YEAR_SAVED: "Tahun ajaran disimpan",
  SCHOOL_CLASS_SAVED: "Kelas sekolah disimpan",
  CLASS_TEACHERS_UPDATED: "Penugasan guru kelas diperbarui",
  STUDENT_CREATED: "Murid ditambahkan",
  STUDENT_UPDATED: "Data murid diperbarui",
  FINANCE_BILL_CREATED: "Tagihan SPP dibuat",
  FINANCE_CLASS_BILLS_CREATED: "Tagihan SPP kelas diterbitkan",
  FINANCE_PAYMENT_RECORDED: "Pembayaran SPP dicatat",
  FINANCE_PAYMENT_VOIDED: "Pembayaran SPP dibatalkan (void)",
  FINANCE_BILL_VOIDED: "Tagihan SPP dibatalkan (void)",
  FINANCE_CASH_RECORDED: "Catatan kas disimpan",
  FINANCE_CASH_VOIDED: "Catatan kas dibatalkan (void)",
  INVENTORY_ITEM_CREATED: "Barang inventaris ditambahkan",
  INVENTORY_ITEM_UPDATED: "Barang inventaris diperbarui",
  INVENTORY_MAINTENANCE_RECORDED: "Perawatan inventaris dicatat",
  RPH_ATTACHMENT_ADDED: "Lampiran RPH ditambahkan",
  RPH_PLAN_TRASHED: "RPH dipindahkan ke tempat sampah",
  RPH_PLAN_RESTORED: "RPH dipulihkan dari tempat sampah",
  RPH_PLAN_PERMANENTLY_DELETED: "RPH dihapus permanen",
  FILE_UPLOADED: "Berkas diunggah",
  FILE_ARCHIVED: "Berkas diarsipkan",
};

type SuperuserDashboardModel = {
  kind: "superuser";
  schoolCount: number;
  principalCount: number;
  teacherCount: number;
};

export async function SuperuserDashboard({
  model,
  withShell = true,
}: {
  model: SuperuserDashboardModel;
  withShell?: boolean;
}) {
  const recent = await recentAuditForManagedSchools();
  const metrics = [
    ["Sekolah yang dikelola", model.schoolCount, SchoolBrandIcon, "bg-teal-50 text-[#0F5C58]"],
    ["Kepala sekolah", model.principalCount, UsersIcon, "bg-amber-50 text-amber-700"],
    ["Total guru", model.teacherCount, StudentsIcon, "bg-emerald-50 text-emerald-700"],
  ] as const;

  const content = (
      <div className="w-full space-y-5 px-3.5 py-4 sm:px-5 lg:px-6">
        <header className="animate-enter flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-teal-900/10 bg-gradient-to-br from-[#0F5C58] via-[#136E69] to-[#19857E] p-5 text-white shadow-md shadow-teal-950/10 sm:p-6">
          <div>
            <p className="inline-flex rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-50">
              SI-SAKTI · Pengelolaan sekolah
            </p>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Dashboard Superuser
            </h1>
            <p className="mt-1.5 text-xs text-teal-50/90 sm:text-sm">
              Ringkasan seluruh sekolah dan aktivitas audit yang Anda kelola.
            </p>
          </div>
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300 sm:text-sm"
            href="/superuser/schools"
          >
            <span>Kelola sekolah</span>
            <ArrowRightIcon className="size-4" />
          </Link>
        </header>

        <section aria-label="Ringkasan sekolah" className="grid gap-3.5 sm:grid-cols-3">
          {metrics.map(([label, count, Icon, badgeClass]) => (
            <article
              key={label}
              className="rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs transition hover:-translate-y-0.5"
            >
              <span className={`grid size-10 place-items-center rounded-xl ${badgeClass}`}>
                <Icon className="size-5" />
              </span>
              <p className="mt-4 text-sm font-medium text-stone-600">{label}</p>
              <p className="mt-1 text-4xl font-extrabold text-slate-900 tabular-nums">{count}</p>
            </article>
          ))}
        </section>

        <section className="mt-7 rounded-3xl border border-stone-200/85 bg-white p-6 shadow-xs sm:p-7">
          <h2 className="text-xl font-bold text-slate-900">Aktivitas terbaru</h2>
          <p className="mt-1 text-sm text-stone-500">
            Catatan audit terbaru dari seluruh sekolah yang Anda kelola.
          </p>
          {recent.length === 0 ? (
            <p className="mt-6 text-stone-500">
              Belum ada aktivitas tercatat di sekolah yang Anda kelola.
            </p>
          ) : (
            <ul className="mt-5 divide-y divide-stone-100">
              {recent.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="size-2 rounded-full bg-[#0F5C58]" />
                    <span className="font-medium text-slate-800">
                      {auditLabels[entry.action] ?? "Aktivitas sekolah"}
                    </span>
                    {entry.school?.name ? (
                      <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                        {entry.school.name}
                      </span>
                    ) : null}
                  </span>
                  <time
                    dateTime={entry.createdAt.toISOString()}
                    className="font-mono text-xs text-stone-500"
                  >
                    {entry.createdAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
  );

  if (!withShell) {
    return content;
  }

  return (
    <DashboardShell
      navigation={[
        { label: "Dashboard", href: "#ringkasan", icon: "dashboard" },
        { label: "Kelola sekolah", href: "/superuser/schools", icon: "schools" },
      ]}
      subtitle="Pengelolaan pusat"
      title="Dashboard Superuser"
    >
      {content}
    </DashboardShell>
  );
}
