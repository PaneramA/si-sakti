import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "../core/db";
import { RphAuthorizationError, requireRphContext } from "./rph";
import {
  normalizeAssessmentTechniques,
  parseAssessmentTechniques,
} from "./techniques";

export const techniquesSchema = z
  .string()
  .trim()
  .max(1_000)
  .refine(
    (value) => parseAssessmentTechniques(value).unknown.length === 0,
    "Pilih teknik asesmen yang tersedia.",
  )
  .transform(normalizeAssessmentTechniques);

export const idSchema = z.string().trim().min(1).max(128);
export const shortTextSchema = z.string().trim().max(160);
export const longTextSchema = z.string().trim().max(12_000);

export const objectiveElementSchema = z.enum([
  "NILAI_AGAMA_DAN_BUDI_PEKERTI",
  "JATI_DIRI",
  "DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI",
]);

export const planLabelSchema = z.enum(["RPH", "RPPH", "MODUL_AJAR"]);

export const optionalIdSchema = z
  .union([idSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => value || null);

export const optionalRecordIdSchema = z
  .union([idSchema, z.literal("")])
  .optional()
  .transform((value) => value || undefined);

export async function requirePlanManager(client: Prisma.TransactionClient = db) {
  const context = await requireRphContext(client);
  if (!context.canManagePlan) {
    throw new RphAuthorizationError(
      "RPH_MANAGE_REQUIRED",
      "Izin kelola RPH diperlukan untuk mengubah rencana pembelajaran.",
    );
  }
  return context;
}

export async function requireSettingsManager(client: Prisma.TransactionClient = db) {
  const context = await requireRphContext(client);
  if (!context.canManageSettings) {
    throw new RphAuthorizationError(
      "RPH_SETTINGS_REQUIRED",
      "Hanya kepala sekolah yang dapat mengelola pengaturan RPH.",
    );
  }
  return context;
}

export function jakartaDateOnly(now = new Date()): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return new Date(`${ymd}T00:00:00.000Z`);
}

export function refreshRph(planId?: string) {
  revalidatePath("/rph");
  revalidatePath("/rph/trash");
  revalidatePath("/rph/new");
  revalidatePath("/rph/settings");
  revalidatePath("/students/classes");
  revalidatePath("/dashboard");
  if (planId) revalidatePath(`/rph/${planId}`);
}

