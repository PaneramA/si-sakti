"use server";

import { z } from "zod";
import { archiveRphPlan, duplicateRphPlan, saveRphPlan, type SaveRphPlanInput } from "./actions";
import { RphAuthorizationError, RphPlanConflictError, RphPlanStatusTransitionError, RphPlanValidationError, RphRecordNotFoundError } from "../../../lib/rph";

export type WorkflowResult<T> = { ok: true; value: T } | { ok: false; message: string };

async function feedback<T>(operation: () => Promise<T>): Promise<WorkflowResult<T>> {
  try {
    return { ok: true, value: await operation() };
  } catch (error) {
    if (error instanceof RphPlanValidationError) return { ok: false, message: "Pilih tujuan aktif, isi kegiatan inti, dan fokus asesmen sebelum menandai siap atau selesai." };
    if (error instanceof RphPlanStatusTransitionError) return { ok: false, message: error.message };
    if (error instanceof RphPlanConflictError || error instanceof RphRecordNotFoundError || error instanceof RphAuthorizationError) return { ok: false, message: error.message };
    if (error instanceof z.ZodError) return { ok: false, message: "Periksa kelompok, tanggal, sesi, durasi (1–1440 menit), dan panjang isian. Semua identitas wajib diisi." };
    return { ok: false, message: "RPH gagal disimpan. Muat ulang halaman dan coba lagi." };
  }
}

export async function savePlan(input: SaveRphPlanInput) {
  return feedback(() => saveRphPlan(input));
}

export async function duplicatePlan(input: { planId: string; date?: string; session?: string }) {
  return feedback(() => duplicateRphPlan(input));
}

export async function archivePlan(input: { planId: string }) {
  return feedback(async () => { await archiveRphPlan(input); return null; });
}
