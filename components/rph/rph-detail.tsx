"use client";

import type { EditorPlan } from "./rph-editor";
import { formatRphDate, statusLabels } from "./rph-list";

export type DetailPlan = EditorPlan & {
  groupName: string;
  creatorName: string;
  objectives: Array<{ id: string; code: string; title: string }>;
};

export function RphDetail({ plan }: { plan: DetailPlan }) {
  const reflection = Boolean(plan.reflectionSuccess || plan.reflectionResponse || plan.reflectionFollowUp);
  return <article className="rph-document space-y-6 rounded-[6px] border border-slate-200 bg-white p-5 sm:p-8">
    <header className="border-b border-slate-200 pb-5">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-semibold text-blue-700">{plan.planLabel === "MODUL_AJAR" ? "Modul Ajar" : plan.planLabel}</p><h1 className="mt-1 text-2xl font-bold text-slate-900">Rencana Pembelajaran</h1><p className="mt-2 text-sm font-semibold">{statusLabels[plan.status]}</p></div><button className="min-h-11 rounded-[5px] border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700" data-print-hidden onClick={() => window.print()} type="button">Cetak / Simpan PDF</button></div>
      <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2"><Identity label="Kelompok" value={plan.groupName} /><Identity label="Tanggal" value={formatRphDate(plan.date)} /><Identity label="Sesi" value={plan.session ?? "Pagi"} /><Identity label="Durasi" value={`${plan.durationMinutes} menit`} /><Identity label="Tema" value={plan.theme} /><Identity label="Subtema" value={plan.subtheme} /><Identity label="Guru" value={plan.creatorName} /></dl>
    </header>
    <section><h2 className="text-lg font-semibold">Tujuan pembelajaran</h2>{plan.objectives.length > 0 ? <ul className="mt-2 list-inside list-disc space-y-2 text-sm text-slate-700">{plan.objectives.map((objective) => <li className="break-words" key={objective.id}><span className="font-semibold">{objective.code}</span> · {objective.title}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Belum ada tujuan dipilih.</p>}</section>
    <DetailSection title="Kegiatan pembuka" text={plan.opening} /><DetailSection title="Kegiatan inti" text={plan.mainActivities} /><DetailSection title="Kegiatan penutup" text={plan.closing} /><DetailSection title="Media dan bahan" text={plan.materials} /><DetailSection title="Fokus asesmen" text={plan.assessmentFocus} /><DetailSection title="Teknik asesmen" text={plan.assessmentTechniques} />
    {reflection && <section className="space-y-4 border-t border-slate-200 pt-5"><h2 className="text-lg font-semibold">Refleksi pembelajaran</h2><DetailSection title="Yang berjalan baik" text={plan.reflectionSuccess ?? ""} /><DetailSection title="Respons anak" text={plan.reflectionResponse ?? ""} /><DetailSection title="Tindak lanjut" text={plan.reflectionFollowUp ?? ""} /></section>}
  </article>;
}

function Identity({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><dt className="text-slate-500">{label}</dt><dd className="mt-1 break-words font-medium text-slate-900">{value || "Belum diisi"}</dd></div>;
}

function DetailSection({ title, text }: { title: string; text: string }) {
  return <section><h2 className="text-base font-semibold">{title}</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{text || "Belum diisi"}</p></section>;
}
