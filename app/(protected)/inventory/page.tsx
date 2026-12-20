import type { InventoryCondition } from "@prisma/client";

import { SchoolPageShell } from "../../../components/dashboard/school-page-shell";
import { InventoryView } from "../../../components/inventory/inventory-view";
import { guardPage } from "../../../lib/core/page-guard";
import {
  InventoryAuthorizationError,
  listInventoryPageData,
} from "../../../lib/inventory/inventory";

const validConditions = new Set<InventoryCondition>([
  "GOOD",
  "NEEDS_MAINTENANCE",
  "DAMAGED",
]);

function parseFilters(params: Record<string, string | string[] | undefined>) {
  const condition =
    typeof params.condition === "string" &&
    validConditions.has(params.condition as InventoryCondition)
      ? (params.condition as InventoryCondition)
      : undefined;
  const category =
    typeof params.category === "string" && params.category.trim().length > 0
      ? params.category.trim().slice(0, 80)
      : undefined;
  const query =
    typeof params.query === "string" && params.query.trim().length > 0
      ? params.query.trim().slice(0, 120)
      : undefined;

  return { condition, category, query };
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseFilters(await searchParams);
  const data = await guardPage(() => listInventoryPageData(filters), {
    catchErrors: [InventoryAuthorizationError],
  });

  return (
    <SchoolPageShell>
      <InventoryView
        canManageInventory={data.access.canManageInventory}
        categories={data.categories}
        filters={filters}
        items={data.items}
        summary={data.summary}
      />
    </SchoolPageShell>
  );
}
