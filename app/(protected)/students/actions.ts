"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "../../../lib/core/audit";
import { db } from "../../../lib/core/db";
import {
  StudentsAuthorizationError,
  StudentsConflictError,
  StudentsRecordNotFoundError,
  parseStudentCustomColumns,
  parseStudentCustomData,
  requireStudentsContext,
} from "../../../lib/students/students";

const idSchema = z.string().trim().min(1).max(128);
const optionalIdSchema = z
  .union([idSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => value || null);
const optionalRecordIdSchema = z
  .union([idSchema, z.literal("")])
  .optional()
  .transform((value) => value || undefined);

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus memakai format YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Tanggal tidak valid.")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const optionalDateStringSchema = z
  .union([dateStringSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => (value instanceof Date ? value : null));

const academicYearSchema = z
  .object({
    id: optionalRecordIdSchema,
    name: z.string().trim().min(4).max(40),
    startsAt: optionalDateStringSchema,
    endsAt: optionalDateStringSchema,
    isActive: z.boolean(),
  })
  .refine(
    (data) => !data.startsAt || !data.endsAt || data.startsAt <= data.endsAt,
    "Tanggal mulai harus sebelum atau sama dengan tanggal selesai.",
  );

const schoolClassSchema = z.object({
  id: optionalRecordIdSchema,
  academicYearId: idSchema,
  learningGroupId: optionalIdSchema,
  name: z.string().trim().min(1).max(120),
  ageBand: z.string().trim().min(1).max(80),
});

const classTeachersSchema = z.object({
  classId: idSchema,
  teacherMembershipIds: z
    .array(idSchema)
    .max(20)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Guru tidak boleh dipilih ganda.",
    ),
  homeroomMembershipId: optionalIdSchema,
});

const studentSchema = z.object({
  id: optionalRecordIdSchema,
  studentNumber: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  birthDate: optionalDateStringSchema,
  guardianName: z.string().trim().min(1).max(120),
  emergencyPhone: z.string().trim().min(1).max(32),
  status: z.enum(["ACTIVE", "INACTIVE", "GRADUATED"]),
  classId: optionalIdSchema,
  customData: z.record(z.string().trim().min(1).max(80), z.string().trim().max(500)).optional(),
});

export type SaveAcademicYearInput = z.input<typeof academicYearSchema>;
export type SaveSchoolClassInput = z.input<typeof schoolClassSchema>;
export type SetClassTeachersInput = z.input<typeof classTeachersSchema>;
export type SaveStudentInput = z.input<typeof studentSchema>;

async function requireClassManager(client: Prisma.TransactionClient = db) {
  const context = await requireStudentsContext(client);
  if (!context.canManageClasses) {
    throw new StudentsAuthorizationError(
      "CLASSES_MANAGE_REQUIRED",
      "Hanya kepala sekolah yang dapat mengelola tahun ajaran dan kelas.",
    );
  }
  return context;
}

async function requireStudentManager(client: Prisma.TransactionClient = db) {
  const context = await requireStudentsContext(client);
  if (!context.canManageStudents) {
    throw new StudentsAuthorizationError(
      "STUDENTS_MANAGE_REQUIRED",
      "Izin kelola Data murid diperlukan untuk menyimpan perubahan.",
    );
  }
  return context;
}

function refreshStudents() {
  revalidatePath("/students");
  revalidatePath("/students/classes");
  revalidatePath("/rph");
  revalidatePath("/rph/new");
  revalidatePath("/rph/settings");
  revalidatePath("/school/users");
  revalidatePath("/school/settings");
  revalidatePath("/dashboard");
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function saveAcademicYear(
  input: SaveAcademicYearInput,
): Promise<{ id: string }> {
  await requireClassManager();
  const parsed = academicYearSchema.parse(input);

  try {
    const result = await db.$transaction(async (tx) => {
      const actor = await requireClassManager(tx);
      const schoolId = actor.membership.schoolId;

      const existing = parsed.id
        ? await tx.academicYear.findFirst({
            where: { id: parsed.id, schoolId },
            select: { id: true },
          })
        : null;
      if (parsed.id && !existing) {
        throw new StudentsRecordNotFoundError(
          "Tahun ajaran tidak tersedia di sekolah aktif.",
        );
      }

      if (parsed.isActive) {
        await tx.academicYear.updateMany({
          where: {
            schoolId,
            isActive: true,
            ...(existing ? { id: { not: existing.id } } : {}),
          },
          data: { isActive: false },
        });
      }

      const data = {
        name: parsed.name,
        startsAt: parsed.startsAt,
        endsAt: parsed.endsAt,
        isActive: parsed.isActive,
      };
      const year = existing
        ? await tx.academicYear.update({
            where: { schoolId_id: { schoolId, id: existing.id } },
            data,
            select: { id: true },
          })
        : await tx.academicYear.create({
            data: { ...data, schoolId },
            select: { id: true },
          });

      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: "ACADEMIC_YEAR_SAVED",
          entityType: "AcademicYear",
          entityId: year.id,
          metadata: { isActive: String(parsed.isActive) },
        },
        tx,
      );

      return year;
    });

    refreshStudents();
    return result;
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new StudentsConflictError(
        "Nama tahun ajaran sudah digunakan di sekolah ini.",
      );
    }
    throw error;
  }
}

export async function saveSchoolClass(
  input: SaveSchoolClassInput,
): Promise<{ id: string }> {
  await requireClassManager();
  const parsed = schoolClassSchema.parse(input);

  try {
    const result = await db.$transaction(async (tx) => {
      const actor = await requireClassManager(tx);
      const schoolId = actor.membership.schoolId;

      const [existing, academicYear, explicitGroup] = await Promise.all([
        parsed.id
          ? tx.schoolClass.findFirst({
              where: { id: parsed.id, schoolId },
              select: { id: true, name: true, learningGroupId: true },
            })
          : Promise.resolve(null),
        tx.academicYear.findFirst({
          where: { id: parsed.academicYearId, schoolId },
          select: { id: true },
        }),
        parsed.learningGroupId
          ? tx.learningGroup.findFirst({
              where: { id: parsed.learningGroupId, schoolId },
              select: {
                id: true,
                name: true,
                _count: { select: { classes: true, rphPlans: true } },
              },
            })
          : Promise.resolve(null),
      ]);

      if (
        (parsed.id && !existing) ||
        !academicYear ||
        (parsed.learningGroupId && !explicitGroup)
      ) {
        throw new StudentsRecordNotFoundError(
          "Tahun ajaran, kelompok belajar, atau kelas tidak tersedia di sekolah aktif.",
        );
      }

      const normalizeGroupName = (value: string) => value.trim().toLowerCase();
      const findMatchingGroup = async (name: string) => {
        const target = normalizeGroupName(name);
        const groups = await tx.learningGroup.findMany({
          where: { schoolId },
          select: { id: true, name: true },
        });
        return groups.find((group) => normalizeGroupName(group.name) === target) ?? null;
      };

      let resolvedLearningGroupId: string;
      let orphanedCandidateId: string | null = null;

      if (!explicitGroup) {
        const matched = await findMatchingGroup(parsed.name);
        if (matched) {
          resolvedLearningGroupId = matched.id;
        } else {
          const created = await tx.learningGroup.create({
            data: {
              schoolId,
              name: parsed.name,
              ageBand: parsed.ageBand,
            },
            select: { id: true },
          });
          resolvedLearningGroupId = created.id;
        }
        if (
          existing?.learningGroupId &&
          existing.learningGroupId !== resolvedLearningGroupId
        ) {
          orphanedCandidateId = existing.learningGroupId;
        }
      } else if (
        existing &&
        existing.learningGroupId === explicitGroup.id &&
        explicitGroup._count.classes === 1 &&
        normalizeGroupName(existing.name) === normalizeGroupName(explicitGroup.name)
      ) {
        const collision = await findMatchingGroup(parsed.name);
        if (collision && collision.id !== explicitGroup.id) {
          resolvedLearningGroupId = collision.id;
          orphanedCandidateId = explicitGroup.id;
        } else {
          await tx.learningGroup.update({
            where: { schoolId_id: { schoolId, id: explicitGroup.id } },
            data: { name: parsed.name, ageBand: parsed.ageBand },
          });
          resolvedLearningGroupId = explicitGroup.id;
        }
      } else {
        resolvedLearningGroupId = explicitGroup.id;
      }

      const data = {
        academicYearId: academicYear.id,
        learningGroupId: resolvedLearningGroupId,
        name: parsed.name,
        ageBand: parsed.ageBand,
      };
      const schoolClass = existing
        ? await tx.schoolClass.update({
            where: { schoolId_id: { schoolId, id: existing.id } },
            data,
            select: { id: true },
          })
        : await tx.schoolClass.create({
            data: { ...data, schoolId },
            select: { id: true },
          });

      if (orphanedCandidateId) {
        const orphan = await tx.learningGroup.findFirst({
          where: { id: orphanedCandidateId, schoolId },
          select: {
            id: true,
            _count: { select: { classes: true, rphPlans: true } },
          },
        });
        if (orphan && orphan._count.classes === 0 && orphan._count.rphPlans === 0) {
          await tx.learningGroup.delete({
            where: { schoolId_id: { schoolId, id: orphan.id } },
          });
        }
      }

      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: "SCHOOL_CLASS_SAVED",
          entityType: "SchoolClass",
          entityId: schoolClass.id,
          metadata: { academicYearId: academicYear.id },
        },
        tx,
      );

      return schoolClass;
    });

    refreshStudents();
    return result;
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new StudentsConflictError(
        "Nama kelas sudah ada pada tahun ajaran tersebut.",
      );
    }
    throw error;
  }
}

export async function setClassTeachers(
  input: SetClassTeachersInput,
): Promise<void> {
  await requireClassManager();
  const parsed = classTeachersSchema.parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requireClassManager(tx);
    const schoolId = actor.membership.schoolId;

    const schoolClass = await tx.schoolClass.findFirst({
      where: { id: parsed.classId, schoolId },
      select: { id: true },
    });
    if (!schoolClass) {
      throw new StudentsRecordNotFoundError(
        "Kelas tidak tersedia di sekolah aktif.",
      );
    }

    if (parsed.teacherMembershipIds.length > 0) {
      const validTeachers = await tx.schoolMembership.findMany({
        where: {
          id: { in: parsed.teacherMembershipIds },
          schoolId,
          role: "TEACHER",
        },
        select: { id: true },
      });
      if (validTeachers.length !== parsed.teacherMembershipIds.length) {
        throw new StudentsRecordNotFoundError(
          "Sebagian akun guru tidak tersedia di sekolah aktif.",
        );
      }
    }

    if (
      parsed.homeroomMembershipId &&
      !parsed.teacherMembershipIds.includes(parsed.homeroomMembershipId)
    ) {
      throw new StudentsRecordNotFoundError(
        "Wali kelas harus termasuk guru yang ditugaskan di kelas.",
      );
    }

    await tx.classTeacher.deleteMany({
      where: { schoolId, classId: schoolClass.id },
    });

    if (parsed.teacherMembershipIds.length > 0) {
      const homeroomId =
        parsed.homeroomMembershipId ?? parsed.teacherMembershipIds[0];
      await tx.classTeacher.createMany({
        data: parsed.teacherMembershipIds.map((membershipId) => ({
          schoolId,
          classId: schoolClass.id,
          membershipId,
          isHomeroom: membershipId === homeroomId,
        })),
      });
    }

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "CLASS_TEACHERS_UPDATED",
        entityType: "SchoolClass",
        entityId: schoolClass.id,
        metadata: { teacherCount: String(parsed.teacherMembershipIds.length) },
      },
      tx,
    );
  });

  refreshStudents();
}

export async function saveStudent(
  input: SaveStudentInput,
): Promise<{ id: string }> {
  await requireStudentManager();
  const parsed = studentSchema.parse(input);

  try {
    const result = await db.$transaction(async (tx) => {
      const actor = await requireStudentManager(tx);
      const schoolId = actor.membership.schoolId;
      const isTeacher = actor.membership.role === "TEACHER";

      if (isTeacher) {
        if (!parsed.classId || !actor.assignedClassIds.includes(parsed.classId)) {
          throw new StudentsRecordNotFoundError(
            "Pilih kelas yang ditugaskan kepada Anda.",
          );
        }
      } else if (parsed.classId) {
        const targetClass = await tx.schoolClass.findFirst({
          where: { id: parsed.classId, schoolId },
          select: { id: true },
        });
        if (!targetClass) {
          throw new StudentsRecordNotFoundError(
            "Kelas yang dipilih tidak tersedia di sekolah aktif.",
          );
        }
      }

      const existing = parsed.id
        ? await tx.student.findFirst({
            where: {
              id: parsed.id,
              schoolId,
              ...(isTeacher
                ? {
                    enrollments: {
                      some: {
                        schoolId,
                        classId: { in: actor.assignedClassIds },
                        active: true,
                      },
                    },
                  }
                : {}),
            },
            select: { id: true, customData: true },
          })
        : null;
      if (parsed.id && !existing) {
        throw new StudentsRecordNotFoundError(
          "Data murid tidak tersedia pada cakupan akses Anda.",
        );
      }

      const mergedCustomData: Record<string, string> = existing
        ? parseStudentCustomData(existing.customData)
        : {};
      if (parsed.customData) {
        for (const [key, value] of Object.entries(parsed.customData)) {
          const cleanKey = key.trim();
          const cleanValue = value.trim();
          if (!cleanKey) continue;
          if (cleanValue) {
            mergedCustomData[cleanKey] = cleanValue;
          } else {
            delete mergedCustomData[cleanKey];
          }
        }
      }

      const data = {
        studentNumber: parsed.studentNumber,
        name: parsed.name,
        birthDate: parsed.birthDate,
        guardianName: parsed.guardianName,
        emergencyPhone: parsed.emergencyPhone,
        customData: mergedCustomData,
        status: parsed.status,
      };
      const student = existing
        ? await tx.student.update({
            where: { schoolId_id: { schoolId, id: existing.id } },
            data,
            select: { id: true },
          })
        : await tx.student.create({
            data: { ...data, schoolId },
            select: { id: true },
          });

      await tx.studentClassEnrollment.updateMany({
        where: {
          schoolId,
          studentId: student.id,
          active: true,
          ...(parsed.classId ? { classId: { not: parsed.classId } } : {}),
        },
        data: { active: false },
      });

      if (parsed.classId) {
        await tx.studentClassEnrollment.upsert({
          where: {
            studentId_classId: {
              studentId: student.id,
              classId: parsed.classId,
            },
          },
          update: { active: true },
          create: {
            schoolId,
            studentId: student.id,
            classId: parsed.classId,
            active: true,
          },
        });
      }

      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: existing ? "STUDENT_UPDATED" : "STUDENT_CREATED",
          entityType: "Student",
          entityId: student.id,
          metadata: {
            status: parsed.status,
            classId: parsed.classId ?? "",
          },
        },
        tx,
      );

      return student;
    });

    refreshStudents();
    return result;
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new StudentsConflictError(
        "Nomor induk murid sudah digunakan di sekolah ini.",
      );
    }
    throw error;
  }
}

export async function removeStudentCustomColumn(columnName: string) {
  await requireStudentManager();
  const target = columnName.trim();
  if (!target) return;

  await db.$transaction(async (tx) => {
    const actor = await requireStudentManager(tx);
    const schoolId = actor.membership.schoolId;
    const school = await tx.school.findUnique({
      where: { id: schoolId },
      select: { studentCustomColumns: true },
    });
    const current = parseStudentCustomColumns(school?.studentCustomColumns);
    const next = current.filter((col) => col !== target);
    if (next.length === current.length) return;

    await tx.school.update({
      where: { id: schoolId },
      data: { studentCustomColumns: next },
    });

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "STUDENT_CUSTOM_COLUMN_REMOVED",
        entityType: "School",
        entityId: schoolId,
        metadata: { columnName: target },
      },
      tx,
    );
  });

  refreshStudents();
}
