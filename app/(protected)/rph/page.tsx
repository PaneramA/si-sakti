import { redirect } from "next/navigation";
import { RphList, parseRphFilters } from "../../../components/rph/rph-list";
import { getRphAccess, getRphEditorData, listRphPlans, RphAuthorizationError } from "../../../lib/rph";

export default async function RphPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { access, filters, plans, data } = await loadList(searchParams);
  return <RphList canManagePlan={access.canManagePlan} canManageSettings={access.canManageSettings} filters={filters} groups={data.groups} plans={plans.map((plan) => ({ ...plan, date: plan.date.toISOString().slice(0, 10) }))} />;
}

async function loadList(searchParams: Promise<Record<string, string | string[] | undefined>>) {
  try {
    const access = await getRphAccess();
    const filters = parseRphFilters(await searchParams);
    const [plans, data] = await Promise.all([listRphPlans(filters), getRphEditorData()]);
    return { access, filters, plans, data };
  } catch (error) {
    if (error instanceof RphAuthorizationError) redirect("/dashboard");
    throw error;
  }
}
