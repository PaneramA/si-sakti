import { redirect } from "next/navigation";

import { SchoolPageShell } from "../../../../components/dashboard/school-page-shell";
import { RphSettings } from "../../../../components/rph/rph-settings";
import { getRphSettingsData } from "../../../../lib/rph/rph";
import { requireActiveMembership } from "../../../../lib/core/school-context";

export default async function RphSettingsPage() {
  const actor = await requireActiveMembership();
  if (actor.role !== "PRINCIPAL") {
    redirect("/rph");
  }

  const settings = await getRphSettingsData();

  return (
    <SchoolPageShell>
      <RphSettings {...settings} />
    </SchoolPageShell>
  );
}
