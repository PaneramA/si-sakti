import type { BillStatus } from "@prisma/client";

import { guardPage } from "../../../lib/core/page-guard";
import { FinanceAuthorizationError, listFinancePageData } from "../../../lib/finance/finance";

const validStatuses = new Set<BillStatus>(["UNPAID", "PARTIAL", "PAID", "VOID"]);

export function parseFinanceFilters(params: Record<string, string | string[] | undefined>) {
  const status =
    typeof params.status === "string" && validStatuses.has(params.status as BillStatus)
      ? (params.status as BillStatus)
      : undefined;
  const periodMonth =
    typeof params.periodMonth === "string" && /^\d{1,2}$/.test(params.periodMonth)
      ? Math.min(12, Math.max(1, Number(params.periodMonth)))
      : undefined;
  const periodYear =
    typeof params.periodYear === "string" && /^\d{4}$/.test(params.periodYear)
      ? Number(params.periodYear)
      : undefined;
  const query =
    typeof params.query === "string" && params.query.trim().length > 0
      ? params.query.trim().slice(0, 120)
      : undefined;

  return { status, periodMonth, periodYear, query };
}

export async function loadFinancePageData(
  filters: {
    status?: BillStatus;
    periodMonth?: number;
    periodYear?: number;
    query?: string;
  } = {},
) {
  const data = await guardPage(() => listFinancePageData(filters), {
    catchErrors: [FinanceAuthorizationError],
  });
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [yearStr, monthStr] = today.split("-");

  return {
    data,
    today,
    defaultMonth: Number(monthStr),
    defaultYear: Number(yearStr),
  };
}
