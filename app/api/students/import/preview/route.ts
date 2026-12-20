import { NextResponse } from "next/server";

import {
  handleStudentImportRouteError,
  parseSpreadsheetFromFormData,
} from "@/lib/students/import-http";
import {
  StudentsAuthorizationError,
  requireStudentsContext,
} from "@/lib/students/students";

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
    const workbook = await parseSpreadsheetFromFormData(formData);

    return NextResponse.json({
      fileName: workbook.fileName,
      sheets: workbook.sheets.map((sheet) => ({
        name: sheet.name,
        rowCount: sheet.rows.length,
        headers: sheet.headers,
        suggestedMapping: sheet.suggestedMapping,
        suggestedExtraColumns: sheet.suggestedExtraColumns,
        previewRows: sheet.rows.slice(0, 5),
      })),
    });
  } catch (error) {
    return handleStudentImportRouteError(
      error,
      "Gagal membaca file Excel. Pastikan format file benar.",
    );
  }
}
