"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import {
  saveLearningGroup,
  saveLearningObjective,
  saveRphTemplate,
  type SaveLearningGroupInput,
  type SaveLearningObjectiveInput,
  type SaveRphTemplateInput,
} from "../../app/(protected)/rph/settings-actions";
import {
  activityListSchema,
  formatActivityItemsToText,
  resolveActivityItems,
  type RphActivityItem,
} from "../../lib/rph/activities";
import { assessmentTechniques, parseAssessmentTechniques } from "../../lib/rph/techniques";
import { FormFeedback, type FeedbackState as Feedback } from "../ui/form-feedback";
import { fieldClass, primaryButtonClass as buttonClass } from "../ui/styles";
import { RphActivityRows } from "./rph-activity-rows";

export function LearningGroupForm({
  record,
  onDone,
}: {
  record?: SaveLearningGroupInput;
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
        await saveLearningGroup({
          id: record?.id,
          name: String(data.get("name") ?? ""),
          ageBand: String(data.get("ageBand") ?? ""),
        });
        if (!record) form.reset();
        const message = "Kelompok belajar berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch {
        setFeedback({
          message: "Kelompok belajar gagal disimpan. Periksa data lalu coba lagi.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label={record ? "Ubah kelompok belajar" : "Kelompok belajar baru"} className="space-y-4" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-name`}>
          Nama kelompok
          <input
            className={fieldClass}
            id={`${id}-name`}
            maxLength={120}
            name="name"
            defaultValue={record?.name}
            required
          />
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-age-band`}>
          Rentang usia
          <input
            className={fieldClass}
            id={`${id}-age-band`}
            maxLength={80}
            name="ageBand"
            defaultValue={record?.ageBand}
            placeholder="Contoh: 5–6 tahun"
            required
          />
        </label>
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : "Simpan kelompok"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function LearningObjectiveForm({
  record,
  onDone,
}: {
  record?: SaveLearningObjectiveInput;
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
        await saveLearningObjective({
          id: record?.id,
          code: String(data.get("code") ?? ""),
          title: String(data.get("title") ?? ""),
          description: String(data.get("description") ?? ""),
          element: String(data.get("element") ?? "") as
            | "NILAI_AGAMA_DAN_BUDI_PEKERTI"
            | "JATI_DIRI"
            | "DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI",
          active: data.get("active") === "on",
        });
        if (!record) form.reset();
        const message = "Tujuan pembelajaran berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch {
        setFeedback({
          message: "Tujuan pembelajaran gagal disimpan. Periksa data lalu coba lagi.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label={record ? "Ubah tujuan pembelajaran" : "Tujuan pembelajaran baru"} className="space-y-4" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-element`}>
          Elemen Fase Fondasi
          <select className={fieldClass} defaultValue={record?.element} id={`${id}-element`} name="element" required>
            <option value="NILAI_AGAMA_DAN_BUDI_PEKERTI">
              Nilai Agama dan Budi Pekerti
            </option>
            <option value="JATI_DIRI">Jati Diri</option>
            <option value="DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI">
              Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni
            </option>
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-code`}>
            Kode tujuan
            <input className={fieldClass} defaultValue={record?.code} id={`${id}-code`} maxLength={80} name="code" required />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-title`}>
            Judul tujuan
            <input className={fieldClass} defaultValue={record?.title} id={`${id}-title`} maxLength={240} name="title" required />
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-description`}>
          Deskripsi
          <textarea
            className={fieldClass}
            id={`${id}-description`}
            maxLength={12000}
            name="description"
            defaultValue={record?.description}
            rows={3}
          />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-slate-800" htmlFor={`${id}-active`}>
          <input className="size-5 rounded-[5px] border-slate-300 text-blue-600" defaultChecked={record?.active ?? true} id={`${id}-active`} name="active" type="checkbox" />
          Tujuan aktif
        </label>
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : "Simpan tujuan"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function RphTemplateForm({
  record,
  onDone,
}: {
  record?: SaveRphTemplateInput;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });
  const [openingItems, setOpeningItems] = useState<RphActivityItem[]>(() =>
    resolveActivityItems(record?.openingItems, record?.opening),
  );
  const [mainActivityItems, setMainActivityItems] = useState<RphActivityItem[]>(() =>
    resolveActivityItems(record?.mainActivityItems, record?.mainActivities),
  );
  const [closingItems, setClosingItems] = useState<RphActivityItem[]>(() =>
    resolveActivityItems(record?.closingItems, record?.closing),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    const parsedOpening = activityListSchema.safeParse(openingItems);
    const parsedMain = activityListSchema.safeParse(mainActivityItems);
    const parsedClosing = activityListSchema.safeParse(closingItems);
    const firstIssue =
      (!parsedOpening.success && parsedOpening.error.issues[0]?.message) ||
      (!parsedMain.success && parsedMain.error.issues[0]?.message) ||
      (!parsedClosing.success && parsedClosing.error.issues[0]?.message);
    if (firstIssue) {
      setFeedback({ message: firstIssue, failed: true });
      return;
    }

    const cleanOpening = parsedOpening.success ? parsedOpening.data : [];
    const cleanMain = parsedMain.success ? parsedMain.data : [];
    const cleanClosing = parsedClosing.success ? parsedClosing.data : [];

    startTransition(async () => {
      try {
        await saveRphTemplate({
          id: record?.id,
          name: String(data.get("name") ?? ""),
          planLabel: String(data.get("planLabel") ?? "") as "RPH" | "RPPH" | "MODUL_AJAR",
          theme: String(data.get("theme") ?? ""),
          subtheme: String(data.get("subtheme") ?? ""),
          opening: formatActivityItemsToText(cleanOpening),
          openingItems: cleanOpening,
          mainActivities: formatActivityItemsToText(cleanMain),
          mainActivityItems: cleanMain,
          closing: formatActivityItemsToText(cleanClosing),
          closingItems: cleanClosing,
          materials: String(data.get("materials") ?? ""),
          assessmentFocus: String(data.get("assessmentFocus") ?? ""),
          assessmentTechniques: data.getAll("assessmentTechniques").join(", "),
        });
        if (!record) {
          form.reset();
          setOpeningItems([]);
          setMainActivityItems([]);
          setClosingItems([]);
        }
        const message = "Template RPH berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch {
        setFeedback({
          message: "Template RPH gagal disimpan. Periksa data lalu coba lagi.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label={record ? "Ubah template RPH" : "Template RPH baru"} className="space-y-4" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-name`}>
            Nama template
            <input className={fieldClass} defaultValue={record?.name} id={`${id}-name`} maxLength={160} name="name" required />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-label`}>
            Label dokumen
            <select className={fieldClass} defaultValue={record?.planLabel ?? "RPH"} id={`${id}-label`} name="planLabel">
              <option value="RPH">RPH</option>
              <option value="RPPH">RPPH</option>
              <option value="MODUL_AJAR">Modul Ajar</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-theme`}>
            Tema
            <input className={fieldClass} defaultValue={record?.theme} id={`${id}-theme`} maxLength={160} name="theme" />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-subtheme`}>
            Subtema
            <input className={fieldClass} defaultValue={record?.subtheme} id={`${id}-subtheme`} maxLength={160} name="subtheme" />
          </label>
        </div>
        <RphActivityRows
          disabled={pending}
          items={openingItems}
          label="Kegiatan pembuka"
          namePrefix="opening"
          onChange={setOpeningItems}
          subtitle="Penyambutan, doa pembuka, atau apersepsi."
          tone="amber"
        />
        <RphActivityRows
          disabled={pending}
          items={mainActivityItems}
          label="Kegiatan inti"
          namePrefix="mainActivities"
          onChange={setMainActivityItems}
          subtitle="Rangkaian aktivitas belajar utama."
          tone="teal"
        />
        <RphActivityRows
          disabled={pending}
          items={closingItems}
          label="Kegiatan penutup"
          namePrefix="closing"
          onChange={setClosingItems}
          subtitle="Refleksi, doa penutup, dan pesan pulang."
          tone="slate"
        />
        <TemplateTextarea defaultValue={record?.materials} id={`${id}-materials`} label="Media dan bahan" name="materials" />
        <TemplateTextarea defaultValue={record?.assessmentFocus} id={`${id}-focus`} label="Fokus asesmen" name="assessmentFocus" />
        <fieldset className="space-y-2"><legend className="text-sm font-medium">Teknik asesmen</legend>
          {assessmentTechniques.map((technique) => <label className="flex min-h-11 items-center gap-3 text-sm" key={technique}>
            <input className="size-5" defaultChecked={parseAssessmentTechniques(record?.assessmentTechniques ?? "").selected.includes(technique)} name="assessmentTechniques" type="checkbox" value={technique} />{technique}
          </label>)}
        </fieldset>
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : "Simpan template"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

function TemplateTextarea({
  defaultValue,
  id,
  label,
  maxLength = 12000,
  name,
}: {
  defaultValue?: string;
  id: string;
  label: string;
  maxLength?: number;
  name: string;
}) {
  return (
    <label className="block text-sm font-medium text-slate-800" htmlFor={id}>
      {label}
      <textarea className={fieldClass} defaultValue={defaultValue} id={id} maxLength={maxLength} name={name} rows={3} />
    </label>
  );
}
