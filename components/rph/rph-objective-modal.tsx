"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import { createObjective } from "../../app/(protected)/rph/workflow-actions";
import {
  CURATED_OBJECTIVE_PRESETS,
  OBJECTIVE_ELEMENT_META,
  OBJECTIVE_ELEMENT_ORDER,
  suggestNextObjectiveCode,
  type ObjectiveElementKey,
  type ObjectiveOption,
} from "../../lib/rph/objectives";
import { Modal } from "../ui/modal";
import { fieldClass } from "../ui/styles";

export function RphObjectiveModal({
  open,
  onClose,
  existingObjectives,
  onCreated,
  onSelectExisting,
}: {
  open: boolean;
  onClose: () => void;
  existingObjectives: ObjectiveOption[];
  onCreated: (objective: ObjectiveOption) => void;
  onSelectExisting: (objective: ObjectiveOption) => void;
}) {
  const id = useId();
  const [element, setElement] = useState<ObjectiveElementKey>(
    "NILAI_AGAMA_DAN_BUDI_PEKERTI",
  );
  const [code, setCode] = useState(() =>
    suggestNextObjectiveCode("NILAI_AGAMA_DAN_BUDI_PEKERTI", existingObjectives),
  );
  const [codeEdited, setCodeEdited] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const normalizedCode = code.trim().toLowerCase();
  const normalizedTitle = title.trim().toLowerCase();
  const duplicateMatch = existingObjectives.find(
    (item) =>
      (normalizedCode && item.code.trim().toLowerCase() === normalizedCode) ||
      (normalizedTitle && item.title.trim().toLowerCase() === normalizedTitle),
  );

  function handleElementChange(nextElement: ObjectiveElementKey) {
    setElement(nextElement);
    setError("");
    if (!codeEdited) {
      setCode(suggestNextObjectiveCode(nextElement, existingObjectives));
    }
  }

  function applyPreset(preset: { title: string; description: string }) {
    setTitle(preset.title);
    setDescription(preset.description);
    setError("");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    startTransition(async () => {
      const result = await createObjective({
        element,
        code,
        title,
        description,
      });

      if (!result.ok) {
        setError(result.message);
        return;
      }

      onCreated({
        id: result.value.id,
        element: result.value.element,
        code: result.value.code,
        title: result.value.title,
        description: result.value.description,
      });
    });
  }

  return (
    <Modal
      description="Tujuan baru langsung masuk ke bank tujuan sekolah dan otomatis dipilih pada RPH ini."
      onClose={() => {
        if (!pending) onClose();
      }}
      open={open}
      size="lg"
      title="Tambah tujuan pembelajaran"
    >
      <form
        aria-label="Form tambah tujuan pembelajaran"
        className="space-y-4"
        onSubmit={handleSubmit}
      >
        <fieldset className="min-w-0 space-y-4" disabled={pending}>
          <label
            className="block text-sm font-medium text-slate-800"
            htmlFor={`${id}-element`}
          >
            Elemen Fase Fondasi (Kurikulum Merdeka)
            <select
              className={fieldClass}
              id={`${id}-element`}
              name="element"
              onChange={(event) =>
                handleElementChange(event.target.value as ObjectiveElementKey)
              }
              value={element}
            >
              {OBJECTIVE_ELEMENT_ORDER.map((key) => (
                <option key={key} value={key}>
                  {OBJECTIVE_ELEMENT_META[key].label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1.5 rounded-xl border border-teal-200/80 bg-teal-50/45 p-3">
            <p className="text-xs font-bold text-[#0F5C58]">
              Inspirasi cepat ({OBJECTIVE_ELEMENT_META[element].shortLabel})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CURATED_OBJECTIVE_PRESETS[element].map((preset) => (
                <button
                  key={preset.title}
                  className="cursor-pointer rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-left text-xs font-medium text-slate-700 transition hover:border-[#0F5C58] hover:text-[#0F5C58]"
                  onClick={() => applyPreset(preset)}
                  type="button"
                >
                  + {preset.title}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)]">
            <label
              className="block text-sm font-medium text-slate-800"
              htmlFor={`${id}-code`}
            >
              Kode tujuan
              <input
                className={fieldClass}
                id={`${id}-code`}
                maxLength={80}
                name="code"
                onChange={(event) => {
                  setCode(event.target.value);
                  setCodeEdited(true);
                  setError("");
                }}
                placeholder="NABP-2"
                required
                value={code}
              />
            </label>
            <label
              className="block text-sm font-medium text-slate-800"
              htmlFor={`${id}-title`}
            >
              Judul / kalimat tujuan
              <input
                className={fieldClass}
                id={`${id}-title`}
                maxLength={240}
                name="title"
                onChange={(event) => {
                  setTitle(event.target.value);
                  setError("");
                }}
                placeholder="Contoh: Menjaga kebersihan lingkungan kelas"
                required
                value={title}
              />
            </label>
          </div>

          <label
            className="block text-sm font-medium text-slate-800"
            htmlFor={`${id}-description`}
          >
            Indikator / deskripsi singkat (opsional)
            <textarea
              className={fieldClass}
              id={`${id}-description`}
              maxLength={12000}
              name="description"
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Contoh: Anak membuang sampah pada tempatnya dan merapikan alat bermain."
              rows={2}
              value={description}
            />
          </label>

          {duplicateMatch && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <span>
                Sudah ada di bank tujuan:{" "}
                <strong className="font-semibold">
                  {duplicateMatch.code} · {duplicateMatch.title}
                </strong>
              </span>
              <button
                className="cursor-pointer rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
                onClick={() => onSelectExisting(duplicateMatch)}
                type="button"
              >
                Pilih yang sudah ada
              </button>
            </div>
          )}

          {error && (
            <p
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              role="alert"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-stone-200 pt-3">
            <button
              className="min-h-10 cursor-pointer rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-50"
              disabled={pending}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="min-h-10 cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60 sm:text-sm"
              disabled={pending}
              type="submit"
            >
              {pending ? "Menyimpan…" : "Simpan & pilih tujuan"}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
