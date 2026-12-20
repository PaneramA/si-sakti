"use client";

import { useState, type ChangeEvent } from "react";
import type { FileScope } from "@prisma/client";

import { optimizeImageFileIfNeeded } from "../../lib/core/image-optimize";

export type UploadedFileMeta = {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
};

export function FileUploadControl({
  scope,
  accept,
  label,
  helperText,
  planId,
  disabled = false,
  onUploaded,
}: {
  scope: FileScope;
  accept: string;
  label: string;
  helperText?: string;
  planId?: string;
  disabled?: boolean;
  onUploaded: (file: UploadedFileMeta) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState({ message: "", failed: false });

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const rawFile = input.files?.[0];
    if (!rawFile) return;

    setUploading(true);
    setFeedback({ message: "", failed: false });
    try {
      const prepared = await optimizeImageFileIfNeeded(rawFile);
      const formData = new FormData();
      formData.append("file", prepared);
      formData.append("scope", scope);
      if (planId) formData.append("planId", planId);

      const response = await fetch("/api/files", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as
        | { file: UploadedFileMeta }
        | { error?: string };

      if (!response.ok || !("file" in payload)) {
        throw new Error(
          "error" in payload && payload.error
            ? payload.error
            : "Gagal mengunggah berkas. Silakan coba lagi.",
        );
      }

      onUploaded(payload.file);
      setFeedback({
        message: `Berkas "${payload.file.originalName}" berhasil diunggah.`,
        failed: false,
      });
      input.value = "";
    } catch (error) {
      setFeedback({
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unggahan gagal. Periksa ukuran dan tipe berkas lalu coba lagi.",
        failed: true,
      });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-slate-800">
        {label}
        <input
          accept={accept}
          className="mt-1.5 block w-full rounded-xl border border-stone-300 bg-[#FAF8F5]/70 px-3 py-2 text-sm text-slate-800 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#0F5C58]"
          disabled={disabled || uploading}
          onChange={handleFileChange}
          type="file"
        />
      </label>
      {helperText && <p className="text-xs text-slate-500">{helperText}</p>}
      {uploading && (
        <p aria-live="polite" className="text-xs text-blue-700">
          Mengunggah berkas…
        </p>
      )}
      {feedback.message && (
        <p
          className={`text-xs ${feedback.failed ? "text-red-700" : "text-emerald-700"}`}
          role={feedback.failed ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
