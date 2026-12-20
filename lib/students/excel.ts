import ExcelJS from "exceljs";

export type StudentCoreField =
  | "studentNumber"
  | "name"
  | "birthDate"
  | "guardianName"
  | "emergencyPhone"
  | "className"
  | "status";

export type StudentColumnMapping = Partial<Record<StudentCoreField, string | null>>;

export type ParsedSpreadsheetSheet = {
  name: string;
  headers: string[];
  rows: Array<Record<string, string>>;
  suggestedMapping: StudentColumnMapping;
  suggestedExtraColumns: string[];
};

export type ParsedSpreadsheetWorkbook = {
  fileName: string;
  sheets: ParsedSpreadsheetSheet[];
};

export class StudentExcelFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StudentExcelFormatError";
  }
}

const MAX_ROWS_PER_SHEET = 2000;
const MAX_COLUMNS_PER_SHEET = 40;

const INDONESIAN_MONTHS: Record<string, number> = {
  januari: 1,
  jan: 1,
  january: 1,
  februari: 2,
  feb: 2,
  pebruari: 2,
  february: 2,
  maret: 3,
  mar: 3,
  march: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  june: 6,
  juli: 7,
  jul: 7,
  july: 7,
  agustus: 8,
  agu: 8,
  agt: 8,
  aug: 8,
  august: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  october: 10,
  november: 11,
  nov: 11,
  nopember: 11,
  nop: 11,
  desember: 12,
  des: 12,
  dec: 12,
  december: 12,
};

function normalizeHeaderKey(header: string): string {
  return header
    .toLowerCase()
    .replace(/[._/()-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRowNumberHeader(header: string): boolean {
  const normalized = normalizeHeaderKey(header);
  return normalized === "no" || normalized === "nomor" || normalized === "#";
}

function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeValidUtcDate(year: number, month: number, day: number): Date | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function parseFlexibleBirthDate(raw: string | Date | number | null | undefined): Date | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return makeValidUtcDate(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 1 || raw > 90000) return null;
    const ms = Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000;
    const date = new Date(ms);
    return makeValidUtcDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  let text = String(raw).trim();
  if (!text || text === "-") return null;

  // Handle "Jakarta, 14 Maret 2021" or "Bandung, 14-03-2021"
  if (text.includes(",")) {
    const parts = text.split(",");
    const candidate = parts[parts.length - 1]?.trim();
    if (candidate) {
      const parsedTail = parseFlexibleBirthDate(candidate);
      if (parsedTail) return parsedTail;
    }
  }

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(text);
  if (isoMatch) {
    return makeValidUtcDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(text);
  if (dmyMatch) {
    const part1 = Number(dmyMatch[1]);
    const part2 = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) {
      year += year >= 50 ? 1900 : 2000;
    }
    // Prefer DD/MM/YYYY (Indonesian standard), fallback to MM/DD/YYYY if month > 12
    if (part2 <= 12) {
      return makeValidUtcDate(year, part2, part1);
    }
    if (part1 <= 12) {
      return makeValidUtcDate(year, part1, part2);
    }
    return null;
  }

  // "14 Maret 2021" or "14 Mar 2021"
  const wordMatch = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(text);
  if (wordMatch) {
    const day = Number(wordMatch[1]);
    const month = INDONESIAN_MONTHS[wordMatch[2].toLowerCase()];
    const year = Number(wordMatch[3]);
    if (month) {
      return makeValidUtcDate(year, month, day);
    }
  }

  // Excel serial number passed as string e.g. "44269"
  if (/^\d{4,5}$/.test(text)) {
    return parseFlexibleBirthDate(Number(text));
  }

  text = text.replace(/\s+/g, " ");
  const fallback = new Date(text);
  if (!Number.isNaN(fallback.getTime())) {
    return makeValidUtcDate(
      fallback.getUTCFullYear(),
      fallback.getUTCMonth() + 1,
      fallback.getUTCDate(),
    );
  }

  return null;
}

export function detectColumnMapping(headers: string[]): {
  suggestedMapping: StudentColumnMapping;
  suggestedExtraColumns: string[];
} {
  const mapping: StudentColumnMapping = {};
  const mappedHeaders = new Set<string>();

  const claim = (field: StudentCoreField, header: string) => {
    if (!mapping[field] && !mappedHeaders.has(header)) {
      mapping[field] = header;
      mappedHeaders.add(header);
    }
  };

  // Pass 1: Specific multi-word or unambiguous headers first
  for (const header of headers) {
    const key = normalizeHeaderKey(header);
    if (!key) continue;

    if (
      key === "nis" ||
      key === "nisn" ||
      key === "nomor induk" ||
      key === "no induk" ||
      key === "nomor induk siswa" ||
      key === "nomor induk murid" ||
      key === "id murid" ||
      key === "id siswa" ||
      key === "kode siswa" ||
      key === "student number"
    ) {
      claim("studentNumber", header);
      continue;
    }

    if (
      key.includes("tanggal lahir") ||
      key.includes("tgl lahir") ||
      key === "ttl" ||
      key.includes("tempat tanggal lahir") ||
      key.includes("birth date") ||
      key === "birthdate" ||
      key === "dob"
    ) {
      claim("birthDate", header);
      continue;
    }

    if (
      key.includes("nama wali") ||
      key === "wali" ||
      key.includes("wali murid") ||
      key.includes("orang tua") ||
      key.includes("ortu") ||
      key === "nama ayah" ||
      key === "nama ibu" ||
      key === "ayah" ||
      key === "ibu" ||
      key === "guardian" ||
      key === "guardian name"
    ) {
      claim("guardianName", header);
      continue;
    }

    if (
      key.includes("kontak") ||
      key.includes("telepon") ||
      key.includes("telp") ||
      key === "no hp" ||
      key === "hp" ||
      key === "whatsapp" ||
      key === "wa" ||
      key === "no wa" ||
      key.includes("nomor hp") ||
      key.includes("phone")
    ) {
      claim("emergencyPhone", header);
      continue;
    }

    if (
      key === "kelas" ||
      key === "kelas aktif" ||
      key === "kelompok" ||
      key === "kelompok belajar" ||
      key === "rombel" ||
      key === "class" ||
      key === "class name"
    ) {
      claim("className", header);
      continue;
    }

    if (key === "status" || key === "status murid" || key === "status siswa") {
      claim("status", header);
      continue;
    }
  }

  // Pass 2: Name column (after guardian & nickname columns won't collide cleanly)
  for (const header of headers) {
    if (mappedHeaders.has(header)) continue;
    const key = normalizeHeaderKey(header);
    if (
      key === "nama" ||
      key === "nama lengkap" ||
      key === "nama murid" ||
      key === "nama siswa" ||
      key === "nama peserta didik" ||
      key === "nama anak" ||
      key === "name" ||
      key === "student name" ||
      (key.includes("nama") &&
        !key.includes("wali") &&
        !key.includes("orang tua") &&
        !key.includes("ortu") &&
        !key.includes("ayah") &&
        !key.includes("ibu") &&
        !key.includes("panggilan") &&
        !key.includes("kelas"))
    ) {
      claim("name", header);
    }
  }

  const suggestedExtraColumns = headers.filter(
    (header) => !mappedHeaders.has(header) && !isRowNumberHeader(header),
  );

  return { suggestedMapping: mapping, suggestedExtraColumns };
}

function cellValueToString(raw: ExcelJS.CellValue): string {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date) {
    return formatUtcDate(raw);
  }
  if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") {
    return String(raw).trim();
  }
  if (typeof raw === "object") {
    if ("richText" in raw && Array.isArray(raw.richText)) {
      return raw.richText.map((item) => item.text).join("").trim();
    }
    if ("result" in raw && raw.result !== undefined) {
      return cellValueToString(raw.result as ExcelJS.CellValue);
    }
    if ("text" in raw && typeof raw.text === "string") {
      return raw.text.trim();
    }
    if ("hyperlink" in raw && typeof raw.hyperlink === "string") {
      return raw.hyperlink.trim();
    }
  }
  return "";
}

function buildUniqueHeaders(rawHeaders: string[]): Array<{ colIndex: number; header: string }> {
  const used = new Map<string, number>();
  const result: Array<{ colIndex: number; header: string }> = [];

  for (let i = 0; i < rawHeaders.length && result.length < MAX_COLUMNS_PER_SHEET; i += 1) {
    const base = rawHeaders[i]?.trim() ?? "";
    if (!base) continue;

    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    const header = count === 1 ? base : `${base} (${count})`;
    result.push({ colIndex: i, header: header.slice(0, 80) });
  }

  return result;
}

function detectCsvDelimiter(sample: string): string {
  const firstLine = sample.split(/\r?\n/)[0] ?? "";
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;

  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ",") commas += 1;
    else if (!inQuotes && ch === ";") semicolons += 1;
  }

  return semicolons > commas ? ";" : ",";
}

function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const delimiter = detectCsvDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(field.trim());
      field = "";
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function matrixToSheet(name: string, matrix: string[][]): ParsedSpreadsheetSheet | null {
  if (matrix.length === 0) return null;

  // Find real header row among top 8 rows (skips school banner/title rows with only 1 cell)
  let headerRowIdx = 0;
  let bestNonEmpty = 0;
  const scanLimit = Math.min(8, matrix.length);
  for (let i = 0; i < scanLimit; i += 1) {
    const nonEmptyCount = matrix[i].filter((cell) => cell.trim().length > 0).length;
    if (nonEmptyCount >= 2 && nonEmptyCount > bestNonEmpty) {
      bestNonEmpty = nonEmptyCount;
      headerRowIdx = i;
      // Stop right away if first row already looks like a real multi-column table header
      if (i === 0 && nonEmptyCount >= 2) break;
    }
  }

  const rawHeaders = matrix[headerRowIdx] ?? [];
  const headerDefs = buildUniqueHeaders(rawHeaders);
  if (headerDefs.length === 0) return null;

  const headers = headerDefs.map((item) => item.header);
  const rows: Array<Record<string, string>> = [];

  for (let r = headerRowIdx + 1; r < matrix.length && rows.length < MAX_ROWS_PER_SHEET; r += 1) {
    const line = matrix[r];
    if (!line) continue;

    const record: Record<string, string> = {};
    let hasData = false;
    for (const def of headerDefs) {
      const value = (line[def.colIndex] ?? "").trim();
      record[def.header] = value;
      if (value) hasData = true;
    }
    if (hasData) rows.push(record);
  }

  if (rows.length === 0) return null;

  const { suggestedMapping, suggestedExtraColumns } = detectColumnMapping(headers);
  return {
    name,
    headers,
    rows,
    suggestedMapping,
    suggestedExtraColumns,
  };
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  fileName: string,
): Promise<ParsedSpreadsheetWorkbook> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xls")) {
    throw new StudentExcelFormatError(
      "Format .xls lama belum didukung. Simpan file Excel sebagai .xlsx atau .csv lalu unggah ulang.",
    );
  }

  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = buffer.toString("utf8");
    const matrix = parseCsvMatrix(text);
    const sheet = matrixToSheet("CSV", matrix);
    if (!sheet) {
      throw new StudentExcelFormatError(
        "File CSV kosong atau tidak memiliki baris header dan data murid.",
      );
    }
    return { fileName, sheets: [sheet] };
  }

  if (!lower.endsWith(".xlsx") && !lower.endsWith(".xlsm")) {
    throw new StudentExcelFormatError(
      "Format file harus .xlsx atau .csv.",
    );
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw new StudentExcelFormatError(
      "File Excel tidak dapat dibaca. Pastikan file .xlsx tidak rusak atau terkunci kata sandi.",
    );
  }

  const sheets: ParsedSpreadsheetSheet[] = [];

  for (const worksheet of workbook.worksheets) {
    const matrix: string[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (excelRow) => {
      if (matrix.length >= MAX_ROWS_PER_SHEET + 10) return;
      const values: string[] = [];
      const colCount = Math.min(excelRow.cellCount, MAX_COLUMNS_PER_SHEET + 10);
      for (let col = 1; col <= colCount; col += 1) {
        values.push(cellValueToString(excelRow.getCell(col).value));
      }
      if (values.some((v) => v.length > 0)) {
        matrix.push(values);
      }
    });

    const parsedSheet = matrixToSheet(worksheet.name, matrix);
    if (parsedSheet) sheets.push(parsedSheet);
  }

  if (sheets.length === 0) {
    throw new StudentExcelFormatError(
      "Workbook Excel tidak memiliki sheet dengan header dan data murid yang terbaca.",
    );
  }

  return { fileName, sheets };
}

export async function buildStudentImportTemplateBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Data Murid");

  sheet.columns = [
    { header: "NIS", key: "nis", width: 16 },
    { header: "Nama Lengkap", key: "name", width: 24 },
    { header: "Tanggal Lahir", key: "birthDate", width: 16 },
    { header: "Kelas", key: "className", width: 18 },
    { header: "Nama Wali", key: "guardianName", width: 22 },
    { header: "Kontak Darurat", key: "emergencyPhone", width: 18 },
    { header: "Nama Panggilan", key: "nickname", width: 18 },
    { header: "Alamat", key: "address", width: 28 },
    { header: "Catatan Alergi", key: "allergy", width: 22 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F5C58" },
  };

  sheet.addRow({
    nis: "2026-101",
    name: "Nadia Putri",
    birthDate: "2021-04-12",
    className: "Kelompok B1",
    guardianName: "Ibu Rina",
    emergencyPhone: "081234567890",
    nickname: "Nadia",
    address: "Jl. Melati No. 12",
    allergy: "Tidak ada",
  });

  sheet.addRow({
    nis: "2026-102",
    name: "Rafi Ramadhan",
    birthDate: "22/08/2021",
    className: "Kelompok B1",
    guardianName: "Pak Hendra",
    emergencyPhone: "081398765432",
    nickname: "Rafi",
    address: "Jl. Kenanga No. 5",
    allergy: "Debu & kacang",
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
