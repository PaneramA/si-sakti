"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { archivePlan, duplicatePlan } from "../../app/(protected)/rph/workflow-actions";
import { RphReassignGroupModal } from "./rph-reassign-group-modal";

type RowStatus = "DRAFT" | "READY" | "DONE" | "ARCHIVED";

export function RphRowActions({
  planId,
  status,
  canManageOwn,
  canDuplicate = false,
  canReassignGroup = false,
  planTheme = "",
  creatorName = "",
  currentGroupId = "",
  groups = [],
}: {
  planId: string;
  status: RowStatus;
  canManageOwn: boolean;
  canDuplicate?: boolean;
  canReassignGroup?: boolean;
  planTheme?: string;
  creatorName?: string;
  currentGroupId?: string;
  groups?: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const busy = useRef(false);
  const [confirmation, setConfirmation] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const detailHref = `/rph/${encodeURIComponent(planId)}`;

  function confirmArchive() {
    if (busy.current) return;
    busy.current = true;
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await archivePlan({ planId });
        if (!result.ok) {
          setFeedback({ message: result.message, failed: true });
          return;
        }
        setConfirmation(false);
        setFeedback({ message: "RPH berhasil dihapus dari daftar aktif.", failed: false });
      } catch {
        setFeedback({
          message: "Tidak dapat menghubungi server. Silakan coba lagi.",
          failed: true,
        });
      } finally {
        busy.current = false;
      }
    });
  }

  function handleDuplicate() {
    if (busy.current) return;
    busy.current = true;
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await duplicatePlan({ planId });
        if (!result.ok) {
          setFeedback({ message: result.message, failed: true });
          return;
        }
        router.push(`/rph/${encodeURIComponent(result.value.id)}`);
      } catch {
        setFeedback({
          message: "Tidak dapat menghubungi server. Silakan coba lagi.",
          failed: true,
        });
      } finally {
        busy.current = false;
      }
    });
  }

  const linkClass =
    "inline-flex min-h-8 items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C58] focus-visible:ring-offset-2";

  const directEdit = canManageOwn && status === "DRAFT";

  return (
    <div className="w-full min-w-0">
      <div aria-label="Aksi RPH" className="flex flex-wrap items-center gap-1.5">
        <Link
          className={`${linkClass} ${
            directEdit
              ? "border-[#0F5C58] bg-[#0F5C58] text-white hover:bg-[#0C4B48]"
              : "border-stone-300 bg-white text-[#0F5C58] hover:bg-teal-50"
          }`}
          href={detailHref}
        >
          {directEdit ? "Ubah" : "Lihat"}
        </Link>

        {canDuplicate && (
          <button
            className="inline-flex min-h-8 cursor-pointer items-center justify-center rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-100/80 disabled:opacity-60"
            disabled={pending}
            onClick={handleDuplicate}
            type="button"
          >
            Duplikat
          </button>
        )}

        {canReassignGroup && (
          <button
            className="inline-flex min-h-8 cursor-pointer items-center justify-center rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-100/80 disabled:opacity-60"
            disabled={pending}
            onClick={() => {
              setFeedback(null);
              setReassignOpen(true);
            }}
            type="button"
          >
            Pindah kelompok
          </button>
        )}

        {canManageOwn && status !== "ARCHIVED" && (
          <button
            className="inline-flex min-h-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 disabled:opacity-60"
            disabled={pending}
            onClick={() => {
              setFeedback(null);
              setConfirmation(true);
            }}
            type="button"
          >
            Hapus
          </button>
        )}

        <Link
          className={`${linkClass} border-stone-300 bg-white text-slate-700 hover:bg-stone-50`}
          href={`${detailHref}?print=1`}
        >
          Cetak
        </Link>
      </div>

      {confirmation && (
        <div
          aria-label="Konfirmasi hapus RPH"
          className="mt-3 w-full rounded-[5px] border border-red-200 bg-red-50 p-3 text-sm"
          role="group"
        >
          <p className="font-semibold text-slate-900">Hapus RPH ini?</p>
          <p className="mt-1 text-slate-600">
            RPH akan dipindahkan ke arsip dan tetap dapat dilihat atau dicetak.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className="min-h-9 rounded-[5px] bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              disabled={pending}
              onClick={confirmArchive}
              type="button"
            >
              {pending ? "Menghapus…" : "Ya, hapus"}
            </button>
            <button
              className="min-h-9 rounded-[5px] border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
              disabled={pending}
              onClick={() => setConfirmation(false)}
              type="button"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <p
          aria-live="polite"
          className={`mt-2 text-xs font-medium ${
            feedback.failed ? "text-red-700" : "text-emerald-700"
          }`}
          role={feedback.failed ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}

      {canReassignGroup && reassignOpen && (
        <RphReassignGroupModal
          creatorName={creatorName}
          currentGroupId={currentGroupId}
          groups={groups}
          onClose={() => setReassignOpen(false)}
          open={reassignOpen}
          planId={planId}
          planTheme={planTheme}
        />
      )}
    </div>
  );
}
