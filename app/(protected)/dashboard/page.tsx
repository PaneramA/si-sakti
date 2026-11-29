import { requireActiveMembership } from "@/lib/school-context";
import { SuperuserDashboard } from "@/components/dashboard/superuser-dashboard";
import { SchoolDashboard } from "@/components/dashboard/school-dashboard";
import { getDashboardModel } from "@/lib/dashboard";

export default async function DashboardPage() {
  const membership = await requireActiveMembership();
  const model = await getDashboardModel(membership);

  if (model.kind === "superuser") return <SuperuserDashboard model={model} />;
  return <SchoolDashboard model={model} />;
}
