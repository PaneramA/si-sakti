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
import { requireActiveMembership } from "@/lib/core/school-context";
import { readSchoolFileBuffer, sanitizeFileName } from "@/lib/core/storage";

async function authorizeFileAccess(
  file: {
    id: string;
    schoolId: string;
    scope: FileScope;
    rphAttachments: Array<{
      plan: { creatorMembershipId: string; status: string };
    }>;
  },
  mode: "read" | "delete",
  role: string,
) {
  if (file.scope === "SCHOOL_LOGO") {
    return mode === "read" ? true : role === "PRINCIPAL";
  }

  if (file.scope === "RPH_ATTACHMENT") {
    const ctx = await requireRphContext();
    const attachment = file.rphAttachments[0];
    if (!attachment) return false;
    if (mode === "read") {
      return true;
    }
    return (
      ctx.canManagePlan &&
      attachment.plan.creatorMembershipId === ctx.membershipId &&
      attachment.plan.status !== "ARCHIVED"
    );
  }

  if (file.scope === "FINANCE_RECEIPT_PROOF") {
    const ctx = await requireFinanceContext();
    return mode === "read" ? true : ctx.canManageFinance;
  }

  const ctx = await requireInventoryContext();
  return mode === "read" ? true : ctx.canManageInventory;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const membership = await requireActiveMembership();
    const { id } = await params;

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
          take: 1,
          select: {
            plan: { select: { creatorMembershipId: true, status: true } },
          },
        },
      },
    });

    if (!file) {
      return NextResponse.json({ error: "Berkas tidak ditemukan." }, { status: 404 });
    }

    const allowed = await authorizeFileAccess(file, "read", membership.role);
    if (!allowed) {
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
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const membership = await requireActiveMembership();
    const { id } = await params;

    const file = await db.fileAsset.findFirst({
      where: { id, schoolId: membership.schoolId, archivedAt: null },
      select: {
        id: true,
        schoolId: true,
        scope: true,
        rphAttachments: {
          take: 1,
          select: {
            plan: { select: { creatorMembershipId: true, status: true } },
          },
        },
      },
    });

    if (!file) {
      return NextResponse.json({ error: "Berkas tidak ditemukan." }, { status: 404 });
    }

    const allowed = await authorizeFileAccess(file, "delete", membership.role);
    if (!allowed) {
      return NextResponse.json({ error: "Tidak berhak menghapus berkas ini." }, { status: 403 });
    }

    await db.$transaction(async (tx) => {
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
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (
      error instanceof RphAuthorizationError ||
      error instanceof FinanceAuthorizationError ||
      error instanceof InventoryAuthorizationError
    ) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: "Berkas gagal diarsipkan." }, { status: 500 });
  }
}
