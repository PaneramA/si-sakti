import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FileScope, Prisma } from "@prisma/client";

import { db } from "./db";

export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const DEFAULT_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GB

const ALLOWED_MIME_BY_SCOPE: Record<FileScope, readonly string[]> = {
  RPH_ATTACHMENT: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/msword",
    "image/jpeg",
    "image/png",
    "image/webp",
  ],
  FINANCE_RECEIPT_PROOF: [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
  ],
  INVENTORY_PHOTO: [
    "image/jpeg",
    "image/png",
    "image/webp",
  ],
  SCHOOL_LOGO: [
    "image/jpeg",
    "image/png",
    "image/webp",
  ],
};

export class StoragePolicyError extends Error {
  constructor(
    readonly code:
      | "FILE_TYPE_NOT_ALLOWED"
      | "FILE_TOO_LARGE"
      | "SCHOOL_QUOTA_EXCEEDED"
      | "FILE_NOT_FOUND",
    message: string,
  ) {
    super(message);
    this.name = "StoragePolicyError";
  }
}

export function getStorageRoot(): string {
  return path.resolve(
    /*turbopackIgnore: true*/ process.env.FILE_STORAGE_ROOT ||
      path.join(process.cwd(), "storage", "uploads"),
  );
}

export function sanitizeFileName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]+/g, "-");
  return base.slice(0, 120) || "dokumen";
}

export function isAllowedMimeForScope(scope: FileScope, mimeType: string): boolean {
  return ALLOWED_MIME_BY_SCOPE[scope].includes(mimeType.toLowerCase());
}

export function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function getSchoolStorageUsage(schoolId: string) {
  const [school, aggregate] = await Promise.all([
    db.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { storageQuotaBytes: true, maxUploadBytes: true },
    }),
    db.fileAsset.aggregate({
      where: { schoolId, archivedAt: null },
      _sum: { sizeBytes: true },
      _count: { id: true },
    }),
  ]);

  const usedBytes = aggregate._sum.sizeBytes ?? 0;
  const quotaBytes = Number(school.storageQuotaBytes);
  const maxUploadBytes = school.maxUploadBytes;
  const percentUsed = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 100;

  return {
    usedBytes,
    quotaBytes,
    maxUploadBytes,
    fileCount: aggregate._count.id,
    percentUsed,
    nearQuotaWarning: percentUsed >= 80,
  };
}

export function resolveSafeStoragePath(storageKey: string): string {
  const root = getStorageRoot();
  const target = path.resolve(root, storageKey);
  if (!target.startsWith(root + path.sep)) {
    throw new StoragePolicyError("FILE_NOT_FOUND", "Lokasi berkas tidak valid.");
  }
  return target;
}

export async function persistSchoolFile(params: {
  schoolId: string;
  uploaderMembershipId: string;
  scope: FileScope;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}) {
  const mime = params.mimeType.toLowerCase();
  if (!isAllowedMimeForScope(params.scope, mime)) {
    throw new StoragePolicyError(
      "FILE_TYPE_NOT_ALLOWED",
      "Tipe berkas tidak didukung untuk modul ini.",
    );
  }

  const sizeBytes = params.buffer.byteLength;
  if (sizeBytes <= 0) {
    throw new StoragePolicyError("FILE_TYPE_NOT_ALLOWED", "Berkas kosong tidak dapat diunggah.");
  }

  const usage = await getSchoolStorageUsage(params.schoolId);
  if (sizeBytes > usage.maxUploadBytes) {
    throw new StoragePolicyError(
      "FILE_TOO_LARGE",
      `Ukuran berkas melebihi batas maksimal ${formatBytesLabel(usage.maxUploadBytes)}.`,
    );
  }

  if (usage.usedBytes + sizeBytes > usage.quotaBytes) {
    throw new StoragePolicyError(
      "SCHOOL_QUOTA_EXCEEDED",
      "Kuota penyimpanan sekolah penuh. Arsipkan dokumen lama terlebih dahulu.",
    );
  }

  const safeName = sanitizeFileName(params.originalName);
  const storageKey = `${params.schoolId}/${randomUUID()}-${safeName}`;
  const fullPath = resolveSafeStoragePath(storageKey);

  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, params.buffer);

  return db.fileAsset.create({
    data: {
      schoolId: params.schoolId,
      uploaderMembershipId: params.uploaderMembershipId,
      scope: params.scope,
      originalName: params.originalName.slice(0, 180) || safeName,
      mimeType: mime,
      sizeBytes,
      storageKey,
    },
    select: {
      id: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      scope: true,
      createdAt: true,
    },
  });
}

export async function readSchoolFileBuffer(storageKey: string): Promise<Buffer> {
  const fullPath = resolveSafeStoragePath(storageKey);
  await stat(/*turbopackIgnore: true*/ fullPath);
  return readFile(/*turbopackIgnore: true*/ fullPath);
}

/**
 * Deletes FileAsset rows inside `tx` for unreferenced RPH attachments and returns
 * their storage keys so disk unlinks happen only after DB commit succeeds.
 */
export async function deleteUnreferencedStorageFiles(
  tx: Prisma.TransactionClient,
  schoolId: string,
  candidateFileIds: string[],
): Promise<string[]> {
  const uniqueIds = Array.from(
    new Set(candidateFileIds.map((id) => id.trim()).filter(Boolean)),
  );
  if (uniqueIds.length === 0) return [];

  const unreferenced = await tx.fileAsset.findMany({
    where: {
      schoolId,
      id: { in: uniqueIds },
      scope: "RPH_ATTACHMENT",
      rphAttachments: { none: {} },
      cashTransactions: { none: {} },
      inventoryItems: { none: {} },
      schoolLogos: { none: {} },
    },
    select: { id: true, storageKey: true },
  });

  if (unreferenced.length === 0) return [];

  await tx.fileAsset.deleteMany({
    where: {
      schoolId,
      id: { in: unreferenced.map(({ id }) => id) },
    },
  });

  return unreferenced.map(({ storageKey }) => storageKey);
}

export async function unlinkStorageFiles(storageKeys: string[]): Promise<void> {
  const uniqueKeys = Array.from(new Set(storageKeys.filter(Boolean)));
  for (const key of uniqueKeys) {
    try {
      const fullPath = resolveSafeStoragePath(key);
      await unlink(/*turbopackIgnore: true*/ fullPath);
    } catch {
      // Ignore already-removed files or invalid paths after DB commit
    }
  }
}
