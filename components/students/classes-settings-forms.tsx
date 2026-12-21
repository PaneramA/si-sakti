"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import {
  saveAcademicYear,
  saveSchoolClass,
  setClassTeachers,
} from "../../app/(protected)/students/actions";
import { FormFeedback, type FeedbackState as Feedback } from "../ui/form-feedback";
import { fieldClass, primaryButtonClass as buttonClass } from "../ui/styles";

export function AcademicYearForm({
  record,
  onDone,
}: {
  record?: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    isActive: boolean;
  };
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        await saveAcademicYear({
          id: record?.id,
          name: String(data.get("name") ?? ""),
          startsAt: String(data.get("startsAt") ?? "") || null,
          endsAt: String(data.get("endsAt") ?? "") || null,
          isActive: data.get("isActive") === "on",
        });
        if (!record) form.reset();
        const message = "Tahun ajaran berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Tahun ajaran gagal disimpan.",
          failed: true,
        });
      }
    });
  }

  return (
    <form
      aria-label={record ? "Ubah tahun ajaran" : "Tahun ajaran baru"}
      className="space-y-4"
      onSubmit={submit}
    >
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-name`}>
          Nama tahun ajaran
          <input
            className={fieldClass}
            defaultValue={record?.name}
            id={`${id}-name`}
            maxLength={40}
            name="name"
            placeholder="Contoh: 2026/2027"
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-start`}>
            Tanggal mulai
            <input
              className={fieldClass}
              defaultValue={record?.startsAt}
              id={`${id}-start`}
              name="startsAt"
              type="date"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-end`}>
            Tanggal selesai
            <input
              className={fieldClass}
              defaultValue={record?.endsAt}
              id={`${id}-end`}
              name="endsAt"
              type="date"
            />
          </label>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-800">
          <input
            defaultChecked={record?.isActive ?? true}
            name="isActive"
            type="checkbox"
          />
          Jadikan tahun ajaran aktif
        </label>
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : "Simpan tahun ajaran"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function SchoolClassForm({
  academicYears,
  learningGroups,
  record,
  onDone,
}: {
  academicYears: Array<{ id: string; name: string; isActive: boolean }>;
  learningGroups: Array<{ id: string; name: string; ageBand: string }>;
  record?: {
    id: string;
    name: string;
    ageBand: string;
    academicYearId: string;
    learningGroupId: string;
  };
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });
  const defaultYearId =
    record?.academicYearId ??
    academicYears.find((year) => year.isActive)?.id ??
    academicYears[0]?.id ??
    "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        await saveSchoolClass({
          id: record?.id,
          academicYearId: String(data.get("academicYearId") ?? ""),
          learningGroupId: String(data.get("learningGroupId") ?? "") || null,
          name: String(data.get("name") ?? ""),
          ageBand: String(data.get("ageBand") ?? ""),
        });
        if (!record) form.reset();
        const message = "Kelas berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Kelas gagal disimpan.",
          failed: true,
        });
      }
    });
  }

  return (
    <form
      aria-label={record ? "Ubah kelas" : "Kelas baru"}
      className="space-y-4"
      onSubmit={submit}
    >
      <fieldset className="min-w-0 space-y-4" disabled={pending || academicYears.length === 0}>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-year`}>
          Tahun ajaran
          <select
            className={fieldClass}
            defaultValue={defaultYearId}
            id={`${id}-year`}
            name="academicYearId"
            required
          >
            {academicYears.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isActive ? " (Aktif)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-name`}>
          Nama kelas
          <input
            className={fieldClass}
            defaultValue={record?.name}
            id={`${id}-name`}
            maxLength={120}
            name="name"
            placeholder="Contoh: Kelompok B1"
            required
          />
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-age`}>
          Rentang usia
          <input
            className={fieldClass}
            defaultValue={record?.ageBand}
            id={`${id}-age`}
            maxLength={80}
            name="ageBand"
            placeholder="Contoh: 5–6 tahun"
            required
          />
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-group`}>
          Kelompok belajar RPH (opsional)
          <select
            className={fieldClass}
            defaultValue={record?.learningGroupId ?? ""}
            id={`${id}-group`}
            name="learningGroupId"
          >
            <option value="">Buat / hubungkan otomatis sesuai nama kelas</option>
            {learningGroups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name} ({group.ageBand})
              </option>
            ))}
          </select>
        </label>
        <button className={buttonClass} disabled={pending || academicYears.length === 0} type="submit">
          {pending ? "Menyimpan…" : "Simpan kelas"}
        </button>
      </fieldset>
      {academicYears.length === 0 && (
        <p className="text-xs text-slate-600">Buat tahun ajaran terlebih dahulu sebelum membuat kelas.</p>
      )}
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function ClassTeachersForm({
  schoolClass,
  teachers,
}: {
  schoolClass: {
    id: string;
    name: string;
    teachers: Array<{ membershipId: string; isHomeroom: boolean }>;
  };
  teachers: Array<{ membershipId: string; name: string; email: string }>;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(
    schoolClass.teachers.map((item) => item.membershipId),
  );
  const [homeroomId, setHomeroomId] = useState<string>(
    schoolClass.teachers.find((item) => item.isHomeroom)?.membershipId ??
      schoolClass.teachers[0]?.membershipId ??
      "",
  );
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });

  function toggleTeacher(membershipId: string) {
    setSelectedIds((current) => {
      const next = current.includes(membershipId)
        ? current.filter((id) => id !== membershipId)
        : [...current, membershipId];
      if (!next.includes(homeroomId)) {
        setHomeroomId(next[0] ?? "");
      }
      return next;
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback({ message: "", failed: false });
    startTransition(async () => {
      try {
        await setClassTeachers({
          classId: schoolClass.id,
          teacherMembershipIds: selectedIds,
          homeroomMembershipId: selectedIds.includes(homeroomId)
            ? homeroomId
            : selectedIds[0] ?? null,
        });
        setFeedback({ message: "Penugasan guru kelas berhasil disimpan.", failed: false });
      } catch {
        setFeedback({ message: "Penugasan guru gagal disimpan.", failed: true });
      }
    });
  }

  return (
    <form
      aria-label={`Penugasan guru ${schoolClass.name}`}
      className="mt-4 space-y-3 border-t border-slate-200 pt-3"
      onSubmit={submit}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        Guru kelas
      </p>
      {teachers.length === 0 ? (
        <p className="text-xs text-slate-500">Belum ada akun guru di sekolah ini.</p>
      ) : (
        <div className="space-y-2">
          {teachers.map((teacher) => {
            const checked = selectedIds.includes(teacher.membershipId);
            return (
              <label
                key={teacher.membershipId}
                className="flex items-center justify-between gap-2 text-sm text-slate-800"
              >
                <span className="flex items-center gap-2">
                  <input
                    checked={checked}
                    disabled={pending}
                    onChange={() => toggleTeacher(teacher.membershipId)}
                    type="checkbox"
                  />
                  {teacher.name}
                </span>
                {checked && (
                  <span className="flex items-center gap-1 text-xs text-blue-700">
                    <input
                      checked={homeroomId === teacher.membershipId}
                      disabled={pending}
                      name={`homeroom-${schoolClass.id}`}
                      onChange={() => setHomeroomId(teacher.membershipId)}
                      type="radio"
                    />
                    Wali
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}
      <button
        className="min-h-11 cursor-pointer rounded-xl border border-[#0F5C58] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 disabled:opacity-60"
        disabled={pending || teachers.length === 0}
        type="submit"
      >
        {pending ? "Menyimpan…" : "Simpan guru kelas"}
      </button>
      <FormFeedback feedback={feedback} />
    </form>
  );
}
