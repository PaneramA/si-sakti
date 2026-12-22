import Link from "next/link";
import { redirect } from "next/navigation";
import { RphEditor } from "../../../../components/rph/rph-editor";
import { guardPage } from "../../../../lib/core/page-guard";
import { getRphAccess, getRphEditorData, RphAuthorizationError } from "../../../../lib/rph/rph";

export default async function NewRphPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [data, resolvedSearch] = await Promise.all([
    guardPage(
      async () => {
        const access = await getRphAccess();
        if (!access.canManagePlan) redirect("/rph");
        const editor = await getRphEditorData();
        if (!editor.canEditPlan) redirect("/rph");
        return editor;
      },
      { catchErrors: [RphAuthorizationError] },
    ),
    searchParams ? searchParams : Promise.resolve({} as Record<string, string | string[] | undefined>),
  ]);

  const rawGroupId =
    typeof resolvedSearch.learningGroupId === "string"
      ? resolvedSearch.learningGroupId.trim()
      : "";
  const defaultLearningGroupId = data.groups.some((group) => group.id === rawGroupId)
    ? rawGroupId
    : undefined;
  const backHref = defaultLearningGroupId
    ? `/rph?learningGroupId=${encodeURIComponent(defaultLearningGroupId)}`
    : "/rph";

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return (
    <div className="w-full min-w-0 px-2.5 py-3 sm:px-5 sm:py-5 lg:px-8">
      <div className="w-full min-w-0 space-y-3.5 sm:space-y-5">
        <header className="space-y-1.5 sm:space-y-2">
          <Link className="text-sm font-semibold text-[#0F5C58] hover:underline" href={backHref}>
            ← Kembali ke RPH
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Buat RPH</h1>
          <p className="text-xs text-stone-600 sm:text-sm">Mulai dari draf, lalu lengkapi lima langkah pembelajaran.</p>
        </header>
        <RphEditor
          actorMembershipId={data.access.membershipId}
          defaultLearningGroupId={defaultLearningGroupId}
          groups={data.groups}
          objectives={data.objectives}
          schoolId={data.access.membership.schoolId}
          templates={data.templates}
          today={today}
        />
      </div>
    </div>
  );
}
