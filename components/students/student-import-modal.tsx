"use client";

import { useState, type ChangeEvent } from "react";

import type { StudentColumnMapping, StudentCoreField } from "../../lib/students/excel";
import type { StudentClassOption } from "../../lib/students/students";
import { Modal } from "../ui/modal";

type PreviewSheet = {
  name: string;
  rowCount: number;
  headers: string[];
  suggestedMapping: StudentColumnMapping;
  suggestedExtraColumns: string[];
  previewRows: Array<Record<string, string>>;
};

const coreFieldLabels: Array<{
  key: StudentCoreField;
  label: string;
  required?: boolean;
  emptyOption: string;
}> = [
  { key: "name", label: "Nama lengkap murid", required: true, emptyOption: "Pilih kolom nama..." },
  { key: "studentNumber", label: "Nomor induk / NIS", emptyOption: "Buat otomatis jika kosong" },
  { key: "birthDate", label: "Tanggal lahir", emptyOption: "Tidak ada / kosongkan" },
  { key: "className", label: "Kelas / kelompok", emptyOption: "Gunakan kelas default di bawah" },
  { key: "guardianName", label: "Nama wali", emptyOption: "Isi '-' jika tidak ada" },
  { key: "emergencyPhone", label: "Kontak darurat wali", emptyOption: "Isi '-' jika tidak ada" },
  { key: "status", label: "Status murid", emptyOption: "Default: Aktif" },
];

const selectClass =
  "mt-1 min-h-9 w-full rounded-lg border border-stone-300 bg-[#FAF8F5]/70 px-3 py-1.5 text-sm text-slate-900 outline-none transition focus:border-[#0F5C58] focus:bg-white";

export function StudentImportModal({
  open,
  onClose,
  classes,
  requireClass,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  classes: StudentClassOption[];
  requireClass: boolean;
  onImported: (message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<PreviewSheet[]>([]);
  const [selectedSheetName, setSelectedSheetName] = useState("");
  const [mapping, setMapping] = useState<StudentColumnMapping>({});
  const [extraColumns, setExtraColumns] = useState<string[]>([]);
  const [defaultClassId, setDefaultClassId] = useState(
    requireClass ? classes[0]?.id ?? "" : "",
  );
  const [duplicateStrategy, setDuplicateStrategy] = useState<"update" | "skip">("update");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const activeSheet =
    sheets.find((sheet) => sheet.name === selectedSheetName) ?? sheets[0] ?? null;

  const mappedHeaderSet = new Set(
    Object.values(mapping).filter((value): value is string => Boolean(value)),
  );
  const availableExtraHeaders = activeSheet
    ? activeSheet.headers.filter((header) => !mappedHeaderSet.has(header))
    : [];

  function applySheetDefaults(sheet: PreviewSheet) {
    setSelectedSheetName(sheet.name);
    setMapping(sheet.suggestedMapping);
    setExtraColumns(sheet.suggestedExtraColumns);
  }

  function resetState() {
    setFile(null);
    setSheets([]);
    setSelectedSheetName("");
    setMapping({});
    setExtraColumns([]);
    setDefaultClassId(requireClass ? classes[0]?.id ?? "" : "");
    setDuplicateStrategy("update");
    setLoadingPreview(false);
    setSubmitting(false);
    setError("");
  }

  function handleClose() {
    if (submitting) return;
    resetState();
    onClose();
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    setError("");
    setSheets([]);
    if (!picked) {
      setFile(null);
      return;
    }

    setFile(picked);
    setLoadingPreview(true);
    try {
      const formData = new FormData();
      formData.append("file", picked);
      const response = await fetch("/api/students/import/preview", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as {
        error?: string;
        sheets?: PreviewSheet[];
      };

      if (!response.ok || !payload.sheets?.length) {
        throw new Error(payload.error ?? "File Excel tidak dapat dibaca.");
      }

      setSheets(payload.sheets);
      applySheetDefaults(payload.sheets[0]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal membaca struktur tabel Excel.",
      );
      setFile(null);
    } finally {
      setLoadingPreview(false);
    }
  }

  function handleMappingChange(field: StudentCoreField, header: string) {
    const nextValue = header || null;
    setMapping((prev) => ({ ...prev, [field]: nextValue }));
    if (nextValue) {
      setExtraColumns((prev) => prev.filter((item) => item !== nextValue));
    }
  }

  function toggleExtraColumn(header: string) {
    setExtraColumns((prev) =>
      prev.includes(header)
        ? prev.filter((item) => item !== header)
        : [...prev, header],
    );
  }

  async function handleImport() {
    if (!file || !activeSheet) return;
    if (!mapping.name) {
      setError("Pilih kolom yang berisi Nama lengkap murid terlebih dahulu.");
      return;
    }
    if (requireClass && !defaultClassId && !mapping.className) {
      setError("Guru wajib memilih kelas default penempatan murid.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const config = {
        sheetName: activeSheet.name,
        mapping: {
          studentNumber: mapping.studentNumber ?? null,
          name: mapping.name,
          birthDate: mapping.birthDate ?? null,
          guardianName: mapping.guardianName ?? null,
          emergencyPhone: mapping.emergencyPhone ?? null,
          className: mapping.className ?? null,
          status: mapping.status ?? null,
        },
        extraColumns: extraColumns.filter((col) => !mappedHeaderSet.has(col)),
        defaultClassId: defaultClassId || null,
        duplicateStrategy,
      };

      const formData = new FormData();
      formData.append("file", file);
      formData.append("config", JSON.stringify(config));

      const response = await fetch("/api/students/import", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as {
        error?: string;
        result?: {
          createdCount: number;
          updatedCount: number;
          skippedCount: number;
          customColumns: string[];
          warnings: string[];
        };
      };

      if (!response.ok || !payload.result) {
        throw new Error(payload.error ?? "Impor data murid gagal dijalankan.");
      }

      const { createdCount, updatedCount, skippedCount, warnings } = payload.result;
      const summaryParts = [
        `${createdCount} murid baru ditambahkan`,
        updatedCount > 0 ? `${updatedCount} diperbarui` : null,
        skippedCount > 0 ? `${skippedCount} dilewati` : null,
      ].filter(Boolean);
      const warningNote =
        warnings.length > 0 ? ` Catatan: ${warnings[0]}` : "";

      resetState();
      onClose();
      onImported(`Impor Excel selesai: ${summaryParts.join(", ")}.${warningNote}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Terjadi kesalahan saat mengimpor data murid.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      description="Unggah file .xlsx atau .csv dengan susunan kolom bebas. Kolom tambahan otomatis muncul di tabel Data murid."
      onClose={handleClose}
      open={open}
      size="xl"
      title="Import data murid dari Excel"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-[#FAF8F5] p-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-slate-900 sm:text-sm">
              1. Pilih berkas Excel (.xlsx / .csv)
            </p>
            <p className="text-xs text-stone-600">
              Susunan kolom bebas—kolom di luar format standar tetap tersimpan sebagai kolom dinamis sekolah.
            </p>
          </div>
          <a
            className="inline-flex min-h-9 items-center rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50"
            download="template-data-murid-sisakti.xlsx"
            href="/api/students/import"
          >
            Unduh contoh template (.xlsx)
          </a>
        </div>

        <label className="block rounded-xl border-2 border-dashed border-stone-300 bg-white p-4 text-center transition hover:border-[#0F5C58]/60">
          <input
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="block w-full cursor-pointer text-xs text-stone-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#0F5C58] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#0C4B48]"
            disabled={loadingPreview || submitting}
            onChange={handleFileChange}
            type="file"
          />
          {loadingPreview && (
            <p className="mt-2 text-xs font-semibold text-[#0F5C58]">
              Membaca header dan baris pratinjau…
            </p>
          )}
        </label>

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700" role="alert">
            {error}
          </p>
        )}

        {activeSheet && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs font-bold text-slate-900 sm:text-sm">
                  2. Sesuaikan pemetaan kolom
                </p>
                <p className="text-xs text-stone-600">
                  Terbaca <span className="font-semibold text-[#0F5C58]">{activeSheet.rowCount}</span> baris murid dan{" "}
                  <span className="font-semibold text-[#0F5C58]">{activeSheet.headers.length}</span> kolom.
                </p>
              </div>
              {sheets.length > 1 && (
                <label className="text-xs font-medium text-slate-700">
                  Sheet:
                  <select
                    className="ml-2 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
                    onChange={(event) => {
                      const nextSheet = sheets.find((s) => s.name === event.target.value);
                      if (nextSheet) applySheetDefaults(nextSheet);
                    }}
                    value={activeSheet.name}
                  >
                    {sheets.map((sheet) => (
                      <option key={sheet.name} value={sheet.name}>
                        {sheet.name} ({sheet.rowCount} baris)
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {coreFieldLabels.map((field) => (
                <label
                  key={field.key}
                  className="block text-xs font-medium text-slate-800"
                >
                  <span>
                    {field.label}
                    {field.required && <span className="ml-1 text-red-600">*</span>}
                  </span>
                  <select
                    className={selectClass}
                    onChange={(event) => handleMappingChange(field.key, event.target.value)}
                    value={mapping[field.key] ?? ""}
                  >
                    <option value="">{field.emptyOption}</option>
                    {activeSheet.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </label>
              ))}

              <label className="block text-xs font-medium text-slate-800">
                Kelas default penempatan
                <select
                  className={selectClass}
                  onChange={(event) => setDefaultClassId(event.target.value)}
                  value={defaultClassId}
                >
                  {!requireClass && <option value="">Tanpa kelas default</option>}
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.academicYearName})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-800">
                Jika nomor induk sudah terdaftar
                <select
                  className={selectClass}
                  onChange={(event) =>
                    setDuplicateStrategy(event.target.value as "update" | "skip")
                  }
                  value={duplicateStrategy}
                >
                  <option value="update">Perbarui data & kolom tambahan</option>
                  <option value="skip">Lewati baris duplikat</option>
                </select>
              </label>
            </div>

            {availableExtraHeaders.length > 0 && (
              <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/45 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      3. Kolom tambahan dinamis ({extraColumns.length} dipilih)
                    </p>
                    <p className="text-xs text-stone-600">
                      Centang kolom dari Excel yang ingin langsung ditampilkan di tabel Data murid.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      className="cursor-pointer text-xs font-semibold text-[#0F5C58] hover:underline"
                      onClick={() => setExtraColumns(availableExtraHeaders)}
                      type="button"
                    >
                      Pilih semua
                    </button>
                    <button
                      className="cursor-pointer text-xs font-semibold text-stone-600 hover:underline"
                      onClick={() => setExtraColumns([])}
                      type="button"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableExtraHeaders.map((header) => {
                    const checked = extraColumns.includes(header);
                    return (
                      <label
                        key={header}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          checked
                            ? "border-[#0F5C58] bg-white text-[#0F5C58] shadow-2xs"
                            : "border-stone-300 bg-white/70 text-stone-700"
                        }`}
                      >
                        <input
                          checked={checked}
                          className="accent-[#0F5C58]"
                          onChange={() => toggleExtraColumn(header)}
                          type="checkbox"
                        />
                        <span>{header}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-bold text-slate-900">
                Pratinjau {Math.min(5, activeSheet.previewRows.length)} baris pertama
              </p>
              <div className="max-h-52 overflow-auto rounded-xl border border-stone-200 bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-stone-100 text-[11px] font-bold uppercase tracking-wide text-stone-700">
                    <tr>
                      {activeSheet.headers.map((header) => (
                        <th
                          key={header}
                          className="border-b border-r border-stone-200 px-3 py-2 whitespace-nowrap last:border-r-0"
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {activeSheet.previewRows.map((row, idx) => (
                      <tr key={idx} className="even:bg-[#FAF8F5]">
                        {activeSheet.headers.map((header) => (
                          <td
                            key={header}
                            className="border-r border-stone-200 px-3 py-1.5 whitespace-nowrap text-slate-800 last:border-r-0"
                          >
                            {row[header] || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-stone-200 pt-3">
              <button
                className="min-h-10 cursor-pointer rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-50"
                disabled={submitting}
                onClick={handleClose}
                type="button"
              >
                Batal
              </button>
              <button
                className="min-h-10 cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60 sm:text-sm"
                disabled={submitting || !mapping.name}
                onClick={handleImport}
                type="button"
              >
                {submitting
                  ? "Mengimpor data…"
                  : `Mulai impor ${activeSheet.rowCount} murid`}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
