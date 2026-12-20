"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { archiveRphTemplate, type SaveRphTemplateInput } from "../../app/(protected)/rph/settings-actions";
import type { SchoolLetterheadDTO } from "../../lib/rph/rph";

import { PlusIcon, SettingsIcon } from "../ui/icons";
import { Modal, StatusBanner } from "../ui/modal";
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
  letterhead?: SchoolLetterheadDTO;
  schoolName?: string;
};

const sectionClass = "rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs sm:p-5";
const recordClass = "flex flex-col justify-between rounded-xl border border-stone-300/80 bg-[#FAF8F5]/80 p-3.5";
const addClass =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-105";
const editClass =
  "min-h-10 cursor-pointer rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-50 disabled:opacity-60";

export function RphSettings({ groups, objectives, templates, letterhead, schoolName }: SettingsProps) {
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupId, setGroupId] = useState<string>();
  const [objectiveModalOpen, setObjectiveModalOpen] = useState(false);
  const [objectiveId, setObjectiveId] = useState<string>();
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateId, setTemplateId] = useState<string>();
  const [archivedIds, setArchivedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState({ message: "", failed: false });
  const [pending, startTransition] = useTransition();

  const visibleTemplates = templates.filter((template) => !archivedIds.includes(template.id));
  const editingGroup = groups.find((group) => group.id === groupId);
  const editingObjective = objectives.find((objective) => objective.id === objectiveId);
  const editingTemplate = visibleTemplates.find((template) => template.id === templateId);

  function archive(id: string) {
    setFeedback({ message: "", failed: false });
    startTransition(async () => {
      try {
        await archiveRphTemplate({ templateId: id });
        setArchivedIds((current) => [...current, id]);
        setTemplateId((current) => (current === id ? undefined : current));
        setFeedback({
          message: "Template berhasil diarsipkan. RPH yang sudah dibuat tetap tersedia.",
          failed: false,
        });
      } catch {
        setFeedback({ message: "Template gagal diarsipkan. Coba lagi.", failed: true });
      }
    });
  }

  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-4">
        <header className="space-y-1">
          <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/rph">
            ← Kembali ke RPH
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Pengaturan RPH</h1>
          <p className="text-xs text-stone-600 sm:text-sm">
            Kelola kelompok belajar, pustaka tujuan Fase Fondasi, dan template kegiatan.
          </p>
        </header>

        {feedback.message && (
          feedback.failed ? (
            <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700" role="alert">
              {feedback.message}
            </p>
          ) : (
            <StatusBanner
              message={feedback.message}
              onDismiss={() => setFeedback({ message: "", failed: false })}
            />
          )
        )}

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex min-w-0 items-center gap-3">
            {letterhead?.logoFile && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt={`Logo ${letterhead.schoolName}`}
                className="size-10 shrink-0 rounded-xl border border-stone-200 bg-white object-contain p-1"
                src={`/api/files/${encodeURIComponent(letterhead.logoFile.id)}`}
              />
            )}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Identitas, logo &amp; kop surat sekolah ({letterhead?.schoolName ?? schoolName ?? "Sekolah aktif"})
              </h2>
              <p className="mt-0.5 text-xs text-stone-600 sm:text-sm">
                Nama sekolah, logo, alamat, dan penandatangan PDF kini diatur terpusat di Pengaturan sekolah.
              </p>
            </div>
          </div>
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#0F5C58] bg-white px-4 py-2 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-50"
            href="/school/settings?tab=profil"
          >
            <SettingsIcon className="size-4" />
            <span>Atur di Pengaturan Sekolah</span>
          </Link>
        </section>

        <SettingsSection
          actionLabel="Kelompok belajar baru"
          count={groups.length}
          description="Nama kelompok dan rentang usia yang tersedia saat guru membuat rencana."
          onCreate={() => {
            setGroupId(undefined);
            setGroupModalOpen(true);
          }}
          title="Kelompok belajar"
        >
          {groups.length === 0 ? (
            <EmptyRecord>Belum ada kelompok belajar.</EmptyRecord>
          ) : (
            groups.map((group) => (
              <article className={recordClass} key={group.id}>
                <div>
                  <h3 className="font-bold text-slate-900">{group.name}</h3>
                  <p className="mt-1 text-sm text-stone-600">{group.ageBand}</p>
                </div>
                <div className="mt-4">
                  <button
                    className={editClass}
                    onClick={() => {
                      setGroupId(group.id);
                      setGroupModalOpen(true);
                    }}
                    type="button"
                  >
                    Ubah kelompok
                  </button>
                </div>
              </article>
            ))
          )}
        </SettingsSection>

        <SettingsSection
          actionLabel="Tujuan pembelajaran baru"
          count={objectives.length}
          description="Tujuan Fase Fondasi yang dapat dipilih guru dalam rencana pembelajaran."
          onCreate={() => {
            setObjectiveId(undefined);
            setObjectiveModalOpen(true);
          }}
          title="Tujuan pembelajaran"
        >
          {objectives.length === 0 ? (
            <EmptyRecord>Belum ada tujuan pembelajaran.</EmptyRecord>
          ) : (
            objectives.map((objective) => (
              <article className={recordClass} key={objective.id}>
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[#0F5C58]">
                      {objective.code}
                    </p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        objective.active
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70"
                          : "bg-stone-100 text-stone-600 ring-1 ring-stone-200"
                      }`}
                    >
                      {objective.active ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-bold text-slate-900">{objective.title}</h3>
                  <p className="mt-1 text-xs font-medium text-stone-500">
                    {elementLabels[objective.element]}
                  </p>
                  {objective.description && (
                    <p className="mt-2 text-sm text-stone-600">{objective.description}</p>
                  )}
                </div>
                <div className="mt-4">
                  <button
                    className={editClass}
                    onClick={() => {
                      setObjectiveId(objective.id);
                      setObjectiveModalOpen(true);
                    }}
                    type="button"
                  >
                    Ubah tujuan
                  </button>
                </div>
              </article>
            ))
          )}
        </SettingsSection>

        <SettingsSection
          actionLabel="Template RPH baru"
          count={visibleTemplates.length}
          description="Isi awal kegiatan dan asesmen yang dapat digunakan kembali oleh guru."
          onCreate={() => {
            setTemplateId(undefined);
            setTemplateModalOpen(true);
          }}
          title="Template RPH"
        >
          {visibleTemplates.length === 0 ? (
            <EmptyRecord>Belum ada template RPH.</EmptyRecord>
          ) : (
            visibleTemplates.map((template) => (
              <article className={recordClass} key={template.id}>
                <div>
                  <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[#0F5C58]">
                    {template.planLabel === "MODUL_AJAR" ? "Modul Ajar" : template.planLabel}
                  </p>
                  <h3 className="mt-1 font-bold text-slate-900">{template.name}</h3>
                  <p className="mt-1 text-sm text-stone-600">
                    {[template.theme, template.subtheme].filter(Boolean).join(" · ") || "Tanpa tema"}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    className={editClass}
                    disabled={pending}
                    onClick={() => {
                      setTemplateId(template.id);
                      setTemplateModalOpen(true);
                    }}
                    type="button"
                  >
                    Ubah template
                  </button>
                  <button
                    className={editClass}
                    disabled={pending}
                    onClick={() => archive(template.id)}
                    type="button"
                  >
                    Arsipkan template
                  </button>
                </div>
              </article>
            ))
          )}
        </SettingsSection>

        <Modal
          description="Kelompok belajar muncul saat guru menyusun rencana pembelajaran."
          onClose={() => {
            setGroupModalOpen(false);
            setGroupId(undefined);
          }}
          open={groupModalOpen}
          size="md"
          title={editingGroup ? "Ubah kelompok belajar" : "Kelompok belajar baru"}
        >
          <LearningGroupForm
            key={editingGroup?.id ?? "new-group"}
            onDone={(message) => {
              setGroupModalOpen(false);
              setGroupId(undefined);
              setFeedback({ message, failed: false });
            }}
            record={editingGroup}
          />
        </Modal>

        <Modal
          description="Tujuan Fase Fondasi dapat diaktifkan atau dinonaktifkan kapan saja."
          onClose={() => {
            setObjectiveModalOpen(false);
            setObjectiveId(undefined);
          }}
          open={objectiveModalOpen}
          size="lg"
          title={editingObjective ? "Ubah tujuan pembelajaran" : "Tujuan pembelajaran baru"}
        >
          <LearningObjectiveForm
            key={editingObjective?.id ?? "new-objective"}
            onDone={(message) => {
              setObjectiveModalOpen(false);
              setObjectiveId(undefined);
              setFeedback({ message, failed: false });
            }}
            record={editingObjective}
          />
        </Modal>

        <Modal
          description="Isi kerangka kegiatan awal, inti, penutup, serta teknik asesmen bawaan."
          onClose={() => {
            setTemplateModalOpen(false);
            setTemplateId(undefined);
          }}
          open={templateModalOpen}
          size="xl"
          title={editingTemplate ? "Ubah template RPH" : "Template RPH baru"}
        >
          <RphTemplateForm
            key={editingTemplate?.id ?? "new-template"}
            onDone={(message) => {
              setTemplateModalOpen(false);
              setTemplateId(undefined);
              setFeedback({ message, failed: false });
            }}
            record={editingTemplate}
          />
        </Modal>
      </div>
    </div>
  );
}

function SettingsSection({
  actionLabel,
  children,
  count,
  description,
  onCreate,
  title,
}: {
  actionLabel: string;
  children: React.ReactNode;
  count: number;
  description: string;
  onCreate: () => void;
  title: string;
}) {
  return (
    <section className={sectionClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-sm text-stone-600">
            {description} {count} data tersimpan.
          </p>
        </div>
        <button className={addClass} onClick={onCreate} type="button">
          <PlusIcon className="size-4" />
          <span>{actionLabel}</span>
        </button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}

function EmptyRecord({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-stone-300 bg-[#FAF8F5] p-5 text-sm text-stone-600 sm:col-span-2 lg:col-span-3">
      {children}
    </p>
  );
}
