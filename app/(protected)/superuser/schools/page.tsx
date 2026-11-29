import Link from "next/link";
import { redirect } from "next/navigation";
import { PrincipalForm, SchoolSelectButton } from "../../../../components/users/principal-form";
import { db } from "../../../../lib/db";
import { requireActiveMembership } from "../../../../lib/school-context";

export default async function SchoolsPage() {
  const actor = await requireActiveMembership();
  if (actor.role !== "SUPERUSER") redirect("/dashboard");
  const schools = await db.school.findMany({
    where: { memberships: { some: { userId: actor.userId, role: "SUPERUSER" } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, name: true, _count: { select: { memberships: { where: { role: "PRINCIPAL" } } } } },
  });
  const principals = await db.schoolMembership.findMany({
    where: { schoolId: actor.schoolId, role: "PRINCIPAL", school: { memberships: { some: { userId: actor.userId, role: "SUPERUSER" } } }, user: { memberships: { none: { role: "SUPERUSER" } } } },
    orderBy: { createdAt: "asc" },
    select: { user: { select: { id: true, name: true, email: true } } },
  });
  const activeSchool = schools.find((school) => school.id === actor.schoolId);

  return <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
    <div className="mx-auto max-w-6xl space-y-7">
      <header><Link className="text-sm font-semibold text-blue-600" href="/dashboard">← Dashboard</Link><h1 className="mt-3 text-3xl font-bold">Kelola sekolah</h1><p className="mt-2 text-slate-600">Tambahkan sekolah dan kelola akses kepala sekolah.</p></header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="rounded-[5px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h2 className="mb-4 text-xl font-semibold">Daftar sekolah</h2><ul className="space-y-3">{schools.map((school) => <li key={school.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-slate-200 p-4"><div className="min-w-0"><p className="break-words font-semibold">{school.name}</p><p className="mt-1 text-sm text-slate-500">{school._count.memberships} kepala sekolah</p></div>{school.id === actor.schoolId ? <span className="rounded-[5px] bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700">Sekolah aktif</span> : <SchoolSelectButton schoolId={school.id} />}</li>)}</ul></section>
        <section className="rounded-[5px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h2 className="mb-2 text-xl font-semibold">Tambah sekolah</h2><p className="mb-5 text-sm text-slate-500">Sekolah baru akan menjadi sekolah aktif setelah disimpan.</p><PrincipalForm mode="school" /></section>
      </div>
      <section className="space-y-5"><h2 className="break-words text-xl font-semibold">Sekolah aktif: {activeSchool?.name}</h2>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className="rounded-[5px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h3 className="mb-4 text-lg font-semibold">Tambah kepala sekolah</h3><PrincipalForm key={actor.schoolId} mode="principal" /></section>
          <section className="space-y-4" aria-label="Kepala sekolah aktif">{principals.length === 0 && <p className="rounded-[5px] border border-slate-200 bg-white p-5 text-slate-500">Belum ada kepala sekolah.</p>}{principals.map(({ user }) => <article key={user.id} className="rounded-[5px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h3 className="font-semibold">{user.name}</h3><p className="mt-1 break-all text-sm text-slate-500">{user.email}</p><details className="mt-4"><summary className="cursor-pointer py-2 text-sm font-semibold text-blue-700">Reset kata sandi kepala sekolah</summary><div className="mt-3"><PrincipalForm mode="reset" principalUserId={user.id} principalEmail={user.email} /></div></details></article>)}</section>
        </div>
      </section>
    </div>
  </main>;
}
