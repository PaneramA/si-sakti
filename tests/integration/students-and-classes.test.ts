import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock, revalidatePathMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));

import {
  saveAcademicYear,
  saveSchoolClass,
  saveStudent,
  setClassTeachers,
} from "../../app/(protected)/students/actions";
import { db } from "../../lib/core/db";
import {
  getClassesManagementData,
  listStudentsPageData,
} from "../../lib/students/students";

describe("Students and classes isolation and actions", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolAId: string;
  let schoolBId: string;
  let superuserA: { id: string; email: string; membershipId: string };
  let principalA: { id: string; email: string; membershipId: string };
  let teacherManageA: { id: string; email: string; membershipId: string };
  let teacherViewA: { id: string; email: string; membershipId: string };
  let teacherNoneA: { id: string; email: string; membershipId: string };
  let principalB: { id: string; email: string; membershipId: string };
  let learningGroupAId: string;
  let learningGroupBId: string;

  async function createActor(
    label: string,
    schoolId: string,
    role: "SUPERUSER" | "PRINCIPAL" | "TEACHER",
    level: "NONE" | "VIEW" | "MANAGE",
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
        permissions: { create: { module: "STUDENTS", level } },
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

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const [schoolA, schoolB] = await Promise.all([
      db.school.create({ data: { name: "TK A", slug: `tk-a-${suffix}` } }),
      db.school.create({ data: { name: "TK B", slug: `tk-b-${suffix}` } }),
    ]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;
    schoolIds.push(schoolAId, schoolBId);

    [
      superuserA,
      principalA,
      teacherManageA,
      teacherViewA,
      teacherNoneA,
      principalB,
    ] = await Promise.all([
      createActor("Superuser A", schoolAId, "SUPERUSER", "MANAGE"),
      createActor("Kepala A", schoolAId, "PRINCIPAL", "MANAGE"),
      createActor("Guru Kelola A", schoolAId, "TEACHER", "MANAGE"),
      createActor("Guru Lihat A", schoolAId, "TEACHER", "VIEW"),
      createActor("Guru Tanpa Akses A", schoolAId, "TEACHER", "NONE"),
      createActor("Kepala B", schoolBId, "PRINCIPAL", "MANAGE"),
    ]);

    const [groupA, groupB] = await Promise.all([
      db.learningGroup.create({
        data: { schoolId: schoolAId, name: "Kelompok A", ageBand: "4-5 tahun" },
      }),
      db.learningGroup.create({
        data: { schoolId: schoolBId, name: "Kelompok B", ageBand: "5-6 tahun" },
      }),
    ]);
    learningGroupAId = groupA.id;
    learningGroupBId = groupB.id;
    actAs(principalA);
  });

  afterEach(async () => {
    requireSessionMock.mockReset();
    revalidatePathMock.mockReset();
    await db.auditLog.deleteMany({
      where: {
        OR: [{ actorUserId: { in: userIds } }, { schoolId: { in: schoolIds } }],
      },
    });
    await db.studentClassEnrollment.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.classTeacher.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.schoolClass.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.academicYear.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.student.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.learningGroup.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.modulePermission.deleteMany({
      where: { membership: { schoolId: { in: schoolIds } } },
    });
    await db.schoolMembership.deleteMany({
      where: { schoolId: { in: schoolIds } },
    });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    schoolIds.length = 0;
    userIds.length = 0;
  });

  it("lets a principal manage academic years, classes, teacher assignments, and students with audits", async () => {
    const year1 = await saveAcademicYear({
      name: "2025/2026",
      isActive: true,
    });
    const year2 = await saveAcademicYear({
      name: "2026/2027",
      startsAt: "2026-07-13",
      endsAt: "2027-06-25",
      isActive: true,
    });

    const persistedYears = await db.academicYear.findMany({
      where: { schoolId: schoolAId },
      orderBy: { name: "asc" },
    });
    expect(persistedYears.find((y) => y.id === year1.id)?.isActive).toBe(false);
    expect(persistedYears.find((y) => y.id === year2.id)?.isActive).toBe(true);

    const classA1 = await saveSchoolClass({
      academicYearId: year2.id,
      learningGroupId: learningGroupAId,
      name: "Kelas A1",
      ageBand: "4–5 tahun",
    });

    await setClassTeachers({
      classId: classA1.id,
      teacherMembershipIds: [teacherManageA.membershipId, teacherViewA.membershipId],
      homeroomMembershipId: teacherManageA.membershipId,
    });

    const student = await saveStudent({
      studentNumber: "2026-001",
      name: "Rina Putri",
      birthDate: "2021-05-10",
      guardianName: "Dewi Lestari",
      emergencyPhone: "081234567890",
      status: "ACTIVE",
      classId: classA1.id,
    });

    const pageData = await listStudentsPageData();
    expect(pageData.classes).toHaveLength(1);
    expect(pageData.classes[0].teacherNames).toEqual([
      "Guru Kelola A",
      "Guru Lihat A",
    ]);
    expect(pageData.students).toHaveLength(1);
    expect(pageData.students[0]).toMatchObject({
      id: student.id,
      studentNumber: "2026-001",
      name: "Rina Putri",
      activeClass: { classId: classA1.id, className: "Kelas A1" },
    });

    const audits = await db.auditLog.findMany({
      where: { schoolId: schoolAId },
      select: { action: true },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        "ACADEMIC_YEAR_SAVED",
        "SCHOOL_CLASS_SAVED",
        "CLASS_TEACHERS_UPDATED",
        "STUDENT_CREATED",
      ]),
    );
  });

  it("scopes teacher access strictly to assigned classes and enforces permission levels", async () => {
    const year = await saveAcademicYear({ name: "2026/2027", isActive: true });
    const assignedClass = await saveSchoolClass({
      academicYearId: year.id,
      name: "Kelas Terassigned",
      ageBand: "5–6 tahun",
    });
    const unassignedClass = await saveSchoolClass({
      academicYearId: year.id,
      name: "Kelas Lain",
      ageBand: "4–5 tahun",
    });

    await setClassTeachers({
      classId: assignedClass.id,
      teacherMembershipIds: [teacherManageA.membershipId, teacherViewA.membershipId],
      homeroomMembershipId: teacherManageA.membershipId,
    });

    const assignedStudent = await saveStudent({
      studentNumber: "A-01",
      name: "Murid Kelas Sendiri",
      birthDate: "2021-01-10",
      guardianName: "Wali A",
      emergencyPhone: "0811111111",
      status: "ACTIVE",
      classId: assignedClass.id,
    });
    const unassignedStudent = await saveStudent({
      studentNumber: "A-02",
      name: "Murid Kelas Lain",
      birthDate: "2021-02-10",
      guardianName: "Wali B",
      emergencyPhone: "0822222222",
      status: "ACTIVE",
      classId: unassignedClass.id,
    });

    actAs(teacherViewA);
    const viewData = await listStudentsPageData();
    expect(viewData.classes.map((c) => c.id)).toEqual([assignedClass.id]);
    expect(viewData.students.map((s) => s.id)).toEqual([assignedStudent.id]);
    await expect(
      listStudentsPageData({ classId: unassignedClass.id }),
    ).resolves.toMatchObject({ students: [] });
    await expect(getClassesManagementData()).rejects.toMatchObject({
      code: "CLASSES_MANAGE_REQUIRED",
    });
    await expect(
      saveStudent({
        studentNumber: "A-03",
        name: "Gagal",
        birthDate: "2021-03-10",
        guardianName: "Wali",
        emergencyPhone: "0833333333",
        status: "ACTIVE",
        classId: assignedClass.id,
      }),
    ).rejects.toMatchObject({ code: "STUDENTS_MANAGE_REQUIRED" });

    actAs(teacherManageA);
    await expect(
      saveStudent({
        id: unassignedStudent.id,
        studentNumber: "A-02",
        name: "Tidak Boleh",
        birthDate: "2021-02-10",
        guardianName: "Wali B",
        emergencyPhone: "0822222222",
        status: "ACTIVE",
        classId: assignedClass.id,
      }),
    ).rejects.toMatchObject({ code: "STUDENTS_RECORD_NOT_FOUND" });
    await expect(
      saveStudent({
        studentNumber: "A-04",
        name: "Kelas Orang",
        birthDate: "2021-04-10",
        guardianName: "Wali",
        emergencyPhone: "0844444444",
        status: "ACTIVE",
        classId: unassignedClass.id,
      }),
    ).rejects.toMatchObject({ code: "STUDENTS_RECORD_NOT_FOUND" });

    const createdByTeacher = await saveStudent({
      studentNumber: "A-05",
      name: "Murid Baru Guru",
      birthDate: "2021-04-15",
      guardianName: "Ibu Sari",
      emergencyPhone: "0855555555",
      status: "ACTIVE",
      classId: assignedClass.id,
    });
    expect(createdByTeacher.id).toBeTruthy();

    actAs(teacherNoneA);
    await expect(listStudentsPageData()).rejects.toMatchObject({
      code: "STUDENTS_ACCESS_DENIED",
    });

    actAs(superuserA);
    await expect(listStudentsPageData()).rejects.toMatchObject({
      code: "STUDENTS_ACCESS_DENIED",
    });
  });

  it("rejects cross-school references and enforces per-school studentNumber uniqueness", async () => {
    const yearA = await saveAcademicYear({ name: "2026/2027", isActive: true });
    const classA = await saveSchoolClass({
      academicYearId: yearA.id,
      name: "Kelas A",
      ageBand: "5–6 tahun",
    });

    await saveStudent({
      studentNumber: "2026-001",
      name: "Murid A",
      birthDate: "2021-01-01",
      guardianName: "Wali A",
      emergencyPhone: "0812345678",
      status: "ACTIVE",
      classId: classA.id,
    });

    await expect(
      saveStudent({
        studentNumber: "2026-001",
        name: "Murid Duplikat",
        birthDate: "2021-01-02",
        guardianName: "Wali Duplikat",
        emergencyPhone: "0812345679",
        status: "ACTIVE",
        classId: classA.id,
      }),
    ).rejects.toMatchObject({ code: "STUDENTS_CONFLICT" });

    await expect(
      saveSchoolClass({
        academicYearId: yearA.id,
        learningGroupId: learningGroupBId,
        name: "Lintas Sekolah",
        ageBand: "5–6 tahun",
      }),
    ).rejects.toMatchObject({ code: "STUDENTS_RECORD_NOT_FOUND" });

    actAs(principalB);
    const yearB = await saveAcademicYear({ name: "2026/2027", isActive: true });
    const classB = await saveSchoolClass({
      academicYearId: yearB.id,
      learningGroupId: learningGroupBId,
      name: "Kelas B",
      ageBand: "5–6 tahun",
    });
    const studentB = await saveStudent({
      studentNumber: "2026-001",
      name: "Murid B",
      birthDate: "2021-06-06",
      guardianName: "Wali B",
      emergencyPhone: "0899999999",
      status: "ACTIVE",
      classId: classB.id,
    });
    expect(studentB.id).toBeTruthy();

    const listB = await listStudentsPageData();
    expect(listB.students.map((s) => s.id)).toEqual([studentB.id]);
    expect(listB.classes.map((c) => c.id)).toEqual([classB.id]);
  });

  it("auto-syncs classes to RPH learning groups while protecting shared groups and preventing twin groups on rename", async () => {
    const year1 = await saveAcademicYear({ name: "2025/2026", isActive: false });
    const year2 = await saveAcademicYear({ name: "2026/2027", isActive: true });
    revalidatePathMock.mockReset();

    // 1. Auto-creates LearningGroup when omitted and reuses case-insensitively across years
    const inklusi = await saveSchoolClass({
      academicYearId: year2.id,
      name: "Inklusi",
      ageBand: "4–7 Tahun",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph");
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph/new");
    expect(revalidatePathMock).toHaveBeenCalledWith("/rph/settings");

    const inklusiRecord = await db.schoolClass.findUniqueOrThrow({
      where: { id: inklusi.id },
      include: { learningGroup: true },
    });
    expect(inklusiRecord.learningGroup).toMatchObject({
      name: "Inklusi",
      ageBand: "4–7 Tahun",
    });

    const inklusiPrevYear = await saveSchoolClass({
      academicYearId: year1.id,
      name: "  inklusi  ",
      ageBand: "4–7 Tahun",
    });
    const inklusiPrevRecord = await db.schoolClass.findUniqueOrThrow({
      where: { id: inklusiPrevYear.id },
    });
    expect(inklusiPrevRecord.learningGroupId).toBe(inklusiRecord.learningGroupId);

    // 2. 1:1 rename syncs LearningGroup name & ageBand
    const soloClass = await saveSchoolClass({
      academicYearId: year2.id,
      name: "Kelompok C",
      ageBand: "5–6 tahun",
    });
    const soloBefore = await db.schoolClass.findUniqueOrThrow({ where: { id: soloClass.id } });
    await saveSchoolClass({
      id: soloClass.id,
      academicYearId: year2.id,
      learningGroupId: soloBefore.learningGroupId,
      name: "Kelompok C Pagi",
      ageBand: "5–6 Tahun",
    });
    const syncedGroup = await db.learningGroup.findUniqueOrThrow({
      where: { id: soloBefore.learningGroupId! },
    });
    expect(syncedGroup).toMatchObject({
      name: "Kelompok C Pagi",
      ageBand: "5–6 Tahun",
    });

    // 3. Review Focus #1: editing a single class explicitly linked to a broader group does NOT rename the broader group
    const subClass = await saveSchoolClass({
      academicYearId: year2.id,
      learningGroupId: learningGroupAId,
      name: "Kelas A1",
      ageBand: "4–5 tahun",
    });
    await saveSchoolClass({
      id: subClass.id,
      academicYearId: year2.id,
      learningGroupId: learningGroupAId,
      name: "Kelas A1 Baru",
      ageBand: "3–5 tahun",
    });
    const groupAAfter = await db.learningGroup.findUniqueOrThrow({
      where: { id: learningGroupAId },
    });
    expect(groupAAfter.name).toBe("Kelompok A");

    // 4. Review Focus #2: 1:1 rename colliding with an existing group re-links instead of creating twin groups,
    // deletes old empty group if 0 RPHs, and preserves old group if RPHs already exist on it
    await saveSchoolClass({
      id: soloClass.id,
      academicYearId: year2.id,
      learningGroupId: soloBefore.learningGroupId,
      name: " kelompok a ",
      ageBand: "4–5 tahun",
    });
    const soloRelinked = await db.schoolClass.findUniqueOrThrow({ where: { id: soloClass.id } });
    expect(soloRelinked.learningGroupId).toBe(learningGroupAId);
    expect(
      await db.learningGroup.findUnique({ where: { id: soloBefore.learningGroupId! } }),
    ).toBeNull();
    expect(
      await db.learningGroup.count({
        where: { schoolId: schoolAId, name: { equals: "Kelompok A", mode: "insensitive" } },
      }),
    ).toBe(1);

    const withRphClass = await saveSchoolClass({
      academicYearId: year2.id,
      name: "Kelompok D",
      ageBand: "5–6 tahun",
    });
    const withRphBefore = await db.schoolClass.findUniqueOrThrow({
      where: { id: withRphClass.id },
    });
    const existingPlan = await db.rphPlan.create({
      data: {
        schoolId: schoolAId,
        learningGroupId: withRphBefore.learningGroupId!,
        creatorMembershipId: teacherManageA.membershipId,
        date: new Date("2026-12-21T00:00:00.000Z"),
        session: "Pagi",
        planLabel: "RPH",
        theme: "Tema D",
        subtheme: "Sub D",
        durationMinutes: 60,
        opening: "A",
        mainActivities: "B",
        closing: "C",
        materials: "D",
        assessmentFocus: "E",
        assessmentTechniques: "Observasi",
      },
    });
    try {
      await saveSchoolClass({
        id: withRphClass.id,
        academicYearId: year2.id,
        learningGroupId: withRphBefore.learningGroupId,
        name: "Kelompok A",
        ageBand: "4–5 tahun",
      });
      const withRphAfter = await db.schoolClass.findUniqueOrThrow({
        where: { id: withRphClass.id },
      });
      expect(withRphAfter.learningGroupId).toBe(learningGroupAId);
      expect(
        await db.learningGroup.findUnique({ where: { id: withRphBefore.learningGroupId! } }),
      ).toMatchObject({ name: "Kelompok D" });
    } finally {
      await db.rphPlan.delete({ where: { id: existingPlan.id } });
    }
  });
});
