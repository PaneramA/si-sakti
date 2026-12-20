import { SchoolPageShell } from "../../../components/dashboard/school-page-shell";
import { FinanceView } from "../../../components/finance/finance-view";
import { loadFinancePageData } from "./finance-page-loader";

export default async function FinancePage() {
  const { data } = await loadFinancePageData();

  return (
    <SchoolPageShell>
      <FinanceView
        billsCount={data.bills.length}
        canManageFinance={data.access.canManageFinance}
        cashCount={data.cashTransactions.length}
        summary={data.summary}
      />
    </SchoolPageShell>
  );
}
