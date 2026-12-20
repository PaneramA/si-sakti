import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("../../app/(protected)/students/actions", () => ({
  saveAcademicYear: vi.fn(),
  saveSchoolClass: vi.fn(),
  setClassTeachers: vi.fn(),
  saveStudent: vi.fn(),
}));

import { ClassesSettings } from "../../components/students/classes-settings";
import { StudentsView } from "../../components/students/students-view";
import { calculateAgeLabel } from "../../lib/students/students";

describe("Students and classes UI", () => {
  it("calculates Indonesian age labels accurately", () => {
    const birth = new Date("2021-03-14T00:00:00.000Z");
    const ref = new Date("2026-11-29T00:00:00.000Z");
    expect(calculateAgeLabel(birth, ref)).toBe("5 thn 8 bln");
  });

  it("renders StudentsView with RPH link and hides edit controls in VIEW mode", () => {
    const html = renderToStaticMarkup(
      <StudentsView
        canManageClasses={false}
        canManageStudents={false}
        classes={[
          {
            id: "cls-1",
            name: "Kelompok B1",
            ageBand: "5–6 tahun",
            academicYearId: "ay-1",
            academicYearName: "2026/2027",
            academicYearActive: true,
            learningGroupId: "grp-1",
            learningGroupName: "Kelompok B",
            teacherNames: ["Guru TK Ceria"],
            activeStudentCount: 1,
          },
        ]}
        filters={{}}
        isTeacher={true}
        students={[
          {
            id: "stu-1",
            studentNumber: "2026-001",
            name: "Alya Putri",
            birthDate: "2021-03-14",
            ageLabel: "5 thn 8 bln",
            guardianName: "Siti Rahma",
            emergencyPhone: "081234567890",
            status: "ACTIVE",
            activeClass: {
              classId: "cls-1",
              className: "Kelompok B1",
              academicYearName: "2026/2027",
            },
          },
        ]}
      />,
    );

    expect(html).toContain("Data murid dan kelas");
    expect(html).toContain("Alya Putri");
    expect(html).toContain("/rph?learningGroupId=grp-1");
    expect(html).toContain("Lihat saja");
    expect(html).not.toContain("Tambah murid");
    expect(html).not.toContain("Import Excel");
  });

  it("renders dynamic Excel custom columns and student customData cleanly", () => {
    const html = renderToStaticMarkup(
      <StudentsView
        canManageClasses={true}
        canManageStudents={true}
        classes={[]}
        customColumns={["Nama Panggilan", "Alergi"]}
        filters={{}}
        isTeacher={false}
        students={[
          {
            id: "stu-2",
            studentNumber: "IMP-2026-001",
            name: "Nadia Putri",
            birthDate: null,
            ageLabel: "Usia belum diisi",
            guardianName: "-",
            emergencyPhone: "-",
            customData: { "Nama Panggilan": "Nadia", Alergi: "Kacang" },
            status: "ACTIVE",
            activeClass: null,
          },
        ]}
      />,
    );

    expect(html).toContain("Import Excel");
    expect(html).toContain("Nama Panggilan");
    expect(html).toContain("Alergi");
    expect(html).toContain("Kacang");
    expect(html).toContain("Usia belum diisi");
  });

  it("renders ClassesSettings forms and linked learning groups", () => {
    const html = renderToStaticMarkup(
      <ClassesSettings
        academicYears={[
          {
            id: "ay-1",
            name: "2026/2027",
            startsAt: "2026-07-13",
            endsAt: "2027-06-25",
            isActive: true,
            classCount: 1,
          },
        ]}
        classes={[
          {
            id: "cls-1",
            name: "Kelompok B1",
            ageBand: "5–6 tahun",
            academicYearId: "ay-1",
            academicYearName: "2026/2027",
            academicYearActive: true,
            learningGroupId: "grp-1",
            learningGroupName: "Kelompok B",
            activeStudentCount: 2,
            teachers: [],
          },
        ]}
        learningGroups={[{ id: "grp-1", name: "Kelompok B", ageBand: "5–6 tahun" }]}
        teachers={[{ membershipId: "m-1", name: "Guru TK Ceria", email: "teacher@tk-ceria.test" }]}
      />,
    );

    expect(html).toContain("Tahun ajaran dan kelas");
    expect(html).toContain("Kelompok B1");
    expect(html).toContain("Kelompok RPH: Kelompok B");
    expect(html).toContain("Simpan guru kelas");
  });
});
