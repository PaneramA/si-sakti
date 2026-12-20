import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/core/audit";
import { db } from "@/lib/core/db";
import {
  StudentExcelFormatError,
  buildStudentImportTemplateBuffer,
} from "@/lib/students/excel";
import {
  importStudentsFromSheet,
  studentImportConfigSchema,
} from "@/lib/students/import-service";
import {
  handleStudentImportRouteError,
  parseSpreadsheetFromFormData,
} from "@/lib/students/import-http";
import {
  StudentsAuthorizationError,
  parseStudentCustomColumns,
  requireStudentsContext,
} from "@/lib/students/students";

export async function GET() {
  try {
    await requireStudentsContext();
    const buffer = await buildStudentImportTemplateBuffer();

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="template-data-murid-sisakti.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleStudentImportRouteError(
      error,
      "Gagal mengunduh template Excel data murid.",
    );
  }
}

export async function POST(request: Request) {
  try {
    const access = await requireStudentsContext();
    if (!access.canManageStudents) {
      throw new StudentsAuthorizationError(
        "STUDENTS_MANAGE_REQUIRED",
        "Izin kelola Data murid diperlukan untuk mengimpor Excel.",
      );
    }

    const formData = await request.formData();
    const rawConfig = formData.get("config");
    if (typeof rawConfig !== "string" || !rawConfig.trim()) {
      throw new StudentExcelFormatError("Konfigurasi pemetaan kolom tidak ditemukan.");
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawConfig);
    } catch {
      throw new StudentExcelFormatError("Format konfigurasi pemetaan tidak valid.");
    }

    const config = studentImportConfigSchema.parse(parsedJson);
    const workbook = await parseSpreadsheetFromFormData(formData);
    const targetSheet = config.sheetName
      ? workbook.sheets.find((sheet) => sheet.name === config.sheetName)
      : workbook.sheets[0];

    if (!targetSheet) {
      throw new StudentExcelFormatError(
        "Sheet Excel yang dipilih tidak ditemukan dalam file.",
      );
    }

    const result = await importStudentsFromSheet(targetSheet, config);
    revalidatePath("/students");
    revalidatePath("/dashboard");

    return NextResponse.json({ result }, { status: 200 });
  } catch (error) {
    return handleStudentImportRouteError(
      error,
      "Gagal mengimpor data murid dari file Excel.",
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const access = await requireStudentsContext();
    if (!access.canManageStudents) {
      throw new StudentsAuthorizationError(
        "STUDENTS_MANAGE_REQUIRED",
        "Izin kelola Data murid diperlukan untuk mengubah kolom tambahan.",
      );
    }

    const { searchParams } = new URL(request.url);
    const columnName = (searchParams.get("column") ?? "").trim();
    if (!columnName) {
      throw new StudentExcelFormatError("Nama kolom yang akan dihapus wajib diisi.");
    }

    const customColumns = await db.$transaction(async (tx) => {
      const actor = await requireStudentsContext(tx);
      const schoolId = actor.membership.schoolId;
      const school = await tx.school.findUnique({
        where: { id: schoolId },
        select: { studentCustomColumns: true },
      });
      const current = parseStudentCustomColumns(school?.studentCustomColumns);
      const next = current.filter((col) => col !== columnName);

      if (next.length !== current.length) {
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
            metadata: { columnName },
          },
          tx,
        );
      }
      return next;
    });

    revalidatePath("/students");
    return NextResponse.json({ customColumns }, { status: 200 });
  } catch (error) {
    return handleStudentImportRouteError(
      error,
      "Gagal menghapus kolom tambahan murid.",
    );
  }
}
