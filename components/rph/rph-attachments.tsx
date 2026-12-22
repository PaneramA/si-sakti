"use client";

import { useState } from "react";

import { FileUploadControl } from "../files/file-upload-control";

export type RphAttachmentItem = {
  id: string;
  fileId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  inlineActivity?: boolean;
};

export type StorageUsageDTO = {
  usedBytes: number;
  quotaBytes: number;
  maxUploadBytes: number;
  percentUsed: number;
  nearQuotaWarning: boolean;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function RphAttachmentsPanel({
  planId,
  canEdit,
  initialAttachments,
  initialUsage,
}: {
  planId: string;
  canEdit: boolean;
  initialAttachments: RphAttachmentItem[];
  initialUsage: StorageUsageDTO | null;
}) {
  const [attachments, setAttachments] = useState(initialAttachments);
  const [usage, setUsage] = useState(initialUsage);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function removeAttachment(fileId: string) {
    setBusyId(fileId);
    setError("");
    try {
      const res = await fetch(
        `/api/files/${encodeURIComponent(fileId)}?planId=${encodeURIComponent(planId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error ?? "Lampiran gagal dihapus.");
      }
      setAttachments((current) => current.filter((item) => item.fileId !== fileId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lampiran gagal dihapus.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-label="Lampiran RPH"
      className="space-y-4 rounded-3xl border border-stone-200/85 bg-white p-5 shadow-xs sm:p-6"
      data-print-hidden
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Dokumen & foto lampiran RPH</h2>
          <p className="text-sm text-slate-600">
            Mendukung PDF, DOCX/DOC, serta foto kegiatan (otomatis dioptimalkan di browser).
          </p>
        </div>
        {usage && (
          <div className="text-right text-xs text-slate-600">
            <p className="font-semibold text-slate-800">
              Kuota sekolah: {formatBytes(usage.usedBytes)} / {formatBytes(usage.quotaBytes)} ({usage.percentUsed}%)
            </p>
            {usage.nearQuotaWarning && (
              <p className="font-semibold text-amber-700">
                Peringatan: pemakaian kuota sudah mencapai 80% atau lebih.
              </p>
            )}
          </div>
        )}
      </div>

      {attachments.length === 0 ? (
        <p className="text-sm text-slate-500">Belum ada dokumen atau foto terlampir pada RPH ini.</p>
      ) : (
        <ul className="space-y-2">
          {attachments.map((item) => (
            <li
              key={item.fileId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-[#FAF8F5]/70 px-4 py-3 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <a
                  className="font-semibold text-[#0F5C58] underline"
                  href={`/api/files/${item.fileId}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  {item.originalName}
                </a>
                {item.inlineActivity && (
                  <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-[#0F5C58] ring-1 ring-teal-200/80">
                    Dipakai di Kegiatan inti
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500">{formatBytes(item.sizeBytes)}</span>
                {canEdit &&
                  (item.inlineActivity ? (
                    <span className="text-xs text-stone-500">
                      Hapus lewat Kegiatan inti
                    </span>
                  ) : (
                    <button
                      className="min-h-11 rounded-[5px] border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-60"
                      disabled={busyId === item.fileId}
                      onClick={() => removeAttachment(item.fileId)}
                      type="button"
                    >
                      {busyId === item.fileId ? "Menghapus…" : "Hapus"}
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      {canEdit && (
        <FileUploadControl
          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp"
          helperText={`Maksimal ${usage ? formatBytes(usage.maxUploadBytes) : "10 MB"} per berkas.`}
          label="Unggah lampiran baru"
          onUploaded={(file) => {
            setAttachments((current) => [
              {
                id: file.id,
                fileId: file.id,
                originalName: file.originalName,
                mimeType: file.mimeType,
                sizeBytes: file.sizeBytes,
              },
              ...current,
            ]);
            if (usage) {
              const nextUsed = usage.usedBytes + file.sizeBytes;
              const nextPercent =
                usage.quotaBytes > 0
                  ? Math.min(100, Math.round((nextUsed / usage.quotaBytes) * 100))
                  : 100;
              setUsage({
                ...usage,
                usedBytes: nextUsed,
                percentUsed: nextPercent,
                nearQuotaWarning: nextPercent >= 80,
              });
            }
          }}
          planId={planId}
          scope="RPH_ATTACHMENT"
        />
      )}
    </section>
  );
}
