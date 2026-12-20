import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));

import { db } from "../../lib/core/db";
import type { ParsedSpreadsheetSheet } from "../../lib/students/excel";
import { importStudentsFromSheet } from "../../lib/students/import-service";
import { StudentsAuthorizationError } from "../../lib/students/students";

describe("Student Excel dynamic import service", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolId: string;
  let otherSchoolId: string;
  let principal: { id: string; email: string; membershipId: string };
  let teacherAssigned: { id: string; email: string; membershipId: string };
  let teacherViewOnly: { id: string; email: string; membershipId: string };
  let classAId: string;
  let classBId: string;

  async function createActor(
    label: string,
    targetSchoolId: string,
    role: "PRINCIPAL" | "TEACHER",
    level: "VIEW" | "MANAGE",
  ) {
    const suffix = crypto.randomUUID();
    const user = await db.user.create({
      data: {
        name: label,
        email: `${label.toLowerCase().replaceAll(" ", "-")}-${suffix}@example.test`,
        activeSchoolId: targetSchoolId,
      },
    });
    userIds.push(user.id);
    const membership = await db.schoolMembership.create({
      data: {
        userId: user.id,
        schoolId: targetSchoolId,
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
    const [school, otherSchool] = await Promise.all([
      db.school.create({ data: { name: "TK Impor A", slug: `tk-impor-a-${suffix}` } }),
      db.school.create({ data: { name: "TK Impor B", slug: `tk-impor-b-${suffix}` } }),
    ]);
    schoolId = school.id;
    otherSchoolId = otherSchool.id;
    schoolIds.push(schoolId, otherSchoolId);

    [principal, teacherAssigned, teacherViewOnly] = await Promise.all([
      createActor("Kepala Impor", schoolId, "PRINCIPAL", "MANAGE"),
      createActor("Guru Impor", schoolId, "TEACHER", "MANAGE"),
      createActor("Guru Lihat", schoolId, "TEACHER", "VIEW"),
    ]);

    const academicYear = await db.academicYear.create({
      data: { schoolId, name: "2026/2027", isActive: true },
      select: { id: true },
    });
    const [classA, classB] = await Promise.all([
      db.schoolClass.create({
        data: {
          schoolId,
          academicYearId: academicYear.id,
          name: "Kelompok A",
          ageBand: "4–5 tahun",
        },
        select: { id: true },
      }),
      db.schoolClass.create({
        data: {
          schoolId,
          academicYearId: academicYear.id,
          name: "Kelompok B",
          ageBand: "5–6 tahun",
        },
        select: { id: true },
      }),
    ]);
    classAId = classA.id;
    classBId = classB.id;

    await db.classTeacher.create({
      data: {
        schoolId,
        membershipId: teacherAssigned.membershipId,
        classId: classAId,
      },
    });
  });

  afterEach(async () => {
    const ids = schoolIds.splice(0);
    const uids = userIds.splice(0);
    await db.auditLog.deleteMany({ where: { OR: [{ schoolId: { in: ids } }, { actorUserId: { in: uids } }] } });
    await db.school.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: uids } } });
    requireSessionMock.mockReset();
  });

  it("imports arbitrary columns into school schema and student customData with audit log", async () => {
    actAs(principal);

    const sheet: ParsedSpreadsheetSheet = {
      name: "Sheet1",
      headers: ["Nama Anak", "Kelas", "Nama Panggilan", "Alergi"],
      rows: [
        {
          "Nama Anak": "Kiran Azzahra",
          Kelas: "Kelompok A",
          "Nama Panggilan": "Kiran",
          Alergi: "Udang",
        },
        {
          "Nama Anak": "Beno Aditya",
          Kelas: "Kelompok B",
          "Nama Panggilan": "Beno",
          Alergi: "Tidak ada",
        },
      ],
      suggestedMapping: { name: "Nama Anak", className: "Kelas" },
      suggestedExtraColumns: ["Nama Panggilan", "Alergi"],
    };

    const summary = await importStudentsFromSheet(sheet, {
      mapping: { name: "Nama Anak", className: "Kelas" },
      extraColumns: ["Nama Panggilan", "Alergi"],
      duplicateStrategy: "update",
    });

    expect(summary.createdCount).toBe(2);
    expect(summary.customColumns).toEqual(["Nama Panggilan", "Alergi"]);

    const school = await db.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { studentCustomColumns: true },
    });
    expect(school.studentCustomColumns).toEqual(["Nama Panggilan", "Alergi"]);

    const students = await db.student.findMany({
      where: { schoolId },
      orderBy: { name: "asc" },
      select: {
        name: true,
        birthDate: true,
        customData: true,
        enrollments: { where: { active: true }, select: { classId: true } },
      },
    });
    expect(students).toHaveLength(2);
    expect(students[0]).toMatchObject({
      name: "Beno Aditya",
      birthDate: null,
      customData: { "Nama Panggilan": "Beno", Alergi: "Tidak ada" },
      enrollments: [{ classId: classBId }],
    });

    const audit = await db.auditLog.findFirst({
      where: { schoolId, action: "STUDENT_EXCEL_IMPORTED" },
    });
    expect(audit).not.toBeNull();
  });

  it("supports duplicate update vs skip strategies without losing existing custom keys", async () => {
    actAs(principal);

    await db.student.create({
      data: {
        schoolId,
        studentNumber: "2026-900",
        name: "Nama Lama",
        guardianName: "Wali Lama",
        emergencyPhone: "08111111111",
        customData: { Hobi: "Membaca" },
      },
    });

    const sheet: ParsedSpreadsheetSheet = {
      name: "Sheet1",
      headers: ["NIS", "Nama", "Alergi"],
      rows: [{ NIS: "2026-900", Nama: "Nama Baru", Alergi: "Debu" }],
      suggestedMapping: { studentNumber: "NIS", name: "Nama" },
      suggestedExtraColumns: ["Alergi"],
    };

    const skipped = await importStudentsFromSheet(sheet, {
      mapping: { studentNumber: "NIS", name: "Nama" },
      extraColumns: ["Alergi"],
      duplicateStrategy: "skip",
    });
    expect(skipped.skippedCount).toBe(1);
    expect(skipped.updatedCount).toBe(0);

    const updated = await importStudentsFromSheet(sheet, {
      mapping: { studentNumber: "NIS", name: "Nama" },
      extraColumns: ["Alergi"],
      duplicateStrategy: "update",
    });
    expect(updated.updatedCount).toBe(1);

    const record = await db.student.findUniqueOrThrow({
      where: { schoolId_studentNumber: { schoolId, studentNumber: "2026-900" } },
      select: { name: true, customData: true },
    });
    expect(record.name).toBe("Nama Baru");
    expect(record.customData).toEqual({ Hobi: "Membaca", Alergi: "Debu" });
  });

  it("blocks VIEW-only teachers and isolates TEACHER imports to assigned classes only", async () => {
    actAs(teacherViewOnly);
    await expect(
      importStudentsFromSheet(
        {
          name: "Sheet1",
          headers: ["Nama"],
          rows: [{ Nama: "Dilarang" }],
          suggestedMapping: { name: "Nama" },
          suggestedExtraColumns: [],
        },
        { mapping: { name: "Nama" }, extraColumns: [], duplicateStrategy: "update" },
      ),
    ).rejects.toBeInstanceOf(StudentsAuthorizationError);

    // Other school's student must not collide with assigned teacher
    await db.student.create({
      data: {
        schoolId,
        studentNumber: "CLS-B-01",
        name: "Murid Kelas B",
        guardianName: "Wali B",
        emergencyPhone: "08122222222",
        enrollments: { create: { classId: classBId, active: true } },
      },
    });

    actAs(teacherAssigned);
    const res = await importStudentsFromSheet(
      {
        name: "Sheet1",
        headers: ["NIS", "Nama"],
        rows: [
          { NIS: "CLS-B-01", Nama: "Coba Timpa Kelas B" },
          { NIS: "CLS-A-01", Nama: "Murid Sah Kelas A" },
        ],
        suggestedMapping: { studentNumber: "NIS", name: "Nama" },
        suggestedExtraColumns: [],
      },
      {
        mapping: { studentNumber: "NIS", name: "Nama" },
        extraColumns: [],
        defaultClassId: classAId,
        duplicateStrategy: "update",
      },
    );

    expect(res.skippedCount).toBe(1);
    expect(res.createdCount).toBe(1);

    const untouchedB = await db.student.findUniqueOrThrow({
      where: { schoolId_studentNumber: { schoolId, studentNumber: "CLS-B-01" } },
      select: { name: true },
    });
    expect(untouchedB.name).toBe("Murid Kelas B");
  });
});
