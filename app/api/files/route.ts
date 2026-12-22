import type { FileScope } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";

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
  StoragePolicyError,
  getSchoolStorageUsage,
  persistSchoolFile,
  unlinkStorageFiles,
} from "@/lib/core/storage";

const scopeSchema = z.enum([
  "RPH_ATTACHMENT",
  "FINANCE_RECEIPT_PROOF",
  "INVENTORY_PHOTO",
  "SCHOOL_LOGO",
]);

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const rawScope = formData.get("scope");
    const rawFile = formData.get("file");
    const rawPlanId = formData.get("planId");
    const rawInlineActivity = formData.get("inlineActivity");
    const inlineActivity =
      rawInlineActivity === "1" || rawInlineActivity === "true";

    const parsedScope = scopeSchema.safeParse(rawScope);
    if (!parsedScope.success || !(rawFile instanceof File)) {
      return NextResponse.json(
        { error: "Pilih berkas dan modul tujuan yang valid." },
        { status: 400 },
      );
    }

    const scope: FileScope = parsedScope.data;
    let schoolId: string;
    let userId: string;
    let membershipId: string;
    let verifiedPlanId: string | null = null;

    if (scope === "RPH_ATTACHMENT") {
      const ctx = await requireRphContext();
      if (!ctx.canManagePlan) {
        return NextResponse.json(
          { error: "Izin kelola RPH diperlukan untuk mengunggah lampiran." },
          { status: 403 },
        );
      }
      if (typeof rawPlanId !== "string" || !rawPlanId.trim()) {
        return NextResponse.json(
          { error: "ID RPH wajib disertakan untuk lampiran RPH." },
          { status: 400 },
        );
      }
      const plan = await db.rphPlan.findFirst({
        where: {
          id: rawPlanId.trim(),
          schoolId: ctx.membership.schoolId,
          creatorMembershipId: ctx.membershipId,
        },
        select: { id: true, status: true, trashedAt: true },
      });
      if (!plan) {
        return NextResponse.json(
          { error: "RPH tidak ditemukan atau bukan milik Anda." },
          { status: 404 },
        );
      }
      if (plan.trashedAt !== null || plan.status === "ARCHIVED") {
        return NextResponse.json(
          { error: "RPH yang berada di tempat sampah tidak dapat ditambah lampiran." },
          { status: 400 },
        );
      }
      schoolId = ctx.membership.schoolId;
      userId = ctx.membership.userId;
      membershipId = ctx.membershipId;
      verifiedPlanId = plan.id;
    } else if (scope === "FINANCE_RECEIPT_PROOF") {
      const ctx = await requireFinanceContext();
      if (!ctx.canManageFinance) {
        return NextResponse.json(
          { error: "Izin kelola Keuangan diperlukan untuk mengunggah bukti." },
          { status: 403 },
        );
      }
      schoolId = ctx.membership.schoolId;
      userId = ctx.membership.userId;
      membershipId = ctx.membershipId;
    } else if (scope === "SCHOOL_LOGO") {
      const ctx = await requireRphContext();
      if (!ctx.canManageSettings) {
        return NextResponse.json(
          { error: "Hanya kepala sekolah yang dapat mengunggah logo sekolah." },
          { status: 403 },
        );
      }
      schoolId = ctx.membership.schoolId;
      userId = ctx.membership.userId;
      membershipId = ctx.membershipId;
    } else {
      const ctx = await requireInventoryContext();
      if (!ctx.canManageInventory) {
        return NextResponse.json(
          { error: "Izin kelola Inventaris diperlukan untuk mengunggah foto." },
          { status: 403 },
        );
      }
      schoolId = ctx.membership.schoolId;
      userId = ctx.membership.userId;
      membershipId = ctx.membershipId;
    }

    const buffer = Buffer.from(await rawFile.arrayBuffer());
    const file = await persistSchoolFile({
      schoolId,
      uploaderMembershipId: membershipId,
      scope,
      originalName: rawFile.name,
      mimeType: rawFile.type || "application/octet-stream",
      buffer,
    });

    try {
      await db.$transaction(async (tx) => {
        if (verifiedPlanId) {
          const activePlan = await tx.rphPlan.findFirst({
            where: {
              id: verifiedPlanId,
              schoolId,
              creatorMembershipId: membershipId,
              trashedAt: null,
              status: { not: "ARCHIVED" },
            },
            select: { id: true },
          });
          if (!activePlan) {
            throw new StoragePolicyError(
              "FILE_NOT_FOUND",
              "RPH tidak ditemukan atau sudah dipindahkan ke tempat sampah.",
            );
          }
          await tx.rphAttachment.create({
            data: {
              schoolId,
              planId: verifiedPlanId,
              fileId: file.id,
              inlineActivity,
            },
          });
        }

        await recordAudit(
          {
            actorUserId: userId,
            schoolId,
            action: verifiedPlanId ? "RPH_ATTACHMENT_ADDED" : "FILE_UPLOADED",
            entityType: "FileAsset",
            entityId: file.id,
            metadata: {
              scope,
              sizeBytes: String(file.sizeBytes),
            },
          },
          tx,
        );
      });
    } catch (linkError) {
      const orphan = await db.fileAsset.findFirst({
        where: { schoolId, id: file.id },
        select: { storageKey: true },
      });
      await db.fileAsset.deleteMany({ where: { schoolId, id: file.id } });
      if (orphan?.storageKey) {
        await unlinkStorageFiles([orphan.storageKey]);
      }
      throw linkError;
    }

    const storageUsage = await getSchoolStorageUsage(schoolId);
    return NextResponse.json({ file, storageUsage }, { status: 201 });
  } catch (error) {
    if (
      error instanceof RphAuthorizationError ||
      error instanceof FinanceAuthorizationError ||
      error instanceof InventoryAuthorizationError
    ) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof StoragePolicyError) {
      const status =
        error.code === "SCHOOL_QUOTA_EXCEEDED" || error.code === "FILE_TOO_LARGE"
          ? 413
          : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json(
      { error: "Terjadi kesalahan saat mengunggah berkas." },
      { status: 500 },
    );
  }
}
