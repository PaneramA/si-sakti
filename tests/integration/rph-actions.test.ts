import { access, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock, revalidatePathMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));

import {
  createTeacherLearningObjective,
  duplicateRphPlan,
  permanentlyDeleteTrashedRphPlan,
  reassignRphLearningGroup,
  restoreTrashedRphPlan,
  saveRphPlan,
  trashRphPlan,
  updateRphStatus,
} from "../../app/(protected)/rph/plan-actions";
import { jakartaDateOnly } from "../../lib/rph/action-shared";
import {
  archiveRphTemplate,
  saveLearningGroup,
  saveLearningObjective,
  saveRphTemplate,
} from "../../app/(protected)/rph/settings-actions";
import { db } from "../../lib/core/db";
import { persistSchoolFile, resolveSafeStoragePath } from "../../lib/core/storage";
import { getRphAccess, getRphEditorData, getRphSettingsData, listRphPlans } from "../../lib/rph/rph";

describe("RPH actions", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let activeSchoolId: string;
  let foreignSchoolId: string;
  let principal: { id: string; email: string; membershipId: string };
  let manager: { id: string; email: string; membershipId: string };
  let otherManager: { id: string; email: string; membershipId: string };
  let foreignManager: { id: string; email: string; membershipId: string };
  let viewer: { id: string; email: string; membershipId: string };
  let noAccess: { id: string; email: string; membershipId: string };
  let groupId: string;
  let objectiveId: string;
  let replacementObjectiveId: string;
  let inactiveObjectiveId: string;
  let templateId: string;
  let foreignGroupId: string;
  let foreignObjectiveId: string;
  let foreignTemplateId: string;
  let foreignPlanId: string;

  async function createActor(
    label: string,
    role: "PRINCIPAL" | "TEACHER",
    level: "NONE" | "VIEW" | "MANAGE",
    schoolId = activeSchoolId,
  ) {
    const suffix = crypto.randomUUID();
    const user = await db.user.create({
      data: {
        name: label,
        email: `${label.toLowerCase().replaceAll(" ", "-")}-${suffix}@example.test`,
        activeSchoolId: schoolId,
      },
    });
    userIds.push(user.id);
    const membership = await db.schoolMembership.create({
      data: {
        userId: user.id,
        schoolId,
        role,
        permissions: { create: { module: "RPH", level } },
      },
      select: { id: true },
    });
    return { id: user.id, email: user.email, membershipId: membership.id };
  }

  function actAs(actor: { id: string; email: string }) {
    requireSessionMock.mockResolvedValue({
      user: { id: actor.id, email: actor.email },
    });
  }

  function planInput(overrides: Record<string, unknown> = {}) {
    return {
      learningGroupId: groupId,
      templateId,
      date: "2026-09-16",
      session: "Pagi",
      planLabel: "RPH" as const,
      theme: "Kebun sekolah",
      subtheme: "Tanaman tomat",
      durationMinutes: 90,
      opening: "Salam dan doa",
      mainActivities: "Mengamati dan menyiram tanaman",
      closing: "Menceritakan kembali kegiatan",
      materials: "Air dan tanaman",
      assessmentFocus: "Rasa ingin tahu dan kerja sama",
      assessmentTechniques: "Observasi",
      status: "DRAFT" as const,
      reflectionSuccess: "Anak berpartisipasi aktif",
      reflectionResponse: "Anak antusias",
      reflectionFollowUp: "Mengulang kegiatan minggu depan",
      objectiveIds: [objectiveId],
      ...overrides,
    };
  }

  async function createPlan(
    creatorMembershipId = manager.membershipId,
    overrides: Record<string, unknown> = {},
  ) {
    return db.rphPlan.create({
      data: {
        schoolId: activeSchoolId,
        learningGroupId: groupId,
        creatorMembershipId,
        templateId,
        date: new Date("2026-09-15T00:00:00.000Z"),
        session: `Sesi-${crypto.randomUUID()}`,
        planLabel: "RPH",
        theme: "Kebun sekolah",
        subtheme: "Tanaman tomat",
        durationMinutes: 90,
        opening: "Salam dan doa",
        mainActivities: "Mengamati tanaman",
        closing: "Bercerita",
        materials: "Tanaman",
        assessmentFocus: "Rasa ingin tahu",
        assessmentTechniques: "Observasi",
        status: "DRAFT",
        ...overrides,
      },
    });
  }

  beforeEach(async () => {
    revalidatePathMock.mockReset();
    const suffix = crypto.randomUUID();
    const [activeSchool, foreignSchool] = await Promise.all([
      db.school.create({
        data: { name: "TK RPH Aktif", slug: `rph-active-${suffix}` },
      }),
      db.school.create({
        data: { name: "TK RPH Lain", slug: `rph-foreign-${suffix}` },
      }),
    ]);
    activeSchoolId = activeSchool.id;
    foreignSchoolId = foreignSchool.id;
    schoolIds.push(activeSchoolId, foreignSchoolId);

    principal = await createActor("Kepala RPH", "PRINCIPAL", "MANAGE");
    manager = await createActor("Guru Pengelola", "TEACHER", "MANAGE");
    otherManager = await createActor("Guru Lain", "TEACHER", "MANAGE");
    viewer = await createActor("Guru Pembaca", "TEACHER", "VIEW");
    noAccess = await createActor("Guru Tanpa Akses", "TEACHER", "NONE");

    foreignManager = await createActor(
      "Guru Sekolah Lain",
      "TEACHER",
      "MANAGE",
      foreignSchoolId,
    );

    const [
      group,
      objective,
      replacementObjective,
      inactiveObjective,
      template,
      foreignGroup,
      foreignObjective,
      foreignTemplate,
    ] =
      await Promise.all([
        db.learningGroup.create({
          data: { schoolId: activeSchoolId, name: "Kelompok B", ageBand: "5-6 tahun" },
        }),
        db.learningObjective.create({
          data: {
            schoolId: activeSchoolId,
            element: "JATI_DIRI",
            code: "JD-01",
            title: "Mengenali lingkungan",
            description: "Anak mengenali lingkungan sekitar.",
          },
        }),
        db.learningObjective.create({
          data: {
            schoolId: activeSchoolId,
            element: "NILAI_AGAMA_DAN_BUDI_PEKERTI",
            code: "NABP-01",
            title: "Merawat ciptaan Tuhan",
            description: "Anak merawat tanaman di lingkungan sekolah.",
          },
        }),
        db.learningObjective.create({
          data: {
            schoolId: activeSchoolId,
            element: "JATI_DIRI",
            code: "JD-INACTIVE",
            title: "Tujuan tidak aktif",
            description: "Tujuan lama yang sudah dinonaktifkan.",
            active: false,
          },
        }),
        db.rphTemplate.create({
          data: {
            schoolId: activeSchoolId,
            name: "Template Kebun",
            planLabel: "RPH",
            theme: "Kebun",
            subtheme: "Tanaman",
            opening: "Salam",
            mainActivities: "Mengamati tanaman",
            closing: "Bercerita",
            materials: "Tanaman",
            assessmentFocus: "Rasa ingin tahu",
            assessmentTechniques: "Observasi",
          },
        }),
        db.learningGroup.create({
          data: { schoolId: foreignSchoolId, name: "Kelompok Asing", ageBand: "5-6 tahun" },
        }),
        db.learningObjective.create({
          data: {
            schoolId: foreignSchoolId,
            element: "JATI_DIRI",
            code: "ASING-01",
            title: "Tujuan asing",
            description: "Tidak boleh dipakai sekolah aktif.",
          },
        }),
        db.rphTemplate.create({
          data: {
            schoolId: foreignSchoolId,
            name: "Template Asing",
            planLabel: "RPH",
            theme: "Asing",
            subtheme: "Asing",
            opening: "Asing",
            mainActivities: "Asing",
            closing: "Asing",
            materials: "Asing",
            assessmentFocus: "Asing",
            assessmentTechniques: "Observasi",
          },
        }),
      ]);
    groupId = group.id;
    objectiveId = objective.id;
    replacementObjectiveId = replacementObjective.id;
    inactiveObjectiveId = inactiveObjective.id;
    templateId = template.id;
    foreignGroupId = foreignGroup.id;
    foreignObjectiveId = foreignObjective.id;
    foreignTemplateId = foreignTemplate.id;

    const foreignPlan = await db.rphPlan.create({
      data: {
        schoolId: foreignSchoolId,
        learningGroupId: foreignGroupId,
        creatorMembershipId: foreignManager.membershipId,
        templateId: foreignTemplateId,
        date: new Date("2026-09-15T00:00:00.000Z"),
        session: `Asing-${crypto.randomUUID()}`,
        planLabel: "RPH",
        theme: "Sekolah lain",
        subtheme: "Tidak terlihat",
        durationMinutes: 60,
        opening: "Pembuka",
        mainActivities: "Kegiatan inti",
        closing: "Penutup",
        materials: "Bahan",
        assessmentFocus: "Fokus",
        assessmentTechniques: "Observasi",
      },
    });
    foreignPlanId = foreignPlan.id;

    actAs(manager);
  });

  afterEach(async () => {
    requireSessionMock.mockReset();
    revalidatePathMock.mockReset();
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: userIds } },
          { schoolId: { in: schoolIds } },
        ],
      },
    });
    await db.rphPlanObjective.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.rphPlan.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.rphTemplate.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.learningObjective.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.learningGroup.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.modulePermission.deleteMany({
      where: { membership: { schoolId: { in: schoolIds } } },
    });
    await db.schoolMembership.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    schoolIds.length = 0;
    userIds.length = 0;
  });

  it("creates an actor-owned draft and records a non-secret audit", async () => {
    const result = await saveRphPlan(
      planInput({
        theme: "   ",
        mainActivities: "",
        assessmentFocus: "",
        objectiveIds: [],
        reflectionSuccess: "",
      }),
    );

    expect(result.status).toBe("DRAFT");
    const saved = await db.rphPlan.findUniqueOrThrow({
      where: { id: result.id },
      include: { objectives: true },
    });
    expect(saved).toMatchObject({
      schoolId: activeSchoolId,
      creatorMembershipId: manager.membershipId,
      theme: "",
      status: "DRAFT",
    });
    expect(saved.objectives).toHaveLength(0);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { entityId: result.id, action: "RPH_PLAN_CREATED" },
    });
    expect(JSON.stringify(audit.metadata)).not.toContain("refleksi");
    expect(JSON.stringify(audit.metadata)).not.toContain("Anak");
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph");
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph/settings");
    expect(revalidatePathMock).toHaveBeenCalledWith("/dashboard");
    expect(revalidatePathMock).toHaveBeenCalledWith(`/rph/${result.id}`);
  });

  it.each([
    { missing: "tujuan aktif", overrides: { objectiveIds: [] } },
    { missing: "kegiatan inti", overrides: { mainActivities: " " } },
    { missing: "fokus asesmen", overrides: { assessmentFocus: " " } },
  ])("rejects a ready plan missing only $missing", async ({ overrides }) => {
    await expect(
      saveRphPlan(
        planInput({
          status: "READY",
          ...overrides,
        }),
      ),
    ).rejects.toMatchObject({ name: "RphPlanValidationError" });

    expect(await db.rphPlan.count({ where: { schoolId: activeSchoolId } })).toBe(0);
    expect(await db.auditLog.count({ where: { actorUserId: manager.id } })).toBe(0);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("lets a principal save school settings and audits every setting type", async () => {
    actAs(principal);

    const group = await saveLearningGroup({ name: " Kelompok A ", ageBand: "4-5 tahun" });
    const objective = await saveLearningObjective({
      element: "NILAI_AGAMA_DAN_BUDI_PEKERTI",
      code: "NABP-02",
      title: "Berdoa",
      description: "Anak membiasakan berdoa.",
      active: true,
    });
    const template = await saveRphTemplate({
      name: " Template Pagi ",
      planLabel: "RPPH",
      theme: "Lingkunganku",
      subtheme: "Sekolah",
      opening: "Salam",
      mainActivities: "Bermain bersama",
      closing: "Refleksi",
      materials: "Balok",
      assessmentFocus: "Kolaborasi",
      assessmentTechniques: "Observasi, hasil karya",
    });

    await expect(
      db.learningGroup.findUnique({ where: { id: group.id } }),
    ).resolves.toMatchObject({ schoolId: activeSchoolId, name: "Kelompok A" });
    await expect(
      db.learningObjective.findUnique({ where: { id: objective.id } }),
    ).resolves.toMatchObject({ schoolId: activeSchoolId, code: "NABP-02" });
    await expect(
      db.rphTemplate.findUnique({ where: { id: template.id } }),
    ).resolves.toMatchObject({ schoolId: activeSchoolId, name: "Template Pagi" });
    const actions = await db.auditLog.findMany({
      where: { actorUserId: principal.id },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    });
    expect(actions.map(({ action }) => action)).toEqual([
      "RPH_GROUP_SAVED",
      "RPH_OBJECTIVE_SAVED",
      "RPH_TEMPLATE_SAVED",
    ]);
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph");
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph/settings");
    expect(revalidatePathMock).toHaveBeenCalledWith("/dashboard");
  });

  it("denies every teacher-plan mutation to a principal", async () => {
    const plan = await createPlan();
    actAs(principal);

    await expect(saveRphPlan(planInput({ id: plan.id }))).rejects.toMatchObject({
      name: "RphAuthorizationError",
    });
    await expect(duplicateRphPlan({ planId: plan.id, date: "2026-09-17" })).rejects.toMatchObject({
      name: "RphAuthorizationError",
    });
    await expect(updateRphStatus({ planId: plan.id, status: "READY" })).rejects.toMatchObject({
      name: "RphAuthorizationError",
    });
    await expect(trashRphPlan({ planId: plan.id })).rejects.toMatchObject({
      name: "RphAuthorizationError",
    });
    await expect(db.rphPlan.findUnique({ where: { id: plan.id } })).resolves.toMatchObject({
      status: "DRAFT",
      theme: "Kebun sekolah",
    });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("updates settings in place, including active state and canonical techniques", async () => {
    actAs(principal);
    const template = await db.rphTemplate.findUniqueOrThrow({ where: { id: templateId } });
    await saveLearningGroup({ id: groupId, name: "Kelompok diperbarui", ageBand: "4–5 tahun" });
    await saveLearningObjective({ id: objectiveId, element: "JATI_DIRI", code: "JD-EDIT", title: "Tujuan diperbarui", description: "Baru", active: false });
    await saveRphTemplate({ ...template, name: "Template diperbarui", assessmentTechniques: "observasi dan catatan anekdot." });
    expect(await db.learningGroup.count({ where: { schoolId: activeSchoolId } })).toBe(1);
    expect(await db.learningObjective.count({ where: { schoolId: activeSchoolId } })).toBe(3);
    expect(await db.rphTemplate.count({ where: { schoolId: activeSchoolId } })).toBe(1);
    expect(await db.learningGroup.findUnique({ where: { id: groupId } })).toMatchObject({ name: "Kelompok diperbarui" });
    expect(await db.learningObjective.findUnique({ where: { id: objectiveId } })).toMatchObject({ title: "Tujuan diperbarui", active: false });
    expect(await db.rphTemplate.findUnique({ where: { id: templateId } })).toMatchObject({ name: "Template diperbarui", assessmentTechniques: "Observasi, Catatan anekdot" });
  });

  it("rejects unknown techniques and persists normalized selections and removal", async () => {
    await expect(saveRphPlan(planInput({ assessmentTechniques: "Teknik tidak dikenal" }))).rejects.toMatchObject({ name: "ZodError" });
    const saved = await saveRphPlan(planInput({ assessmentTechniques: "HASIL KARYA, observasi, Observasi" }));
    expect(await db.rphPlan.findUnique({ where: { id: saved.id } })).toMatchObject({ assessmentTechniques: "Observasi, Hasil karya" });
    await saveRphPlan(planInput({ id: saved.id, assessmentTechniques: "" }));
    expect(await db.rphPlan.findUnique({ where: { id: saved.id } })).toMatchObject({ assessmentTechniques: "" });
    actAs(principal);
    const template = await db.rphTemplate.findUniqueOrThrow({ where: { id: templateId } });
    await expect(saveRphTemplate({ ...template, assessmentTechniques: "Tes pilihan ganda" })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("soft archives school templates with audit while retaining existing plans", async () => {
    const plan = await createPlan();
    actAs(principal);
    await archiveRphTemplate({ templateId });
    expect(await db.rphTemplate.findUnique({ where: { id: templateId } })).toMatchObject({ archivedAt: expect.any(Date) });
    expect((await getRphSettingsData()).templates).toHaveLength(0);
    expect(await db.auditLog.findFirst({ where: { entityId: templateId, action: "RPH_TEMPLATE_ARCHIVED" } })).toMatchObject({ schoolId: activeSchoolId, actorUserId: principal.id });
    actAs(manager);
    const editor = await getRphEditorData(plan.id);
    expect(editor.templates).toHaveLength(0);
    expect(editor.plan?.template?.id).toBe(templateId);
    await expect(saveRphPlan(planInput())).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(saveRphPlan(planInput({ id: plan.id }))).resolves.toMatchObject({ id: plan.id });
  });

  it("denies template archival to teachers and across schools", async () => {
    await expect(archiveRphTemplate({ templateId })).rejects.toMatchObject({ name: "RphAuthorizationError" });
    actAs(principal);
    await expect(archiveRphTemplate({ templateId: foreignTemplateId })).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    expect(await db.rphTemplate.findUnique({ where: { id: foreignTemplateId } })).toMatchObject({ archivedAt: null });
    expect(await db.auditLog.count({ where: { actorUserId: principal.id } })).toBe(0);
  });

  it("denies mutations to VIEW and NONE teachers with recognizable errors", async () => {
    actAs(viewer);
    await expect(saveRphPlan(planInput())).rejects.toMatchObject({
      name: "RphAuthorizationError",
      code: "RPH_MANAGE_REQUIRED",
    });

    actAs(noAccess);
    await expect(getRphAccess()).rejects.toMatchObject({
      name: "RphAuthorizationError",
      code: "RPH_ACCESS_DENIED",
    });
    await expect(saveRphPlan(planInput())).rejects.toMatchObject({
      name: "RphAuthorizationError",
      code: "RPH_ACCESS_DENIED",
    });
    expect(await db.rphPlan.count({ where: { schoolId: activeSchoolId } })).toBe(0);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("updates an owned plan, replaces objectives, and audits the update", async () => {
    const ownPlan = await createPlan();
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: ownPlan.id, objectiveId },
    });

    const result = await saveRphPlan(
      planInput({
        id: ownPlan.id,
        theme: "Tema yang diperbarui",
        objectiveIds: [replacementObjectiveId],
      }),
    );

    const updated = await db.rphPlan.findUniqueOrThrow({
      where: { id: ownPlan.id },
      include: { objectives: true },
    });
    expect(result).toEqual({ id: ownPlan.id, status: "DRAFT" });
    expect(updated).toMatchObject({
      creatorMembershipId: manager.membershipId,
      theme: "Tema yang diperbarui",
    });
    expect(updated.objectives.map(({ objectiveId: id }) => id)).toEqual([
      replacementObjectiveId,
    ]);
    await expect(
      db.auditLog.findFirst({
        where: { entityId: ownPlan.id, action: "RPH_PLAN_UPDATED" },
      }),
    ).resolves.toBeTruthy();
    expect(revalidatePathMock).toHaveBeenCalledWith(`/rph/${ownPlan.id}`);
  });

  it("denies a manager from updating another teacher's plan", async () => {
    const otherPlan = await createPlan(otherManager.membershipId);

    await expect(
      saveRphPlan(planInput({ id: otherPlan.id, theme: "Diambil alih" })),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(db.rphPlan.findUnique({ where: { id: otherPlan.id } })).resolves.toMatchObject({
      creatorMembershipId: otherManager.membershipId,
      theme: "Kebun sekolah",
    });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  const ownerOnlyPlanMutations = [
    {
      operation: "status change",
      invoke: (planId: string) => updateRphStatus({ planId, status: "READY" }),
    },
    {
      operation: "trash",
      invoke: (planId: string) => trashRphPlan({ planId }),
    },
  ] as const;

  const protectedPlanMutations = [
    {
      operation: "duplicate",
      invoke: (planId: string) =>
        duplicateRphPlan({ planId, date: "2026-09-25", session: "Siang" }),
    },
    ...ownerOnlyPlanMutations,
  ] as const;

  const permissionDeniedPlanMutations = (
    [
      { level: "VIEW", expectedCode: "RPH_MANAGE_REQUIRED" },
      { level: "NONE", expectedCode: "RPH_ACCESS_DENIED" },
    ] as const
  ).flatMap((permission) =>
    protectedPlanMutations.map((mutation) => ({ ...permission, ...mutation })),
  );

  it.each(ownerOnlyPlanMutations)(
    "denies $operation for another teacher's plan",
    async ({ invoke }) => {
      const otherPlan = await createPlan(otherManager.membershipId);

      await expect(invoke(otherPlan.id)).rejects.toMatchObject({
        name: "RphRecordNotFoundError",
      });
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it("allows a MANAGE teacher to duplicate another teacher's DONE plan into an actor-owned DRAFT while rejecting trashed plans and principals", async () => {
    const peerPlan = await createPlan(otherManager.membershipId, {
      status: "DONE",
      session: "Siang",
      theme: "Tema Rekan DONE",
      reflectionSuccess: "Catatan refleksi rekan",
      reflectionResponse: "Respons anak rekan",
      reflectionFollowUp: "Tindak lanjut rekan",
    });
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: peerPlan.id, objectiveId },
    });

    const result = await duplicateRphPlan({ planId: peerPlan.id });
    const duplicate = await db.rphPlan.findUniqueOrThrow({
      where: { id: result.id },
      include: { objectives: true },
    });

    expect(duplicate).toMatchObject({
      schoolId: activeSchoolId,
      creatorMembershipId: manager.membershipId,
      learningGroupId: groupId,
      session: "Siang",
      theme: "Tema Rekan DONE",
      status: "DRAFT",
      reflectionSuccess: null,
      reflectionResponse: null,
      reflectionFollowUp: null,
    });
    expect(duplicate.objectives.map((o) => o.objectiveId)).toEqual([objectiveId]);

    const audit = await db.auditLog.findFirstOrThrow({
      where: { entityId: duplicate.id, action: "RPH_PLAN_DUPLICATED" },
    });
    expect(audit.metadata).toMatchObject({
      sourcePlanId: peerPlan.id,
      sourceCreatorMembershipId: otherManager.membershipId,
    });

    // Original peer plan remains untouched
    await expect(
      db.rphPlan.findUniqueOrThrow({ where: { id: peerPlan.id } }),
    ).resolves.toMatchObject({
      creatorMembershipId: otherManager.membershipId,
      status: "DONE",
      reflectionSuccess: "Catatan refleksi rekan",
    });

    // Trashed peer plans cannot be duplicated
    const trashedPeer = await createPlan(otherManager.membershipId, {
      status: "READY",
      trashedAt: new Date(),
      previousStatus: "READY",
      session: "Sore",
    });
    await expect(duplicateRphPlan({ planId: trashedPeer.id })).rejects.toMatchObject({
      name: "RphPlanTrashedError",
      code: "RPH_PLAN_TRASHED",
    });

    // Principal cannot duplicate plans
    const anyPlan = await createPlan(otherManager.membershipId);
    revalidatePathMock.mockReset();
    actAs(principal);
    await expect(duplicateRphPlan({ planId: anyPlan.id })).rejects.toMatchObject({
      name: "RphAuthorizationError",
      code: "RPH_MANAGE_REQUIRED",
    });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it.each(protectedPlanMutations)(
    "denies $operation for a foreign-school plan",
    async ({ invoke }) => {
      await expect(invoke(foreignPlanId)).rejects.toMatchObject({
        name: "RphRecordNotFoundError",
      });
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it.each(permissionDeniedPlanMutations)(
    "denies $operation to a $level teacher",
    async ({ level, expectedCode, invoke }) => {
      const actor = level === "VIEW" ? viewer : noAccess;
      const plan = await createPlan(actor.membershipId);
      actAs(actor);

      await expect(invoke(plan.id)).rejects.toMatchObject({
        name: "RphAuthorizationError",
        code: expectedCode,
      });
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it("rejects foreign-school group, objective, template, and settings ids", async () => {
    await expect(
      saveRphPlan(planInput({ learningGroupId: foreignGroupId })),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(
      saveRphPlan(planInput({ objectiveIds: [foreignObjectiveId] })),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(
      saveRphPlan(planInput({ templateId: foreignTemplateId })),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });

    actAs(principal);
    await expect(
      saveLearningGroup({ id: foreignGroupId, name: "Direbut", ageBand: "5-6 tahun" }),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(
      saveLearningObjective({
        id: foreignObjectiveId,
        element: "JATI_DIRI",
        code: "DIREBUT",
        title: "Direbut",
        description: "Tidak boleh berubah.",
        active: false,
      }),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(
      saveRphTemplate({
        id: foreignTemplateId,
        name: "Direbut",
        planLabel: "RPH",
        theme: "Direbut",
        subtheme: "Direbut",
        opening: "Direbut",
        mainActivities: "Direbut",
        closing: "Direbut",
        materials: "Direbut",
        assessmentFocus: "Direbut",
        assessmentTechniques: "Observasi",
      }),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(db.learningGroup.findUnique({ where: { id: foreignGroupId } })).resolves.toMatchObject({
      schoolId: foreignSchoolId,
      name: "Kelompok Asing",
    });
    await expect(
      db.learningObjective.findUnique({ where: { id: foreignObjectiveId } }),
    ).resolves.toMatchObject({ schoolId: foreignSchoolId, code: "ASING-01", active: true });
    await expect(
      db.rphTemplate.findUnique({ where: { id: foreignTemplateId } }),
    ).resolves.toMatchObject({ schoolId: foreignSchoolId, name: "Template Asing" });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("accepts READY when at least one selected objective is active", async () => {
    const result = await saveRphPlan(
      planInput({
        date: "2026-09-19",
        status: "READY",
        objectiveIds: [objectiveId, inactiveObjectiveId],
      }),
    );

    await expect(db.rphPlan.findUnique({ where: { id: result.id } })).resolves.toMatchObject({
      status: "READY",
    });
  });

  it("rejects READY when every selected objective is inactive", async () => {
    await expect(
      saveRphPlan(
        planInput({
          date: "2026-09-20",
          status: "READY",
          objectiveIds: [inactiveObjectiveId],
        }),
      ),
    ).rejects.toMatchObject({ name: "RphPlanValidationError" });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("duplicates reusable content and objectives but resets status and reflections", async () => {
    const source = await createPlan(manager.membershipId, {
      status: "DONE",
      reflectionSuccess: "Rahasia refleksi satu",
      reflectionResponse: "Rahasia refleksi dua",
      reflectionFollowUp: "Rahasia refleksi tiga",
    });
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: source.id, objectiveId },
    });

    const result = await duplicateRphPlan({
      planId: source.id,
      date: "2026-09-18",
      session: "Siang",
    });

    const duplicate = await db.rphPlan.findUniqueOrThrow({
      where: { id: result.id },
      include: { objectives: true },
    });
    expect(duplicate).toMatchObject({
      schoolId: activeSchoolId,
      creatorMembershipId: manager.membershipId,
      status: "DRAFT",
      date: new Date("2026-09-18T00:00:00.000Z"),
      session: "Siang",
      theme: source.theme,
      reflectionSuccess: null,
      reflectionResponse: null,
      reflectionFollowUp: null,
    });
    expect(duplicate.objectives.map(({ objectiveId: id }) => id)).toEqual([objectiveId]);
    await expect(
      db.auditLog.findFirst({ where: { entityId: result.id, action: "RPH_PLAN_DUPLICATED" } }),
    ).resolves.toBeTruthy();
    expect(revalidatePathMock).toHaveBeenCalledWith(`/rph/${result.id}`);
  });

  it("defaults a duplicate to the Asia/Jakarta calendar date and preserves source session", async () => {
    expect(
      jakartaDateOnly(new Date("2026-12-21T18:30:00.000Z")).toISOString(),
    ).toBe("2026-12-22T00:00:00.000Z");

    const source = await createPlan(manager.membershipId, { session: "Sore" });
    const before = jakartaDateOnly(new Date()).toISOString().slice(0, 10);

    const result = await duplicateRphPlan({ planId: source.id });

    const after = jakartaDateOnly(new Date()).toISOString().slice(0, 10);
    const duplicate = await db.rphPlan.findUniqueOrThrow({ where: { id: result.id } });
    expect([before, after]).toContain(duplicate.date.toISOString().slice(0, 10));
    expect(duplicate.session).toBe("Sore");
  });

  it("allows duplicating onto an already-occupied group, date, and session without collision", async () => {
    const source = await createPlan();
    const occupied = await createPlan(otherManager.membershipId, {
      date: new Date("2026-09-21T00:00:00.000Z"),
      session: "Pagi",
    });

    const duplicated = await duplicateRphPlan({
      planId: source.id,
      date: "2026-09-21",
      session: "Pagi",
    });

    expect(duplicated.id).not.toBe(occupied.id);
    expect(duplicated.id).not.toBe(source.id);
    expect(revalidatePathMock).toHaveBeenCalledWith(`/rph/${duplicated.id}`);
  });

  it("lets a principal reassign any active-school RPH across groups while auditing changes and rejecting teachers or foreign IDs", async () => {
    const targetGroup = await db.learningGroup.create({
      data: { schoolId: activeSchoolId, name: "Inklusi", ageBand: "4-7 tahun" },
    });
    // Pre-occupy targetGroup on same date & session to prove no collision on reassignment
    await createPlan(otherManager.membershipId, {
      learningGroupId: targetGroup.id,
      date: new Date("2026-09-22T00:00:00.000Z"),
      session: "Pagi",
    });

    const teacherPlan = await createPlan(manager.membershipId, {
      date: new Date("2026-09-22T00:00:00.000Z"),
      session: "Pagi",
      status: "DONE",
      theme: "Salah Masuk Kelompok B",
    });

    // Teachers cannot reassign learning groups
    await expect(
      reassignRphLearningGroup({
        planId: teacherPlan.id,
        learningGroupId: targetGroup.id,
      }),
    ).rejects.toMatchObject({
      name: "RphAuthorizationError",
      code: "RPH_SETTINGS_REQUIRED",
    });

    actAs(principal);
    revalidatePathMock.mockReset();

    const reassigned = await reassignRphLearningGroup({
      planId: teacherPlan.id,
      learningGroupId: targetGroup.id,
    });
    expect(reassigned).toEqual({
      id: teacherPlan.id,
      learningGroupId: targetGroup.id,
    });

    const updated = await db.rphPlan.findUniqueOrThrow({
      where: { id: teacherPlan.id },
    });
    expect(updated).toMatchObject({
      learningGroupId: targetGroup.id,
      creatorMembershipId: manager.membershipId,
      status: "DONE",
      theme: "Salah Masuk Kelompok B",
    });

    const trashedPlan = await createPlan(manager.membershipId, {
      status: "READY",
      trashedAt: new Date(),
      previousStatus: "READY",
      session: "Sore",
    });
    await expect(
      reassignRphLearningGroup({
        planId: trashedPlan.id,
        learningGroupId: targetGroup.id,
      }),
    ).rejects.toMatchObject({
      name: "RphPlanTrashedError",
      code: "RPH_PLAN_TRASHED",
    });

    const audits = await db.auditLog.findMany({
      where: { entityId: teacherPlan.id, action: "RPH_PLAN_GROUP_REASSIGNED" },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].metadata).toEqual({
      fromLearningGroupId: groupId,
      toLearningGroupId: targetGroup.id,
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph");
    expect(revalidatePathMock).toHaveBeenCalledWith(`/rph/${teacherPlan.id}`);

    // No-op when reassigning to the exact same group
    revalidatePathMock.mockReset();
    await expect(
      reassignRphLearningGroup({
        planId: teacherPlan.id,
        learningGroupId: targetGroup.id,
      }),
    ).resolves.toEqual({ id: teacherPlan.id, learningGroupId: targetGroup.id });
    expect(
      await db.auditLog.count({
        where: { entityId: teacherPlan.id, action: "RPH_PLAN_GROUP_REASSIGNED" },
      }),
    ).toBe(1);

    // Rejects foreign-school group or foreign-school plan
    await expect(
      reassignRphLearningGroup({
        planId: teacherPlan.id,
        learningGroupId: foreignGroupId,
      }),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
    await expect(
      reassignRphLearningGroup({
        planId: foreignPlanId,
        learningGroupId: targetGroup.id,
      }),
    ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
  });

  it("validates status changes against persisted plan content", async () => {
    const incomplete = await createPlan(manager.membershipId, {
      mainActivities: "",
      assessmentFocus: "",
    });
    await expect(
      updateRphStatus({ planId: incomplete.id, status: "READY" }),
    ).rejects.toMatchObject({ name: "RphPlanValidationError" });

    const complete = await createPlan(manager.membershipId);
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: complete.id, objectiveId },
    });
    await updateRphStatus({ planId: complete.id, status: "READY" });
    await expect(db.rphPlan.findUnique({ where: { id: complete.id } })).resolves.toMatchObject({
      status: "READY",
    });
    await expect(
      db.auditLog.findFirst({ where: { entityId: complete.id, action: "RPH_PLAN_STATUS_CHANGED" } }),
    ).resolves.toBeTruthy();
    expect(revalidatePathMock).toHaveBeenCalledWith(`/rph/${complete.id}`);
  });

  it("rejects DRAFT to DONE without changing the plan, audit history, or revalidating", async () => {
    const plan = await createPlan();
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: plan.id, objectiveId },
    });
    const before = await db.rphPlan.findUniqueOrThrow({ where: { id: plan.id } });
    const auditCount = await db.auditLog.count({ where: { entityId: plan.id } });

    await expect(
      updateRphStatus({ planId: plan.id, status: "DONE" }),
    ).rejects.toMatchObject({
      name: "RphPlanStatusTransitionError",
      code: "RPH_INVALID_STATUS_TRANSITION",
    });

    await expect(db.rphPlan.findUniqueOrThrow({ where: { id: plan.id } })).resolves.toEqual(before);
    await expect(db.auditLog.count({ where: { entityId: plan.id } })).resolves.toBe(auditCount);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects creating a new plan directly as DONE without creating an audit or revalidating", async () => {
    const planCount = await db.rphPlan.count({ where: { schoolId: activeSchoolId } });
    const auditCount = await db.auditLog.count({ where: { schoolId: activeSchoolId } });

    await expect(
      saveRphPlan(planInput({ status: "DONE", session: "Langsung selesai" })),
    ).rejects.toMatchObject({
      name: "RphPlanStatusTransitionError",
      code: "RPH_INVALID_STATUS_TRANSITION",
    });

    await expect(db.rphPlan.count({ where: { schoolId: activeSchoolId } })).resolves.toBe(planCount);
    await expect(db.auditLog.count({ where: { schoolId: activeSchoolId } })).resolves.toBe(auditCount);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects DONE to DRAFT saves without changing content, objectives, audit, or revalidating", async () => {
    const plan = await createPlan(manager.membershipId, { status: "DONE" });
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: plan.id, objectiveId },
    });
    const before = await db.rphPlan.findUniqueOrThrow({
      where: { id: plan.id },
      include: { objectives: { orderBy: { objectiveId: "asc" } } },
    });
    const auditCount = await db.auditLog.count({ where: { entityId: plan.id } });

    await expect(
      saveRphPlan(
        planInput({
          id: plan.id,
          status: "DRAFT",
          theme: "Tidak boleh membuka ulang",
          objectiveIds: [replacementObjectiveId],
        }),
      ),
    ).rejects.toMatchObject({
      name: "RphPlanStatusTransitionError",
      code: "RPH_INVALID_STATUS_TRANSITION",
    });

    await expect(
      db.rphPlan.findUniqueOrThrow({
        where: { id: plan.id },
        include: { objectives: { orderBy: { objectiveId: "asc" } } },
      }),
    ).resolves.toEqual(before);
    await expect(db.auditLog.count({ where: { entityId: plan.id } })).resolves.toBe(auditCount);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("allows READY and DONE plans to save content without changing status", async () => {
    for (const status of ["READY", "DONE"] as const) {
      const plan = await createPlan(manager.membershipId, { status });
      await db.rphPlanObjective.create({
        data: { schoolId: activeSchoolId, planId: plan.id, objectiveId },
      });

      await expect(
        saveRphPlan(
          planInput({
            id: plan.id,
            status,
            session: status,
            date: plan.date.toISOString().slice(0, 10),
            reflectionSuccess: `Refleksi ${status}`,
          }),
        ),
      ).resolves.toMatchObject({ id: plan.id, status });
      await expect(db.rphPlan.findUniqueOrThrow({ where: { id: plan.id } })).resolves.toMatchObject({
        status,
        reflectionSuccess: `Refleksi ${status}`,
      });
    }
  });

  it("allows DONE without reflection when persisted completion content is valid", async () => {
    const complete = await createPlan();
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: complete.id, objectiveId },
    });

    await updateRphStatus({ planId: complete.id, status: "READY" });
    await updateRphStatus({ planId: complete.id, status: "DONE" });

    await expect(db.rphPlan.findUnique({ where: { id: complete.id } })).resolves.toMatchObject({
      status: "DONE",
      reflectionSuccess: null,
      reflectionResponse: null,
      reflectionFollowUp: null,
    });
  });

  it("moves an owned plan to Trash immediately, restores it cleanly, and enforces role permissions for Trash operations", async () => {
    const plan = await createPlan(manager.membershipId, { status: "READY" });

    await trashRphPlan({ planId: plan.id });

    await expect(db.rphPlan.findUnique({ where: { id: plan.id } })).resolves.toMatchObject({
      status: "READY",
      previousStatus: "READY",
    });
    expect((await db.rphPlan.findUniqueOrThrow({ where: { id: plan.id } })).trashedAt).not.toBeNull();
    expect(await listRphPlans()).not.toContainEqual(expect.objectContaining({ id: plan.id }));
    await expect(
      db.auditLog.findFirst({ where: { entityId: plan.id, action: "RPH_PLAN_TRASHED" } }),
    ).resolves.toBeTruthy();
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph/trash");
    expect(revalidatePathMock).toHaveBeenCalledWith(`/rph/${plan.id}`);

    // Peer teacher cannot restore or permanently delete another teacher's trashed plan
    actAs(otherManager);
    await expect(restoreTrashedRphPlan({ planId: plan.id })).rejects.toMatchObject({
      name: "RphRecordNotFoundError",
    });
    await expect(permanentlyDeleteTrashedRphPlan({ planId: plan.id })).rejects.toMatchObject({
      name: "RphRecordNotFoundError",
    });

    // Principal CAN restore any active-school trashed plan back to previousStatus
    actAs(principal);
    await restoreTrashedRphPlan({ planId: plan.id });
    expect(await db.rphPlan.findUniqueOrThrow({ where: { id: plan.id } })).toMatchObject({
      status: "READY",
      trashedAt: null,
      previousStatus: null,
    });
    expect(await listRphPlans()).toContainEqual(expect.objectContaining({ id: plan.id }));
    await expect(
      db.auditLog.findFirst({ where: { entityId: plan.id, action: "RPH_PLAN_RESTORED" } }),
    ).resolves.toBeTruthy();
  });

  it("rejects re-trashing and mutations on trashed plans without changing data, objectives, or audit", async () => {
    const plan = await createPlan(manager.membershipId, {
      status: "READY",
      trashedAt: new Date(),
      previousStatus: "READY",
    });
    await db.rphPlanObjective.create({
      data: { schoolId: activeSchoolId, planId: plan.id, objectiveId },
    });
    const before = await db.rphPlan.findUniqueOrThrow({
      where: { id: plan.id },
      include: { objectives: { orderBy: { objectiveId: "asc" } } },
    });
    const auditCount = await db.auditLog.count({ where: { entityId: plan.id } });
    revalidatePathMock.mockReset();

    await expect(trashRphPlan({ planId: plan.id })).rejects.toMatchObject({
      name: "RphPlanTrashedError",
      code: "RPH_PLAN_TRASHED",
    });
    await expect(
      saveRphPlan(
        planInput({
          id: plan.id,
          theme: "Percobaan menghidupkan kembali",
          status: "DRAFT",
          objectiveIds: [replacementObjectiveId],
        }),
      ),
    ).rejects.toMatchObject({
      name: "RphPlanTrashedError",
      code: "RPH_PLAN_TRASHED",
    });
    await expect(
      updateRphStatus({ planId: plan.id, status: "DONE" }),
    ).rejects.toMatchObject({
      name: "RphPlanTrashedError",
      code: "RPH_PLAN_TRASHED",
    });

    await expect(
      db.rphPlan.findUniqueOrThrow({
        where: { id: plan.id },
        include: { objectives: { orderBy: { objectiveId: "asc" } } },
      }),
    ).resolves.toEqual(before);
    await expect(db.auditLog.count({ where: { entityId: plan.id } })).resolves.toBe(auditCount);
    expect(revalidatePathMock).not.toHaveBeenCalled();
    await expect(getRphEditorData(plan.id)).rejects.toMatchObject({
      name: "RphRecordNotFoundError",
    });
  });

  it("validates inline image scope, reconciles inlineActivity links, copies them on duplicate, and unlinks disk bytes when permanently deleted", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "rph-actions-images-"));
    const prevStorageRoot = process.env.FILE_STORAGE_ROOT;
    process.env.FILE_STORAGE_ROOT = tempDir;

    try {
      actAs(manager);
      const validImage = await persistSchoolFile({
        schoolId: activeSchoolId,
        uploaderMembershipId: manager.membershipId,
        scope: "RPH_ATTACHMENT",
        originalName: "row-foto.webp",
        mimeType: "image/webp",
        buffer: Buffer.from("RIFFxxxxWEBPVP8 action"),
      });
      const wrongScopeLogo = await persistSchoolFile({
        schoolId: activeSchoolId,
        uploaderMembershipId: principal.membershipId,
        scope: "SCHOOL_LOGO",
        originalName: "logo.webp",
        mimeType: "image/webp",
        buffer: Buffer.from("RIFFxxxxWEBPVP8 logo"),
      });
      const wrongScopeReceipt = await persistSchoolFile({
        schoolId: activeSchoolId,
        uploaderMembershipId: principal.membershipId,
        scope: "FINANCE_RECEIPT_PROOF",
        originalName: "nota.webp",
        mimeType: "image/webp",
        buffer: Buffer.from("RIFFxxxxWEBPVP8 nota"),
      });
      const trashedPeerImage = await persistSchoolFile({
        schoolId: activeSchoolId,
        uploaderMembershipId: otherManager.membershipId,
        scope: "RPH_ATTACHMENT",
        originalName: "trashed-peer.webp",
        mimeType: "image/webp",
        buffer: Buffer.from("RIFFxxxxWEBPVP8 trashed-peer"),
      });
      const trashedPeerPlan = await db.rphPlan.create({
        data: {
          schoolId: activeSchoolId,
          learningGroupId: groupId,
          creatorMembershipId: otherManager.membershipId,
          date: new Date("2026-10-14T00:00:00.000Z"),
          session: "Sore",
          planLabel: "RPH",
          theme: "Arsip Sampah",
          subtheme: "",
          durationMinutes: 90,
          opening: "",
          mainActivities: "Foto sampah",
          mainActivityItems: [{ time: "", activity: "Foto sampah", imageFileId: trashedPeerImage.id }],
          closing: "",
          materials: "",
          assessmentFocus: "",
          assessmentTechniques: "",
          status: "DRAFT",
          previousStatus: "DRAFT",
          trashedAt: new Date("2026-10-15T00:00:00.000Z"),
        },
      });
      await db.rphAttachment.create({
        data: {
          schoolId: activeSchoolId,
          planId: trashedPeerPlan.id,
          fileId: trashedPeerImage.id,
          inlineActivity: true,
        },
      });
      const foreignImage = await persistSchoolFile({
        schoolId: foreignSchoolId,
        uploaderMembershipId: foreignManager.membershipId,
        scope: "RPH_ATTACHMENT",
        originalName: "foreign.webp",
        mimeType: "image/webp",
        buffer: Buffer.from("RIFFxxxxWEBPVP8 foreign"),
      });

      const validAsset = await db.fileAsset.findUniqueOrThrow({
        where: { id: validImage.id },
        select: { storageKey: true },
      });

      // Cross-scope, trashed-only peer, & foreign file injection must be rejected
      await expect(
        saveRphPlan(
          planInput({
            status: "DRAFT",
            mainActivityItems: [{ time: "", activity: "Foto salah", imageFileId: wrongScopeLogo.id }],
          }),
        ),
      ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
      await expect(
        saveRphPlan(
          planInput({
            status: "DRAFT",
            mainActivityItems: [{ time: "", activity: "Foto kwitansi", imageFileId: wrongScopeReceipt.id }],
          }),
        ),
      ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
      await expect(
        saveRphPlan(
          planInput({
            status: "DRAFT",
            mainActivityItems: [{ time: "", activity: "Foto sampah", imageFileId: trashedPeerImage.id }],
          }),
        ),
      ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
      await expect(
        saveRphPlan(
          planInput({
            status: "DRAFT",
            mainActivityItems: [{ time: "", activity: "Foto asing", imageFileId: foreignImage.id }],
          }),
        ),
      ).rejects.toMatchObject({ name: "RphRecordNotFoundError" });

      // Photo-only row allowed for DRAFT, but rejected for READY unless text exists
      const draftOnlyPhoto = await saveRphPlan(
        planInput({
          status: "DRAFT",
          mainActivities: "",
          mainActivityItems: [{ time: "", activity: "", imageFileId: validImage.id }],
        }),
      );
      await expect(
        saveRphPlan(
          planInput({
            id: draftOnlyPhoto.id,
            status: "READY",
            mainActivities: "",
            mainActivityItems: [{ time: "", activity: "", imageFileId: validImage.id }],
          }),
        ),
      ).rejects.toMatchObject({ name: "RphPlanValidationError" });

      // Valid READY with text + row photo links inlineActivity=true
      const savedReady = await saveRphPlan(
        planInput({
          id: draftOnlyPhoto.id,
          status: "READY",
          mainActivities: "",
          mainActivityItems: [{ time: "08:00", activity: "Menanam bibit", imageFileId: validImage.id }],
        }),
      );
      const inlineAtt = await db.rphAttachment.findFirstOrThrow({
        where: { planId: savedReady.id, fileId: validImage.id },
      });
      expect(inlineAtt.inlineActivity).toBe(true);

      // Duplicate preserves row image attachment; permanently deleting copy preserves disk file for original
      const dup = await duplicateRphPlan({ planId: savedReady.id, date: "2026-10-12", session: "Siang" });
      const dupAtt = await db.rphAttachment.findFirstOrThrow({
        where: { planId: dup.id, fileId: validImage.id },
      });
      expect(dupAtt.inlineActivity).toBe(true);

      await trashRphPlan({ planId: dup.id });
      await permanentlyDeleteTrashedRphPlan({ planId: dup.id });
      await expect(access(resolveSafeStoragePath(validAsset.storageKey))).resolves.toBeUndefined();

      // Trash and permanently delete original -> now refcount is zero so disk file is unlinked!
      await trashRphPlan({ planId: savedReady.id });
      actAs(principal);
      await permanentlyDeleteTrashedRphPlan({ planId: savedReady.id });
      expect(await db.fileAsset.findUnique({ where: { id: validImage.id } })).toBeNull();
      await expect(access(resolveSafeStoragePath(validAsset.storageKey))).rejects.toThrow();
    } finally {
      await db.rphAttachment.deleteMany({ where: { schoolId: { in: [activeSchoolId, foreignSchoolId] } } });
      await db.fileAsset.deleteMany({ where: { schoolId: { in: [activeSchoolId, foreignSchoolId] } } });
      if (prevStorageRoot === undefined) {
        delete process.env.FILE_STORAGE_ROOT;
      } else {
        process.env.FILE_STORAGE_ROOT = prevStorageRoot;
      }
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("allows MANAGE teachers to add active bank objectives, rejects duplicates and non-teacher roles", async () => {
    actAs(manager);
    const created = await createTeacherLearningObjective({
      element: "JATI_DIRI",
      code: "JD-99",
      title: "Mandiri merapikan alat bermain",
      description: "Anak mengembalikan alat ke tempat semula.",
    });
    expect(created).toMatchObject({ code: "JD-99", title: "Mandiri merapikan alat bermain" });

    const editorData = await getRphEditorData();
    expect(editorData.objectives.some((item) => item.id === created.id)).toBe(true);

    const audit = await db.auditLog.findFirst({
      where: { schoolId: activeSchoolId, entityId: created.id, action: "RPH_OBJECTIVE_CREATED_BY_TEACHER" },
    });
    expect(audit).not.toBeNull();

    await expect(
      createTeacherLearningObjective({
        element: "JATI_DIRI",
        code: "jd-99",
        title: "Judul berbeda",
        description: "",
      }),
    ).rejects.toMatchObject({ name: "RphPlanConflictError" });

    for (const actor of [viewer, noAccess, principal]) {
      actAs(actor);
      await expect(
        createTeacherLearningObjective({
          element: "JATI_DIRI",
          code: "JD-100",
          title: "Ditolak",
          description: "",
        }),
      ).rejects.toMatchObject({ name: "RphAuthorizationError" });
    }
  });

  it("persists structured timed activity items on plans, duplicates, and templates while keeping text synced", async () => {
    actAs(principal);
    const tpl = await saveRphTemplate({
      name: "Template Jadwal",
      planLabel: "RPH",
      theme: "Alam",
      subtheme: "Taman",
      opening: "",
      mainActivities: "",
      closing: "",
      openingItems: [
        { time: "07:30", activity: "Penyambutan anak" },
        { time: "", activity: "" },
      ],
      mainActivityItems: [{ time: "08:00", activity: "Eksplorasi taman" }],
      closingItems: [{ time: "09:15", activity: "Refleksi pulang" }],
      materials: "Alat tulis",
      assessmentFocus: "Kolaborasi",
      assessmentTechniques: "Observasi",
    });

    const savedTemplate = await db.rphTemplate.findUniqueOrThrow({ where: { id: tpl.id } });
    expect(savedTemplate.openingItems).toEqual([{ time: "07:30", activity: "Penyambutan anak" }]);
    expect(savedTemplate.opening).toBe("07:30 — Penyambutan anak");
    expect(savedTemplate.mainActivityItems).toEqual([{ time: "08:00", activity: "Eksplorasi taman" }]);
    expect(savedTemplate.closingItems).toEqual([{ time: "09:15", activity: "Refleksi pulang" }]);

    actAs(manager);
    await expect(
      saveRphPlan(
        planInput({
          openingItems: [{ time: "07:30", activity: "   " }],
        }),
      ),
    ).rejects.toThrow();

    const created = await saveRphPlan(
      planInput({
        templateId: tpl.id,
        status: "READY",
        opening: "",
        mainActivities: "",
        closing: "",
        openingItems: [{ time: "07:30", activity: "Salam & doa pagi" }],
        mainActivityItems: [{ time: "08:15", activity: "Menanam bibit" }],
        closingItems: [{ time: "09:30", activity: "Berbagi cerita" }],
      }),
    );

    const savedPlan = await db.rphPlan.findUniqueOrThrow({ where: { id: created.id } });
    expect(savedPlan.openingItems).toEqual([{ time: "07:30", activity: "Salam & doa pagi" }]);
    expect(savedPlan.opening).toBe("07:30 — Salam & doa pagi");
    expect(savedPlan.mainActivityItems).toEqual([{ time: "08:15", activity: "Menanam bibit" }]);
    expect(savedPlan.mainActivities).toBe("08:15 — Menanam bibit");
    expect(savedPlan.closingItems).toEqual([{ time: "09:30", activity: "Berbagi cerita" }]);
    expect(savedPlan.closing).toBe("09:30 — Berbagi cerita");

    const duplicated = await duplicateRphPlan({
      planId: created.id,
      date: "2026-09-18",
      session: "Siang",
    });
    const dupPlan = await db.rphPlan.findUniqueOrThrow({ where: { id: duplicated.id } });
    expect(dupPlan.openingItems).toEqual([{ time: "07:30", activity: "Salam & doa pagi" }]);
    expect(dupPlan.mainActivityItems).toEqual([{ time: "08:15", activity: "Menanam bibit" }]);
    expect(dupPlan.closingItems).toEqual([{ time: "09:30", activity: "Berbagi cerita" }]);
  });
});
