import Link from "next/link";
import { redirect } from "next/navigation";
import { SchoolPageShell } from "../../../../components/dashboard/school-page-shell";
import { RphEditor } from "../../../../components/rph/rph-editor";
import { guardPage } from "../../../../lib/core/page-guard";
import { getRphAccess, getRphEditorData, RphAuthorizationError } from "../../../../lib/rph/rph";

export default async function NewRphPage() {
  const data = await guardPage(
    async () => {
      const access = await getRphAccess();
      if (!access.canManagePlan) redirect("/rph");
      const editor = await getRphEditorData();
      if (!editor.canEditPlan) redirect("/rph");
      return editor;
    },
    { catchErrors: [RphAuthorizationError] },
  );
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return (
    <SchoolPageShell>
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="w-full space-y-5">
          <header className="space-y-2">
            <Link className="text-sm font-semibold text-[#0F5C58] hover:underline" href="/rph">← Kembali ke RPH</Link>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Buat RPH</h1>
            <p className="text-stone-600">Mulai dari draf, lalu lengkapi lima langkah pembelajaran.</p>
          </header>
          <RphEditor groups={data.groups} objectives={data.objectives} templates={data.templates} today={today} />
        </div>
      </div>
    </SchoolPageShell>
  );
}
