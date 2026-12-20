"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import type { StudentStatus } from "@prisma/client";

import { saveStudent } from "../../app/(protected)/students/actions";
import type { StudentClassOption, StudentListItem } from "../../lib/students/students";
import { fieldClass, primaryButtonClass as buttonClass } from "../ui/styles";

const studentStatusLabels: Record<StudentStatus, string> = {
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
  GRADUATED: "Lulus",
};

export function StudentForm({
  classes,
  customColumns = [],
  record,
  requireClass,
  onDone,
}: {
  classes: StudentClassOption[];
  customColumns?: string[];
  record?: StudentListItem;
  requireClass: boolean;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    const customData: Record<string, string> = {};
    for (const column of customColumns) {
      customData[column] = String(data.get(`custom:${column}`) ?? "").trim();
    }

    startTransition(async () => {
      try {
        await saveStudent({
          id: record?.id,
          studentNumber: String(data.get("studentNumber") ?? ""),
          name: String(data.get("name") ?? ""),
          birthDate: String(data.get("birthDate") ?? ""),
          guardianName: String(data.get("guardianName") ?? ""),
          emergencyPhone: String(data.get("emergencyPhone") ?? ""),
          status: String(data.get("status") ?? "ACTIVE") as StudentStatus,
          classId: String(data.get("classId") ?? "") || null,
          ...(customColumns.length > 0 ? { customData } : {}),
        });
        if (!record) form.reset();
        const message = "Data murid berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        const message =
          error instanceof Error && error.message
            ? error.message
            : "Data murid gagal disimpan. Periksa isian dan coba lagi.";
        setFeedback({ message, failed: true });
      }
    });
  }

  return (
    <form
      aria-label={record ? `Ubah murid ${record.name}` : "Tambah murid baru"}
      className="space-y-4"
      onSubmit={submit}
    >
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-number`}>
            Nomor induk
            <input
              className={fieldClass}
              defaultValue={record?.studentNumber}
              id={`${id}-number`}
              maxLength={40}
              name="studentNumber"
              placeholder="Contoh: 2026-003"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-name`}>
            Nama lengkap murid
            <input
              className={fieldClass}
              defaultValue={record?.name}
              id={`${id}-name`}
              maxLength={120}
              name="name"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-birth`}>
            Tanggal lahir
            <input
              className={fieldClass}
              defaultValue={record?.birthDate ?? ""}
              id={`${id}-birth`}
              name="birthDate"
              type="date"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-status`}>
            Status murid
            <select
              className={fieldClass}
              defaultValue={record?.status ?? "ACTIVE"}
              id={`${id}-status`}
              name="status"
            >
              {(Object.keys(studentStatusLabels) as StudentStatus[]).map((status) => (
                <option key={status} value={status}>
                  {studentStatusLabels[status]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-guardian`}>
            Nama wali
            <input
              className={fieldClass}
              defaultValue={record?.guardianName}
              id={`${id}-guardian`}
              maxLength={120}
              name="guardianName"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-phone`}>
            Kontak darurat wali
            <input
              className={fieldClass}
              defaultValue={record?.emergencyPhone}
              id={`${id}-phone`}
              maxLength={32}
              minLength={1}
              name="emergencyPhone"
              placeholder="Contoh: 081234567890"
              required
            />
          </label>
        </div>
        {customColumns.length > 0 && (
          <div className="space-y-3 rounded-xl border border-stone-200 bg-[#FAF8F5]/70 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-stone-600">
              Kolom tambahan sekolah
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {customColumns.map((column, idx) => (
                <label
                  key={column}
                  className="block text-sm font-medium text-slate-800"
                  htmlFor={`${id}-custom-${idx}`}
                >
                  {column}
                  <input
                    className={fieldClass}
                    defaultValue={record?.customData?.[column] ?? ""}
                    id={`${id}-custom-${idx}`}
                    maxLength={500}
                    name={`custom:${column}`}
                  />
                </label>
              ))}
            </div>
          </div>
        )}
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-class`}>
          Kelas aktif
          <select
            className={fieldClass}
            defaultValue={record?.activeClass?.classId ?? (requireClass ? classes[0]?.id ?? "" : "")}
            id={`${id}-class`}
            name="classId"
            required={requireClass}
          >
            {!requireClass && <option value="">Belum ditempatkan</option>}
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.academicYearName})
              </option>
            ))}
          </select>
        </label>
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : record ? "Simpan perubahan murid" : "Simpan murid"}
        </button>
      </fieldset>
      {feedback.message && (
        <p
          className={`text-sm ${feedback.failed ? "text-red-700" : "text-emerald-700"}`}
          role={feedback.failed ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}
    </form>
  );
}
