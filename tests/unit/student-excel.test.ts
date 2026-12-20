import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import {
  StudentExcelFormatError,
  buildStudentImportTemplateBuffer,
  detectColumnMapping,
  parseFlexibleBirthDate,
  parseSpreadsheetBuffer,
} from "../../lib/students/excel";

describe("Student Excel parser and flexible mapping", () => {
  it("parses xlsx workbooks including custom dynamic columns and skipped title rows", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Data Siswa");
    sheet.addRow(["DAFTAR PESERTA DIDIK TK CERIA"]);
    sheet.addRow([
      "No",
      "NIS",
      "Nama Lengkap",
      "Tanggal Lahir",
      "Nama Wali",
      "No. HP",
      "Nama Panggilan",
      "Alamat Rumah",
      "Alergi Makanan",
    ]);
    sheet.addRow([
      1,
      "2026-201",
      "Zara Aulia",
      "14/03/2021",
      "Ibu Maya",
      "081234560001",
      "Zara",
      "Jl. Anggrek 4",
      "Kacang",
    ]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const parsed = await parseSpreadsheetBuffer(buffer, "daftar-siswa.xlsx");
    expect(parsed.sheets).toHaveLength(1);
    const firstSheet = parsed.sheets[0];

    expect(firstSheet.name).toBe("Data Siswa");
    expect(firstSheet.suggestedMapping).toEqual({
      studentNumber: "NIS",
      name: "Nama Lengkap",
      birthDate: "Tanggal Lahir",
      guardianName: "Nama Wali",
      emergencyPhone: "No. HP",
    });
    expect(firstSheet.suggestedExtraColumns).toEqual([
      "Nama Panggilan",
      "Alamat Rumah",
      "Alergi Makanan",
    ]);
    expect(firstSheet.rows).toHaveLength(1);
    expect(firstSheet.rows[0]["Nama Panggilan"]).toBe("Zara");
    expect(firstSheet.rows[0]["Alergi Makanan"]).toBe("Kacang");
  });

  it("parses Indonesian semicolon-delimited CSV files cleanly", async () => {
    const csv = [
      "\uFEFFNama Murid;Kelas;Hobi;Catatan Khusus",
      "Raka Pratama;Kelompok B1;Menggambar;Kidung pagi",
      '"Siti, Nur";Kelompok A;Menari;"Alergi debu; ringan"',
    ].join("\n");

    const parsed = await parseSpreadsheetBuffer(Buffer.from(csv, "utf8"), "murid.csv");
    expect(parsed.sheets[0].suggestedMapping).toEqual({
      name: "Nama Murid",
      className: "Kelas",
    });
    expect(parsed.sheets[0].suggestedExtraColumns).toEqual(["Hobi", "Catatan Khusus"]);
    expect(parsed.sheets[0].rows[1]).toMatchObject({
      "Nama Murid": "Siti, Nur",
      "Catatan Khusus": "Alergi debu; ringan",
    });
  });

  it("parses Indonesian, ISO, comma-prefixed, and Excel serial birth dates", () => {
    expect(parseFlexibleBirthDate("2021-03-14")?.toISOString().slice(0, 10)).toBe(
      "2021-03-14",
    );
    expect(parseFlexibleBirthDate("14/03/2021")?.toISOString().slice(0, 10)).toBe(
      "2021-03-14",
    );
    expect(parseFlexibleBirthDate("Jakarta, 14 Maret 2021")?.toISOString().slice(0, 10)).toBe(
      "2021-03-14",
    );
    expect(parseFlexibleBirthDate("44269")?.toISOString().slice(0, 10)).toBe(
      "2021-03-14",
    );
    expect(parseFlexibleBirthDate("tidak valid")).toBeNull();
  });

  it("does not confuse Nama Panggilan or Nama Wali with Nama Lengkap", () => {
    const detected = detectColumnMapping([
      "Nama Panggilan",
      "Nama Wali",
      "Nama Anak",
      "Alergi",
    ]);
    expect(detected.suggestedMapping.guardianName).toBe("Nama Wali");
    expect(detected.suggestedMapping.name).toBe("Nama Anak");
    expect(detected.suggestedExtraColumns).toEqual(["Nama Panggilan", "Alergi"]);
  });

  it("rejects legacy .xls files with clear Indonesian guidance", async () => {
    await expect(
      parseSpreadsheetBuffer(Buffer.from("dummy"), "lama.xls"),
    ).rejects.toBeInstanceOf(StudentExcelFormatError);
  });

  it("builds a readable xlsx import template buffer", async () => {
    const templateBuffer = await buildStudentImportTemplateBuffer();
    const parsed = await parseSpreadsheetBuffer(templateBuffer, "template.xlsx");
    expect(parsed.sheets[0].rows.length).toBeGreaterThanOrEqual(2);
    expect(parsed.sheets[0].suggestedExtraColumns).toEqual([
      "Nama Panggilan",
      "Alamat",
      "Catatan Alergi",
    ]);
  });
});
