"use client";

import Link from "next/link";
import { useState } from "react";

import { PlusIcon } from "../ui/icons";
import { MobileActionBar } from "../ui/mobile-controls";
import { Modal, StatusBanner } from "../ui/modal";
import {
  AcademicYearForm,
  ClassTeachersForm,
  SchoolClassForm,
} from "./classes-settings-forms";

type ClassesSettingsProps = {
  academicYears: Array<{
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    isActive: boolean;
    classCount: number;
  }>;
  classes: Array<{
    id: string;
    name: string;
    ageBand: string;
    academicYearId: string;
    academicYearName: string;
    academicYearActive: boolean;
    learningGroupId: string;
    learningGroupName: string | null;
    activeStudentCount: number;
    teachers: Array<{
      membershipId: string;
      isHomeroom: boolean;
      name: string;
      email: string;
    }>;
  }>;
  learningGroups: Array<{ id: string; name: string; ageBand: string }>;
  teachers: Array<{ membershipId: string; name: string; email: string }>;
};

const sectionClass = "rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs sm:p-5";
const recordClass = "flex flex-col justify-between rounded-xl border border-stone-300/80 bg-[#FAF8F5]/80 p-3.5";
const addButtonClass =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105";
const editClass =
  "min-h-10 cursor-pointer rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F5C58] transition hover:border-teal-300 hover:bg-teal-50";

export function ClassesSettings({
  academicYears,
  classes,
  learningGroups,
  teachers,
}: ClassesSettingsProps) {
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yearId, setYearId] = useState<string>();
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [classId, setClassId] = useState<string>();
  const [banner, setBanner] = useState("");

  const editingYear = academicYears.find((year) => year.id === yearId);
  const editingClass = classes.find((item) => item.id === classId);

  function openYearModal(id?: string) {
    setYearId(id);
    setYearModalOpen(true);
  }

  function openClassModal(id?: string) {
    setClassId(id);
    setClassModalOpen(true);
  }

  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/students">
              ← Kembali ke Data murid
            </Link>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Tahun ajaran dan kelas
            </h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Atur tahun ajaran, kelas, hubungan ke kelompok belajar RPH, serta penugasan wali kelas.
            </p>
          </div>
          <div className="hidden flex-wrap items-center gap-3 sm:flex">
            <button
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-50"
              onClick={() => openYearModal()}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Tambah tahun ajaran</span>
            </button>
            <button
              className={addButtonClass}
              onClick={() => openClassModal()}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Tambah kelas</span>
            </button>
          </div>
        </header>

        <StatusBanner message={banner} onDismiss={() => setBanner("")} />

        <section className={sectionClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Tahun ajaran</h2>
              <p className="mt-0.5 text-sm text-stone-600">
                {academicYears.length} tahun ajaran tersimpan.
              </p>
            </div>
            <button
              className={editClass}
              onClick={() => openYearModal()}
              type="button"
            >
              + Tahun ajaran baru
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {academicYears.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-stone-300 bg-[#FAF8F5] p-5 text-sm text-stone-600 sm:col-span-2 lg:col-span-3">
                Belum ada tahun ajaran.
              </p>
            ) : (
              academicYears.map((year) => (
                <article className={recordClass} key={year.id}>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-900">{year.name}</h3>
                      {year.isActive && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                          Aktif
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-stone-600">
                      {year.classCount} kelas
                      {year.startsAt && year.endsAt ? ` · ${year.startsAt} s.d. ${year.endsAt}` : ""}
                    </p>
                  </div>
                  <div className="mt-4">
                    <button
                      className={editClass}
                      onClick={() => openYearModal(year.id)}
                      type="button"
                    >
                      Ubah tahun ajaran
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>

        <section className={sectionClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Kelas dan wali kelas</h2>
              <p className="mt-0.5 text-sm text-stone-600">
                {classes.length} kelas tersimpan.
              </p>
            </div>
            <button
              className={editClass}
              onClick={() => openClassModal()}
              type="button"
            >
              + Kelas baru
            </button>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {classes.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-stone-300 bg-[#FAF8F5] p-5 text-sm text-stone-600 md:col-span-2 xl:col-span-3">
                Belum ada kelas.
              </p>
            ) : (
              classes.map((item) => (
                <article className={recordClass} key={item.id}>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-900">{item.name}</h3>
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-[#0F5C58] ring-1 ring-teal-200/70">
                        {item.academicYearName}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-stone-600">
                      Usia {item.ageBand} · {item.activeStudentCount} murid aktif
                    </p>
                    <p className="mt-1 text-xs text-stone-500">
                      Kelompok RPH: {item.learningGroupName ?? "Belum dihubungkan"}
                    </p>
                    <div className="mt-3">
                      <button
                        className={editClass}
                        onClick={() => openClassModal(item.id)}
                        type="button"
                      >
                        Ubah kelas
                      </button>
                    </div>
                  </div>
                  <ClassTeachersForm
                    key={item.id}
                    schoolClass={item}
                    teachers={teachers}
                  />
                </article>
              ))
            )}
          </div>
        </section>

        <MobileActionBar>
          <button
            className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F5C58]"
            onClick={() => openYearModal()}
            type="button"
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>Tambah tahun ajaran</span>
          </button>
          <button
            className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-3 py-2 text-xs font-semibold text-white shadow-sm"
            onClick={() => openClassModal()}
            type="button"
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>Tambah kelas</span>
          </button>
        </MobileActionBar>

        <Modal
          description="Tentukan nama tahun ajaran, rentang tanggal, dan status aktif."
          onClose={() => {
            setYearModalOpen(false);
            setYearId(undefined);
          }}
          open={yearModalOpen}
          size="md"
          title={editingYear ? `Ubah tahun ajaran: ${editingYear.name}` : "Tahun ajaran baru"}
        >
          <AcademicYearForm
            key={editingYear?.id ?? "new-year"}
            onDone={(message) => {
              setYearModalOpen(false);
              setYearId(undefined);
              setBanner(message);
            }}
            record={editingYear}
          />
        </Modal>

        <Modal
          description="Hubungkan kelas dengan tahun ajaran dan kelompok belajar RPH."
          onClose={() => {
            setClassModalOpen(false);
            setClassId(undefined);
          }}
          open={classModalOpen}
          size="md"
          title={editingClass ? `Ubah kelas: ${editingClass.name}` : "Kelas baru"}
        >
          <SchoolClassForm
            academicYears={academicYears}
            key={editingClass?.id ?? `new-class-${academicYears.find((year) => year.isActive)?.id ?? ""}`}
            learningGroups={learningGroups}
            onDone={(message) => {
              setClassModalOpen(false);
              setClassId(undefined);
              setBanner(message);
            }}
            record={editingClass}
          />
        </Modal>
      </div>
    </div>
  );
}
