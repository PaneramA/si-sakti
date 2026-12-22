export const statusLabels = {
  DRAFT: "Draf",
  READY: "Siap digunakan",
  DONE: "Selesai",
} as const;

export type PlanStatus = keyof typeof statusLabels;

export const statusPillClasses: Record<PlanStatus, string> = {
  DRAFT: "bg-stone-100 text-stone-700 ring-1 ring-stone-200",
  READY: "bg-teal-50 text-[#0F5C58] ring-1 ring-teal-200/80",
  DONE: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80",
};

export function formatRphDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}
