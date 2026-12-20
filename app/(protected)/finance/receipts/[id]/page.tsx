import { notFound, redirect } from "next/navigation";

import { SchoolPageShell } from "../../../../../components/dashboard/school-page-shell";
import { ReceiptView } from "../../../../../components/finance/receipt-view";
import {
  FinanceAuthorizationError,
  FinanceRecordNotFoundError,
  getReceiptDetail,
} from "../../../../../lib/finance/finance";

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const receipt = await loadReceipt(id);
  return (
    <SchoolPageShell>
      <ReceiptView receipt={receipt} />
    </SchoolPageShell>
  );
}

async function loadReceipt(id: string) {
  try {
    return await getReceiptDetail(id);
  } catch (error) {
    if (error instanceof FinanceAuthorizationError) redirect("/dashboard");
    if (error instanceof FinanceRecordNotFoundError) notFound();
    throw error;
  }
}
