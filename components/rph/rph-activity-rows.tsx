"use client";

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
  onChange,
}: {
  label: string;
  subtitle?: string;
  tone?: keyof typeof zoneTones;
  namePrefix: string;
  items: RphActivityItem[];
  disabled?: boolean;
  maxItems?: number;
  onChange: (items: RphActivityItem[]) => void;
}) {
  const displayRows: RphActivityItem[] =
    items.length > 0 ? items : [{ time: "", activity: "" }];
  const filledCount = displayRows.filter((row) => row.activity.trim() !== "").length;
  const toneStyle = zoneTones[tone];

  function updateRow(index: number, patch: Partial<RphActivityItem>) {
    onChange(
      displayRows.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    );
  }

  function removeRow(index: number) {
    if (displayRows.length <= 1) {
      onChange([]);
      return;
    }
    onChange(displayRows.filter((_, rowIndex) => rowIndex !== index));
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
            displayRows.length === 1 && !row.time && !row.activity;

          return (
            <div
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-stone-200/80 bg-white/80 p-2 sm:grid-cols-[8.75rem_minmax(0,1fr)_auto] sm:border-0 sm:bg-transparent sm:p-0"
              key={`${namePrefix}-${index}`}
            >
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

              <button
                aria-label={`Hapus ${label} ${index + 1}`}
                className="order-2 min-h-10 cursor-pointer rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40 sm:order-none"
                disabled={disabled || isSingleBlankRow}
                onClick={() => removeRow(index)}
                type="button"
              >
                Hapus
              </button>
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
