import Link from "next/link";
import { PlusIcon } from "../ui/icons";
import { CollapsibleFilter, MobileActionBar } from "../ui/mobile-controls";
import { RphRowActions } from "./rph-row-actions";

export const statusLabels = { DRAFT: "Draf", READY: "Siap digunakan", DONE: "Selesai", ARCHIVED: "Arsip" } as const;
export type PlanStatus = keyof typeof statusLabels;
export type RphFilters = { status?: PlanStatus; learningGroupId?: string; from?: Date; to?: Date };

const statusPillClasses: Record<PlanStatus, string> = {
  DRAFT: "bg-stone-100 text-stone-700 ring-1 ring-stone-200",
  READY: "bg-teal-50 text-[#0F5C58] ring-1 ring-teal-200/80",
  DONE: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80",
  ARCHIVED: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80",
};

export function parseRphFilters(params: Record<string, string | string[] | undefined>): RphFilters {
  const filters: RphFilters = {};
  if (typeof params.status === "string" && Object.hasOwn(statusLabels, params.status)) filters.status = params.status as PlanStatus;
  if (typeof params.learningGroupId === "string" && params.learningGroupId.trim().length > 0 && params.learningGroupId.trim().length <= 128) filters.learningGroupId = params.learningGroupId.trim();
  for (const field of ["from", "to"] as const) {
    const value = params[field];
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) continue;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) filters[field] = date;
  }
  if (filters.from && filters.to && filters.from > filters.to) { delete filters.from; delete filters.to; }
  return filters;
}

export function formatRphDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${value}T00:00:00.000Z`));
}

type ListPlan = { id: string; date: string; session: string; theme: string; subtheme: string; status: PlanStatus; learningGroup: { id: string; name: string } };
const fieldClass = "mt-1 min-h-9 w-full rounded-lg border border-stone-300 bg-[#FAF8F5]/70 px-3 py-1.5 text-sm text-slate-900 outline-none transition focus:border-[#0F5C58] focus:bg-white";

export function RphList({ plans, groups, canManagePlan, canManageSettings, filters = {} }: {
  plans: ListPlan[];
  groups: Array<{ id: string; name: string }>;
  canManagePlan: boolean;
  canManageSettings: boolean;
  filters?: RphFilters;
}) {
  const filtered = Object.keys(filters).length > 0;
  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/dashboard">← Beranda</Link>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Rencana Pembelajaran</h1>
            <p className="text-xs text-stone-600 sm:text-sm">Susun kegiatan bermain, pilih tujuan, lampirkan dokumen, dan cetak RPH resmi.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManagePlan && (
              <Link className="hidden min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105 sm:inline-flex sm:text-sm" href="/rph/new">
                <PlusIcon className="size-4" />
                <span>Buat RPH</span>
              </Link>
            )}
            {canManageSettings && (
              <Link className="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 sm:text-sm" href="/rph/settings">
                Pengaturan RPH
              </Link>
            )}
          </div>
        </header>

        <section aria-label="Ringkasan status" className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-4 sm:overflow-visible sm:pb-0">
          {Object.entries(statusLabels).map(([status, label]) => (
            <div className="min-w-[8.5rem] shrink-0 snap-start rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs sm:min-w-0" key={status}>
              <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">{label}</p>
              <p className="mt-0.5 text-lg font-extrabold text-[#0F5C58] tabular-nums">
                {plans.filter((plan) => plan.status === status).length}
              </p>
            </div>
          ))}
        </section>

        <CollapsibleFilter activeCount={Object.keys(filters).length} title="Filter & cari RPH">
          <form action="/rph" aria-label="Filter RPH" className="grid items-end gap-2.5 rounded-xl border border-stone-300/90 bg-white p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-5" method="get">
            <label className="text-xs font-semibold text-slate-700">Kelompok<select className={fieldClass} defaultValue={filters.learningGroupId ?? ""} name="learningGroupId"><option value="">Semua kelompok</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-700">Status<select className={fieldClass} defaultValue={filters.status ?? ""} name="status"><option value="">Semua status</option>{Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-700">Dari tanggal<input className={fieldClass} defaultValue={filters.from?.toISOString().slice(0, 10)} name="from" type="date" /></label>
            <label className="text-xs font-semibold text-slate-700">Sampai tanggal<input className={fieldClass} defaultValue={filters.to?.toISOString().slice(0, 10)} name="to" type="date" /></label>
            <div className="flex min-h-9 items-center gap-2.5"><button className="min-h-9 cursor-pointer rounded-lg bg-[#0F5C58] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0C4B48]" type="submit">Terapkan</button><Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/rph">Reset</Link></div>
          </form>
        </CollapsibleFilter>

        <section aria-label="Daftar RPH" className="space-y-2.5">
          <p className="text-xs font-medium text-stone-500">{plans.length} rencana{filtered ? " sesuai filter" : " tersedia"}. Ringkasan mengikuti daftar ini.</p>
          {plans.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-white p-5">
              <h2 className="text-base font-bold text-slate-900">{filtered ? "Tidak ada RPH sesuai filter" : "Belum ada RPH"}</h2>
              <p className="mt-1.5 text-xs text-stone-600 sm:text-sm">{filtered ? "Ubah filter untuk melihat rencana lainnya." : canManageSettings ? "Rencana dari guru sekolah aktif akan tampil di sini." : "Rencana pembelajaran Anda akan tampil di sini."}</p>
              {canManagePlan && <Link className="mt-3 inline-block text-sm font-semibold text-[#0F5C58] hover:underline" href="/rph/new">Buat RPH pertama Anda →</Link>}
            </div>
          ) : (
            <div className="space-y-2.5 md:grid md:grid-cols-[10.5rem_9rem_minmax(0,1.8fr)_9.5rem_15.5rem] md:space-y-0 md:overflow-hidden md:rounded-xl md:border md:border-stone-300 md:bg-white md:shadow-xs">
              <div aria-hidden="true" className="hidden border-b border-stone-300 bg-stone-100/90 text-[11px] font-bold uppercase tracking-wider text-stone-700 md:col-span-full md:grid md:grid-cols-subgrid md:divide-x md:divide-stone-300/80">
                <span className="px-3.5 py-2.5">Tanggal / sesi</span><span className="px-3.5 py-2.5">Kelompok</span><span className="px-3.5 py-2.5">Tema / subtema</span><span className="px-3.5 py-2.5">Status</span><span className="px-3.5 py-2.5">Aksi</span>
              </div>
              {plans.map((plan) => (
                <article className="relative grid gap-2.5 rounded-xl border border-stone-300 bg-white p-3.5 shadow-xs transition even:md:bg-[#FAF8F5]/80 hover:bg-teal-50/25 md:col-span-full md:grid-cols-subgrid md:gap-0 md:divide-x md:divide-stone-200 md:rounded-none md:border-0 md:border-b md:border-stone-200 last:md:border-b-0 md:p-0 md:shadow-none" key={plan.id}>
                  <div className="md:flex md:flex-col md:justify-center md:px-3.5 md:py-2.5">
                    <time className="text-sm font-semibold text-slate-900" dateTime={plan.date}>{formatRphDate(plan.date)}</time>
                    <p className="mt-0.5 text-xs font-medium text-stone-500">{plan.session}</p>
                  </div>
                  <p className="text-xs font-bold text-[#0F5C58] md:flex md:items-center md:px-3.5 md:py-2.5 sm:text-sm">{plan.learningGroup.name}</p>
                  <div className="min-w-0 break-words md:flex md:flex-col md:justify-center md:px-3.5 md:py-2.5">
                    <h2 className="text-sm font-bold text-slate-900">{plan.theme || "Tanpa tema"}</h2>
                    <p className="text-xs text-stone-600">{plan.subtheme || "Subtema belum diisi"}</p>
                  </div>
                  <div className="md:flex md:items-center md:px-3.5 md:py-2.5">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusPillClasses[plan.status]}`}>
                      {statusLabels[plan.status]}
                    </span>
                  </div>
                  <div className="md:flex md:items-center md:px-3.5 md:py-2.5">
                    <RphRowActions canManage={canManagePlan} planId={plan.id} status={plan.status} />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {canManagePlan && (
          <MobileActionBar>
            <Link
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-sm font-semibold text-white shadow-sm"
              href="/rph/new"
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
