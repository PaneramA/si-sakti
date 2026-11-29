"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { archivePlan } from "../../app/(protected)/rph/workflow-actions";

type RowStatus = "DRAFT" | "READY" | "DONE" | "ARCHIVED";

export function RphRowActions({ planId, status, canManage }: { planId: string; status: RowStatus; canManage: boolean }) {
  const router = useRouter();
  const [confirmation, setConfirmation] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const detailHref = `/rph/${encodeURIComponent(planId)}`;

  function confirmArchive() {
    setFeedback(null);
    startTransition(async () => {
      const result = await archivePlan({ planId });
      if (!result.ok) {
        setFeedback({ message: result.message, failed: true });
        return;
      }
      setConfirmation(false);
      setFeedback({ message: "RPH berhasil dihapus dari daftar aktif.", failed: false });
      router.refresh();
    });
  }

  const linkClass = "inline-flex min-h-9 items-center justify-center rounded-[5px] border px-3 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2";

  return (
    <div className="min-w-0 md:min-w-[220px]">
      <div aria-label="Aksi RPH" className="flex flex-wrap items-center gap-2">
        <Link className={`${linkClass} ${canManage ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700" : "border-blue-200 bg-white text-blue-700 hover:bg-blue-50"}`} href={detailHref}>
          {canManage ? "Ubah" : "Lihat"}
        </Link>
        {canManage && status !== "ARCHIVED" && (
          <button className="inline-flex min-h-9 items-center justify-center rounded-[5px] border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2" disabled={pending} onClick={() => { setFeedback(null); setConfirmation(true); }} type="button">
            Hapus
          </button>
        )}
        <Link className={`${linkClass} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`} href={`${detailHref}?print=1`}>
          Cetak
        </Link>
      </div>

      {confirmation && (
        <div aria-label="Konfirmasi hapus RPH" className="mt-3 w-full rounded-[5px] border border-red-200 bg-red-50 p-3 text-sm" role="group">
          <p className="font-semibold text-slate-900">Hapus RPH ini?</p>
          <p className="mt-1 text-slate-600">RPH akan dipindahkan ke arsip dan tetap dapat dilihat atau dicetak.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="min-h-9 rounded-[5px] bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-60" disabled={pending} onClick={confirmArchive} type="button">{pending ? "Menghapus…" : "Ya, hapus"}</button>
            <button className="min-h-9 rounded-[5px] border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700" disabled={pending} onClick={() => setConfirmation(false)} type="button">Batal</button>
          </div>
        </div>
      )}

      {feedback && <p aria-live="polite" className={`mt-2 text-xs font-medium ${feedback.failed ? "text-red-700" : "text-emerald-700"}`} role={feedback.failed ? "alert" : "status"}>{feedback.message}</p>}
    </div>
  );
}
