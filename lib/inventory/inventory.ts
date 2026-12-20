import type { InventoryCondition, Prisma } from "@prisma/client";
import { z } from "zod";

import { db } from "../core/db";
import { resolveModuleContext } from "../core/guards";
import type { ActiveMembership } from "../core/permissions";

export type InventoryAccess = {
  membership: ActiveMembership;
  membershipId: string;
  level: "VIEW" | "MANAGE";
  canManageInventory: boolean;
};

export class InventoryAuthorizationError extends Error {
  constructor(
    readonly code: "INVENTORY_ACCESS_DENIED" | "INVENTORY_MANAGE_REQUIRED",
    message: string,
  ) {
    super(message);
    this.name = "InventoryAuthorizationError";
  }
}

export class InventoryRecordNotFoundError extends Error {
  readonly code = "INVENTORY_RECORD_NOT_FOUND";

  constructor(message = "Data inventaris tidak tersedia di sekolah aktif.") {
    super(message);
    this.name = "InventoryRecordNotFoundError";
  }
}

export class InventoryConflictError extends Error {
  readonly code = "INVENTORY_CONFLICT";

  constructor(message: string) {
    super(message);
    this.name = "InventoryConflictError";
  }
}

export async function requireInventoryContext(
  client: Prisma.TransactionClient = db,
): Promise<InventoryAccess> {
  const ctx = await resolveModuleContext(
    "INVENTORY",
    client,
    (message) => new InventoryAuthorizationError("INVENTORY_ACCESS_DENIED", message),
  );
  return {
    membership: ctx.membership,
    membershipId: ctx.membershipId,
    level: ctx.level,
    canManageInventory: ctx.canManage,
  };
}

export async function getInventoryAccess(): Promise<InventoryAccess> {
  return requireInventoryContext();
}

const filtersSchema = z
  .object({
    condition: z.enum(["GOOD", "NEEDS_MAINTENANCE", "DAMAGED"]).optional(),
    category: z.string().trim().max(80).optional(),
    query: z.string().trim().max(120).optional(),
  })
  .optional();

export type InventoryItemDTO = {
  id: string;
  code: string;
  name: string;
  category: string;
  location: string;
  quantity: number;
  acquiredAt: string | null;
  condition: InventoryCondition;
  notes: string;
  photo: { id: string; originalName: string } | null;
  maintenanceLogs: Array<{
    id: string;
    previousCondition: InventoryCondition;
    newCondition: InventoryCondition;
    note: string;
    recordedAt: string;
    recordedByName: string;
  }>;
};

export async function listInventoryPageData(input?: {
  condition?: InventoryCondition;
  category?: string;
  query?: string;
}) {
  const access = await requireInventoryContext();
  const parsed = filtersSchema.parse(input) ?? {};
  const schoolId = access.membership.schoolId;

  const [items, allForSummary] = await Promise.all([
    db.inventoryItem.findMany({
      where: {
        schoolId,
        condition: parsed.condition,
        category: parsed.category || undefined,
        ...(parsed.query
          ? {
              OR: [
                { code: { contains: parsed.query, mode: "insensitive" } },
                { name: { contains: parsed.query, mode: "insensitive" } },
                { location: { contains: parsed.query, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ code: "asc" }, { name: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        location: true,
        quantity: true,
        acquiredAt: true,
        condition: true,
        notes: true,
        photoFile: {
          select: { id: true, originalName: true, archivedAt: true },
        },
        maintenanceLogs: {
          orderBy: { recordedAt: "desc" },
          take: 10,
          select: {
            id: true,
            previousCondition: true,
            newCondition: true,
            note: true,
            recordedAt: true,
            recordedBy: { select: { user: { select: { name: true } } } },
          },
        },
      },
    }),
    db.inventoryItem.findMany({
      where: { schoolId },
      select: { condition: true, quantity: true, category: true },
    }),
  ]);

  let totalQuantity = 0;
  let goodCount = 0;
  let maintenanceCount = 0;
  let damagedCount = 0;
  const categorySet = new Set<string>();
  for (const row of allForSummary) {
    totalQuantity += row.quantity;
    if (row.category) categorySet.add(row.category);
    if (row.condition === "GOOD") goodCount += 1;
    else if (row.condition === "NEEDS_MAINTENANCE") maintenanceCount += 1;
    else damagedCount += 1;
  }

  return {
    access,
    summary: {
      totalItems: allForSummary.length,
      totalQuantity,
      goodCount,
      maintenanceCount,
      damagedCount,
    },
    categories: [...categorySet].sort((a, b) => a.localeCompare(b, "id")),
    items: items.map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
      category: item.category,
      location: item.location,
      quantity: item.quantity,
      acquiredAt: item.acquiredAt ? item.acquiredAt.toISOString().slice(0, 10) : null,
      condition: item.condition,
      notes: item.notes,
      photo:
        item.photoFile && !item.photoFile.archivedAt
          ? { id: item.photoFile.id, originalName: item.photoFile.originalName }
          : null,
      maintenanceLogs: item.maintenanceLogs.map((log) => ({
        id: log.id,
        previousCondition: log.previousCondition,
        newCondition: log.newCondition,
        note: log.note,
        recordedAt: log.recordedAt.toISOString().slice(0, 10),
        recordedByName: log.recordedBy.user.name,
      })),
    })) satisfies InventoryItemDTO[],
  };
}
