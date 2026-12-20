import { redirect } from "next/navigation";

import { requireActiveMembership } from "../../../../lib/core/school-context";

export default async function SchoolUsersPage() {
  const actor = await requireActiveMembership();
  if (actor.role !== "PRINCIPAL") {
    redirect("/dashboard");
  }
  redirect("/school/settings?tab=pengguna");
}
