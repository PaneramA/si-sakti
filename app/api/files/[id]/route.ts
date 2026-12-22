import type { FileScope } from "@prisma/client";
import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/core/audit";
import { db } from "@/lib/core/db";
import {
  FinanceAuthorizationError,
  requireFinanceContext,
} from "@/lib/finance/finance";
import {
  InventoryAuthorizationError,
  requireInventoryContext,
} from "@/lib/inventory/inventory";
import { RphAuthorizationError, requireRphContext } from "@/lib/rph/rph";
import {
  formatActivityItemsToText,
  resolveActivityItems,
} from "@/lib/rph/activities";
import { requireActiveMembership } from "@/lib/core/school-context";
import {
  deleteUnreferencedStorageFiles,
  readSchoolFileBuffer,
  sanitizeFileName,
  unlinkStorageFiles,
} from "@/lib/core/storage";

type FileAttachmentAccessRow = {
  plan: {
    id?: string;
    creatorMembershipId: string;
    status: string;
    trashedAt?: Date | null;
  };
};

type AccessOutcome =
  | { status: "allowed"; rphMembershipId?: string }
  | { status: "forbidden" }
  | { status: "not_found" };

function getRequestedPlanId(request: Request): string | null {
  try {
    const raw = new URL(request.url).searchParams.get("planId")?.trim();
    return raw ? raw : null;
  } catch {
    return null;
  }
}

async function authorizeFileAccess(
  file: {
    id: string;
    schoolId: string;
    scope: FileScope;
    rphAttachments: FileAttachmentAccessRow[];
  },
  mode: "read" | "delete",
  role: string,
  requestedPlanId: string | null,
): Promise<AccessOutcome> {
  if (file.scope === "SCHOOL_LOGO") {
    return mode === "read" || role === "PRINCIPAL"
      ? { status: "allowed" }
      : { status: "forbidden" };
  }

  if (file.scope === "RPH_ATTACHMENT") {
    const ctx = await requireRphContext();
    const activeAttachments = file.rphAttachments.filter(
      (att) => !att.plan.trashedAt && att.plan.status !== "ARCHIVED",
    );

    if (requestedPlanId) {
      const target = activeAttachments.find(
        (att) => att.plan.id === requestedPlanId,
      );
      if (!target) return { status: "not_found" };
      if (mode === "read") return { status: "allowed", rphMembershipId: ctx.membershipId };
      return ctx.canManagePlan && target.plan.creatorMembershipId === ctx.membershipId
        ? { status: "allowed", rphMembershipId: ctx.membershipId }
        : { status: "forbidden" };
    }

    if (activeAttachments.length === 0) {
      return { status: "not_found" };
    }
    if (mode === "read") {
      return { status: "allowed", rphMembershipId: ctx.membershipId };
    }
    const ownsAtLeastOne =
      ctx.canManagePlan &&
      activeAttachments.some(
        (att) => att.plan.creatorMembershipId === ctx.membershipId,
      );
    return ownsAtLeastOne
      ? { status: "allowed", rphMembershipId: ctx.membershipId }
      : { status: "forbidden" };
  }

  if (file.scope === "FINANCE_RECEIPT_PROOF") {
    const ctx = await requireFinanceContext();
    return mode === "read" || ctx.canManageFinance
      ? { status: "allowed" }
      : { status: "forbidden" };
  }

  const ctx = await requireInventoryContext();
  return mode === "read" || ctx.canManageInventory
    ? { status: "allowed" }
    : { status: "forbidden" };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const membership = await requireActiveMembership();
    const { id } = await params;
    const requestedPlanId = getRequestedPlanId(request);

    const file = await db.fileAsset.findFirst({
      where: { id, schoolId: membership.schoolId, archivedAt: null },
      select: {
        id: true,
        schoolId: true,
        scope: true,
        originalName: true,
        mimeType: true,
        storageKey: true,
        rphAttachments: {
          select: {
            plan: {
              select: {
                id: true,
                creatorMembershipId: true,
                status: true,
                trashedAt: true,
              },
            },
          },
        },
      },
    });

    if (!file) {
      return NextResponse.json({ error: "Berkas tidak ditemukan." }, { status: 404 });
    }

    const access = await authorizeFileAccess(file, "read", membership.role, requestedPlanId);
    if (access.status === "not_found") {
      return NextResponse.json({ error: "Berkas tidak ditemukan." }, { status: 404 });
    }
    if (access.status === "forbidden") {
      return NextResponse.json({ error: "Akses berkas ditolak." }, { status: 403 });
    }

    const buffer = await readSchoolFileBuffer(file.storageKey);
    const safeName = sanitizeFileName(file.originalName);
    const cacheControl =
      file.scope === "SCHOOL_LOGO"
        ? "private, max-age=3600, stale-while-revalidate=86400"
        : "private, no-store";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": cacheControl,
      },
    });
  } catch (error) {
    if (
      error instanceof RphAuthorizationError ||
      error instanceof FinanceAuthorizationError ||
      error instanceof InventoryAuthorizationError
    ) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: "Berkas tidak dapat diakses." }, { status: 404 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const membership = await requireActiveMembership();
    const { id } = await params;
    const requestedPlanId = getRequestedPlanId(request);

    const file = await db.fileAsset.findFirst({
      where: { id, schoolId: membership.schoolId, archivedAt: null },
      select: {
        id: true,
        schoolId: true,
        scope: true,
        rphAttachments: {
          select: {
            plan: {
              select: {
                id: true,
                creatorMembershipId: true,
                status: true,
                trashedAt: true,
              },
            },
          },
        },
      },
    });

    if (!file) {
      return NextResponse.json({ error: "Berkas tidak ditemukan." }, { status: 404 });
    }

    const access = await authorizeFileAccess(
      file,
      "delete",
      membership.role,
      requestedPlanId,
    );
    if (access.status === "not_found") {
      return NextResponse.json({ error: "Berkas tidak ditemukan." }, { status: 404 });
    }
    if (access.status === "forbidden") {
      return NextResponse.json({ error: "Tidak berhak menghapus berkas ini." }, { status: 403 });
    }

    const storageKeysToUnlink = await db.$transaction(async (tx) => {
      if (file.scope === "RPH_ATTACHMENT" && access.rphMembershipId) {
        const attachmentWhere = {
          schoolId: membership.schoolId,
          fileId: file.id,
          ...(requestedPlanId ? { planId: requestedPlanId } : {}),
          plan: {
            creatorMembershipId: access.rphMembershipId,
            trashedAt: null,
            status: { not: "ARCHIVED" as const },
          },
        };
        const targetLinks = await tx.rphAttachment.findMany({
          where: attachmentWhere,
          select: { planId: true, inlineActivity: true },
        });

        await tx.rphAttachment.deleteMany({
          where: attachmentWhere,
        });

        const affectedPlanIds = Array.from(
          new Set(
            targetLinks
              .filter((link) => link.inlineActivity)
              .map((link) => link.planId),
          ),
        );
        if (affectedPlanIds.length > 0) {
          const affectedPlans = await tx.rphPlan.findMany({
            where: { schoolId: membership.schoolId, id: { in: affectedPlanIds } },
            select: { id: true, mainActivities: true, mainActivityItems: true },
          });
          for (const affectedPlan of affectedPlans) {
            const currentItems = resolveActivityItems(
              affectedPlan.mainActivityItems,
              affectedPlan.mainActivities,
            );
            const cleanedItems = currentItems
              .map((item) => {
                if (item.imageFileId !== file.id) return item;
                return { time: item.time, activity: item.activity };
              })
              .filter(
                (item) =>
                  item.time !== "" ||
                  item.activity !== "" ||
                  Boolean(item.imageFileId),
              );
            await tx.rphPlan.update({
              where: {
                schoolId_id: {
                  schoolId: membership.schoolId,
                  id: affectedPlan.id,
                },
              },
              data: {
                mainActivityItems: cleanedItems,
                mainActivities: formatActivityItemsToText(cleanedItems),
              },
            });
          }
        }

        const deletedKeys = await deleteUnreferencedStorageFiles(
          tx,
          membership.schoolId,
          [file.id],
        );

        await recordAudit(
          {
            actorUserId: membership.userId,
            schoolId: membership.schoolId,
            action: deletedKeys.length > 0 ? "FILE_DELETED" : "RPH_ATTACHMENT_REMOVED",
            entityType: "FileAsset",
            entityId: file.id,
            metadata: {
              scope: file.scope,
              ...(requestedPlanId ? { planId: requestedPlanId } : {}),
            },
          },
          tx,
        );

        return deletedKeys;
      }

      await tx.rphAttachment.deleteMany({
        where: { schoolId: membership.schoolId, fileId: file.id },
      });
      await tx.school.updateMany({
        where: { id: membership.schoolId, logoFileId: file.id },
        data: { logoFileId: null },
      });
      await tx.fileAsset.update({
        where: { schoolId_id: { schoolId: membership.schoolId, id: file.id } },
        data: { archivedAt: new Date() },
      });
      await recordAudit(
        {
          actorUserId: membership.userId,
          schoolId: membership.schoolId,
          action: "FILE_ARCHIVED",
          entityType: "FileAsset",
          entityId: file.id,
          metadata: { scope: file.scope },
        },
        tx,
      );
      return [];
    });

    await unlinkStorageFiles(storageKeysToUnlink);

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (
      error instanceof RphAuthorizationError ||
      error instanceof FinanceAuthorizationError ||
      error instanceof InventoryAuthorizationError
    ) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: "Berkas gagal dihapus." }, { status: 500 });
  }
}
