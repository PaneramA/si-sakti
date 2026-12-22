"use server";

import { z } from "zod";
import {
  createTeacherLearningObjective,
  duplicateRphPlan,
  permanentlyDeleteTrashedRphPlan,
  reassignRphLearningGroup,
  restoreTrashedRphPlan,
  saveRphPlan,
  trashRphPlan,
  type CreateTeacherLearningObjectiveInput,
  type ReassignRphGroupInput,
  type SaveRphPlanInput,
} from "./plan-actions";
import {
  RphAuthorizationError,
  RphPlanConflictError,
  RphPlanStatusTransitionError,
  RphPlanTrashedError,
  RphPlanValidationError,
  RphRecordNotFoundError,
} from "../../../lib/rph/rph";

export type WorkflowResult<T> = { ok: true; value: T } | { ok: false; message: string };

async function feedback<T>(
  operation: () => Promise<T>,
  zodMessage = "Periksa kelompok, tanggal, sesi, durasi (1–1440 menit), dan panjang isian. Semua identitas wajib diisi.",
): Promise<WorkflowResult<T>> {
  try {
    return { ok: true, value: await operation() };
  } catch (error) {
    if (error instanceof RphPlanValidationError) return { ok: false, message: "Pilih tujuan aktif, isi kegiatan inti, dan fokus asesmen sebelum menandai siap atau selesai." };
    if (error instanceof RphPlanStatusTransitionError) return { ok: false, message: error.message };
    if (error instanceof RphPlanConflictError || error instanceof RphRecordNotFoundError || error instanceof RphAuthorizationError || error instanceof RphPlanTrashedError) return { ok: false, message: error.message };
    if (error instanceof z.ZodError) {
      const first = error.issues[0];
      if (zodMessage === "__ISSUE__" || first?.code === "custom") {
        return {
          ok: false,
          message:
            first?.message ?? "Periksa elemen, kode, dan judul tujuan pembelajaran.",
        };
      }
      return { ok: false, message: zodMessage };
    }
    return { ok: false, message: "RPH gagal disimpan. Muat ulang halaman dan coba lagi." };
  }
}

export async function savePlan(input: SaveRphPlanInput) {
  return feedback(() => saveRphPlan(input));
}

export async function saveAutoDraftPlan(input: SaveRphPlanInput) {
  return feedback(() =>
    saveRphPlan({ ...input, status: "DRAFT" }, { skipRevalidate: true }),
  );
}

export async function duplicatePlan(input: { planId: string; date?: string; session?: string }) {
  return feedback(() => duplicateRphPlan(input));
}

export async function trashPlan(input: { planId: string }) {
  return feedback(async () => { await trashRphPlan(input); return null; });
}

export async function restorePlan(input: { planId: string }) {
  return feedback(async () => { await restoreTrashedRphPlan(input); return null; });
}

export async function deletePlanPermanently(input: { planId: string }) {
  return feedback(async () => { await permanentlyDeleteTrashedRphPlan(input); return null; });
}

export async function createObjective(input: CreateTeacherLearningObjectiveInput) {
  return feedback(() => createTeacherLearningObjective(input), "__ISSUE__");
}

export async function reassignPlanGroup(input: ReassignRphGroupInput) {
  return feedback(
    () => reassignRphLearningGroup(input),
    "Pilih RPH dan kelompok belajar tujuan yang valid.",
  );
}
