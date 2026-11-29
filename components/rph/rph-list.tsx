import Link from "next/link";
import { RphRowActions } from "./rph-row-actions";

export const statusLabels = { DRAFT: "Draf", READY: "Siap digunakan", DONE: "Selesai", ARCHIVED: "Arsip" } as const;
export type PlanStatus = keyof typeof statusLabels;
export type RphFilters = { status?: PlanStatus; learningGroupId?: string; from?: Date; to?: Date };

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
const fieldClass = "mt-1 min-h-11 w-full rounded-[5px] border border-slate-300 bg-white px-3 py-2";

export function RphList({ plans, groups, canManagePlan, canManageSettings, filters = {} }: {
  plans: ListPlan[];
  groups: Array<{ id: string; name: string }>;
  canManagePlan: boolean;
  canManageSettings: boolean;
  filters?: RphFilters;
}) {
  const filtered = Object.keys(filters).length > 0;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="space-y-3">
          <Link className="text-sm font-semibold text-blue-700" href="/dashboard">← Beranda</Link>
          <h1 className="text-3xl font-bold text-slate-900">Rencana Pembelajaran</h1>
          <p className="text-slate-600">Susun kegiatan bermain, pilih tujuan, dan refleksikan pembelajaran setiap hari.</p>
          <div className="flex flex-wrap gap-3">
            {canManagePlan && <Link className="rounded-[5px] bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-3 font-semibold text-white" href="/rph/new">Buat RPH</Link>}
            {canManageSettings && <Link className="rounded-[5px] border border-blue-200 bg-white px-4 py-3 font-semibold text-blue-700" href="/rph/settings">Pengaturan RPH</Link>}
          </div>
        </header>
        <section aria-label="Ringkasan status" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries(statusLabels).map(([status, label]) => <div className="rounded-[6px] border border-slate-200 bg-white p-4" key={status}><p className="text-sm text-slate-600">{label}</p><p className="mt-1 text-2xl font-bold text-blue-700">{plans.filter((plan) => plan.status === status).length}</p></div>)}
        </section>
        <form action="/rph" aria-label="Filter RPH" className="grid items-end gap-3 rounded-[6px] border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5" method="get">
          <label className="text-sm font-medium">Kelompok<select className={fieldClass} defaultValue={filters.learningGroupId ?? ""} name="learningGroupId"><option value="">Semua kelompok</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
          <label className="text-sm font-medium">Status<select className={fieldClass} defaultValue={filters.status ?? ""} name="status"><option value="">Semua status</option>{Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label>
          <label className="text-sm font-medium">Dari tanggal<input className={fieldClass} defaultValue={filters.from?.toISOString().slice(0, 10)} name="from" type="date" /></label>
          <label className="text-sm font-medium">Sampai tanggal<input className={fieldClass} defaultValue={filters.to?.toISOString().slice(0, 10)} name="to" type="date" /></label>
          <div className="flex min-h-11 items-center gap-3"><button className="min-h-11 rounded-[5px] bg-blue-600 px-4 py-2 font-semibold text-white" type="submit">Terapkan</button><Link className="text-sm text-blue-700" href="/rph">Reset</Link></div>
        </form>
        <section aria-label="Daftar RPH" className="space-y-3">
          <p className="text-sm text-slate-500">{plans.length} rencana{filtered ? " sesuai filter" : " tersedia"}. Ringkasan mengikuti daftar ini.</p>
          {plans.length === 0 ? <div className="rounded-[6px] border border-dashed border-slate-300 bg-white p-6"><h2 className="text-lg font-semibold">{filtered ? "Tidak ada RPH sesuai filter" : "Belum ada RPH"}</h2><p className="mt-2 text-slate-600">{filtered ? "Ubah filter untuk melihat rencana lainnya." : canManageSettings ? "Rencana dari guru sekolah aktif akan tampil di sini." : "Rencana pembelajaran Anda akan tampil di sini."}</p>{canManagePlan && <Link className="mt-4 inline-block font-semibold text-blue-700" href="/rph/new">Buat RPH pertama Anda →</Link>}</div> : <div className="space-y-3 md:space-y-0 md:overflow-hidden md:rounded-[6px] md:border md:border-slate-200">
            <div aria-hidden="true" className="hidden grid-cols-[1fr_1fr_2fr_1fr_220px] gap-4 bg-blue-50 px-5 py-3 text-sm font-semibold md:grid"><span>Tanggal / sesi</span><span>Kelompok</span><span>Tema / subtema</span><span>Status</span><span>Aksi</span></div>
            {plans.map((plan) => <article className="relative grid gap-3 rounded-[6px] border border-slate-200 bg-white p-5 md:grid-cols-[1fr_1fr_2fr_1fr_220px] md:items-center md:gap-4 md:rounded-none md:border-0 md:border-t" key={plan.id}>
              <div><time className="font-medium" dateTime={plan.date}>{formatRphDate(plan.date)}</time><p className="mt-1 text-sm text-slate-500">{plan.session}</p></div>
              <p className="text-sm font-semibold text-blue-700">{plan.learningGroup.name}</p>
              <div className="min-w-0 break-words"><h2 className="font-semibold">{plan.theme || "Tanpa tema"}</h2><p className="text-sm text-slate-600">{plan.subtheme || "Subtema belum diisi"}</p></div>
              <span className="text-sm font-semibold text-slate-700">{statusLabels[plan.status]}</span>
              <RphRowActions canManage={canManagePlan} planId={plan.id} status={plan.status} />
            </article>)}
          </div>}
        </section>
      </div>
    </main>
  );
}
