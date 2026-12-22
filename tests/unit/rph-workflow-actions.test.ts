import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const actions = vi.hoisted(() => ({
  saveRphPlan: vi.fn(),
  duplicateRphPlan: vi.fn(),
  trashRphPlan: vi.fn(),
  restoreTrashedRphPlan: vi.fn(),
  permanentlyDeleteTrashedRphPlan: vi.fn(),
  createTeacherLearningObjective: vi.fn(),
  reassignRphLearningGroup: vi.fn(),
}));
vi.mock("../../app/(protected)/rph/plan-actions", () => actions);
vi.mock("../../lib/core/db", () => ({ db: {} }));
vi.mock("../../lib/core/school-context", () => ({ requireActiveMembership: vi.fn() }));

import {
  createObjective,
  deletePlanPermanently,
  duplicatePlan,
  reassignPlanGroup,
  restorePlan,
  saveAutoDraftPlan,
  savePlan,
  trashPlan,
} from "../../app/(protected)/rph/workflow-actions";
import type { SaveRphPlanInput } from "../../app/(protected)/rph/plan-actions";
import { RphAuthorizationError, RphPlanConflictError, RphPlanStatusTransitionError, RphPlanTrashedError, RphPlanValidationError, RphRecordNotFoundError } from "../../lib/rph/rph";

const input: SaveRphPlanInput = {
  learningGroupId: "group-1", date: "2026-09-16", session: "Pagi", planLabel: "RPH",
  theme: "", subtheme: "", durationMinutes: 90, opening: "", mainActivities: "", closing: "",
  materials: "", assessmentFocus: "", assessmentTechniques: "", objectiveIds: [], status: "DRAFT",
};

describe("RPH workflow feedback", () => {
  beforeEach(() => vi.resetAllMocks());

  it("returns serializable saved identity and delegates the explicit status unchanged", async () => {
    actions.saveRphPlan.mockResolvedValue({ id: "plan-1", status: "DRAFT" });
    const result = await savePlan(input);
    expect(result).toEqual({ ok: true, value: { id: "plan-1", status: "DRAFT" } });
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    expect(actions.saveRphPlan).toHaveBeenCalledWith(input);

    const autoResult = await saveAutoDraftPlan({ ...input, status: "READY" });
    expect(autoResult).toEqual({ ok: true, value: { id: "plan-1", status: "DRAFT" } });
    expect(actions.saveRphPlan).toHaveBeenLastCalledWith(
      { ...input, status: "DRAFT" },
      { skipRevalidate: true },
    );
  });

  it("turns incomplete READY validation into actionable inline guidance", async () => {
    actions.saveRphPlan.mockRejectedValue(new RphPlanValidationError());
    const result = await savePlan({ ...input, status: "READY" });
    expect(result).toEqual({ ok: false, message: expect.stringMatching(/tujuan aktif.*kegiatan inti.*fokus asesmen/) });
  });

  it("turns invalid status transitions into serializable workflow guidance", async () => {
    actions.saveRphPlan.mockRejectedValue(new RphPlanStatusTransitionError());
    const result = await savePlan({ ...input, status: "DONE" });
    expect(result).toEqual({
      ok: false,
      message: expect.stringMatching(/urutan.*Draf.*Siap.*Selesai/i),
    });
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("preserves friendly duplicate collision guidance", async () => {
    actions.duplicateRphPlan.mockRejectedValue(new RphPlanConflictError());
    expect(await duplicatePlan({ planId: "plan-1", date: "2026-09-16", session: "Pagi" })).toEqual({ ok: false, message: expect.stringContaining("Pilih sesi lain") });
  });

  it.each([
    new RphAuthorizationError("RPH_MANAGE_REQUIRED", "Izin kelola RPH diperlukan."),
    new RphRecordNotFoundError(),
    new RphPlanTrashedError(),
  ])("returns safe domain failure from trash workflow actions without reporting success: %s", async (error) => {
    actions.trashRphPlan.mockRejectedValue(error);
    expect(await trashPlan({ planId: "plan-1" })).toEqual({ ok: false, message: error.message });
    actions.restoreTrashedRphPlan.mockRejectedValue(error);
    expect(await restorePlan({ planId: "plan-1" })).toEqual({ ok: false, message: error.message });
    actions.permanentlyDeleteTrashedRphPlan.mockRejectedValue(error);
    expect(await deletePlanPermanently({ planId: "plan-1" })).toEqual({ ok: false, message: error.message });
  });

  it("returns JSON-safe null for successful trash, restore, and permanent delete", async () => {
    actions.trashRphPlan.mockResolvedValue(undefined);
    actions.restoreTrashedRphPlan.mockResolvedValue(undefined);
    actions.permanentlyDeleteTrashedRphPlan.mockResolvedValue(undefined);
    expect(await trashPlan({ planId: "plan-1" })).toEqual({ ok: true, value: null });
    expect(await restorePlan({ planId: "plan-1" })).toEqual({ ok: true, value: null });
    expect(await deletePlanPermanently({ planId: "plan-1" })).toEqual({ ok: true, value: null });
  });

  it("does not expose validation input or unexpected internal errors", async () => {
    const invalid = z.string().safeParse(123);
    actions.saveRphPlan.mockRejectedValueOnce(invalid.error).mockRejectedValueOnce(new Error("database password=secret"));
    expect(await savePlan(input)).toEqual({ ok: false, message: expect.stringContaining("Periksa kelompok") });
    const unexpected = await savePlan(input);
    expect(unexpected).toEqual({ ok: false, message: expect.stringContaining("coba lagi") });
    expect(JSON.stringify(unexpected)).not.toContain("secret");
  });

  it("wraps createObjective success and conflict errors cleanly", async () => {
    actions.createTeacherLearningObjective.mockResolvedValue({
      id: "obj-new",
      element: "JATI_DIRI",
      code: "JD-2",
      title: "Merapikan mainan",
      description: "Anak mengembalikan mainan ke rak.",
    });
    const ok = await createObjective({
      element: "JATI_DIRI",
      code: "JD-2",
      title: "Merapikan mainan",
      description: "Anak mengembalikan mainan ke rak.",
    });
    expect(ok).toEqual({
      ok: true,
      value: expect.objectContaining({ id: "obj-new", code: "JD-2" }),
    });

    actions.createTeacherLearningObjective.mockRejectedValue(
      new RphPlanConflictError('Kode tujuan "JD-2" sudah terdaftar.'),
    );
    expect(
      await createObjective({
        element: "JATI_DIRI",
        code: "JD-2",
        title: "Merapikan mainan",
        description: "",
      }),
    ).toEqual({ ok: false, message: 'Kode tujuan "JD-2" sudah terdaftar.' });
  });

  it("wraps reassignPlanGroup success and authorization/not-found errors cleanly", async () => {
    actions.reassignRphLearningGroup.mockResolvedValue({
      id: "plan-1",
      learningGroupId: "group-2",
    });
    expect(
      await reassignPlanGroup({ planId: "plan-1", learningGroupId: "group-2" }),
    ).toEqual({
      ok: true,
      value: { id: "plan-1", learningGroupId: "group-2" },
    });

    actions.reassignRphLearningGroup.mockRejectedValue(
      new RphAuthorizationError(
        "RPH_SETTINGS_REQUIRED",
        "Hanya kepala sekolah yang dapat mengelola pengaturan RPH.",
      ),
    );
    expect(
      await reassignPlanGroup({ planId: "plan-1", learningGroupId: "group-2" }),
    ).toEqual({
      ok: false,
      message: "Hanya kepala sekolah yang dapat mengelola pengaturan RPH.",
    });

    actions.reassignRphLearningGroup.mockRejectedValue(new RphRecordNotFoundError());
    expect(
      await reassignPlanGroup({ planId: "plan-1", learningGroupId: "missing" }),
    ).toEqual({
      ok: false,
      message: "Data RPH tidak tersedia di sekolah aktif.",
    });
  });
});
