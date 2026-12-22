"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  ACTIVITY_TIME_OPTIONS,
  MAX_ACTIVITY_ROWS,
  type RphActivityItem,
} from "../../lib/rph/activities";
import { PlusIcon } from "../ui/icons";

const rowControlClass =
  "min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-2xs outline-none transition placeholder:text-stone-400 focus:border-[#0F5C58] focus:ring-3 focus:ring-teal-500/15 disabled:opacity-60";

const zoneTones = {
  amber: {
    border: "border-l-amber-500",
    pill: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80",
  },
  teal: {
    border: "border-l-[#0F5C58]",
    pill: "bg-teal-50 text-[#0F5C58] ring-1 ring-teal-200/80",
  },
  slate: {
    border: "border-l-indigo-500",
    pill: "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200/80",
  },
} as const;

export function RphActivityRows({
  label,
  subtitle,
  tone = "teal",
  namePrefix,
  items,
  disabled = false,
  maxItems = MAX_ACTIVITY_ROWS,
  allowRowImages = false,
  onUploadRowImage,
  onRemoveRowImage,
  onChange,
}: {
  label: string;
  subtitle?: string;
  tone?: keyof typeof zoneTones;
  namePrefix: string;
  items: RphActivityItem[];
  disabled?: boolean;
  maxItems?: number;
  allowRowImages?: boolean;
  onUploadRowImage?: (rowIndex: number, file: File) => Promise<{ fileId: string }>;
  onRemoveRowImage?: (
    rowIndex: number,
    fileId: string,
    mode?: "photo-only" | "delete-row",
  ) => void | Promise<void>;
  onChange: (items: RphActivityItem[]) => void;
}) {
  const displayRows = useMemo<RphActivityItem[]>(
    () => (items.length > 0 ? items : [{ time: "", activity: "" }]),
    [items],
  );
  const latestRowsRef = useRef(displayRows);
  useEffect(() => {
    latestRowsRef.current = displayRows;
  }, [displayRows]);

  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const [uploadingRows, setUploadingRows] = useState<Set<number>>(() => new Set());
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});

  const filledCount = displayRows.filter(
    (row) => row.activity.trim() !== "" || Boolean(row.imageFileId),
  ).length;
  const toneStyle = zoneTones[tone];

  function updateRow(index: number, patch: Partial<RphActivityItem>) {
    onChange(
      latestRowsRef.current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    );
  }

  function removeRow(index: number) {
    const target = latestRowsRef.current[index];
    setRowErrors((prev) => {
      const next: Record<number, string> = {};
      for (const [key, message] of Object.entries(prev)) {
        const numericKey = Number(key);
        if (numericKey < index) next[numericKey] = message;
        else if (numericKey > index) next[numericKey - 1] = message;
      }
      return next;
    });
    if (target?.imageFileId && onRemoveRowImage) {
      void onRemoveRowImage(index, target.imageFileId, "delete-row");
      return;
    }
    if (latestRowsRef.current.length <= 1) {
      onChange([]);
      return;
    }
    onChange(latestRowsRef.current.filter((_, rowIndex) => rowIndex !== index));
  }

  async function handleFileSelect(index: number, file: File | undefined) {
    if (!file || !onUploadRowImage) return;
    setUploadingRows((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
    setRowErrors((prev) => {
      if (!(index in prev)) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });
    try {
      await onUploadRowImage(index, file);
    } catch (error) {
      setRowErrors((prev) => ({
        ...prev,
        [index]:
          error instanceof Error
            ? error.message
            : "Foto gagal diunggah. Coba pilih gambar lain.",
      }));
    } finally {
      setUploadingRows((prev) => {
        if (!prev.has(index)) return prev;
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  }

  return (
    <fieldset
      aria-label={label}
      className={`min-w-0 space-y-3 rounded-2xl border border-stone-200/95 border-l-4 ${toneStyle.border} bg-[#FAF8F5]/80 p-3.5 shadow-2xs sm:p-4`}
      disabled={disabled}
    >
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">{label}</p>
          {subtitle && (
            <p className="mt-0.5 text-xs text-stone-500">{subtitle}</p>
          )}
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${toneStyle.pill}`}>
          {filledCount > 0 ? `${filledCount} kegiatan` : "Belum diisi"}
        </span>
      </div>
      <div className="space-y-2.5">
        {displayRows.map((row, index) => {
          const hasLegacyCustomTime =
            Boolean(row.time) && !ACTIVITY_TIME_OPTIONS.includes(row.time);
          const isSingleBlankRow =
            displayRows.length === 1 &&
            !row.time &&
            !row.activity &&
            !row.imageFileId;
          const isRowUploading = uploadingRows.has(index);
          const rowError = rowErrors[index];

          return (
            <div
              className="space-y-2 rounded-xl border border-stone-200/80 bg-white/85 p-2 sm:p-2.5"
              key={`${namePrefix}-${index}`}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[8.75rem_minmax(0,1fr)_auto]">
                <select
                  aria-label={`Jam ${label} ${index + 1}`}
                  className={rowControlClass}
                  name={`${namePrefix}Time`}
                  onChange={(event) => updateRow(index, { time: event.target.value })}
                  value={row.time}
                >
                  <option value="">Tanpa jam</option>
                  {hasLegacyCustomTime && (
                    <option value={row.time}>{row.time}</option>
                  )}
                  {ACTIVITY_TIME_OPTIONS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>

                <input
                  aria-label={`Uraian ${label} ${index + 1}`}
                  className={`${rowControlClass} order-3 col-span-2 sm:order-none sm:col-span-1`}
                  maxLength={1_000}
                  name={`${namePrefix}Activity`}
                  onChange={(event) =>
                    updateRow(index, { activity: event.target.value })
                  }
                  placeholder="Tulis uraian singkat kegiatan…"
                  type="text"
                  value={row.activity}
                />

                <div className="order-2 flex items-center gap-1.5 sm:order-none">
                  {allowRowImages && (
                    <>
                      <input
                        accept="image/jpeg,image/png,image/webp"
                        aria-label={`Unggah foto ${label} ${index + 1}`}
                        className="sr-only"
                        disabled={disabled || isRowUploading}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          void handleFileSelect(index, file);
                        }}
                        ref={(el) => {
                          fileInputRefs.current[index] = el;
                        }}
                        type="file"
                      />
                      {!row.imageFileId && (
                        <button
                          className="min-h-10 cursor-pointer rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-40"
                          disabled={disabled || isRowUploading}
                          onClick={() => fileInputRefs.current[index]?.click()}
                          type="button"
                        >
                          {isRowUploading ? "Mengunggah…" : "Foto"}
                        </button>
                      )}
                    </>
                  )}
                  <button
                    aria-label={`Hapus ${label} ${index + 1}`}
                    className="min-h-10 cursor-pointer rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={disabled || isSingleBlankRow || uploadingRows.size > 0}
                    onClick={() => removeRow(index)}
                    type="button"
                  >
                    Hapus
                  </button>
                </div>
              </div>

              {allowRowImages && row.imageFileId && (
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-stone-200/80 bg-[#FAF8F5] p-2">
                  <a
                    className="shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white"
                    href={`/api/files/${encodeURIComponent(row.imageFileId)}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt={`Foto ${label} ${index + 1}`}
                      className="size-14 object-cover sm:size-16"
                      src={`/api/files/${encodeURIComponent(row.imageFileId)}`}
                    />
                  </a>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      className="min-h-9 cursor-pointer rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 disabled:opacity-50"
                      disabled={disabled || isRowUploading}
                      onClick={() => fileInputRefs.current[index]?.click()}
                      type="button"
                    >
                      {isRowUploading ? "Mengunggah…" : "Ganti"}
                    </button>
                    <button
                      className="min-h-9 cursor-pointer rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                      disabled={disabled || isRowUploading}
                      onClick={() => {
                        const oldFileId = row.imageFileId;
                        if (oldFileId && onRemoveRowImage) {
                          void onRemoveRowImage(index, oldFileId, "photo-only");
                          return;
                        }
                        updateRow(index, { imageFileId: undefined });
                      }}
                      type="button"
                    >
                      Hapus foto
                    </button>
                  </div>
                </div>
              )}

              {rowError && (
                <p className="text-xs font-medium text-rose-700" role="alert">
                  {rowError}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <button
        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={disabled || displayRows.length >= maxItems}
        onClick={() => onChange([...displayRows, { time: "", activity: "" }])}
        type="button"
      >
        <PlusIcon className="size-3.5" />
        <span>Tambah baris</span>
      </button>
    </fieldset>
  );
}
