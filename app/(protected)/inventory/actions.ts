"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "../../../lib/core/audit";
import { db } from "../../../lib/core/db";
import {
  InventoryAuthorizationError,
  InventoryConflictError,
  InventoryRecordNotFoundError,
  requireInventoryContext,
} from "../../../lib/inventory/inventory";

const idSchema = z.string().trim().min(1).max(128);
const optionalIdSchema = z
  .union([idSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => value || null);
const optionalRecordIdSchema = z
  .union([idSchema, z.literal("")])
  .optional()
  .transform((value) => value || undefined);

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus memakai format YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Tanggal tidak valid.")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const optionalDateSchema = z
  .union([dateSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => (value instanceof Date ? value : null));

const conditionSchema = z.enum(["GOOD", "NEEDS_MAINTENANCE", "DAMAGED"]);

const itemSchema = z.object({
  id: optionalRecordIdSchema,
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(140),
  category: z.string().trim().min(1).max(80),
  location: z.string().trim().min(1).max(120),
  quantity: z.number().int().min(1).max(100_000),
  acquiredAt: optionalDateSchema,
  condition: conditionSchema,
  notes: z.string().trim().max(1_000).default(""),
  photoFileId: optionalIdSchema,
});

const maintenanceSchema = z.object({
  itemId: idSchema,
  newCondition: conditionSchema,
  note: z.string().trim().min(2, "Catatan perawatan minimal 2 karakter.").max(500),
});

async function requireInventoryManager(client: Prisma.TransactionClient = db) {
  const context = await requireInventoryContext(client);
  if (!context.canManageInventory) {
    throw new InventoryAuthorizationError(
      "INVENTORY_MANAGE_REQUIRED",
      "Izin kelola Inventaris diperlukan untuk mengubah data barang.",
    );
  }
  return context;
}

function refreshInventory() {
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function saveInventoryItem(
  input: z.input<typeof itemSchema>,
): Promise<{ id: string }> {
  await requireInventoryManager();
  const parsed = itemSchema.parse(input);

  try {
    const result = await db.$transaction(async (tx) => {
      const actor = await requireInventoryManager(tx);
      const schoolId = actor.membership.schoolId;

      const existing = parsed.id
        ? await tx.inventoryItem.findFirst({
            where: { id: parsed.id, schoolId },
            select: { id: true, condition: true },
          })
        : null;
      if (parsed.id && !existing) {
        throw new InventoryRecordNotFoundError(
          "Barang inventaris tidak tersedia di sekolah aktif.",
        );
      }

      if (parsed.photoFileId) {
        const file = await tx.fileAsset.findFirst({
          where: { id: parsed.photoFileId, schoolId, archivedAt: null },
          select: { id: true },
        });
        if (!file) {
          throw new InventoryRecordNotFoundError(
            "Foto barang tidak tersedia di sekolah aktif.",
          );
        }
      }

      const data = {
        code: parsed.code,
        name: parsed.name,
        category: parsed.category,
        location: parsed.location,
        quantity: parsed.quantity,
        acquiredAt: parsed.acquiredAt,
        condition: parsed.condition,
        notes: parsed.notes,
        photoFileId: parsed.photoFileId,
      };

      const item = existing
        ? await tx.inventoryItem.update({
            where: { schoolId_id: { schoolId, id: existing.id } },
            data,
            select: { id: true },
          })
        : await tx.inventoryItem.create({
            data: { ...data, schoolId },
            select: { id: true },
          });

      if (existing && existing.condition !== parsed.condition) {
        await tx.inventoryMaintenanceLog.create({
          data: {
            schoolId,
            itemId: item.id,
            recordedByMembershipId: actor.membershipId,
            previousCondition: existing.condition,
            newCondition: parsed.condition,
            note: "Perubahan kondisi saat pembaruan data barang",
          },
        });
      }

      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: existing ? "INVENTORY_ITEM_UPDATED" : "INVENTORY_ITEM_CREATED",
          entityType: "InventoryItem",
          entityId: item.id,
          metadata: { code: parsed.code, condition: parsed.condition },
        },
        tx,
      );

      return item;
    });

    refreshInventory();
    return result;
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new InventoryConflictError(
        "Kode barang inventaris sudah digunakan di sekolah ini.",
      );
    }
    throw error;
  }
}

export async function recordMaintenanceLog(
  input: z.input<typeof maintenanceSchema>,
): Promise<{ id: string }> {
  await requireInventoryManager();
  const parsed = maintenanceSchema.parse(input);

  const result = await db.$transaction(async (tx) => {
    const actor = await requireInventoryManager(tx);
    const schoolId = actor.membership.schoolId;

    const item = await tx.inventoryItem.findFirst({
      where: { id: parsed.itemId, schoolId },
      select: { id: true, condition: true },
    });
    if (!item) {
      throw new InventoryRecordNotFoundError(
        "Barang inventaris tidak tersedia di sekolah aktif.",
      );
    }

    const log = await tx.inventoryMaintenanceLog.create({
      data: {
        schoolId,
        itemId: item.id,
        recordedByMembershipId: actor.membershipId,
        previousCondition: item.condition,
        newCondition: parsed.newCondition,
        note: parsed.note,
      },
      select: { id: true },
    });

    if (item.condition !== parsed.newCondition) {
      await tx.inventoryItem.update({
        where: { schoolId_id: { schoolId, id: item.id } },
        data: { condition: parsed.newCondition },
      });
    }

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "INVENTORY_MAINTENANCE_RECORDED",
        entityType: "InventoryItem",
        entityId: item.id,
        metadata: {
          from: item.condition,
          to: parsed.newCondition,
        },
      },
      tx,
    );

    return log;
  });

  refreshInventory();
  return result;
}
