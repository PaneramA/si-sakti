import Link from "next/link";
import { redirect } from "next/navigation";

import { PermissionEditor } from "../../../../components/users/permission-editor";
import { TeacherForm } from "../../../../components/users/teacher-form";
import { db } from "../../../../lib/db";
import type { ModuleKey, PermissionLevel } from "../../../../lib/permissions";
import { requireActiveMembership } from "../../../../lib/school-context";

export default async function SchoolUsersPage() {
  const actor = await requireActiveMembership();
  if (actor.role !== "PRINCIPAL") {
    redirect("/dashboard");
  }

  const school = await db.school.findFirstOrThrow({
    where: {
      id: actor.schoolId,
      memberships: {
        some: {
          userId: actor.userId,
          schoolId: actor.schoolId,
          role: "PRINCIPAL",
        },
      },
    },
    select: { name: true },
  });
  const teachers = await db.schoolMembership.findMany({
    where: { schoolId: actor.schoolId, role: "TEACHER" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      user: { select: { name: true, email: true } },
      permissions: { select: { module: true, level: true } },
    },
  });

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-7">
        <header>
          <Link className="text-sm font-semibold text-blue-600" href="/dashboard">
            ← Dashboard
          </Link>
          <h1 className="mt-3 text-3xl font-bold text-slate-900">Kelola guru</h1>
          <p className="mt-2 text-slate-600">
            {school.name} · buat akun, atur izin per modul, dan reset kata sandi guru.
          </p>
        </header>

        <section className="rounded-[5px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="mb-4 text-xl font-semibold text-slate-900">Tambah guru</h2>
          <TeacherForm mode="create" schoolId={actor.schoolId} />
        </section>

        <section aria-labelledby="teacher-list-heading" className="space-y-4">
          <div>
            <h2 id="teacher-list-heading" className="text-xl font-semibold text-slate-900">
              Daftar guru
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {teachers.length} akun guru di sekolah aktif.
            </p>
          </div>
          {teachers.length === 0 ? (
            <p className="rounded-[5px] border border-dashed border-slate-300 bg-white p-5 text-slate-600">
              Belum ada akun guru.
            </p>
          ) : (
            <div className="grid gap-5">
              {teachers.map((teacher) => {
                const permissions = Object.fromEntries(
                  teacher.permissions.map(({ module, level }) => [module, level]),
                ) as Partial<Record<ModuleKey, PermissionLevel>>;

                return (
                  <article
                    key={teacher.id}
                    className="rounded-[5px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                  >
                    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                      <div className="min-w-0">
                        <h3 className="text-lg font-semibold text-slate-900">
                          {teacher.user.name}
                        </h3>
                        <p className="break-words text-sm text-slate-600">
                          {teacher.user.email}
                        </p>
                        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="font-medium text-slate-500">Kelas yang ditugaskan</dt>
                            <dd className="text-slate-800">Belum ditugaskan</dd>
                          </div>
                          <div>
                            <dt className="font-medium text-slate-500">Status akun</dt>
                            <dd className="font-semibold text-emerald-700">Aktif</dd>
                          </div>
                        </dl>
                      </div>
                      <details className="rounded-[5px] border border-slate-200 p-3">
                        <summary className="cursor-pointer text-sm font-semibold text-blue-700">
                          Reset kata sandi guru
                        </summary>
                        <div className="mt-4 min-w-[16rem]">
                          <TeacherForm
                            mode="reset"
                            membershipId={teacher.id}
                            teacherEmail={teacher.user.email}
                          />
                        </div>
                      </details>
                    </div>
                    <div className="mt-6">
                      <PermissionEditor
                        membershipId={teacher.id}
                        permissions={permissions}
                        canManage={actor.role === "PRINCIPAL"}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
