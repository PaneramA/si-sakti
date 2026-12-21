import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { db } from "../../lib/core/db";

describe("RPH domain", () => {
  let schoolId: string;
  let membershipId: string;
  let learningGroupId: string;
  let objectiveId: string;
  let userId: string;
  let otherSchoolId: string;
  let otherMembershipId: string;
  let otherLearningGroupId: string;
  let otherObjectiveId: string;
  let otherTemplateId: string;
  let otherUserId: string;

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const school = await db.school.create({
      data: { name: "RPH Test School", slug: `rph-school-${suffix}` },
    });
    schoolId = school.id;

    const user = await db.user.create({
      data: {
        email: `rph-teacher-${suffix}@example.test`,
        name: "RPH Teacher",
        passwordHash: "test-hash",
      },
    });
    userId = user.id;

    const membership = await db.schoolMembership.create({
      data: { schoolId, userId, role: "TEACHER" },
    });
    membershipId = membership.id;

    const learningGroup = await db.learningGroup.create({
      data: { schoolId, name: "Kelompok B", ageBand: "5–6 tahun" },
    });
    learningGroupId = learningGroup.id;

    const objective = await db.learningObjective.create({
      data: {
        schoolId,
        element: "JATI_DIRI",
        code: "JD-1",
        title: "Mengenal diri",
        description: "Anak mengenal kekuatan dirinya.",
        active: true,
      },
    });
    objectiveId = objective.id;

    const otherSchool = await db.school.create({
      data: { name: "Other RPH School", slug: `other-rph-school-${suffix}` },
    });
    otherSchoolId = otherSchool.id;

    const otherUser = await db.user.create({
      data: {
        email: `other-rph-teacher-${suffix}@example.test`,
        name: "Other RPH Teacher",
        passwordHash: "test-hash",
      },
    });
    otherUserId = otherUser.id;

    const otherMembership = await db.schoolMembership.create({
      data: { schoolId: otherSchoolId, userId: otherUserId, role: "TEACHER" },
    });
    otherMembershipId = otherMembership.id;

    const otherLearningGroup = await db.learningGroup.create({
      data: { schoolId: otherSchoolId, name: "Other Group", ageBand: "5–6 tahun" },
    });
    otherLearningGroupId = otherLearningGroup.id;

    const otherObjective = await db.learningObjective.create({
      data: {
        schoolId: otherSchoolId,
        element: "JATI_DIRI",
        code: "OTHER-JD-1",
        title: "Other objective",
        description: "Belongs to the other school.",
        active: true,
      },
    });
    otherObjectiveId = otherObjective.id;

    const otherTemplate = await db.rphTemplate.create({
      data: {
        schoolId: otherSchoolId,
        name: "Other template",
        planLabel: "RPH",
        theme: "Other theme",
        subtheme: "Other subtheme",
        opening: "Other opening",
        mainActivities: "Other activities",
        closing: "Other closing",
        materials: "Other materials",
        assessmentFocus: "Other focus",
        assessmentTechniques: "Other techniques",
      },
    });
    otherTemplateId = otherTemplate.id;
  });

  afterEach(async () => {
    await db.rphPlanObjective.deleteMany({
      where: { plan: { schoolId: { in: [schoolId, otherSchoolId] } } },
    });
    await db.rphPlan.deleteMany({ where: { schoolId: { in: [schoolId, otherSchoolId] } } });
    await db.rphTemplate.deleteMany({ where: { schoolId: { in: [schoolId, otherSchoolId] } } });
    await db.learningObjective.deleteMany({ where: { schoolId: { in: [schoolId, otherSchoolId] } } });
    await db.learningGroup.deleteMany({ where: { schoolId: { in: [schoolId, otherSchoolId] } } });
    await db.schoolMembership.deleteMany({ where: { id: { in: [membershipId, otherMembershipId] } } });
    await db.school.deleteMany({ where: { id: { in: [schoolId, otherSchoolId] } } });
    await db.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
  });

  function planData(overrides: Record<string, unknown> = {}) {
    return {
      schoolId,
      learningGroupId,
      creatorMembershipId: membershipId,
      date: new Date("2026-09-15T00:00:00.000Z"),
      planLabel: "RPH" as const,
      theme: "Aku dan lingkungan",
      subtheme: "Kebun sekolah",
      durationMinutes: 120,
      opening: "Bernyanyi bersama",
      mainActivities: "Menanam bibit",
      closing: "Berbagi cerita",
      materials: "Benih dan tanah",
      assessmentFocus: "Kerja sama",
      assessmentTechniques: "Observasi",
      ...overrides,
    };
  }

  it("stores its school, group, creator, explicit objective, and DRAFT default", async () => {
    const plan = await db.rphPlan.create({
      data: planData({ objectives: { create: { objectiveId } } }),
      include: { objectives: { include: { objective: true } } },
    });

    expect(plan).toMatchObject({
      schoolId,
      learningGroupId,
      creatorMembershipId: membershipId,
      status: "DRAFT",
      objectives: [{ objectiveId, objective: { schoolId, code: "JD-1" } }],
    });
  });

  it("allows multiple plans on the same group, date, session, and theme by the same or different teachers", async () => {
    const peerUser = await db.user.create({
      data: {
        email: `peer-${crypto.randomUUID()}@example.test`,
        name: "Peer Teacher",
        passwordHash: "test-hash",
      },
    });
    const peerMembership = await db.schoolMembership.create({
      data: { schoolId, userId: peerUser.id, role: "TEACHER" },
    });

    try {
      const first = await db.rphPlan.create({
        data: planData({ session: "Pagi", theme: "Lingkunganku" }),
      });
      const secondByPeer = await db.rphPlan.create({
        data: planData({
          creatorMembershipId: peerMembership.id,
          session: "Pagi",
          theme: "Lingkunganku",
        }),
      });
      const thirdBySameTeacher = await db.rphPlan.create({
        data: planData({ session: "Pagi", theme: "Lingkunganku" }),
      });

      expect(new Set([first.id, secondByPeer.id, thirdBySameTeacher.id]).size).toBe(3);
    } finally {
      await db.rphPlan.deleteMany({ where: { creatorMembershipId: peerMembership.id } });
      await db.schoolMembership.delete({ where: { id: peerMembership.id } });
      await db.user.delete({ where: { id: peerUser.id } });
    }
  });

  it.each([
    ["learning group", () => ({ learningGroupId: otherLearningGroupId })],
    ["creator membership", () => ({ creatorMembershipId: otherMembershipId })],
    ["template", () => ({ templateId: otherTemplateId })],
    [
      "objective",
      () => ({
        objectives: {
          create: { objectiveId: otherObjectiveId },
        },
      }),
    ],
  ])("rejects a plan that references another school's %s", async (_, buildOverrides) => {
    await expect(
      db.rphPlan.create({ data: planData(buildOverrides()) }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});
