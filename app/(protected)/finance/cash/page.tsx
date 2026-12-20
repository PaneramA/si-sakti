import { SchoolPageShell } from "../../../../components/dashboard/school-page-shell";
import { FinanceCashView } from "../../../../components/finance/finance-cash-view";
import { loadFinancePageData } from "../finance-page-loader";

export default async function FinanceCashPage() {
  const { data, today } = await loadFinancePageData();

  return (
    <SchoolPageShell>
      <FinanceCashView
        canManageFinance={data.access.canManageFinance}
        cashTransactions={data.cashTransactions}
        summary={data.summary}
        today={today}
      />
    </SchoolPageShell>
  );
}
