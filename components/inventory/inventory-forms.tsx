"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import type { InventoryCondition } from "@prisma/client";

import {
  recordMaintenanceLog,
  saveInventoryItem,
} from "../../app/(protected)/inventory/actions";
import type { InventoryItemDTO } from "../../lib/inventory/inventory";
import { FileUploadControl, type UploadedFileMeta } from "../files/file-upload-control";
import { fieldClass, primaryButtonClass as buttonClass } from "../ui/styles";

export const conditionLabels: Record<InventoryCondition, string> = {
  GOOD: "Baik",
  NEEDS_MAINTENANCE: "Perlu perawatan",
  DAMAGED: "Rusak",
};

export function InventoryItemForm({
  record,
  onDone,
}: {
  record?: InventoryItemDTO;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [photo, setPhoto] = useState<UploadedFileMeta | null>(
    record?.photo
      ? { id: record.photo.id, originalName: record.photo.originalName, sizeBytes: 0, mimeType: "" }
      : null,
  );
  const [feedback, setFeedback] = useState({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        await saveInventoryItem({
          id: record?.id,
          code: String(data.get("code") ?? ""),
          name: String(data.get("name") ?? ""),
          category: String(data.get("category") ?? ""),
          location: String(data.get("location") ?? ""),
          quantity: Number(data.get("quantity")),
          acquiredAt: String(data.get("acquiredAt") ?? "") || null,
          condition: String(data.get("condition") ?? "GOOD") as InventoryCondition,
          notes: String(data.get("notes") ?? ""),
          photoFileId: photo?.id ?? null,
        });
        if (!record) {
          form.reset();
          setPhoto(null);
        }
        const message = "Barang inventaris berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Data barang gagal disimpan.",
          failed: true,
        });
      }
    });
  }

  return (
    <form
      aria-label={record ? `Ubah barang ${record.code}` : "Tambah barang inventaris"}
      className="space-y-4"
      onSubmit={submit}
    >
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-code`}>
            Kode inventaris
            <input
              className={fieldClass}
              defaultValue={record?.code}
              id={`${id}-code`}
              maxLength={40}
              name="code"
              placeholder="Contoh: INV-003"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-name`}>
            Nama barang
            <input
              className={fieldClass}
              defaultValue={record?.name}
              id={`${id}-name`}
              maxLength={140}
              name="name"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-category`}>
            Kategori
            <input
              className={fieldClass}
              defaultValue={record?.category}
              id={`${id}-category`}
              maxLength={80}
              name="category"
              placeholder="Contoh: Mebel, APE, Elektronik"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-location`}>
            Lokasi
            <input
              className={fieldClass}
              defaultValue={record?.location}
              id={`${id}-location`}
              maxLength={120}
              name="location"
              placeholder="Contoh: Ruang Kelompok B1"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-qty`}>
            Jumlah
            <input
              className={fieldClass}
              defaultValue={record?.quantity ?? 1}
              id={`${id}-qty`}
              min={1}
              name="quantity"
              required
              type="number"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-date`}>
            Tanggal perolehan
            <input
              className={fieldClass}
              defaultValue={record?.acquiredAt ?? ""}
              id={`${id}-date`}
              name="acquiredAt"
              type="date"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-cond`}>
            Kondisi
            <select
              className={fieldClass}
              defaultValue={record?.condition ?? "GOOD"}
              id={`${id}-cond`}
              name="condition"
            >
              {(Object.keys(conditionLabels) as InventoryCondition[]).map((condition) => (
                <option key={condition} value={condition}>
                  {conditionLabels[condition]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-notes`}>
          Catatan (opsional)
          <textarea
            className={fieldClass}
            defaultValue={record?.notes}
            id={`${id}-notes`}
            maxLength={1000}
            name="notes"
            rows={2}
          />
        </label>
        <FileUploadControl
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          disabled={pending}
          helperText="Opsional: foto barang dioptimalkan di browser sebelum diunggah (maks. 10 MB)."
          label="Foto barang (opsional)"
          onUploaded={(file) => setPhoto(file)}
          scope="INVENTORY_PHOTO"
        />
        {photo && (
          <p className="text-xs text-slate-600">
            Foto terpasang: <span className="font-semibold">{photo.originalName}</span>
          </p>
        )}
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : record ? "Simpan perubahan barang" : "Simpan barang"}
        </button>
      </fieldset>
      {feedback.message && (
        <p
          className={`text-sm ${feedback.failed ? "text-red-700" : "text-emerald-700"}`}
          role={feedback.failed ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}
    </form>
  );
}

export function MaintenanceLogForm({
  itemId,
  currentCondition,
  onDone,
}: {
  itemId: string;
  currentCondition: InventoryCondition;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        await recordMaintenanceLog({
          itemId,
          newCondition: String(data.get("newCondition") ?? currentCondition) as InventoryCondition,
          note: String(data.get("note") ?? ""),
        });
        form.reset();
        const message = "Catatan perawatan berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Catatan perawatan gagal disimpan.",
          failed: true,
        });
      }
    });
  }

  return (
    <form
      aria-label={`Catat perawatan ${itemId}`}
      className="space-y-4"
      onSubmit={submit}
    >
      <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-cond`}>
        Kondisi baru
        <select
          aria-label="Kondisi baru"
          className={fieldClass}
          defaultValue={currentCondition}
          disabled={pending}
          id={`${id}-cond`}
          name="newCondition"
        >
          {(Object.keys(conditionLabels) as InventoryCondition[]).map((condition) => (
            <option key={condition} value={condition}>
              {conditionLabels[condition]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-note`}>
        Catatan perawatan
        <input
          aria-label="Catatan perawatan"
          className={fieldClass}
          disabled={pending}
          id={`${id}-note`}
          maxLength={500}
          minLength={2}
          name="note"
          placeholder="Catatan perawatan atau pemeriksaan"
          required
        />
      </label>
      <button
        className={buttonClass}
        disabled={pending}
        type="submit"
      >
        {pending ? "Menyimpan…" : "Catat perawatan"}
      </button>
      {feedback.message && (
        <p
          className={`text-sm ${feedback.failed ? "text-red-700" : "text-emerald-700"}`}
          role={feedback.failed ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}
    </form>
  );
}
