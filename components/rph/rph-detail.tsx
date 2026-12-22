"use client";

import {
  resolveActivityItems,
  type RphActivityItem,
} from "../../lib/rph/activities";
import type { SchoolLetterheadDTO } from "../../lib/rph/rph";
import { SchoolLetterheadPreview } from "./letterhead-form";
import type { EditorPlan } from "./rph-editor";
import { formatRphDate, statusLabels } from "./rph-list";

export type DetailPlan = EditorPlan & {
  groupName: string;
  creatorName: string;
  objectives: Array<{ id: string; code: string; title: string }>;
};

const documentTitles: Record<DetailPlan["planLabel"], string> = {
  RPH: "Rencana Pelaksanaan Pembelajaran Harian (RPH)",
  RPPH: "Rencana Pelaksanaan Pembelajaran Harian (RPPH)",
  MODUL_AJAR: "Modul Ajar Pembelajaran",
};

export function RphDetail({
  plan,
  letterhead,
  canEdit = false,
  editing = false,
  onToggleEdit,
  canDuplicate = false,
  duplicating = false,
  onDuplicate,
  canReassignGroup = false,
  onOpenReassign,
}: {
  plan: DetailPlan;
  letterhead?: SchoolLetterheadDTO | null;
  canEdit?: boolean;
  editing?: boolean;
  onToggleEdit?: () => void;
  canDuplicate?: boolean;
  duplicating?: boolean;
  onDuplicate?: () => void;
  canReassignGroup?: boolean;
  onOpenReassign?: () => void;
}) {
  const reflection = Boolean(
    plan.reflectionSuccess || plan.reflectionResponse || plan.reflectionFollowUp,
  );

  return (
    <article
      className="rph-document space-y-6 rounded-3xl border border-stone-200/85 bg-white p-5 shadow-xs sm:p-8"
      id="rph-preview-document"
    >
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4"
        data-print-hidden
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-[#0F5C58] ring-1 ring-teal-200/80">
            {statusLabels[plan.status]}
          </span>
          <span className="text-xs font-medium text-stone-500">
            Pratinjau dokumen siap cetak (A4)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && onToggleEdit && (
            <button
              className="min-h-11 cursor-pointer rounded-xl border border-[#0F5C58] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-50"
              data-print-hidden
              onClick={onToggleEdit}
              type="button"
            >
              {editing ? "Tutup editor" : "Edit"}
            </button>
          )}
          {canDuplicate && onDuplicate && (
            <button
              className="min-h-11 cursor-pointer rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-100/80 disabled:opacity-60"
              data-print-hidden
              disabled={duplicating}
              onClick={onDuplicate}
              type="button"
            >
              {duplicating ? "Menduplikat…" : "Duplikat"}
            </button>
          )}
          {canReassignGroup && onOpenReassign && (
            <button
              className="min-h-11 cursor-pointer rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-100/80"
              data-print-hidden
              onClick={onOpenReassign}
              type="button"
            >
              Pindah kelompok
            </button>
          )}
          <button
            className="min-h-11 cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
            data-print-hidden
            onClick={() => window.print()}
            type="button"
          >
            Cetak / Simpan PDF
          </button>
        </div>
      </div>

      {letterhead && <SchoolLetterheadPreview letterhead={letterhead} />}

      <header className="space-y-4">
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F5C58]">
            {plan.planLabel === "MODUL_AJAR" ? "Modul Ajar" : plan.planLabel}
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
            Rencana Pembelajaran
          </h1>
          <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-stone-600">
            {documentTitles[plan.planLabel]}
          </p>
        </div>

        <dl className="grid divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-300 text-sm sm:grid-cols-2 sm:divide-y-0">
          <Identity bordered label="Kelompok" value={plan.groupName} />
          <Identity bordered label="Hari / Tanggal" value={formatRphDate(plan.date)} />
          <Identity bordered label="Sesi" value={plan.session ?? "Pagi"} />
          <Identity bordered label="Alokasi Waktu" value={`${plan.durationMinutes} menit`} />
          <Identity bordered label="Tema / Topik" value={plan.theme} />
          <Identity bordered label="Subtema" value={plan.subtheme} />
          <Identity bordered={false} label="Guru Kelas" spanTwo value={plan.creatorName} />
        </dl>
      </header>

      <section className="space-y-2 rounded-2xl border border-stone-200/90 bg-[#FAF8F5]/40 p-4">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
          A. Tujuan pembelajaran
        </h2>
        {plan.objectives.length > 0 ? (
          <ul className="list-inside list-disc space-y-1.5 text-sm leading-relaxed text-slate-800">
            {plan.objectives.map((objective) => (
              <li className="break-words" key={objective.id}>
                <span className="font-mono text-xs font-bold text-[#0F5C58]">{objective.code}</span>{" "}
                · {objective.title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">Belum ada tujuan dipilih.</p>
        )}
      </section>

      <DetailSection title="B. Media dan bahan" text={plan.materials} />

      <section className="space-y-4">
        <h2 className="border-b border-stone-200 pb-1.5 text-sm font-extrabold uppercase tracking-wide text-slate-900">
          C. Langkah-langkah kegiatan pembelajaran
        </h2>
        <div className="space-y-3">
          <ActivityDetailSection
            fallbackText={plan.opening}
            items={plan.openingItems}
            title="1. Kegiatan pembuka"
          />
          <ActivityDetailSection
            fallbackText={plan.mainActivities}
            items={plan.mainActivityItems}
            title="2. Kegiatan inti"
          />
          <ActivityDetailSection
            fallbackText={plan.closing}
            items={plan.closingItems}
            title="3. Kegiatan penutup"
          />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="border-b border-stone-200 pb-1.5 text-sm font-extrabold uppercase tracking-wide text-slate-900">
          D. Rencana asesmen
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <DetailSection title="Fokus asesmen" text={plan.assessmentFocus} />
          <DetailSection title="Teknik asesmen" text={plan.assessmentTechniques} />
        </div>
      </section>

      {reflection && (
        <section className="space-y-3 border-t border-stone-300 pt-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
            E. Refleksi pembelajaran
          </h2>
          <div className="space-y-3">
            <DetailSection title="Yang berjalan baik" text={plan.reflectionSuccess ?? ""} />
            <DetailSection title="Respons anak" text={plan.reflectionResponse ?? ""} />
            <DetailSection title="Tindak lanjut" text={plan.reflectionFollowUp ?? ""} />
          </div>
        </section>
      )}

      <footer className="rph-signature grid grid-cols-2 gap-6 border-t border-stone-200 pt-6 text-center text-sm text-slate-800">
        <div className="space-y-14">
          <div>
            <p className="text-xs text-stone-600">Mengetahui,</p>
            <p className="font-semibold text-slate-900">
              Kepala {letterhead?.schoolName || "Sekolah"}
            </p>
          </div>
          <p className="font-semibold underline underline-offset-4">
            {letterhead?.principalName || "__________________________"}
          </p>
        </div>
        <div className="space-y-14">
          <div>
            <p className="text-xs text-stone-600">{formatRphDate(plan.date)}</p>
            <p className="font-semibold text-slate-900">Guru Kelas</p>
          </div>
          <p className="font-semibold underline underline-offset-4">
            ({plan.creatorName})
          </p>
        </div>
      </footer>
    </article>
  );
}

function Identity({
  label,
  value,
  bordered,
  spanTwo = false,
}: {
  label: string;
  value: string;
  bordered: boolean;
  spanTwo?: boolean;
}) {
  return (
    <div
      className={`min-w-0 px-3.5 py-2.5 ${bordered ? "sm:border-b sm:border-stone-200 sm:odd:border-r" : ""} ${spanTwo ? "sm:col-span-2" : ""}`}
    >
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">{label}</dt>
      <dd className="mt-0.5 break-words font-semibold text-slate-900">{value || "Belum diisi"}</dd>
    </div>
  );
}

function DetailSection({ title, text }: { title: string; text: string }) {
  return (
    <section className="rounded-xl border border-stone-200/85 bg-white p-3.5">
      <h3 className="text-xs font-bold uppercase tracking-wide text-stone-600">{title}</h3>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
        {text || "Belum diisi"}
      </p>
    </section>
  );
}

function ActivityDetailSection({
  title,
  items,
  fallbackText,
}: {
  title: string;
  items?: RphActivityItem[];
  fallbackText: string;
}) {
  const resolved = resolveActivityItems(items, fallbackText);

  return (
    <section className="rounded-xl border border-stone-200/85 bg-white p-3.5">
      <h3 className="text-xs font-bold uppercase tracking-wide text-stone-600">{title}</h3>
      {resolved.length === 0 ? (
        <p className="mt-1.5 text-sm leading-6 text-slate-800">Belum diisi</p>
      ) : (
        <ul className="mt-2 divide-y divide-stone-100 text-sm leading-6 text-slate-800">
          {resolved.map((item, index) => (
            <li
              className="break-inside-avoid py-2 first:pt-0 last:pb-0"
              key={`${title}-${index}`}
            >
              <div className="flex items-baseline gap-3">
                <span className="w-14 shrink-0 font-mono text-xs font-bold text-[#0F5C58]">
                  {item.time || "—"}
                </span>
                <span className="min-w-0 flex-1 break-words">
                  {item.activity || (item.imageFileId ? "Dokumentasi kegiatan" : "")}
                </span>
              </div>
              {item.imageFileId && (
                <figure className="mt-2 sm:pl-[4.25rem]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    alt={`Dokumentasi ${title} ${index + 1}`}
                    className="max-h-44 max-w-full rounded-xl border border-stone-200 bg-stone-50 object-contain"
                    src={`/api/files/${encodeURIComponent(item.imageFileId)}`}
                  />
                </figure>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
