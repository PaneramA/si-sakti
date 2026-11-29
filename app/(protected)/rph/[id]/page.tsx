import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RphDetail, type DetailPlan } from "../../../../components/rph/rph-detail";
import { RphEditor } from "../../../../components/rph/rph-editor";
import { getRphAccess, getRphEditorData, RphAuthorizationError, RphRecordNotFoundError } from "../../../../lib/rph";

export default async function RphPlanPage({ params }: { params: Promise<{ id: string }> }) {
    const data = await loadPlan(params);
    const plan = data.plan;
    if (!plan) notFound();
    const view: DetailPlan = {
      id: plan.id, learningGroupId: plan.learningGroupId, groupName: plan.learningGroup.name,
      creatorName: plan.creatorMembership.user.name, date: plan.date.toISOString().slice(0, 10),
      session: plan.session, templateId: plan.templateId, planLabel: plan.planLabel,
      theme: plan.theme, subtheme: plan.subtheme, durationMinutes: plan.durationMinutes,
      opening: plan.opening, mainActivities: plan.mainActivities, closing: plan.closing, materials: plan.materials,
      assessmentFocus: plan.assessmentFocus, assessmentTechniques: plan.assessmentTechniques, status: plan.status,
      reflectionSuccess: plan.reflectionSuccess, reflectionResponse: plan.reflectionResponse, reflectionFollowUp: plan.reflectionFollowUp,
      objectiveIds: plan.objectives.map(({ objective }) => objective.id),
      objectives: plan.objectives.map(({ objective }) => ({ id: objective.id, code: objective.code, title: objective.title })),
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return <main className="rph-page min-h-screen bg-slate-50 px-4 py-8 sm:px-8"><div className="mx-auto max-w-4xl space-y-6"><nav data-print-hidden><Link className="text-sm font-semibold text-blue-700" href="/rph">← Kembali ke RPH</Link></nav><RphDetail plan={view} />{data.canEditPlan && plan.status !== "ARCHIVED" && <RphEditor groups={data.groups} key={plan.id} objectives={data.objectives} plan={view} templates={data.templates} today={today} />}</div></main>;
}

async function loadPlan(params: Promise<{ id: string }>) {
  try {
    await getRphAccess();
    const { id } = await params;
    if (!id.trim() || id.length > 128) notFound();
    // The service applies both active-school and teacher-creator scope before reading this ID.
    return await getRphEditorData(id);
  } catch (error) {
    if (error instanceof RphAuthorizationError) redirect("/dashboard");
    if (error instanceof RphRecordNotFoundError) notFound();
    throw error;
  }
}
