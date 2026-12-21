"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";

import { reassignPlanGroup } from "../../app/(protected)/rph/workflow-actions";
import { Modal } from "../ui/modal";
import { fieldClass, primaryButtonClass, secondaryButtonClass } from "../ui/styles";

export function RphReassignGroupModal({
  open,
  onClose,
  planId,
  planTheme,
  creatorName,
  currentGroupId,
  groups,
}: {
  open: boolean;
  onClose: () => void;
  planId: string;
  planTheme: string;
  creatorName: string;
  currentGroupId: string;
  groups: Array<{ id: string; name: string }>;
}) {
  const id = useId();
  const router = useRouter();
  const [selectedGroupId, setSelectedGroupId] = useState(
    currentGroupId || groups[0]?.id || "",
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    startTransition(async () => {
      const result = await reassignPlanGroup({
        planId,
        learningGroupId: selectedGroupId,
      });
      if (!result.ok) {
        setErrorMessage(result.message);
        return;
      }
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      description="Pindahkan RPH ini ke kelompok belajar yang sesuai tanpa mengubah isi maupun nama guru pembuatnya."
      onClose={onClose}
      open={open}
      size="md"
      title="Pindah kelompok belajar RPH"
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-xs text-stone-700 sm:text-sm">
          <p className="font-bold text-slate-900">{planTheme || "Tanpa tema"}</p>
          {creatorName && (
            <p className="mt-0.5 text-xs text-stone-600">Pembuat: {creatorName}</p>
          )}
        </div>

        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-group`}>
          Kelompok belajar tujuan
          <select
            className={fieldClass}
            disabled={pending || groups.length === 0}
            id={`${id}-group`}
            name="learningGroupId"
            onChange={(event) => setSelectedGroupId(event.target.value)}
            required
            value={selectedGroupId}
          >
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </label>

        {errorMessage && (
          <p
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 sm:text-sm"
            role="alert"
          >
            {errorMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            className={secondaryButtonClass}
            disabled={pending}
            onClick={onClose}
            type="button"
          >
            Batal
          </button>
          <button
            className={primaryButtonClass}
            disabled={pending || !selectedGroupId}
            type="submit"
          >
            {pending ? "Menyimpan…" : "Simpan kelompok"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
