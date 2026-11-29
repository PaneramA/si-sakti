"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { SaveRphPlanInput } from "../../app/(protected)/rph/actions";
import { archivePlan, duplicatePlan, savePlan } from "../../app/(protected)/rph/workflow-actions";
import { statusLabels, type PlanStatus } from "./rph-list";
import { assessmentTechniques as techniques, normalizeAssessmentTechniques, parseAssessmentTechniques } from "../../lib/rph-techniques";

export type EditorPlan = Omit<SaveRphPlanInput, "status"> & { id: string; status: PlanStatus };
type Template = Pick<SaveRphPlanInput, "planLabel" | "theme" | "subtheme" | "opening" | "mainActivities" | "closing" | "materials" | "assessmentFocus" | "assessmentTechniques"> & { id: string; name: string };
export type RphEditorProps = {
  today: string;
  groups: Array<{ id: string; name: string }>;
  objectives: Array<{ id: string; code: string; title: string }>;
  templates: Template[];
  plan?: EditorPlan;
};
const fieldClass = "mt-1 block min-h-11 w-full rounded-[5px] border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-blue-500 focus:outline-2 focus:outline-blue-100";
const buttonClass = "min-h-11 rounded-[5px] border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-700 disabled:opacity-50";
const stageLabels = ["Identitas", "Tujuan", "Kegiatan", "Asesmen", "Tinjau & simpan"] as const;

export function RphEditor({ today, groups, objectives, templates, plan }: RphEditorProps) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const [savedId, setSavedId] = useState(plan?.id);
  const [status, setStatus] = useState<PlanStatus>(plan?.status ?? "DRAFT");
  const [confirmation, setConfirmation] = useState(false);
  const [duplicateDate, setDuplicateDate] = useState(today);
  const [duplicateSession, setDuplicateSession] = useState(plan?.session ?? "Pagi");
  const [feedback, setFeedback] = useState({ message: "", failed: false });
  const [currentStage, setCurrentStage] = useState(0);
  const [values, setValues] = useState<SaveRphPlanInput>({
    learningGroupId: plan?.learningGroupId ?? groups[0]?.id ?? "", date: plan?.date ?? today,
    session: plan?.session ?? "Pagi", planLabel: plan?.planLabel ?? "RPH", templateId: plan?.templateId ?? null,
    theme: plan?.theme ?? "", subtheme: plan?.subtheme ?? "", durationMinutes: plan?.durationMinutes ?? 90,
    opening: plan?.opening ?? "", mainActivities: plan?.mainActivities ?? "", closing: plan?.closing ?? "", materials: plan?.materials ?? "",
    assessmentFocus: plan?.assessmentFocus ?? "", assessmentTechniques: normalizeAssessmentTechniques(plan?.assessmentTechniques ?? ""),
    objectiveIds: plan?.objectiveIds ?? [], status: "DRAFT",
    reflectionSuccess: plan?.reflectionSuccess ?? "", reflectionResponse: plan?.reflectionResponse ?? "", reflectionFollowUp: plan?.reflectionFollowUp ?? "",
  });

  function run(operation: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setFeedback({ message: "", failed: false });
    startTransition(async () => {
      try { await operation(); }
      catch { setFeedback({ message: "Tidak dapat menghubungi server. Coba simpan kembali.", failed: true }); }
      finally { busy.current = false; }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requested = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const nextStatus = requested === "READY" || requested === "DONE" ? requested : "DRAFT";
    run(async () => {
      const result = await savePlan({ ...values, id: savedId, status: nextStatus });
      if (!result.ok) { setFeedback({ message: result.message, failed: true }); return; }
      setSavedId(result.value.id);
      setStatus(result.value.status);
      setFeedback({ message: "RPH berhasil disimpan.", failed: false });
      if (!savedId) router.replace(`/rph/${encodeURIComponent(result.value.id)}`);
      router.refresh();
    });
  }

  function applyTemplate(templateId: string) {
    const template = templates.find((item) => item.id === templateId);
    setValues((current) => template ? {
      ...current, templateId: template.id, theme: template.theme, subtheme: template.subtheme,
      opening: template.opening, mainActivities: template.mainActivities, closing: template.closing,
      materials: template.materials, assessmentFocus: template.assessmentFocus, assessmentTechniques: normalizeAssessmentTechniques(template.assessmentTechniques),
    } : { ...current, templateId: null });
  }

  function textField(name: "theme" | "subtheme" | "session", label: string, maxLength = 160) {
    return <label className="block text-sm font-medium" htmlFor={`${id}-${name}`}>{label}<input className={fieldClass} id={`${id}-${name}`} maxLength={maxLength} name={name} onChange={(event) => setValues({ ...values, [name]: event.target.value })} required={name === "session"} value={values[name]} /></label>;
  }
  function textarea(name: "opening" | "mainActivities" | "closing" | "materials" | "assessmentFocus" | "reflectionSuccess" | "reflectionResponse" | "reflectionFollowUp", label: string) {
    return <label className="block text-sm font-medium" htmlFor={`${id}-${name}`}>{label}<textarea className={fieldClass} id={`${id}-${name}`} maxLength={12000} name={name} onChange={(event) => setValues({ ...values, [name]: event.target.value })} rows={3} value={values[name] ?? ""} /></label>;
  }
  const selected = values.objectiveIds ?? [];
  const selectedTechniques = parseAssessmentTechniques(values.assessmentTechniques).selected;
  const reflectionBlank = !values.reflectionSuccess?.trim() && !values.reflectionResponse?.trim() && !values.reflectionFollowUp?.trim();
  const ready = selected.some((objectiveId) => objectives.some((objective) => objective.id === objectiveId)) && Boolean(values.mainActivities.trim()) && Boolean(values.assessmentFocus.trim());

  return <section aria-label="Editor RPH" className="space-y-5" data-print-hidden>
    <div className="rounded-[6px] border border-blue-100 bg-blue-50 p-4"><h2 className="text-xl font-semibold">{savedId ? "Ubah rencana pembelajaran" : "RPH baru"}</h2><p className="mt-1 text-sm text-slate-600">Status: {statusLabels[status]}. Perubahan disimpan ketika Anda menekan tombol simpan.</p></div>
    <nav aria-label="Tahapan pengisian RPH" className="overflow-x-auto rounded-[6px] border border-blue-100 bg-white p-3">
      <ol className="flex min-w-max items-center gap-2">
        {stageLabels.map((label, index) => {
          const active = index === currentStage;
          const completed = index < currentStage;
          return <li aria-current={active ? "step" : undefined} className={`flex items-center gap-2 rounded-[5px] border px-3 py-2 text-sm font-semibold ${active ? "border-blue-600 bg-gradient-to-r from-blue-600 to-sky-500 text-white" : completed ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-500"}`} key={label}>
            <span aria-hidden="true" className={`grid size-6 place-items-center rounded-[4px] text-xs ${active ? "bg-white/20" : completed ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>{completed ? "✓" : index + 1}</span>
            <span>{label}</span>
          </li>;
        })}
      </ol>
    </nav>
    <form aria-label="Rencana pembelajaran" className="space-y-5" onSubmit={submit}>
      {currentStage === 0 && <Step title="1. Identitas" disabled={pending}>
        <label className="block text-sm font-medium">Template kegiatan<select className={fieldClass} name="templateId" onChange={(event) => applyTemplate(event.target.value)} value={values.templateId ?? ""}><option value="">Tanpa template</option>{values.templateId && !templates.some((template) => template.id === values.templateId) && <option disabled value={values.templateId}>Template asal (diarsipkan)</option>}{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</select><span className="mt-1 block text-xs text-slate-500">Mengisi ulang tema, kegiatan, dan asesmen. Identitas serta tujuan tetap.</span></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium">Kelompok<select className={fieldClass} name="learningGroupId" onChange={(event) => setValues({ ...values, learningGroupId: event.target.value })} required value={values.learningGroupId}><option value="">Pilih kelompok</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
          <label className="text-sm font-medium">Tanggal<input className={fieldClass} name="date" onChange={(event) => setValues({ ...values, date: event.target.value })} required type="date" value={values.date} /></label>
          {textField("session", "Sesi", 40)}
          <label className="text-sm font-medium">Label dokumen<select className={fieldClass} name="planLabel" onChange={(event) => setValues({ ...values, planLabel: event.target.value as SaveRphPlanInput["planLabel"] })} value={values.planLabel}><option value="RPH">RPH</option><option value="RPPH">RPPH</option><option value="MODUL_AJAR">Modul Ajar</option></select></label>
          {textField("theme", "Tema")}{textField("subtheme", "Subtema")}
          <label className="text-sm font-medium">Durasi (menit)<input className={fieldClass} max={1440} min={1} name="durationMinutes" onChange={(event) => setValues({ ...values, durationMinutes: event.target.value === "" ? 0 : Number(event.target.value) })} required type="number" value={values.durationMinutes || ""} /></label>
        </div>
        {groups.length === 0 && <p className="text-sm text-amber-800">Minta kepala sekolah menambahkan kelompok sebelum menyimpan RPH.</p>}
      </Step>}
      {currentStage === 1 && <Step title="2. Tujuan" disabled={pending}>
        <p className="text-sm text-slate-600">Pilih setidaknya satu tujuan aktif untuk rencana siap digunakan.</p>
        {objectives.length === 0 && <p className="text-sm text-amber-800">Belum ada tujuan aktif. Minta kepala sekolah menambahkan tujuan; Anda tetap dapat menyimpan draf.</p>}
        {objectives.map((objective) => <label className="flex min-h-11 items-start gap-3 rounded-[5px] border border-slate-200 p-3 text-sm" key={objective.id}><input checked={selected.includes(objective.id)} className="mt-0.5 size-5 shrink-0" name="objectiveIds" onChange={(event) => setValues({ ...values, objectiveIds: event.target.checked ? [...selected, objective.id] : selected.filter((value) => value !== objective.id) })} type="checkbox" value={objective.id} /><span><span className="font-semibold text-blue-700">{objective.code}</span> · {objective.title}</span></label>)}
        {selected.some((objectiveId) => !objectives.some((objective) => objective.id === objectiveId)) && <p className="text-sm text-amber-800">Tujuan nonaktif yang tersimpan tetap dipertahankan. Pilih tujuan aktif untuk menandai siap.</p>}
      </Step>}
      {currentStage === 2 && <Step title="3. Kegiatan" disabled={pending}>{textarea("opening", "Kegiatan pembuka")}{textarea("mainActivities", "Kegiatan inti")}{textarea("closing", "Kegiatan penutup")}{textarea("materials", "Media dan bahan")}</Step>}
      {currentStage === 3 && <Step title="4. Asesmen" disabled={pending}>{textarea("assessmentFocus", "Fokus asesmen")}<p className="text-sm font-semibold">Teknik asesmen</p><div className="grid gap-2 sm:grid-cols-2">{techniques.map((technique) => <label className="flex min-h-11 items-center gap-3 text-sm" key={technique}><input checked={selectedTechniques.includes(technique)} className="size-5" name="assessmentTechniques" onChange={(event) => setValues({ ...values, assessmentTechniques: (event.target.checked ? [...selectedTechniques, technique] : selectedTechniques.filter((value) => value !== technique)).join(", ") })} type="checkbox" value={technique} />{technique}</label>)}</div></Step>}
      {currentStage === 4 && <Step title="5. Tinjau & simpan" disabled={pending}>
        <p className="text-sm text-slate-700">{ready ? "Tujuan, kegiatan inti, dan fokus asesmen sudah terisi." : "Lengkapi tujuan aktif, kegiatan inti, dan fokus asesmen sebelum menandai siap. Draf boleh belum lengkap."}</p>
        <ul className="list-inside list-disc space-y-1 text-sm text-slate-600"><li>{selected.length} tujuan dipilih</li><li>Kegiatan inti: {values.mainActivities.trim() ? "Terisi" : "Belum diisi"}</li><li>Fokus asesmen: {values.assessmentFocus.trim() ? "Terisi" : "Belum diisi"}</li></ul>
        {(status === "READY" || status === "DONE") && <div className="space-y-4 border-t border-slate-200 pt-4"><h3 className="font-semibold">Refleksi pembelajaran</h3>{textarea("reflectionSuccess", "Yang berjalan baik")}{textarea("reflectionResponse", "Respons anak")}{textarea("reflectionFollowUp", "Tindak lanjut")}{reflectionBlank && <p className="text-sm text-amber-800">Refleksi belum diisi. Anda tetap dapat menyelesaikan RPH dan melengkapinya nanti.</p>}</div>}
        <div className="flex flex-wrap gap-3">
          {status === "DRAFT" && <><button className={buttonClass} name="status" type="submit" value="DRAFT">Simpan draf</button><button className={`${buttonClass} border-transparent bg-gradient-to-r from-blue-600 to-sky-500 text-white`} name="status" type="submit" value="READY">Tandai siap digunakan</button></>}
          {status === "READY" && <><button className={buttonClass} name="status" type="submit" value="READY">Simpan perubahan</button><button className={`${buttonClass} border-transparent bg-gradient-to-r from-blue-600 to-sky-500 text-white`} name="status" type="submit" value="DONE">Tandai selesai</button></>}
          {status === "DONE" && <button className={buttonClass} name="status" type="submit" value="DONE">Simpan refleksi</button>}
        </div>
      </Step>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-slate-200 bg-white p-4">
        <button className={buttonClass} disabled={pending || currentStage === 0} onClick={() => setCurrentStage((stage) => Math.max(0, stage - 1))} type="button">Kembali</button>
        {currentStage < stageLabels.length - 1 && <button className={`${buttonClass} border-transparent bg-gradient-to-r from-blue-600 to-sky-500 text-white`} disabled={pending} onClick={() => setCurrentStage((stage) => Math.min(stageLabels.length - 1, stage + 1))} type="button">Lanjut</button>}
      </div>
    </form>
    {savedId && <div className="space-y-4 rounded-[6px] border border-slate-200 bg-white p-5"><h3 className="font-semibold">Kelola rencana tersimpan</h3><p className="text-sm text-slate-600">Duplikasi memakai isi terakhir yang disimpan.</p><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium">Tanggal duplikasi<input className={fieldClass} disabled={pending} onChange={(event) => setDuplicateDate(event.target.value)} type="date" value={duplicateDate} /></label><label className="text-sm font-medium">Sesi duplikasi<input className={fieldClass} disabled={pending} maxLength={40} onChange={(event) => setDuplicateSession(event.target.value)} value={duplicateSession} /></label></div><div className="flex flex-wrap gap-3"><button className={buttonClass} disabled={pending} onClick={() => run(async () => { const result = await duplicatePlan({ planId: savedId, date: duplicateDate, session: duplicateSession }); if (!result.ok) { setFeedback({ message: result.message, failed: true }); return; } router.replace(`/rph/${encodeURIComponent(result.value.id)}`); router.refresh(); })} type="button">Duplikasi RPH</button>{status !== "ARCHIVED" && <button className={buttonClass} disabled={pending} onClick={() => setConfirmation(true)} type="button">Arsipkan RPH</button>}</div>{confirmation && <div aria-label="Konfirmasi arsip" className="space-y-3 rounded-[5px] border border-amber-200 bg-amber-50 p-4" role="group"><p>Arsipkan RPH ini? Rencana tetap dapat dilihat dan dicetak.</p><div className="flex flex-wrap gap-3"><button className={buttonClass} disabled={pending} onClick={() => run(async () => { const result = await archivePlan({ planId: savedId }); if (!result.ok) { setFeedback({ message: result.message, failed: true }); return; } setStatus("ARCHIVED"); setConfirmation(false); setFeedback({ message: "RPH berhasil diarsipkan.", failed: false }); router.refresh(); })} type="button">Ya, arsipkan</button><button className={buttonClass} disabled={pending} onClick={() => setConfirmation(false)} type="button">Batal</button></div></div>}</div>}
    {pending && <p aria-live="polite" className="text-sm text-blue-700">Menyimpan…</p>}
    {feedback.message && <p className={`rounded-[5px] border p-4 text-sm ${feedback.failed ? "border-red-200 bg-red-50 text-red-800" : "border-blue-200 bg-blue-50 text-blue-800"}`} role={feedback.failed ? "alert" : "status"}>{feedback.message}</p>}
  </section>;
}

function Step({ title, children, disabled }: { title: string; children: ReactNode; disabled: boolean }) {
  return <fieldset className="min-w-0 space-y-4 rounded-[6px] border border-slate-200 bg-white p-5 sm:p-6" disabled={disabled}><legend className="px-2 text-lg font-semibold text-slate-900">{title}</legend>{children}</fieldset>;
}
