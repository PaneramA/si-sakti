import Link from "next/link";
import { notFound } from "next/navigation";
import type { DetailPlan } from "../../../../components/rph/rph-detail";
import { RphPlanWorkspace } from "../../../../components/rph/rph-plan-workspace";
import { guardPage } from "../../../../lib/core/page-guard";
import { getRphEditorData, RphAuthorizationError, RphRecordNotFoundError } from "../../../../lib/rph/rph";

export default async function RphPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
    const [data, resolvedSearch] = await Promise.all([
      loadPlan(params),
      searchParams ? searchParams : Promise.resolve({} as Record<string, string | string[] | undefined>),
    ]);
    const plan = data.plan;
    if (!plan) notFound();
    const view: DetailPlan = {
      id: plan.id, learningGroupId: plan.learningGroupId, groupName: plan.learningGroup.name,
      creatorName: plan.creatorMembership.user.name, date: plan.date.toISOString().slice(0, 10),
      session: plan.session, templateId: plan.templateId, planLabel: plan.planLabel,
      theme: plan.theme, subtheme: plan.subtheme, durationMinutes: plan.durationMinutes,
      opening: plan.opening, openingItems: plan.openingItems,
      mainActivities: plan.mainActivities, mainActivityItems: plan.mainActivityItems,
      closing: plan.closing, closingItems: plan.closingItems,
      materials: plan.materials,
      assessmentFocus: plan.assessmentFocus, assessmentTechniques: plan.assessmentTechniques,
      status: plan.status === "ARCHIVED" ? "READY" : plan.status,
      reflectionSuccess: plan.reflectionSuccess, reflectionResponse: plan.reflectionResponse, reflectionFollowUp: plan.reflectionFollowUp,
      objectiveIds: plan.objectives.map(({ objective }) => objective.id),
      objectives: plan.objectives.map(({ objective }) => ({ id: objective.id, code: objective.code, title: objective.title })),
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const initialAttachments = (plan.attachments ?? []).map(({ id, inlineActivity, file }) => ({
      id,
      fileId: file.id,
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      inlineActivity,
    }));
    const editable = data.canEditPlan && plan.status !== "ARCHIVED";
    const openInEditMode = resolvedSearch.edit === "1";
    const initialEditing = editable && (plan.status === "DRAFT" || openInEditMode);

    return (
      <div className="rph-page w-full min-w-0 px-2.5 py-3 sm:px-5 sm:py-5 lg:px-8">
        <div className="w-full min-w-0 space-y-3.5 sm:space-y-5">
          <nav className="flex flex-wrap items-center justify-between gap-3" data-print-hidden>
            <Link className="text-sm font-semibold text-[#0F5C58] hover:underline" href="/rph">
              ← Kembali ke RPH
            </Link>
          </nav>

          <RphPlanWorkspace
            actorMembershipId={data.access?.membershipId}
            canDuplicate={Boolean(data.access?.canManagePlan)}
            canReassignGroup={Boolean(data.access?.canManageSettings)}
            editable={editable}
            editorPlan={view}
            groups={data.groups}
            initialAttachments={initialAttachments}
            initialEditing={initialEditing}
            initialUsage={data.storageUsage ?? null}
            letterhead={data.letterhead ?? null}
            objectives={data.objectives}
            planId={plan.id}
            schoolId={data.access?.membership?.schoolId}
            serverUpdatedAt={plan.updatedAt ? plan.updatedAt.toISOString() : undefined}
            templates={data.templates}
            today={today}
            view={view}
          />
        </div>
      </div>
    );
}

async function loadPlan(params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!id.trim() || id.length > 128) notFound();
  return guardPage(
    async () => {
      try {
        return await getRphEditorData(id);
      } catch (error) {
        if (error instanceof RphRecordNotFoundError) notFound();
        throw error;
      }
    },
    { catchErrors: [RphAuthorizationError] },
  );
}
