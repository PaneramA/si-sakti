import { RphList, isRphHubMode, parseRphFilters } from "../../../components/rph/rph-list";
import { guardPage } from "../../../lib/core/page-guard";
import {
  countTrashedRphPlans,
  getRphAccess,
  listRphGroups,
  listRphGroupsWithStats,
  listRphPlans,
  RphAuthorizationError,
} from "../../../lib/rph/rph";

export default async function RphPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, filters, plans, groups, groupSummaries, trashedCount } = await guardPage(
    async () => {
      const filters = parseRphFilters(await searchParams);
      if (isRphHubMode(filters)) {
        const [access, groupSummaries, trashedCount] = await Promise.all([
          getRphAccess(),
          listRphGroupsWithStats(),
          countTrashedRphPlans(),
        ]);
        return {
          access,
          filters,
          plans: [],
          groups: groupSummaries.map(({ id, name }) => ({ id, name })),
          groupSummaries,
          trashedCount,
        };
      }

      const [access, rawPlans, groups, trashedCount] = await Promise.all([
        getRphAccess(),
        listRphPlans(filters),
        listRphGroups(),
        countTrashedRphPlans(),
      ]);
      return {
        access,
        filters,
        plans: rawPlans.map((plan) => ({
          id: plan.id,
          date: plan.date.toISOString().slice(0, 10),
          session: plan.session,
          theme: plan.theme,
          subtheme: plan.subtheme,
          status: plan.status === "ARCHIVED" ? "READY" : plan.status,
          creatorMembershipId: plan.creatorMembershipId,
          creatorName: plan.creatorMembership.user.name,
          learningGroup: {
            id: plan.learningGroup.id,
            name: plan.learningGroup.name,
          },
        })),
        groups,
        groupSummaries: [],
        trashedCount,
      };
    },
    { catchErrors: [RphAuthorizationError] },
  );

  return (
    <RphList
      actorMembershipId={access.membershipId}
      canManagePlan={access.canManagePlan}
      canManageSettings={access.canManageSettings}
      currentMembershipId={access.membershipId}
      filters={filters}
      groupSummaries={groupSummaries}
      groups={groups}
      plans={plans}
      schoolId={access.membership.schoolId}
      trashedCount={trashedCount}
    />
  );
}
