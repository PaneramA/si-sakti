import { SchoolPageShell } from "../../../../components/dashboard/school-page-shell";
import { FinanceSppView } from "../../../../components/finance/finance-spp-view";
import { loadFinancePageData, parseFinanceFilters } from "../finance-page-loader";

export default async function FinanceSppPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseFinanceFilters(await searchParams);
  const { data, today, defaultMonth, defaultYear } = await loadFinancePageData(filters);

  return (
    <SchoolPageShell>
      <FinanceSppView
        bills={data.bills}
        canManageFinance={data.access.canManageFinance}
        classes={data.classes}
        defaultMonth={defaultMonth}
        defaultYear={defaultYear}
        filters={filters}
        students={data.students}
        summary={data.summary}
        today={today}
      />
    </SchoolPageShell>
  );
}
