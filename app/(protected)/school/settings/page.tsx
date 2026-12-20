import { SchoolPageShell } from "../../../../components/dashboard/school-page-shell";
import {
  SchoolSettingsView,
  type SchoolSettingsTab,
} from "../../../../components/settings/school-settings-view";
import { guardPage } from "../../../../lib/core/page-guard";
import {
  getSchoolGeneralSettings,
  SchoolSettingsAuthorizationError,
} from "../../../../lib/core/school-settings";

function resolveTab(raw?: string | string[]): SchoolSettingsTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "pengguna" || value === "lainnya") return value;
  return "profil";
}

export default async function SchoolSettingsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [data, resolvedParams] = await Promise.all([
    guardPage(() => getSchoolGeneralSettings(), {
      catchErrors: [SchoolSettingsAuthorizationError],
      redirectTo: "/superuser/schools",
    }),
    searchParams
      ? searchParams
      : Promise.resolve({} as Record<string, string | string[] | undefined>),
  ]);

  return (
    <SchoolPageShell>
      <SchoolSettingsView
        data={data}
        initialTab={resolveTab(resolvedParams.tab)}
        key={resolveTab(resolvedParams.tab)}
      />
    </SchoolPageShell>
  );
}
