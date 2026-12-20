import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { MembershipRequiredError } from "../core/school-context";
import {
  StudentExcelFormatError,
  parseSpreadsheetBuffer,
  type ParsedSpreadsheetWorkbook,
} from "./excel";
import {
  StudentsAuthorizationError,
  StudentsRecordNotFoundError,
} from "./students";

export const MAX_STUDENT_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB

export async function parseSpreadsheetFromFormData(
  formData: FormData,
): Promise<ParsedSpreadsheetWorkbook> {
  const rawFile = formData.get("file");
  if (!(rawFile instanceof File) || rawFile.size === 0) {
    throw new StudentExcelFormatError(
      "Pilih berkas Excel (.xlsx) atau CSV (.csv) yang valid.",
    );
  }
  if (rawFile.size > MAX_STUDENT_IMPORT_BYTES) {
    throw new StudentExcelFormatError(
      "Ukuran file terlalu besar. Maksimal 10 MB per unggahan.",
    );
  }

  const buffer = Buffer.from(await rawFile.arrayBuffer());
  return parseSpreadsheetBuffer(buffer, rawFile.name || "import.xlsx");
}

export function handleStudentImportRouteError(
  error: unknown,
  fallbackMessage: string,
) {
  if (error instanceof Error && error.name === "SessionRequiredError") {
    return NextResponse.json(
      { error: "Sesi login diperlukan." },
      { status: 401 },
    );
  }
  if (
    error instanceof StudentsAuthorizationError ||
    error instanceof MembershipRequiredError
  ) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  if (
    error instanceof StudentExcelFormatError ||
    error instanceof StudentsRecordNotFoundError
  ) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message ?? "Konfigurasi impor tidak valid." },
      { status: 400 },
    );
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
