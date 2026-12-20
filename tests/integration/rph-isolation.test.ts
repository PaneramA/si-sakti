import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));

import { db } from "../../lib/core/db";
import {
  getRphAccess,
  getRphEditorData,
  getRphSettingsData,
  listRphGroups,
  listRphPlans,
} from "../../lib/rph/rph";

describe("RPH query isolation", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolAId: string;
  let schoolBId: string;
  let principalA: { id: string; email: string };
  let teacherA: { id: string; email: string; membershipId: string };
  let otherTeacherA: { id: string; email: string; membershipId: string };
  let teacherB: { id: string; email: string; membershipId: string };
  let groupAId: string;
  let planAId: string;
  let otherPlanAId: string;
  let planBId: string;

  async function actor(
    label: string,
    schoolId: string,
    role: "PRINCIPAL" | "TEACHER",
    level: "VIEW" | "MANAGE",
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

  function actAs(user: { id: string; email: string }) {
    requireSessionMock.mockResolvedValue({ user: { id: user.id, email: user.email } });
  }

  async function plan(
    schoolId: string,
    learningGroupId: string,
    creatorMembershipId: string,
    date: string,
    session: string,
    theme: string,
  ) {
    return db.rphPlan.create({
      data: {
        schoolId,
        learningGroupId,
        creatorMembershipId,
        date: new Date(`${date}T00:00:00.000Z`),
        session,
        planLabel: "RPH",
        theme,
        subtheme: "Subtema",
        durationMinutes: 60,
        opening: "Pembuka",
        mainActivities: "Kegiatan inti",
        closing: "Penutup",
        materials: "Bahan",
        assessmentFocus: "Fokus",
        assessmentTechniques: "Observasi",
      },
    });
  }

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const [schoolA, schoolB] = await Promise.all([
      db.school.create({ data: { name: "Sekolah A", slug: `rph-query-a-${suffix}` } }),
      db.school.create({ data: { name: "Sekolah B", slug: `rph-query-b-${suffix}` } }),
    ]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;
    schoolIds.push(schoolAId, schoolBId);

    principalA = await actor("Kepala A", schoolAId, "PRINCIPAL", "MANAGE");
    teacherA = await actor("Guru A", schoolAId, "TEACHER", "MANAGE");
    otherTeacherA = await actor("Guru A Lain", schoolAId, "TEACHER", "VIEW");
    teacherB = await actor("Guru B", schoolBId, "TEACHER", "MANAGE");

    const [groupA, groupB] = await Promise.all([
      db.learningGroup.create({
        data: { schoolId: schoolAId, name: "Kelompok A", ageBand: "4-5 tahun" },
      }),
      db.learningGroup.create({
        data: { schoolId: schoolBId, name: "Kelompok B", ageBand: "5-6 tahun" },
      }),
    ]);
    groupAId = groupA.id;

    const [own, other, foreign] = await Promise.all([
      plan(schoolAId, groupA.id, teacherA.membershipId, "2026-09-14", "Pagi", "Milik Guru A"),
      plan(
        schoolAId,
        groupA.id,
        otherTeacherA.membershipId,
        "2026-09-15",
        "Siang",
        "Milik Guru A Lain",
      ),
      plan(schoolBId, groupB.id, teacherB.membershipId, "2026-09-16", "Pagi", "Milik Sekolah B"),
    ]);
    planAId = own.id;
    otherPlanAId = other.id;
    planBId = foreign.id;
    actAs(teacherA);
  });

  afterEach(async () => {
    requireSessionMock.mockReset();
    await db.auditLog.deleteMany({
      where: { OR: [{ actorUserId: { in: userIds } }, { schoolId: { in: schoolIds } }] },
    });
    await db.rphPlanObjective.deleteMany({ where: { schoolId: { in: schoolIds } } });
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

  it("returns only the active teacher membership's own plans", async () => {
    const access = await getRphAccess();
    const plans = await listRphPlans();

    expect(access).toMatchObject({
      level: "MANAGE",
      canManagePlan: true,
      canManageSettings: false,
      membership: { schoolId: schoolAId, userId: teacherA.id, role: "TEACHER" },
    });
    expect(plans.map(({ id }) => id)).toEqual([planAId]);
    expect(plans.map(({ id }) => id)).not.toContain(otherPlanAId);
    expect(plans.map(({ id }) => id)).not.toContain(planBId);
  });

  it("scopes VIEW access to the caller's own plans without edit authority", async () => {
    actAs(otherTeacherA);

    const access = await getRphAccess();
    const plans = await listRphPlans();
    const editor = await getRphEditorData(otherPlanAId);

    expect(access).toMatchObject({
      level: "VIEW",
      canManagePlan: false,
      canManageSettings: false,
    });
    expect(plans.map(({ id }) => id)).toEqual([otherPlanAId]);
    expect(plans.map(({ id }) => id)).not.toContain(planAId);
    expect(plans.map(({ id }) => id)).not.toContain(planBId);
    expect(editor).toMatchObject({
      plan: { id: otherPlanAId },
      canEditPlan: false,
    });
  });

  it("lets a principal read every current-school plan but never another school's", async () => {
    actAs(principalA);

    const access = await getRphAccess();
    const plans = await listRphPlans();

    expect(access).toMatchObject({
      level: "MANAGE",
      canManagePlan: false,
      canManageSettings: true,
    });
    expect(plans.map(({ id }) => id).sort()).toEqual([planAId, otherPlanAId].sort());
    expect(plans.map(({ id }) => id)).not.toContain(planBId);

    const groups = await listRphGroups();
    expect(groups).toEqual([{ id: groupAId, name: "Kelompok A" }]);
  });

  it("applies school-scoped list filters", async () => {
    expect(
      await listRphPlans({
        learningGroupId: groupAId,
        status: "DRAFT",
        from: new Date("2026-09-14T00:00:00.000Z"),
        to: new Date("2026-09-14T00:00:00.000Z"),
      }),
    ).toEqual([expect.objectContaining({ id: planAId, theme: "Milik Guru A" })]);
  });

  it("hides other-teacher and foreign-school editor records from a teacher", async () => {
    await expect(getRphEditorData(planAId)).resolves.toMatchObject({
      plan: {
        id: planAId,
        openingItems: [{ time: "", activity: "Pembuka" }],
        mainActivityItems: [{ time: "", activity: "Kegiatan inti" }],
        closingItems: [{ time: "", activity: "Penutup" }],
      },
      canEditPlan: true,
    });
    await expect(getRphEditorData(otherPlanAId)).rejects.toMatchObject({
      name: "RphRecordNotFoundError",
    });
    await expect(getRphEditorData(planBId)).rejects.toMatchObject({
      name: "RphRecordNotFoundError",
    });
  });

  it("returns only active-school settings to a principal and rejects teachers", async () => {
    await db.learningObjective.createMany({
      data: [
        {
          schoolId: schoolAId,
          element: "JATI_DIRI",
          code: "A-01",
          title: "Tujuan A",
          description: "Sekolah A",
        },
        {
          schoolId: schoolBId,
          element: "JATI_DIRI",
          code: "B-01",
          title: "Tujuan B",
          description: "Sekolah B",
        },
      ],
    });

    await expect(getRphSettingsData()).rejects.toMatchObject({
      name: "RphAuthorizationError",
    });
    actAs(principalA);
    const settings = await getRphSettingsData();
    expect(settings.groups.map(({ id }) => id)).toContain(groupAId);
    expect(settings.groups.every(({ schoolId }) => schoolId === schoolAId)).toBe(true);
    expect(settings.objectives.map(({ code }) => code)).toEqual(["A-01"]);
  });
});
