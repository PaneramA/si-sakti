"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import type { StudentStatus } from "@prisma/client";

import type { StudentClassOption, StudentListItem } from "../../lib/students/students";
import { CloseIcon, PlusIcon } from "../ui/icons";
import { CollapsibleFilter, MobileActionBar } from "../ui/mobile-controls";
import { Modal, StatusBanner } from "../ui/modal";
import { StudentForm } from "./student-form";
import { StudentImportModal } from "./student-import-modal";

export const studentStatusLabels: Record<StudentStatus, string> = {
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
  GRADUATED: "Lulus",
};

const statusPillClass: Record<StudentStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300/80",
  INACTIVE: "bg-stone-100 text-stone-700 ring-1 ring-stone-300",
  GRADUATED: "bg-teal-50 text-teal-800 ring-1 ring-teal-300/80",
};

const fieldClass =
  "mt-1 min-h-9 w-full rounded-lg border border-stone-300 bg-[#FAF8F5]/70 px-3 py-1.5 text-sm text-slate-900 outline-none transition focus:border-[#0F5C58] focus:bg-white";

function buildStudentsHref(params: {
  classId?: string;
  status?: StudentStatus;
  query?: string;
}) {
  const sp = new URLSearchParams();
  if (params.classId) sp.set("classId", params.classId);
  if (params.status) sp.set("status", params.status);
  if (params.query) sp.set("query", params.query);
  const qs = sp.toString();
  return qs ? `/students?${qs}` : "/students";
}

export function StudentsView({
  students,
  classes,
  customColumns = [],
  initialBanner = "",
  canManageStudents,
  canManageClasses,
  isTeacher,
  filters,
}: {
  students: StudentListItem[];
  classes: StudentClassOption[];
  customColumns?: string[];
  initialBanner?: string;
  canManageStudents: boolean;
  canManageClasses: boolean;
  isTeacher: boolean;
  filters: { classId?: string; status?: StudentStatus; query?: string };
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [banner, setBanner] = useState(initialBanner);
  const [removingColumn, setRemovingColumn] = useState<string | null>(null);
  const editingStudent = students.find((student) => student.id === editingId);
  const filtered = Boolean(filters.classId || filters.status || filters.query);

  const dynamicGridCols =
    customColumns.length > 0
      ? `7.5rem minmax(11rem,1.4fr) minmax(9rem,1.1fr) minmax(10rem,1.3fr) ${customColumns
          .map(() => "minmax(8.5rem,1fr)")
          .join(" ")} 6.5rem 6rem`
      : "7.5rem minmax(0,1.4fr) minmax(0,1.1fr) minmax(0,1.3fr) 6.5rem 6rem";

  async function handleRemoveCustomColumn(column: string) {
    setRemovingColumn(column);
    try {
      const response = await fetch(
        `/api/students/import?column=${encodeURIComponent(column)}`,
        { method: "DELETE" },
      );
      if (response.ok) {
        setBanner(`Kolom "${column}" disembunyikan dari tabel Data murid.`);
        router.refresh();
      }
    } finally {
      setRemovingColumn(null);
    }
  }

  function handleImported(message: string) {
    setBanner(message);
    router.refresh();
  }

  const activeCount = students.filter((student) => student.status === "ACTIVE").length;
  const inactiveOrGraduatedCount = students.length - activeCount;
  const selectedClass = classes.find((item) => item.id === filters.classId);
  const rphShortcutClass =
    (selectedClass?.learningGroupId ? selectedClass : undefined) ??
    classes.find((item) => item.learningGroupId);

  function openCreateModal() {
    setEditingId(undefined);
    setModalOpen(true);
  }

  function openEditModal(studentId: string) {
    setEditingId(studentId);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(undefined);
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
              Data murid dan kelas
            </h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Pilih kelompok kelas di bawah untuk menyaring murid, penempatan kelas, dan kontak darurat wali.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManageStudents && (
              <>
                <button
                  className="hidden min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 sm:inline-flex sm:text-sm"
                  onClick={() => setImportModalOpen(true)}
                  type="button"
                >
                  Import Excel
                </button>
                <button
                  className="hidden min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105 sm:inline-flex sm:text-sm"
                  onClick={openCreateModal}
                  type="button"
                >
                  <PlusIcon className="size-4" />
                  <span>Tambah murid</span>
                </button>
              </>
            )}
            {canManageClasses && (
              <Link
                className="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 sm:text-sm"
                href="/students/classes"
              >
                Kelola tahun ajaran & kelas
              </Link>
            )}
          </div>
        </header>

        <StatusBanner message={banner} onDismiss={() => setBanner("")} />

        <section
          aria-label="Ringkasan murid"
          className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 md:grid md:grid-cols-4 md:overflow-visible md:pb-0"
        >
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Ditampilkan</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#0F5C58] tabular-nums">{students.length}</p>
          </div>
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Murid aktif</p>
            <p className="mt-0.5 text-lg font-extrabold text-emerald-700 tabular-nums">{activeCount}</p>
          </div>
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Nonaktif / Lulus</p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-700 tabular-nums">{inactiveOrGraduatedCount}</p>
          </div>
          <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs md:min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Kelas</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#0F5C58] tabular-nums">{classes.length}</p>
          </div>
        </section>

        {isTeacher && classes.length === 0 ? (
          <section className="rounded-xl border border-dashed border-stone-300 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">Belum ada kelas yang ditugaskan</h2>
            <p className="mt-1.5 text-sm text-stone-600">
              Minta kepala sekolah menugaskan kelas kepada akun Anda untuk melihat daftar murid.
            </p>
          </section>
        ) : (
          <>
            {classes.length > 0 && (
              <nav
                aria-label="Pilih kelompok kelas"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-300/90 bg-white p-2.5 shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      !filters.classId
                        ? "bg-[#0F5C58] text-white shadow-xs"
                        : "border border-stone-200 bg-[#FAF8F5] text-stone-700 hover:border-teal-300 hover:text-[#0F5C58]"
                    }`}
                    href={buildStudentsHref({ status: filters.status, query: filters.query })}
                  >
                    Semua kelas
                  </Link>
                  {classes.map((item) => {
                    const active = filters.classId === item.id;
                    return (
                      <Link
                        key={item.id}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "bg-[#0F5C58] text-white shadow-xs"
                            : "border border-stone-200 bg-[#FAF8F5] text-stone-700 hover:border-teal-300 hover:text-[#0F5C58]"
                        }`}
                        href={buildStudentsHref({
                          classId: item.id,
                          status: filters.status,
                          query: filters.query,
                        })}
                      >
                        {item.name} ({item.activeStudentCount})
                      </Link>
                    );
                  })}
                </div>
                {rphShortcutClass?.learningGroupId && (
                  <Link
                    className="rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1.5 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-100"
                    href={`/rph?learningGroupId=${rphShortcutClass.learningGroupId}`}
                  >
                    Lihat RPH {rphShortcutClass.learningGroupName} →
                  </Link>
                )}
              </nav>
            )}

            <CollapsibleFilter
              activeCount={[filters.query, filters.classId, filters.status].filter(Boolean).length}
              title="Cari & filter murid"
            >
              <form
                action="/students"
                aria-label="Filter murid"
                className="grid items-end gap-2.5 rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-4"
                method="get"
              >
                <label className="text-xs font-semibold text-slate-700">
                  Cari nama / nomor induk
                  <input
                    className={fieldClass}
                    defaultValue={filters.query ?? ""}
                    name="query"
                    placeholder="Nama atau nomor induk"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Kelas
                  <select className={fieldClass} defaultValue={filters.classId ?? ""} name="classId">
                    <option value="">Semua kelas</option>
                    {classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.academicYearName})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Status
                  <select className={fieldClass} defaultValue={filters.status ?? ""} name="status">
                    <option value="">Semua status</option>
                    {(Object.keys(studentStatusLabels) as StudentStatus[]).map((status) => (
                      <option key={status} value={status}>
                        {studentStatusLabels[status]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex min-h-9 items-center gap-2.5">
                  <button
                    className="min-h-9 cursor-pointer rounded-lg bg-[#0F5C58] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0C4B48]"
                    type="submit"
                  >
                    Terapkan
                  </button>
                  <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/students">
                    Reset
                  </Link>
                </div>
              </form>
            </CollapsibleFilter>

            <section aria-label="Daftar murid" className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-stone-500">
                  {students.length} murid{filtered ? " sesuai filter" : " terdaftar"}.
                </p>
                {customColumns.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                      Kolom Excel:
                    </span>
                    {customColumns.map((column) => (
                      <span
                        key={column}
                        className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F5C58]"
                      >
                        <span>{column}</span>
                        {canManageStudents && (
                          <button
                            aria-label={`Sembunyikan kolom ${column}`}
                            className="cursor-pointer rounded-full p-0.5 text-[#0F5C58]/70 transition hover:bg-teal-100 hover:text-[#0F5C58] disabled:opacity-50"
                            disabled={removingColumn === column}
                            onClick={() => handleRemoveCustomColumn(column)}
                            title={`Sembunyikan kolom ${column}`}
                            type="button"
                          >
                            <CloseIcon className="size-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {students.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 bg-white p-5">
                  <h2 className="text-base font-bold text-slate-900">
                    {filtered ? "Tidak ada murid sesuai filter" : "Belum ada data murid"}
                  </h2>
                  <p className="mt-1.5 text-xs text-stone-600 sm:text-sm">
                    {filtered
                      ? "Pilih kelas lain atau ubah filter pencarian untuk melihat murid lainnya."
                      : "Klik tombol Tambah murid atau Import Excel untuk memasukkan daftar murid."}
                  </p>
                </div>
              ) : (
                <div className="md:overflow-x-auto md:rounded-xl md:border md:border-stone-300 md:bg-white md:shadow-xs">
                  <div
                    className="space-y-2.5 md:grid md:min-w-full md:grid-cols-[var(--students-grid-cols)] md:space-y-0"
                    style={
                      {
                        "--students-grid-cols": dynamicGridCols,
                      } as CSSProperties
                    }
                  >
                    <div
                      aria-hidden="true"
                      className="hidden border-b border-stone-300 bg-stone-100/90 text-[11px] font-bold uppercase tracking-wider text-stone-700 md:col-span-full md:grid md:grid-cols-subgrid md:divide-x md:divide-stone-300/80"
                    >
                      <span className="px-3.5 py-2.5">Nomor induk</span>
                      <span className="px-3.5 py-2.5">Nama & usia</span>
                      <span className="px-3.5 py-2.5">Kelas</span>
                      <span className="px-3.5 py-2.5">Wali & kontak darurat</span>
                      {customColumns.map((column) => (
                        <span key={column} className="truncate px-3.5 py-2.5" title={column}>
                          {column}
                        </span>
                      ))}
                      <span className="px-3.5 py-2.5">Status</span>
                      <span className="px-3.5 py-2.5">Aksi</span>
                    </div>
                    {students.map((student) => (
                      <article
                        key={student.id}
                        className="grid gap-2.5 rounded-xl border border-stone-300 bg-white p-3.5 shadow-xs transition even:md:bg-[#FAF8F5]/80 hover:bg-teal-50/25 md:col-span-full md:grid-cols-subgrid md:gap-0 md:divide-x md:divide-stone-200 md:rounded-none md:border-0 md:border-b md:border-stone-200 last:md:border-b-0 md:p-0 md:shadow-none"
                      >
                        <p className="font-mono text-xs font-semibold text-[#0F5C58] md:flex md:items-center md:px-3.5 md:py-2.5">
                          {student.studentNumber}
                        </p>
                        <div className="min-w-0 break-words md:flex md:flex-col md:justify-center md:px-3.5 md:py-2.5">
                          <h3 className="text-sm font-bold text-slate-900">{student.name}</h3>
                          <p className="text-xs text-stone-500">
                            {student.birthDate ? `${student.birthDate} · ${student.ageLabel}` : student.ageLabel}
                          </p>
                        </div>
                        <p className="text-xs font-medium text-slate-700 md:flex md:items-center md:px-3.5 md:py-2.5 sm:text-sm">
                          {student.activeClass
                            ? `${student.activeClass.className} (${student.activeClass.academicYearName})`
                            : "Belum ditempatkan"}
                        </p>
                        <div className="min-w-0 break-words text-xs md:flex md:flex-col md:justify-center md:px-3.5 md:py-2.5 sm:text-sm">
                          <p className="font-semibold text-slate-800">{student.guardianName}</p>
                          <p className="font-mono text-xs text-stone-600">{student.emergencyPhone}</p>
                        </div>
                        {customColumns.map((column) => (
                          <div
                            key={column}
                            className="min-w-0 break-words text-xs text-slate-700 md:flex md:items-center md:px-3.5 md:py-2.5"
                          >
                            <span className="font-semibold text-stone-500 md:hidden">{column}: </span>
                            <span>{student.customData?.[column] || "—"}</span>
                          </div>
                        ))}
                        <div className="md:flex md:items-center md:px-3.5 md:py-2.5">
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusPillClass[student.status]}`}>
                            {studentStatusLabels[student.status]}
                          </span>
                        </div>
                        <div className="md:flex md:items-center md:px-3.5 md:py-2.5">
                          {canManageStudents ? (
                            <button
                              className="min-h-8 cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-[#0F5C58] transition hover:border-teal-400 hover:bg-teal-50"
                              onClick={() => openEditModal(student.id)}
                              type="button"
                            >
                              Ubah
                            </button>
                          ) : (
                            <span className="text-xs text-stone-400">Lihat saja</span>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {canManageStudents && (
          <>
            <MobileActionBar>
              <button
                className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58]"
                onClick={() => setImportModalOpen(true)}
                type="button"
              >
                Import Excel
              </button>
              <button
                className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-xs font-semibold text-white shadow-sm"
                onClick={openCreateModal}
                type="button"
              >
                <PlusIcon className="size-4" />
                <span>Tambah murid</span>
              </button>
            </MobileActionBar>
            <Modal
              description="Catat identitas dasar, kelas aktif, dan kontak darurat wali."
              onClose={closeModal}
              open={modalOpen}
              size="xl"
              title={editingStudent ? `Ubah murid: ${editingStudent.name}` : "Tambah murid baru"}
            >
              <StudentForm
                classes={classes}
                customColumns={customColumns}
                key={editingStudent?.id ?? "new"}
                onDone={(message) => {
                  closeModal();
                  setBanner(message);
                }}
                record={editingStudent}
                requireClass={isTeacher}
              />
            </Modal>
            <StudentImportModal
              classes={classes}
              onClose={() => setImportModalOpen(false)}
              onImported={handleImported}
              open={importModalOpen}
              requireClass={isTeacher}
            />
          </>
        )}
      </div>
    </div>
  );
}
