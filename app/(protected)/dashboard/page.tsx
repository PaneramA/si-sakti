import { requireActiveMembership } from "@/lib/core/school-context";
import { SuperuserDashboard } from "@/components/dashboard/superuser-dashboard";
import { SchoolDashboard } from "@/components/dashboard/school-dashboard";
import { getDashboardModel, getSchoolDashboardStats } from "@/lib/core/dashboard";

export default async function DashboardPage() {
  const membership = await requireActiveMembership();
  const model = await getDashboardModel(membership);

  if (model.kind === "superuser") {
    return <SuperuserDashboard model={model} withShell={false} />;
  }
  const stats = await getSchoolDashboardStats(membership, model.allowedModules);
  return <SchoolDashboard model={model} stats={stats} withShell={false} />;
}
