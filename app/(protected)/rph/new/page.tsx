import Link from "next/link";
import { redirect } from "next/navigation";
import { RphEditor } from "../../../../components/rph/rph-editor";
import { getRphAccess, getRphEditorData, RphAuthorizationError } from "../../../../lib/rph";

export default async function NewRphPage() {
  const data = await loadEditor();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8"><div className="mx-auto max-w-4xl space-y-6"><header><Link className="text-sm font-semibold text-blue-700" href="/rph">← Kembali ke RPH</Link><h1 className="mt-3 text-3xl font-bold">Buat RPH</h1><p className="mt-2 text-slate-600">Mulai dari draf, lalu lengkapi lima langkah pembelajaran.</p></header><RphEditor groups={data.groups} objectives={data.objectives} templates={data.templates} today={today} /></div></main>;
}

async function loadEditor() {
  try {
    const access = await getRphAccess();
    if (!access.canManagePlan) redirect("/rph");
    const data = await getRphEditorData();
    if (!data.canEditPlan) redirect("/rph");
    return data;
  } catch (error) {
    if (error instanceof RphAuthorizationError) redirect("/dashboard");
    throw error;
  }
}
