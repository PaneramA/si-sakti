import { redirect } from "next/navigation";

import { SchoolPageShell } from "../../../../components/dashboard/school-page-shell";
import { SchoolsView } from "../../../../components/users/schools-view";
import { db } from "../../../../lib/core/db";
import { requireActiveMembership } from "../../../../lib/core/school-context";

export default async function SchoolsPage() {
  const actor = await requireActiveMembership();
  if (actor.role !== "SUPERUSER") redirect("/dashboard");
  const schools = await db.school.findMany({
    where: { memberships: { some: { userId: actor.userId, role: "SUPERUSER" } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, name: true, _count: { select: { memberships: { where: { role: "PRINCIPAL" } } } } },
  });
  const principals = await db.schoolMembership.findMany({
    where: {
      schoolId: actor.schoolId,
      role: "PRINCIPAL",
      school: { memberships: { some: { userId: actor.userId, role: "SUPERUSER" } } },
      user: { memberships: { none: { role: "SUPERUSER" } } },
    },
    orderBy: { createdAt: "asc" },
    select: { user: { select: { id: true, name: true, email: true } } },
  });
  const activeSchool = schools.find((school) => school.id === actor.schoolId);

  return (
    <SchoolPageShell>
      <SchoolsView
        activeSchoolId={actor.schoolId}
        activeSchoolName={activeSchool?.name ?? ""}
        principals={principals.map(({ user }) => user)}
        schools={schools.map((school) => ({
          id: school.id,
          name: school.name,
          principalCount: school._count.memberships,
        }))}
      />
    </SchoolPageShell>
  );
}
