import Link from "next/link";

import type { RphGroupSummary } from "../../lib/rph/rph";
import { ArrowRightIcon } from "../ui/icons";

export function RphGroupHub({
  groups,
  canManagePlan,
  canManageSettings,
}: {
  groups: RphGroupSummary[];
  canManagePlan: boolean;
  canManageSettings: boolean;
}) {
  if (groups.length === 0) {
    return (
      <section
        aria-label="Kelompok belajar RPH"
        className="rounded-2xl border border-dashed border-stone-300 bg-white p-6"
      >
        <h2 className="text-base font-bold text-slate-900">
          Belum ada kelompok belajar
        </h2>
        <p className="mt-1.5 text-xs text-stone-600 sm:text-sm">
          {canManageSettings
            ? "Tambahkan kelas di menu Tahun ajaran dan kelas atau langsung buat kelompok belajar di Pengaturan RPH."
            : "Hubungi kepala sekolah untuk menyiapkan kelompok belajar sebelum menyusun RPH."}
        </p>
        {canManageSettings && (
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              className="text-sm font-semibold text-[#0F5C58] hover:underline"
              href="/students/classes"
            >
              Buka Tahun ajaran &amp; kelas →
            </Link>
            <Link
              className="text-sm font-semibold text-[#0F5C58] hover:underline"
              href="/rph/settings"
            >
              Buka Pengaturan RPH →
            </Link>
          </div>
        )}
      </section>
    );
  }

  return (
    <section aria-label="Kelompok belajar RPH" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-stone-600 sm:text-sm">
          Pilih kelompok belajar untuk melihat dan mengelola RPH di kelompok tersebut.
        </p>
        <span className="text-xs font-semibold text-stone-500">
          {groups.length} kelompok belajar
        </span>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((group) => {
          const groupHref = `/rph?learningGroupId=${encodeURIComponent(group.id)}`;
          return (
            <article
              className="flex flex-col justify-between rounded-2xl border border-stone-300/90 bg-white p-4 shadow-xs transition hover:border-teal-400/80 hover:shadow-sm sm:p-5"
              key={group.id}
            >
              <div>
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-extrabold tracking-tight text-slate-900">
                      {group.name}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-stone-500">
                      {group.ageBand}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-[#0F5C58] ring-1 ring-teal-200/80 tabular-nums">
                    {group.totalPlans} RPH
                  </span>
                </div>

                <div className="mt-3.5 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-md bg-stone-100 px-2 py-0.5 text-stone-700">
                    {group.draftCount} Draf
                  </span>
                  <span className="rounded-md bg-teal-50/80 px-2 py-0.5 text-[#0F5C58]">
                    {group.readyCount} Siap
                  </span>
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-800">
                    {group.doneCount} Selesai
                  </span>
                  {group.archivedCount > 0 && (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-800">
                      {group.archivedCount} Arsip
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/80 pt-3">
                <Link
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F5C58] hover:underline"
                  href={groupHref}
                >
                  <span>Buka daftar RPH</span>
                  <ArrowRightIcon className="size-4" />
                </Link>
                {canManagePlan && (
                  <Link
                    className="rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-[#0F5C58]"
                    href={`/rph/new?learningGroupId=${encodeURIComponent(group.id)}`}
                  >
                    + Buat di sini
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
