import type { Prisma, StudentStatus } from "@prisma/client";
import { z } from "zod";

import { db } from "../core/db";
import { resolveModuleContext } from "../core/guards";
import type { ActiveMembership } from "../core/permissions";

export type StudentsAccess = {
  membership: ActiveMembership;
  membershipId: string;
  level: "VIEW" | "MANAGE";
  canManageStudents: boolean;
  canManageClasses: boolean;
  assignedClassIds: string[];
};

export class StudentsAuthorizationError extends Error {
  constructor(
    readonly code:
      | "STUDENTS_ACCESS_DENIED"
      | "STUDENTS_MANAGE_REQUIRED"
      | "CLASSES_MANAGE_REQUIRED",
    message: string,
  ) {
    super(message);
    this.name = "StudentsAuthorizationError";
  }
}

export class StudentsRecordNotFoundError extends Error {
  readonly code = "STUDENTS_RECORD_NOT_FOUND";

  constructor(message = "Data murid atau kelas tidak tersedia di sekolah aktif.") {
    super(message);
    this.name = "StudentsRecordNotFoundError";
  }
}

export class StudentsConflictError extends Error {
  readonly code = "STUDENTS_CONFLICT";

  constructor(message: string) {
    super(message);
    this.name = "StudentsConflictError";
  }
}

export async function requireStudentsContext(
  client: Prisma.TransactionClient = db,
): Promise<StudentsAccess> {
  const ctx = await resolveModuleContext(
    "STUDENTS",
    client,
    (message) => new StudentsAuthorizationError("STUDENTS_ACCESS_DENIED", message),
    { includeAssignedClasses: true },
  );
  const isPrincipal = ctx.membership.role === "PRINCIPAL";
  return {
    membership: ctx.membership,
    membershipId: ctx.membershipId,
    level: ctx.level,
    canManageStudents: ctx.canManage,
    canManageClasses: isPrincipal,
    assignedClassIds: isPrincipal ? [] : ctx.assignedClassIds,
  };
}

export async function getStudentsAccess(): Promise<StudentsAccess> {
  return requireStudentsContext();
}

const filtersSchema = z
  .object({
    classId: z.string().trim().min(1).max(128).optional(),
    status: z.enum(["ACTIVE", "INACTIVE", "GRADUATED"]).optional(),
    query: z.string().trim().max(120).optional(),
  })
  .optional();

export function parseStudentCustomColumns(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const columns: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    columns.push(trimmed.slice(0, 80));
    if (columns.length >= 30) break;
  }
  return columns;
}

export function parseStudentCustomData(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const cleanKey = key.trim();
    if (!cleanKey) continue;
    if (typeof value === "string") {
      if (value.trim()) result[cleanKey] = value.trim();
    } else if (typeof value === "number" || typeof value === "boolean") {
      result[cleanKey] = String(value);
    }
  }
  return result;
}

export function calculateAgeLabel(
  birthDate: Date | null | undefined,
  reference = new Date(),
): string {
  if (!birthDate) return "Usia belum diisi";
  let years = reference.getUTCFullYear() - birthDate.getUTCFullYear();
  let months = reference.getUTCMonth() - birthDate.getUTCMonth();
  if (reference.getUTCDate() < birthDate.getUTCDate()) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return "0 tahun";
  if (months === 0) return `${years} tahun`;
  return `${years} thn ${months} bln`;
}

export type StudentClassOption = {
  id: string;
  name: string;
  ageBand: string;
  academicYearId: string;
  academicYearName: string;
  academicYearActive: boolean;
  learningGroupId: string | null;
  learningGroupName: string | null;
  teacherNames: string[];
  activeStudentCount: number;
};

export type StudentListItem = {
  id: string;
  studentNumber: string;
  name: string;
  birthDate: string | null;
  ageLabel: string;
  guardianName: string;
  emergencyPhone: string;
  customData?: Record<string, string>;
  status: StudentStatus;
  activeClass: {
    classId: string;
    className: string;
    academicYearName: string;
  } | null;
};

export async function listStudentsPageData(input?: {
  classId?: string;
  status?: StudentStatus;
  query?: string;
}) {
  const access = await requireStudentsContext();
  const parsed = filtersSchema.parse(input) ?? {};
  const schoolId = access.membership.schoolId;
  const isTeacher = access.membership.role === "TEACHER";

  const schoolRecord = await db.school.findUnique({
    where: { id: schoolId },
    select: { studentCustomColumns: true },
  });
  const customColumns = parseStudentCustomColumns(schoolRecord?.studentCustomColumns);

  if (isTeacher && access.assignedClassIds.length === 0) {
    return {
      access,
      classes: [] as StudentClassOption[],
      students: [] as StudentListItem[],
      customColumns,
    };
  }

  if (
    isTeacher &&
    parsed.classId &&
    !access.assignedClassIds.includes(parsed.classId)
  ) {
    const classes = await loadVisibleClasses(schoolId, access.assignedClassIds);
    return {
      access,
      classes,
      students: [] as StudentListItem[],
      customColumns,
    };
  }

  const classScopeIds = isTeacher ? access.assignedClassIds : undefined;
  const [classes, students] = await Promise.all([
    loadVisibleClasses(schoolId, classScopeIds),
    db.student.findMany({
      where: {
        schoolId,
        status: parsed.status,
        ...(parsed.query
          ? {
              OR: [
                { name: { contains: parsed.query, mode: "insensitive" } },
                { studentNumber: { contains: parsed.query, mode: "insensitive" } },
              ],
            }
          : {}),
        ...(parsed.classId
          ? {
              enrollments: {
                some: {
                  schoolId,
                  classId: parsed.classId,
                  active: true,
                },
              },
            }
          : isTeacher
            ? {
                enrollments: {
                  some: {
                    schoolId,
                    classId: { in: access.assignedClassIds },
                    active: true,
                  },
                },
              }
            : {}),
      },
      orderBy: [{ name: "asc" }, { studentNumber: "asc" }],
      select: {
        id: true,
        studentNumber: true,
        name: true,
        birthDate: true,
        guardianName: true,
        emergencyPhone: true,
        customData: true,
        status: true,
        enrollments: {
          where: {
            schoolId,
            active: true,
            ...(isTeacher ? { classId: { in: access.assignedClassIds } } : {}),
          },
          orderBy: { enrolledAt: "desc" },
          take: 1,
          select: {
            schoolClass: {
              select: {
                id: true,
                name: true,
                academicYear: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    access,
    classes,
    customColumns,
    students: students.map((student) => {
      const currentEnrollment = student.enrollments[0]?.schoolClass ?? null;
      return {
        id: student.id,
        studentNumber: student.studentNumber,
        name: student.name,
        birthDate: student.birthDate ? student.birthDate.toISOString().slice(0, 10) : null,
        ageLabel: calculateAgeLabel(student.birthDate),
        guardianName: student.guardianName,
        emergencyPhone: student.emergencyPhone,
        customData: parseStudentCustomData(student.customData),
        status: student.status,
        activeClass: currentEnrollment
          ? {
              classId: currentEnrollment.id,
              className: currentEnrollment.name,
              academicYearName: currentEnrollment.academicYear.name,
            }
          : null,
      };
    }),
  };
}

async function loadVisibleClasses(
  schoolId: string,
  allowedClassIds?: string[],
): Promise<StudentClassOption[]> {
  const classes = await db.schoolClass.findMany({
    where: {
      schoolId,
      ...(allowedClassIds ? { id: { in: allowedClassIds } } : {}),
    },
    orderBy: [
      { academicYear: { isActive: "desc" } },
      { academicYear: { name: "desc" } },
      { name: "asc" },
    ],
    select: {
      id: true,
      name: true,
      ageBand: true,
      academicYearId: true,
      academicYear: { select: { name: true, isActive: true } },
      learningGroupId: true,
      learningGroup: { select: { name: true } },
      teachers: {
        orderBy: [{ isHomeroom: "desc" }, { createdAt: "asc" }],
        select: {
          membership: {
            select: { user: { select: { name: true } } },
          },
        },
      },
      _count: {
        select: { enrollments: { where: { active: true } } },
      },
    },
  });

  return classes.map((item) => ({
    id: item.id,
    name: item.name,
    ageBand: item.ageBand,
    academicYearId: item.academicYearId,
    academicYearName: item.academicYear.name,
    academicYearActive: item.academicYear.isActive,
    learningGroupId: item.learningGroupId,
    learningGroupName: item.learningGroup?.name ?? null,
    teacherNames: item.teachers.map((teacher) => teacher.membership.user.name),
    activeStudentCount: item._count.enrollments,
  }));
}

export async function getClassesManagementData() {
  const access = await requireStudentsContext();
  if (!access.canManageClasses) {
    throw new StudentsAuthorizationError(
      "CLASSES_MANAGE_REQUIRED",
      "Hanya kepala sekolah yang dapat mengelola tahun ajaran dan kelas.",
    );
  }

  const schoolId = access.membership.schoolId;
  const [academicYears, classes, learningGroups, teachers] = await Promise.all([
    db.academicYear.findMany({
      where: { schoolId },
      orderBy: [{ isActive: "desc" }, { name: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        startsAt: true,
        endsAt: true,
        isActive: true,
        _count: { select: { classes: true } },
      },
    }),
    db.schoolClass.findMany({
      where: { schoolId },
      orderBy: [
        { academicYear: { isActive: "desc" } },
        { academicYear: { name: "desc" } },
        { name: "asc" },
      ],
      select: {
        id: true,
        name: true,
        ageBand: true,
        academicYearId: true,
        learningGroupId: true,
        academicYear: { select: { id: true, name: true, isActive: true } },
        learningGroup: { select: { id: true, name: true } },
        teachers: {
          orderBy: [{ isHomeroom: "desc" }, { createdAt: "asc" }],
          select: {
            membershipId: true,
            isHomeroom: true,
            membership: {
              select: { user: { select: { name: true, email: true } } },
            },
          },
        },
        _count: { select: { enrollments: { where: { active: true } } } },
      },
    }),
    db.learningGroup.findMany({
      where: { schoolId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, ageBand: true },
    }),
    db.schoolMembership.findMany({
      where: { schoolId, role: "TEACHER" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        user: { select: { name: true, email: true } },
      },
    }),
  ]);

  return {
    academicYears: academicYears.map((year) => ({
      id: year.id,
      name: year.name,
      startsAt: year.startsAt ? year.startsAt.toISOString().slice(0, 10) : "",
      endsAt: year.endsAt ? year.endsAt.toISOString().slice(0, 10) : "",
      isActive: year.isActive,
      classCount: year._count.classes,
    })),
    classes: classes.map((item) => ({
      id: item.id,
      name: item.name,
      ageBand: item.ageBand,
      academicYearId: item.academicYearId,
      academicYearName: item.academicYear.name,
      academicYearActive: item.academicYear.isActive,
      learningGroupId: item.learningGroupId ?? "",
      learningGroupName: item.learningGroup?.name ?? null,
      activeStudentCount: item._count.enrollments,
      teachers: item.teachers.map((teacher) => ({
        membershipId: teacher.membershipId,
        isHomeroom: teacher.isHomeroom,
        name: teacher.membership.user.name,
        email: teacher.membership.user.email,
      })),
    })),
    learningGroups,
    teachers: teachers.map((teacher) => ({
      membershipId: teacher.id,
      name: teacher.user.name,
      email: teacher.user.email,
    })),
  };
}
