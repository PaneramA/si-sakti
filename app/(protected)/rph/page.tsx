import { SchoolPageShell } from "../../../components/dashboard/school-page-shell";
import { RphList, parseRphFilters } from "../../../components/rph/rph-list";
import { guardPage } from "../../../lib/core/page-guard";
import { getRphAccess, listRphGroups, listRphPlans, RphAuthorizationError } from "../../../lib/rph/rph";

export default async function RphPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { access, filters, plans, groups } = await guardPage(
    async () => {
      const filters = parseRphFilters(await searchParams);
      const [access, plans, groups] = await Promise.all([
        getRphAccess(),
        listRphPlans(filters),
        listRphGroups(),
      ]);
      return { access, filters, plans, groups };
    },
    { catchErrors: [RphAuthorizationError] },
  );

  return (
    <SchoolPageShell>
      <RphList
        canManagePlan={access.canManagePlan}
        canManageSettings={access.canManageSettings}
        filters={filters}
        groups={groups}
        plans={plans.map((plan) => ({ ...plan, date: plan.date.toISOString().slice(0, 10) }))}
      />
    </SchoolPageShell>
  );
}
