import Link from "next/link";

import { recentAuditForManagedSchools } from "../../lib/audit";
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
  SIGN_IN_SUCCEEDED: "Berhasil masuk",
  SIGN_IN_FAILED: "Percobaan masuk gagal",
};

type SuperuserDashboardModel = {
  kind: "superuser";
  schoolCount: number;
  principalCount: number;
  teacherCount: number;
};

export async function SuperuserDashboard({
  model,
}: {
  model: SuperuserDashboardModel;
}) {
  const recent = await recentAuditForManagedSchools();
  const metrics = [
    ["Sekolah yang dikelola", model.schoolCount],
    ["Kepala sekolah", model.principalCount],
    ["Total guru", model.teacherCount],
  ] as const;

  return (
    <DashboardShell
      title="Dashboard Superuser"
      navigation={[
        { label: "Dashboard", href: "#ringkasan" },
        { label: "Kelola sekolah", href: "/superuser/schools" },
      ]}
    >
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-blue-600">Pengelolaan sekolah</p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">Dashboard Superuser</h1>
            <p className="mt-2 text-slate-600">Ringkasan sekolah yang Anda kelola.</p>
          </div>
          <Link href="/superuser/schools" className="rounded-[5px] bg-gradient-to-r from-blue-600 to-sky-500 px-5 py-3 font-semibold text-white">
            Kelola sekolah
          </Link>
        </header>
        <section aria-label="Ringkasan sekolah" className="mt-7 grid gap-4 sm:grid-cols-3">
          {metrics.map(([label, count]) => (
            <article key={label} className="rounded-[5px] border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-sm text-slate-600">{label}</p>
              <p className="mt-3 text-4xl font-bold text-slate-900">{count}</p>
            </article>
          ))}
        </section>
        <section className="mt-7 rounded-[5px] border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Aktivitas terbaru</h2>
          <p className="mt-1 text-sm text-slate-500">Aktivitas terbaru dari seluruh sekolah yang Anda kelola.</p>
          {recent.length === 0 ? (
            <p className="mt-6 text-slate-500">Belum ada aktivitas tercatat di sekolah yang Anda kelola.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {recent.map((entry) => (
                <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-3">
                  <span>
                    {auditLabels[entry.action] ?? "Aktivitas sekolah"}
                    {entry.school?.name ? <span className="ml-2 text-sm text-slate-500">· {entry.school.name}</span> : null}
                  </span>
                  <time dateTime={entry.createdAt.toISOString()} className="text-sm text-slate-500">
                    {entry.createdAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
