import type { ReactNode } from "react";

import { getDashboardModel } from "../../lib/core/dashboard";
import { buildSchoolNavigation } from "../../lib/core/navigation";
import { requireActiveMembership } from "../../lib/core/school-context";
import { DashboardShell } from "./dashboard-shell";

export async function SchoolPageShell({ children }: { children: ReactNode }) {
  const membership = await requireActiveMembership();
  const model = await getDashboardModel(membership);

  if (model.kind === "superuser") {
    return (
      <DashboardShell
        navigation={[
          { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
          { label: "Kelola sekolah", href: "/superuser/schools", icon: "schools" },
        ]}
        subtitle="Pengelolaan pusat"
        title="Panel Superuser"
      >
        {children}
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      logoFileId={model.schoolLogoFileId}
      navigation={buildSchoolNavigation(model.allowedModules, model.role)}
      subtitle={model.role === "PRINCIPAL" ? "Kepala Sekolah" : "Ruang Guru"}
      title={model.schoolName}
    >
      {children}
    </DashboardShell>
  );
}
