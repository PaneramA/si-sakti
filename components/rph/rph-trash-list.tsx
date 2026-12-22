"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import {
  deletePlanPermanently,
  restorePlan,
} from "../../app/(protected)/rph/workflow-actions";
import type { TrashedRphPlanSummary } from "../../lib/rph/rph";
import { formatRphDate, statusLabels, statusPillClasses } from "./rph-status";

export function RphTrashList({
  items,
  showCreator = false,
}: {
  items: TrashedRphPlanSummary[];
  showCreator?: boolean;
}) {
  const router = useRouter();
  const busy = useRef(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; failed: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  function runAction(operation: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setFeedback(null);
    startTransition(async () => {
      try {
        await operation();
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

  if (items.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-stone-300 bg-white p-6">
        <h2 className="text-base font-bold text-slate-900">Tempat Sampah kosong</h2>
        <p className="mt-1.5 text-xs text-stone-600 sm:text-sm">
          RPH yang Anda hapus akan tersimpan sementara di sini selama 30 hari sebelum dihapus permanen.
        </p>
        <Link
          className="mt-3 inline-block text-sm font-semibold text-[#0F5C58] hover:underline"
          href="/rph"
        >
          ← Kembali ke daftar RPH
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-3">
      {feedback && (
        <p
          aria-live="polite"
          className={`rounded-2xl border px-4 py-3 text-xs font-medium sm:text-sm ${
            feedback.failed
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-teal-200 bg-teal-50 text-teal-900"
          }`}
          role={feedback.failed ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}

      <div className="space-y-2.5">
        {items.map((item) => (
          <article
            className="space-y-3 rounded-2xl border border-stone-300/90 bg-white p-4 shadow-xs"
            key={item.id}
          >
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-bold text-[#0F5C58]">{item.groupName}</span>
                  <span className="text-stone-400">·</span>
                  <time className="font-medium text-slate-700" dateTime={item.date}>
                    {formatRphDate(item.date)}
                  </time>
                  <span className="text-stone-400">·</span>
                  <span className="text-stone-600">{item.session}</span>
                  {showCreator && (
                    <>
                      <span className="text-stone-400">·</span>
                      <span className="font-semibold text-slate-700">{item.creatorName}</span>
                    </>
                  )}
                </div>
                <h2 className="break-words text-base font-bold text-slate-900">
                  {item.theme || "Tanpa tema"}
                </h2>
                <p className="break-words text-xs text-stone-600">
                  {item.subtheme || "Subtema belum diisi"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    statusPillClasses[item.previousStatus]
                  }`}
                >
                  {statusLabels[item.previousStatus]}
                </span>
                <span
                  className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                    item.daysRemaining <= 3
                      ? "bg-amber-50 text-amber-800 ring-amber-200"
                      : "bg-stone-100 text-stone-700 ring-stone-200"
                  }`}
                >
                  Sisa {item.daysRemaining} hari
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
              <button
                className="inline-flex min-h-9 cursor-pointer items-center justify-center rounded-xl border border-[#0F5C58] bg-[#0F5C58] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0C4B48] disabled:opacity-50"
                disabled={pending}
                onClick={() =>
                  runAction(async () => {
                    const result = await restorePlan({ planId: item.id });
                    if (!result.ok) {
                      setFeedback({ message: result.message, failed: true });
                      return;
                    }
                    setConfirmingId(null);
                    setFeedback({
                      message: "RPH berhasil dipulihkan ke daftar aktif.",
                      failed: false,
                    });
                    router.refresh();
                  })
                }
                type="button"
              >
                Pulihkan
              </button>

              <button
                className="inline-flex min-h-9 cursor-pointer items-center justify-center rounded-xl border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                disabled={pending}
                onClick={() => {
                  setFeedback(null);
                  setConfirmingId(item.id);
                }}
                type="button"
              >
                Hapus permanen
              </button>
            </div>

            {confirmingId === item.id && (
              <div
                aria-label="Konfirmasi hapus permanen RPH"
                className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs sm:text-sm"
                role="group"
              >
                <p className="font-semibold text-slate-900">
                  Hapus permanen RPH ini?
                </p>
                <p className="mt-1 text-slate-600">
                  Data RPH dan file foto yang tidak dipakai RPH lain akan dihapus selamanya dari server.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    className="min-h-9 cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    disabled={pending}
                    onClick={() =>
                      runAction(async () => {
                        const result = await deletePlanPermanently({ planId: item.id });
                        if (!result.ok) {
                          setFeedback({ message: result.message, failed: true });
                          return;
                        }
                        setConfirmingId(null);
                        setFeedback({
                          message: "RPH berhasil dihapus permanen.",
                          failed: false,
                        });
                        router.refresh();
                      })
                    }
                    type="button"
                  >
                    Ya, hapus permanen
                  </button>
                  <button
                    className="min-h-9 cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-50"
                    disabled={pending}
                    onClick={() => setConfirmingId(null)}
                    type="button"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
