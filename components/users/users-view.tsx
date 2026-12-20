"use client";

import Link from "next/link";
import { useState } from "react";

import type { ModuleKey, PermissionLevel } from "../../lib/core/permissions";
import { PlusIcon } from "../ui/icons";
import { MobileActionBar } from "../ui/mobile-controls";
import { Modal, StatusBanner } from "../ui/modal";
import { PermissionEditor } from "./permission-editor";
import { TeacherForm } from "./teacher-form";

export type TeacherViewItem = {
  id: string;
  name: string;
  email: string;
  permissions: Partial<Record<ModuleKey, PermissionLevel>>;
  assignedClassLabels: string[];
};

type UsersModal =
  | { kind: "create" }
  | { kind: "reset"; teacher: TeacherViewItem }
  | null;

export function UsersPanel({
  schoolId,
  schoolName,
  canManage,
  teachers,
  embedded = false,
}: {
  schoolId: string;
  schoolName: string;
  canManage: boolean;
  teachers: TeacherViewItem[];
  embedded?: boolean;
}) {
  const [modal, setModal] = useState<UsersModal>(null);
  const [banner, setBanner] = useState("");

  function handleSuccess(message: string) {
    setModal(null);
    setBanner(message);
  }

  return (
    <div className="w-full space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          {!embedded && (
            <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/dashboard">
              ← Dashboard
            </Link>
          )}
          <h2 className={embedded ? "text-xl font-bold text-slate-900" : "text-2xl font-extrabold tracking-tight text-slate-900"}>
            Kelola guru &amp; hak akses
          </h2>
          <p className="text-xs text-stone-600 sm:text-sm">
            {schoolName} · buat akun guru, lihat penugasan kelas, atur izin per modul, dan reset kata sandi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canManage && (
            <button
              className="hidden min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 sm:inline-flex"
              onClick={() => setModal({ kind: "create" })}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Tambah guru</span>
            </button>
          )}
          <Link
            className="inline-flex min-h-11 items-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-50"
            href="/students/classes"
          >
            Atur penugasan kelas →
          </Link>
        </div>
      </header>

      <StatusBanner message={banner} onDismiss={() => setBanner("")} />

      <section aria-labelledby="teacher-list-heading" className="space-y-4">
        <div>
          <h3 id="teacher-list-heading" className="text-base font-bold text-slate-900">
            Daftar akun guru
          </h3>
          <p className="mt-0.5 text-sm text-stone-600">
            {teachers.length} akun guru di sekolah aktif.
          </p>
        </div>

        {teachers.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-stone-300 bg-white p-6 text-stone-600">
            Belum ada akun guru.
          </p>
        ) : (
          <div className="grid gap-5 xl:grid-cols-2">
            {teachers.map((teacher) => (
              <article
                key={teacher.id}
                className="rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="text-lg font-bold text-slate-900">{teacher.name}</h4>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                        Aktif
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-sm text-stone-600">{teacher.email}</p>
                  </div>
                  {canManage && (
                    <button
                      className="min-h-10 cursor-pointer rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50"
                      onClick={() => setModal({ kind: "reset", teacher })}
                      type="button"
                    >
                      Reset kata sandi guru
                    </button>
                  )}
                </div>

                <dl className="mt-4 grid gap-3 rounded-2xl bg-[#FAF8F5] p-3.5 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                      Kelas yang ditugaskan
                    </dt>
                    <dd className="mt-1 font-medium text-slate-800">
                      {teacher.assignedClassLabels.length === 0
                        ? "Belum ditugaskan"
                        : teacher.assignedClassLabels.join(", ")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                      Peran
                    </dt>
                    <dd className="mt-1 font-medium text-slate-800">Guru</dd>
                  </div>
                </dl>

                <div className="mt-5">
                  <PermissionEditor
                    canManage={canManage}
                    membershipId={teacher.id}
                    permissions={teacher.permissions}
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {canManage && (
        <>
          <MobileActionBar>
            <button
              className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-sm font-semibold text-white shadow-sm"
              onClick={() => setModal({ kind: "create" })}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Tambah guru</span>
            </button>
          </MobileActionBar>
          <Modal
            description="Buat akun guru baru untuk sekolah aktif dengan izin awal standar."
            onClose={() => setModal(null)}
            open={modal?.kind === "create"}
            size="md"
            title="Tambah guru"
          >
            <TeacherForm mode="create" onDone={handleSuccess} schoolId={schoolId} />
          </Modal>

          <Modal
            description={
              modal?.kind === "reset"
                ? `Atur ulang kata sandi untuk ${modal.teacher.name} (${modal.teacher.email}).`
                : undefined
            }
            onClose={() => setModal(null)}
            open={modal?.kind === "reset"}
            size="md"
            title="Reset kata sandi guru"
          >
            {modal?.kind === "reset" && (
              <TeacherForm
                membershipId={modal.teacher.id}
                mode="reset"
                onDone={handleSuccess}
                teacherEmail={modal.teacher.email}
              />
            )}
          </Modal>
        </>
      )}
    </div>
  );
}

export function UsersView(props: {
  schoolId: string;
  schoolName: string;
  canManage: boolean;
  teachers: TeacherViewItem[];
}) {
  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <UsersPanel {...props} />
    </div>
  );
}
