"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { archiveRphTemplate, type SaveRphTemplateInput } from "../../app/(protected)/rph/actions";

import {
  LearningGroupForm,
  LearningObjectiveForm,
  RphTemplateForm,
} from "./rph-settings-forms";

const elementLabels = {
  NILAI_AGAMA_DAN_BUDI_PEKERTI: "Nilai Agama dan Budi Pekerti",
  JATI_DIRI: "Jati Diri",
  DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI:
    "Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni",
} as const;

type SettingsProps = {
  groups: Array<{ id: string; name: string; ageBand: string }>;
  objectives: Array<{
    id: string;
    code: string;
    title: string;
    description: string;
    element: keyof typeof elementLabels;
    active: boolean;
  }>;
  templates: Array<SaveRphTemplateInput & { id: string }>;
};

const sectionClass = "rounded-[6px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const recordClass = "rounded-[5px] border border-slate-200 bg-slate-50 p-4";
const editClass = "mt-3 min-h-11 rounded-[5px] border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 disabled:opacity-60";

export function RphSettings({ groups, objectives, templates }: SettingsProps) {
  const [groupId, setGroupId] = useState<string>();
  const [objectiveId, setObjectiveId] = useState<string>();
  const [templateId, setTemplateId] = useState<string>();
  const [archivedIds, setArchivedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState({ message: "", failed: false });
  const [pending, startTransition] = useTransition();
  const visibleTemplates = templates.filter((template) => !archivedIds.includes(template.id));

  function archive(templateId: string) {
    setFeedback({ message: "", failed: false });
    startTransition(async () => {
      try {
        await archiveRphTemplate({ templateId });
        setArchivedIds((current) => [...current, templateId]);
        setTemplateId((current) => current === templateId ? undefined : current);
        setFeedback({ message: "Template berhasil diarsipkan. RPH yang sudah dibuat tetap tersedia.", failed: false });
      } catch {
        setFeedback({ message: "Template gagal diarsipkan. Coba lagi.", failed: true });
      }
    });
  }
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-7">
        <header>
          <Link className="text-sm font-semibold text-blue-600" href="/rph">
            ← Kembali ke RPH
          </Link>
          <h1 className="mt-3 text-3xl font-bold text-slate-900">Pengaturan RPH</h1>
          <p className="mt-2 max-w-3xl text-slate-600">
            Kelola kelompok, pustaka tujuan, dan template untuk sekolah aktif.
          </p>
        </header>
        {feedback.message && <p role={feedback.failed ? "alert" : "status"} className="text-sm">{feedback.message}</p>}

        <SettingsSection
          count={groups.length}
          description="Nama kelompok dan rentang usia yang tersedia saat guru membuat rencana."
          form={<><LearningGroupForm key={groupId ?? "new"} record={groups.find((group) => group.id === groupId)} />{groupId && <button className={editClass} onClick={() => setGroupId(undefined)} type="button">Batal ubah / tambah baru</button>}</>}
          formTitle={groupId ? "Ubah kelompok belajar" : "Kelompok belajar baru"}
          title="Kelompok belajar"
        >
          {groups.length === 0 ? (
            <EmptyRecord>Belum ada kelompok belajar.</EmptyRecord>
          ) : (
            groups.map((group) => (
              <article className={recordClass} key={group.id}>
                <h3 className="font-semibold text-slate-900">{group.name}</h3>
                <p className="mt-1 text-sm text-slate-600">{group.ageBand}</p>
                <button className={editClass} onClick={() => setGroupId(group.id)} type="button">Ubah kelompok</button>
              </article>
            ))
          )}
        </SettingsSection>

        <SettingsSection
          count={objectives.length}
          description="Tujuan Fase Fondasi yang dapat dipilih guru dalam rencana pembelajaran."
          form={<><LearningObjectiveForm key={objectiveId ?? "new"} record={objectives.find((objective) => objective.id === objectiveId)} />{objectiveId && <button className={editClass} onClick={() => setObjectiveId(undefined)} type="button">Batal ubah / tambah baru</button>}</>}
          formTitle={objectiveId ? "Ubah tujuan pembelajaran" : "Tujuan pembelajaran baru"}
          title="Tujuan pembelajaran"
        >
          {objectives.length === 0 ? (
            <EmptyRecord>Belum ada tujuan pembelajaran.</EmptyRecord>
          ) : (
            objectives.map((objective) => (
              <article className={recordClass} key={objective.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                    {objective.code}
                  </p>
                  <span className="text-xs font-semibold text-slate-600">
                    {objective.active ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
                <h3 className="mt-1 font-semibold text-slate-900">{objective.title}</h3>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  {elementLabels[objective.element]}
                </p>
                {objective.description && (
                  <p className="mt-2 text-sm text-slate-600">{objective.description}</p>
                )}
                <button className={editClass} onClick={() => setObjectiveId(objective.id)} type="button">Ubah tujuan</button>
              </article>
            ))
          )}
        </SettingsSection>

        <SettingsSection
          count={visibleTemplates.length}
          description="Isi awal kegiatan dan asesmen yang dapat digunakan kembali oleh guru."
          form={<><RphTemplateForm key={templateId ?? "new"} record={visibleTemplates.find((template) => template.id === templateId)} />{templateId && <button className={editClass} onClick={() => setTemplateId(undefined)} type="button">Batal ubah / tambah baru</button>}</>}
          formTitle={templateId ? "Ubah template RPH" : "Template RPH baru"}
          title="Template RPH"
        >
          {visibleTemplates.length === 0 ? (
            <EmptyRecord>Belum ada template RPH.</EmptyRecord>
          ) : (
            visibleTemplates.map((template) => (
              <article className={recordClass} key={template.id}>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                  {template.planLabel === "MODUL_AJAR" ? "Modul Ajar" : template.planLabel}
                </p>
                <h3 className="mt-1 font-semibold text-slate-900">{template.name}</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {[template.theme, template.subtheme].filter(Boolean).join(" · ") || "Tanpa tema"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button className={editClass} disabled={pending} onClick={() => setTemplateId(template.id)} type="button">Ubah template</button>
                  <button className={editClass} disabled={pending} onClick={() => archive(template.id)} type="button">Arsipkan template</button>
                </div>
              </article>
            ))
          )}
        </SettingsSection>
      </div>
    </main>
  );
}

function SettingsSection({
  children,
  count,
  description,
  form,
  formTitle,
  title,
}: {
  children: React.ReactNode;
  count: number;
  description: string;
  form: React.ReactNode;
  formTitle: string;
  title: string;
}) {
  return (
    <section className={sectionClass}>
      <div>
        <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">
          {description} {count} data tersimpan.
        </p>
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Data saat ini</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">{children}</div>
        </div>
        <div className="rounded-[5px] border border-blue-100 bg-blue-50/50 p-4 sm:p-5">
          <h3 className="mb-4 text-lg font-semibold text-slate-900">{formTitle}</h3>
          {form}
        </div>
      </div>
    </section>
  );
}

function EmptyRecord({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-[5px] border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
      {children}
    </p>
  );
}
