import type { ReactNode } from "react";

import { getDashboardModel } from "../../lib/core/dashboard";
import { buildSchoolNavigation } from "../../lib/core/navigation";
import {
  MembershipRequiredError,
  requireActiveMembership,
} from "../../lib/core/school-context";
import { LogoutButton } from "../auth/logout-button";
import { DashboardShell } from "./dashboard-shell";

export async function SchoolPageShell({
  children,
  hasSessionCache = true,
}: {
  children: ReactNode;
  hasSessionCache?: boolean;
}) {
  let membership;
  let model;
  try {
    membership = await requireActiveMembership();
    model = await getDashboardModel(membership);
  } catch (error) {
    if (error instanceof MembershipRequiredError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-stone-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">
              Keanggotaan sekolah belum aktif
            </h1>
            <p className="text-sm leading-relaxed text-stone-600">
              Akun Anda belum terhubung ke sekolah aktif atau keanggotaan telah
              dinonaktifkan. Silakan keluar lalu masuk kembali, atau hubungi Kepala
              Sekolah.
            </p>
            <div className="pt-2">
              <LogoutButton className="min-h-10 cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:brightness-105" />
            </div>
          </div>
        </main>
      );
    }
    throw error;
  }

  if (model.kind === "superuser") {
    return (
      <DashboardShell
        hasSessionCache={hasSessionCache}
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
      hasSessionCache={hasSessionCache}
      logoFileId={model.schoolLogoFileId}
      navigation={buildSchoolNavigation(model.allowedModules, model.role)}
      subtitle={model.role === "PRINCIPAL" ? "Kepala Sekolah" : "Ruang Guru"}
      title={model.schoolName}
    >
      {children}
    </DashboardShell>
  );
}
