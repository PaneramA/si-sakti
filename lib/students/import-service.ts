import type { StudentStatus } from "@prisma/client";
import { z } from "zod";

import { recordAudit } from "../core/audit";
import { db } from "../core/db";
import {
  parseFlexibleBirthDate,
  type ParsedSpreadsheetSheet,
} from "./excel";
import {
  StudentsAuthorizationError,
  StudentsRecordNotFoundError,
  parseStudentCustomColumns,
  parseStudentCustomData,
  requireStudentsContext,
} from "./students";

const MAX_CUSTOM_COLUMNS = 30;

export const studentImportConfigSchema = z.object({
  sheetName: z.string().trim().min(1).max(120).optional(),
  mapping: z.object({
    studentNumber: z.string().trim().max(80).nullable().optional(),
    name: z.string().trim().min(1, "Kolom Nama lengkap murid wajib dipetakan.").max(80),
    birthDate: z.string().trim().max(80).nullable().optional(),
    guardianName: z.string().trim().max(80).nullable().optional(),
    emergencyPhone: z.string().trim().max(80).nullable().optional(),
    className: z.string().trim().max(80).nullable().optional(),
    status: z.string().trim().max(80).nullable().optional(),
  }),
  extraColumns: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  defaultClassId: z.string().trim().max(128).nullable().optional(),
  duplicateStrategy: z.enum(["update", "skip"]).default("update"),
});

export type StudentImportConfig = z.input<typeof studentImportConfigSchema>;

export type StudentImportResult = {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  customColumns: string[];
  warnings: string[];
};

function normalizeLookupName(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function parseStatusValue(raw: string | undefined): StudentStatus {
  const normalized = (raw ?? "").toLowerCase().trim();
  if (
    normalized === "inactive" ||
    normalized === "nonaktif" ||
    normalized === "tidak aktif"
  ) {
    return "INACTIVE";
  }
  if (
    normalized === "graduated" ||
    normalized === "lulus" ||
    normalized === "alumni"
  ) {
    return "GRADUATED";
  }
  return "ACTIVE";
}

function cleanColumnList(columns: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const col of columns) {
    const trimmed = col.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed.slice(0, 80));
    if (result.length >= MAX_CUSTOM_COLUMNS) break;
  }
  return result;
}

export async function importStudentsFromSheet(
  sheet: ParsedSpreadsheetSheet,
  rawConfig: StudentImportConfig,
): Promise<StudentImportResult> {
  await requireStudentsContext();
  const config = studentImportConfigSchema.parse(rawConfig);

  const selectedExtraColumns = cleanColumnList(
    config.extraColumns.filter((header) => sheet.headers.includes(header)),
  );

  const result = await db.$transaction(async (tx) => {
    const actor = await requireStudentsContext(tx);
    if (!actor.canManageStudents) {
      throw new StudentsAuthorizationError(
        "STUDENTS_MANAGE_REQUIRED",
        "Izin kelola Data murid diperlukan untuk mengimpor Excel.",
      );
    }

    const schoolId = actor.membership.schoolId;
    const isTeacher = actor.membership.role === "TEACHER";
    const defaultClassId = config.defaultClassId?.trim() || null;

    if (isTeacher) {
      if (actor.assignedClassIds.length === 0) {
        throw new StudentsAuthorizationError(
          "STUDENTS_ACCESS_DENIED",
          "Guru belum ditugaskan pada kelas mana pun.",
        );
      }
      if (defaultClassId && !actor.assignedClassIds.includes(defaultClassId)) {
        throw new StudentsRecordNotFoundError(
          "Kelas default yang dipilih bukan kelas yang ditugaskan kepada Anda.",
        );
      }
    }

    const [school, schoolClasses, existingStudents] = await Promise.all([
      tx.school.findUnique({
        where: { id: schoolId },
        select: { studentCustomColumns: true },
      }),
      tx.schoolClass.findMany({
        where: {
          schoolId,
          ...(isTeacher ? { id: { in: actor.assignedClassIds } } : {}),
        },
        orderBy: [{ academicYear: { isActive: "desc" } }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          academicYear: { select: { name: true } },
        },
      }),
      tx.student.findMany({
        where: { schoolId },
        select: {
          id: true,
          studentNumber: true,
          customData: true,
          enrollments: {
            where: { schoolId, active: true },
            select: { classId: true },
          },
        },
      }),
    ]);

    if (defaultClassId && !schoolClasses.some((c) => c.id === defaultClassId)) {
      throw new StudentsRecordNotFoundError(
        "Kelas default tidak ditemukan di sekolah aktif.",
      );
    }

    // Build case-insensitive class lookup map (prefers active academic year due to ordering)
    const classLookup = new Map<string, string>();
    for (const item of schoolClasses) {
      const exactKey = normalizeLookupName(item.name);
      if (!classLookup.has(exactKey)) {
        classLookup.set(exactKey, item.id);
      }
      const withYearKey = normalizeLookupName(`${item.name} (${item.academicYear.name})`);
      if (!classLookup.has(withYearKey)) {
        classLookup.set(withYearKey, item.id);
      }
    }

    const existingByNumber = new Map(
      existingStudents.map((student) => [student.studentNumber, student]),
    );
    const usedNumbers = new Set(existingStudents.map((student) => student.studentNumber));

    const yearPrefix = new Date().getUTCFullYear();
    let autoSequence = existingStudents.length + 1;
    const generateStudentNumber = () => {
      while (true) {
        const candidate = `IMP-${yearPrefix}-${String(autoSequence).padStart(3, "0")}`;
        autoSequence += 1;
        if (!usedNumbers.has(candidate)) {
          usedNumbers.add(candidate);
          return candidate;
        }
      }
    };

    const existingColumns = parseStudentCustomColumns(school?.studentCustomColumns);
    const mergedColumns = cleanColumnList([...existingColumns, ...selectedExtraColumns]);

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const warnings: string[] = [];

    for (let index = 0; index < sheet.rows.length; index += 1) {
      const row = sheet.rows[index];
      const rowLabel = `Baris ${index + 2}`;

      const name = (row[config.mapping.name] ?? "").trim().slice(0, 120);
      if (!name) {
        skippedCount += 1;
        warnings.push(`${rowLabel}: dilewati karena nama murid kosong.`);
        continue;
      }

      const rawStudentNumber = config.mapping.studentNumber
        ? (row[config.mapping.studentNumber] ?? "").trim().slice(0, 40)
        : "";
      const studentNumber = rawStudentNumber || generateStudentNumber();
      usedNumbers.add(studentNumber);

      const rawBirthDate = config.mapping.birthDate
        ? (row[config.mapping.birthDate] ?? "").trim()
        : "";
      const birthDate = parseFlexibleBirthDate(rawBirthDate);
      if (rawBirthDate && !birthDate) {
        warnings.push(
          `${rowLabel} (${name}): format tanggal lahir "${rawBirthDate}" tidak dikenali, disimpan kosong.`,
        );
      }

      const guardianName =
        (config.mapping.guardianName
          ? (row[config.mapping.guardianName] ?? "").trim().slice(0, 120)
          : "") || "-";

      const emergencyPhone =
        (config.mapping.emergencyPhone
          ? (row[config.mapping.emergencyPhone] ?? "").trim().slice(0, 32)
          : "") || "-";

      const status = config.mapping.status
        ? parseStatusValue(row[config.mapping.status])
        : "ACTIVE";

      const rawClassName = config.mapping.className
        ? (row[config.mapping.className] ?? "").trim()
        : "";
      let resolvedClassId: string | null = defaultClassId;
      if (rawClassName) {
        const matched = classLookup.get(normalizeLookupName(rawClassName));
        if (matched) {
          resolvedClassId = matched;
        } else {
          warnings.push(
            `${rowLabel} (${name}): kelas "${rawClassName}" tidak ditemukan di cakupan kelas.`,
          );
        }
      }

      if (isTeacher && !resolvedClassId) {
        if (actor.assignedClassIds.length === 1) {
          resolvedClassId = actor.assignedClassIds[0];
        } else {
          skippedCount += 1;
          warnings.push(
            `${rowLabel} (${name}): dilewati karena guru harus menempatkan murid ke kelas yang ditugaskan.`,
          );
          continue;
        }
      }

      const rowCustomData: Record<string, string> = {};
      for (const col of selectedExtraColumns) {
        const value = (row[col] ?? "").trim().slice(0, 500);
        if (value) {
          rowCustomData[col] = value;
        }
      }

      const existing = existingByNumber.get(studentNumber);
      if (existing) {
        if (config.duplicateStrategy === "skip") {
          skippedCount += 1;
          continue;
        }

        if (isTeacher) {
          const isInAssignedClass = existing.enrollments.some((enrollment) =>
            actor.assignedClassIds.includes(enrollment.classId),
          );
          if (!isInAssignedClass) {
            skippedCount += 1;
            warnings.push(
              `${rowLabel} (${name}): dilewati karena nomor induk ${studentNumber} terdaftar di kelas lain.`,
            );
            continue;
          }
        }

        const mergedStudentCustomData = {
          ...parseStudentCustomData(existing.customData),
          ...rowCustomData,
        };

        await tx.student.update({
          where: { schoolId_id: { schoolId, id: existing.id } },
          data: {
            name,
            ...(birthDate ? { birthDate } : {}),
            ...(config.mapping.guardianName ? { guardianName } : {}),
            ...(config.mapping.emergencyPhone ? { emergencyPhone } : {}),
            ...(config.mapping.status ? { status } : {}),
            customData: mergedStudentCustomData,
          },
        });

        if (resolvedClassId) {
          await tx.studentClassEnrollment.updateMany({
            where: {
              schoolId,
              studentId: existing.id,
              active: true,
              classId: { not: resolvedClassId },
            },
            data: { active: false },
          });
          await tx.studentClassEnrollment.upsert({
            where: {
              studentId_classId: {
                studentId: existing.id,
                classId: resolvedClassId,
              },
            },
            update: { active: true },
            create: {
              schoolId,
              studentId: existing.id,
              classId: resolvedClassId,
              active: true,
            },
          });
        }

        existing.customData = mergedStudentCustomData;
        updatedCount += 1;
        continue;
      }

      const created = await tx.student.create({
        data: {
          schoolId,
          studentNumber,
          name,
          birthDate,
          guardianName,
          emergencyPhone,
          customData: rowCustomData,
          status,
        },
        select: { id: true },
      });

      if (resolvedClassId) {
        await tx.studentClassEnrollment.create({
          data: {
            schoolId,
            studentId: created.id,
            classId: resolvedClassId,
            active: true,
          },
        });
      }

      existingByNumber.set(studentNumber, {
        id: created.id,
        studentNumber,
        customData: rowCustomData,
        enrollments: resolvedClassId ? [{ classId: resolvedClassId }] : [],
      });
      createdCount += 1;
    }

    await tx.school.update({
      where: { id: schoolId },
      data: { studentCustomColumns: mergedColumns },
    });

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "STUDENT_EXCEL_IMPORTED",
        entityType: "School",
        entityId: schoolId,
        metadata: {
          sheetName: sheet.name,
          createdCount: String(createdCount),
          updatedCount: String(updatedCount),
          skippedCount: String(skippedCount),
          extraColumns: selectedExtraColumns.join(",").slice(0, 200),
        },
      },
      tx,
    );

    return {
      createdCount,
      updatedCount,
      skippedCount,
      customColumns: mergedColumns,
      warnings: warnings.slice(0, 20),
    };
  });

  return result;
}
