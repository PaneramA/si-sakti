import Link from "next/link";

import type { RphGroupSummary } from "../../lib/rph/rph";
import { PlusIcon } from "../ui/icons";
import { CollapsibleFilter, MobileActionBar } from "../ui/mobile-controls";
import { RphGroupHub } from "./rph-group-hub";
import { RphLocalDraftBanner } from "./rph-local-draft-banner";
import { RphRowActions } from "./rph-row-actions";
import {
  formatRphDate,
  statusLabels,
  statusPillClasses,
  type PlanStatus,
} from "./rph-status";

export { formatRphDate, statusLabels, type PlanStatus };

export type RphFilters = {
  status?: PlanStatus;
  learningGroupId?: string;
  from?: Date;
  to?: Date;
  view?: "all";
  scope?: "mine";
};

export function parseRphFilters(
  params: Record<string, string | string[] | undefined>,
): RphFilters {
  const filters: RphFilters = {};
  if (typeof params.status === "string" && Object.hasOwn(statusLabels, params.status)) {
    filters.status = params.status as PlanStatus;
  }
  if (
    typeof params.learningGroupId === "string" &&
    params.learningGroupId.trim().length > 0 &&
    params.learningGroupId.trim().length <= 128
  ) {
    filters.learningGroupId = params.learningGroupId.trim();
  }
  if (params.view === "all") filters.view = "all";
  if (params.scope === "mine") filters.scope = "mine";

  for (const field of ["from", "to"] as const) {
    const value = params[field];
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) continue;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) {
      filters[field] = date;
    }
  }
  if (filters.from && filters.to && filters.from > filters.to) {
    delete filters.from;
    delete filters.to;
  }
  return filters;
}

export function isRphHubMode(filters: RphFilters): boolean {
  return (
    !filters.learningGroupId &&
    !filters.view &&
    !filters.scope &&
    !filters.status &&
    !filters.from &&
    !filters.to
  );
}

export type ListPlan = {
  id: string;
  date: string;
  session: string;
  theme: string;
  subtheme: string;
  status: PlanStatus;
  creatorMembershipId: string;
  creatorName: string;
  learningGroup: { id: string; name: string };
};

const fieldClass =
  "mt-1 min-h-9 w-full rounded-lg border border-stone-300 bg-[#FAF8F5]/70 px-3 py-1.5 text-sm text-slate-900 outline-none transition focus:border-[#0F5C58] focus:bg-white";

export function RphList({
  plans,
  groups,
  groupSummaries = [],
  currentMembershipId = "",
  schoolId = "",
  actorMembershipId = "",
  trashedCount = 0,
  canManagePlan,
  canManageSettings,
  filters = {},
}: {
  plans: ListPlan[];
  groups: Array<{ id: string; name: string }>;
  groupSummaries?: RphGroupSummary[];
  currentMembershipId?: string;
  schoolId?: string;
  actorMembershipId?: string;
  trashedCount?: number;
  canManagePlan: boolean;
  canManageSettings: boolean;
  filters?: RphFilters;
}) {
  const hubMode = isRphHubMode(filters);
  const isTeacher = !canManageSettings;
  const activeGroup = filters.learningGroupId
    ? groups.find((group) => group.id === filters.learningGroupId)
    : undefined;
  const createHref = filters.learningGroupId
    ? `/rph/new?learningGroupId=${encodeURIComponent(filters.learningGroupId)}`
    : "/rph/new";

  const narrowingCount = [
    filters.learningGroupId,
    filters.status,
    filters.from,
    filters.to,
    filters.scope,
  ].filter(Boolean).length;
  const filtered = Boolean(filters.status || filters.from || filters.to);
  const resetHref = filters.learningGroupId
    ? `/rph?learningGroupId=${encodeURIComponent(filters.learningGroupId)}`
    : filters.scope === "mine"
      ? "/rph?scope=mine"
      : "/rph?view=all";

  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            {hubMode ? (
              <Link
                className="text-xs font-semibold text-[#0F5C58] hover:underline"
                href="/dashboard"
              >
                ← Beranda
              </Link>
            ) : (
              <Link
                className="text-xs font-semibold text-[#0F5C58] hover:underline"
                href="/rph"
              >
                ← Semua kelompok
              </Link>
            )}
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {activeGroup
                ? `RPH · ${activeGroup.name}`
                : filters.scope === "mine"
                  ? "RPH Saya"
                  : "Rencana Pembelajaran"}
            </h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Susun kegiatan bermain, pilih tujuan, lihat pembuat RPH, dan cetak dokumen resmi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              className={`inline-flex min-h-10 items-center rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                !hubMode && filters.view === "all" && !filters.learningGroupId && !filters.scope
                  ? "border-[#0F5C58] bg-teal-50 text-[#0F5C58]"
                  : "border-stone-300 bg-white text-slate-700 hover:bg-stone-50"
              }`}
              href="/rph?view=all"
            >
              Semua RPH
            </Link>
            {isTeacher && (
              <Link
                className={`inline-flex min-h-10 items-center rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                  filters.scope === "mine"
                    ? "border-[#0F5C58] bg-teal-50 text-[#0F5C58]"
                    : "border-stone-300 bg-white text-slate-700 hover:bg-stone-50"
                }`}
                href="/rph?scope=mine"
              >
                RPH Saya
              </Link>
            )}
            {canManagePlan && (
              <Link
                className="hidden min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105 sm:inline-flex sm:text-sm"
                href={createHref}
              >
                <PlusIcon className="size-4" />
                <span>Buat RPH</span>
              </Link>
            )}
            {(canManagePlan || canManageSettings) && (
              <Link
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-50 sm:text-sm"
                href="/rph/trash"
              >
                <span>Tempat Sampah</span>
                {trashedCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-900 tabular-nums">
                    {trashedCount}
                  </span>
                )}
              </Link>
            )}
            {canManageSettings && (
              <Link
                className="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 sm:text-sm"
                href="/rph/settings"
              >
                Pengaturan RPH
              </Link>
            )}
          </div>
        </header>

        {canManagePlan && schoolId && actorMembershipId && (
          <RphLocalDraftBanner
            actorMembershipId={actorMembershipId}
            schoolId={schoolId}
          />
        )}

        {hubMode ? (
          <RphGroupHub
            canManagePlan={canManagePlan}
            canManageSettings={canManageSettings}
            groups={groupSummaries}
          />
        ) : (
          <>
            <section
              aria-label="Ringkasan status"
              className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0"
            >
              {Object.entries(statusLabels).map(([status, label]) => (
                <div
                  className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs sm:min-w-0"
                  key={status}
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    {label}
                  </p>
                  <p className="mt-0.5 text-lg font-extrabold text-[#0F5C58] tabular-nums">
                    {plans.filter((plan) => plan.status === status).length}
                  </p>
                </div>
              ))}
            </section>

            <CollapsibleFilter activeCount={narrowingCount} title="Filter & cari RPH">
              <form
                action="/rph"
                aria-label="Filter RPH"
                className="grid items-end gap-2.5 rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-5"
                method="get"
              >
                {filters.scope === "mine" ? (
                  <input name="scope" type="hidden" value="mine" />
                ) : (
                  <input name="view" type="hidden" value="all" />
                )}
                <label className="text-xs font-semibold text-slate-700">
                  Kelompok
                  <select
                    className={fieldClass}
                    defaultValue={filters.learningGroupId ?? ""}
                    name="learningGroupId"
                  >
                    <option value="">Semua kelompok</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Status
                  <select
                    className={fieldClass}
                    defaultValue={filters.status ?? ""}
                    name="status"
                  >
                    <option value="">Semua status</option>
                    {Object.entries(statusLabels).map(([status, label]) => (
                      <option key={status} value={status}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Dari tanggal
                  <input
                    className={fieldClass}
                    defaultValue={filters.from?.toISOString().slice(0, 10)}
                    name="from"
                    type="date"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Sampai tanggal
                  <input
                    className={fieldClass}
                    defaultValue={filters.to?.toISOString().slice(0, 10)}
                    name="to"
                    type="date"
                  />
                </label>
                <div className="flex min-h-9 items-center gap-2.5">
                  <button
                    className="min-h-9 cursor-pointer rounded-lg bg-[#0F5C58] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0C4B48]"
                    type="submit"
                  >
                    Terapkan
                  </button>
                  <Link
                    className="text-xs font-semibold text-[#0F5C58] hover:underline"
                    href={resetHref}
                  >
                    Reset
                  </Link>
                </div>
              </form>
            </CollapsibleFilter>

            <section aria-label="Daftar RPH" className="space-y-2.5">
              <p className="text-xs font-medium text-stone-500">
                {plans.length} rencana{filtered ? " sesuai filter" : " tersedia"}. Ringkasan
                mengikuti daftar ini.
              </p>
              {plans.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 bg-white p-5">
                  <h2 className="text-base font-bold text-slate-900">
                    {filtered ? "Tidak ada RPH sesuai filter" : "Belum ada RPH"}
                  </h2>
                  <p className="mt-1.5 text-xs text-stone-600 sm:text-sm">
                    {filtered
                      ? "Ubah filter untuk melihat rencana lainnya."
                      : canManageSettings
                        ? "Rencana dari guru sekolah aktif akan tampil di sini."
                        : "Rencana pembelajaran sekolah akan tampil di sini."}
                  </p>
                  {canManagePlan && (
                    <Link
                      className="mt-3 inline-block text-sm font-semibold text-[#0F5C58] hover:underline"
                      href={createHref}
                    >
                      Buat RPH pertama Anda →
                    </Link>
                  )}
                </div>
              ) : (
                <div
                  className={`space-y-2.5 xl:grid xl:space-y-0 xl:overflow-hidden xl:rounded-xl xl:border xl:border-stone-300 xl:bg-white xl:shadow-xs ${
                    activeGroup
                      ? "xl:grid-cols-[9.5rem_9.5rem_minmax(0,1.8fr)_8.25rem_16.5rem]"
                      : "xl:grid-cols-[9rem_7rem_9rem_minmax(0,1.6fr)_8.25rem_16.5rem]"
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="hidden border-b border-stone-300 bg-stone-100/90 text-[11px] font-bold uppercase tracking-wider text-stone-700 xl:col-span-full xl:grid xl:grid-cols-subgrid xl:divide-x xl:divide-stone-300/80"
                  >
                    <span className="px-3.5 py-2.5">Tanggal / sesi</span>
                    {!activeGroup && <span className="px-3.5 py-2.5">Kelompok</span>}
                    <span className="px-3.5 py-2.5">Pembuat</span>
                    <span className="px-3.5 py-2.5">Tema / subtema</span>
                    <span className="px-3.5 py-2.5">Status</span>
                    <span className="px-3.5 py-2.5">Aksi</span>
                  </div>
                  {plans.map((plan) => {
                    const isOwner =
                      Boolean(currentMembershipId) &&
                      plan.creatorMembershipId === currentMembershipId;
                    return (
                      <article
                        className="relative grid gap-2.5 rounded-xl border border-stone-300 bg-white p-3.5 shadow-xs transition even:xl:bg-[#FAF8F5]/80 hover:bg-teal-50/25 xl:col-span-full xl:grid-cols-subgrid xl:gap-0 xl:divide-x xl:divide-stone-200 xl:rounded-none xl:border-0 xl:border-b xl:border-stone-200 last:xl:border-b-0 xl:p-0 xl:shadow-none"
                        key={plan.id}
                      >
                        <div className="xl:flex xl:flex-col xl:justify-center xl:px-3.5 xl:py-2.5">
                          <time className="text-sm font-semibold text-slate-900" dateTime={plan.date}>
                            {formatRphDate(plan.date)}
                          </time>
                          <p className="mt-0.5 text-xs font-medium text-stone-500">{plan.session}</p>
                        </div>

                        {!activeGroup && (
                          <p className="text-xs font-bold text-[#0F5C58] xl:flex xl:items-center xl:px-3.5 xl:py-2.5 sm:text-sm">
                            {plan.learningGroup.name}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-xs xl:px-3.5 xl:py-2.5">
                          <span className="font-semibold text-slate-800">{plan.creatorName}</span>
                          {isOwner && (
                            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0F5C58] ring-1 ring-teal-200/80">
                              Anda
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 break-words xl:flex xl:flex-col xl:justify-center xl:px-3.5 xl:py-2.5">
                          <h2 className="text-sm font-bold text-slate-900">
                            {plan.theme || "Tanpa tema"}
                          </h2>
                          <p className="text-xs text-stone-600">
                            {plan.subtheme || "Subtema belum diisi"}
                          </p>
                        </div>

                        <div className="xl:flex xl:items-center xl:px-3.5 xl:py-2.5">
                          <span
                            className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusPillClasses[plan.status] ?? statusPillClasses.READY}`}
                          >
                            {statusLabels[plan.status] ?? "Siap digunakan"}
                          </span>
                        </div>

                        <div className="xl:flex xl:items-center xl:px-3.5 xl:py-2.5">
                          <RphRowActions
                            canDuplicate={canManagePlan}
                            canManageOwn={canManagePlan && isOwner}
                            canReassignGroup={canManageSettings}
                            creatorName={plan.creatorName}
                            currentGroupId={plan.learningGroup.id}
                            groups={groups}
                            planId={plan.id}
                            planTheme={plan.theme}
                            status={plan.status}
                          />
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {canManagePlan && (
          <MobileActionBar>
            <Link
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-sm font-semibold text-white shadow-sm"
              href={createHref}
            >
              <PlusIcon className="size-4" />
              <span>Buat RPH</span>
            </Link>
          </MobileActionBar>
        )}
      </div>
    </div>
  );
}
