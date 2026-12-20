import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../app/(protected)/school/settings/actions", () => ({
  saveSchoolIdentityAction: vi.fn(),
  saveOwnProfileAction: vi.fn(),
  changeOwnPasswordAction: vi.fn(),
}));
vi.mock("../../app/(protected)/school/users/actions", () => ({
  createTeacher: vi.fn(),
  resetTeacherPassword: vi.fn(),
  updateModulePermission: vi.fn(),
}));

import { SchoolSettingsView } from "../../components/settings/school-settings-view";
import type { SchoolGeneralSettingsData } from "../../lib/core/school-settings";

const principalData: SchoolGeneralSettingsData = {
  role: "PRINCIPAL",
  schoolId: "school-1",
  schoolName: "TK Ceria",
  schoolLogoFile: { id: "logo-1", originalName: "logo.png" },
  user: {
    id: "user-1",
    name: "Hj. Aminah",
    email: "principal@tk-ceria.test",
  },
  letterhead: {
    schoolName: "TK Ceria",
    letterheadSubtitle: "YAYASAN CERIA",
    address: "Jl. Melati No. 1",
    phone: "022-123",
    email: "info@tk-ceria.test",
    npsn: "20265432",
    principalName: "Hj. Aminah",
    logoFile: { id: "logo-1", originalName: "logo.png" },
  },
  teachers: [
    {
      id: "m-teacher-1",
      name: "Ibu Sari",
      email: "guru@tk-ceria.test",
      permissions: { DASHBOARD: "VIEW", RPH: "MANAGE" },
      assignedClassLabels: ["Kelompok B (2026/2027)"],
    },
  ],
  storageUsage: {
    usedBytes: 1024 * 1024,
    quotaBytes: 1024 * 1024 * 1024,
    fileCount: 3,
    percentUsed: 1,
    nearQuotaWarning: false,
  },
};

describe("SchoolSettingsView", () => {
  it("renders all 3 tabs for principal and supports switching to Pengguna & Akun and Lainnya", async () => {
    const html = renderToStaticMarkup(
      <SchoolSettingsView data={principalData} initialTab="profil" />,
    );
    expect(html).toContain("Profil &amp; Logo");
    expect(html).toContain("Pengguna &amp; Akun");
    expect(html).toContain("Lainnya");
    expect(html).toContain("Nama sekolah");
    expect(html).toContain("TK Ceria");

    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(<SchoolSettingsView data={principalData} initialTab="profil" />);
      });

      const usersTab = Array.from(container.querySelectorAll("button")).find((btn) =>
        btn.textContent?.includes("Pengguna & Akun"),
      )!;
      await act(async () => usersTab.click());
      expect(container.textContent).toContain("Ibu Sari");
      expect(container.textContent).toContain("Reset kata sandi guru");
      expect(container.textContent).toContain("Ubah kata sandi");

      const otherTab = Array.from(container.querySelectorAll("button")).find((btn) =>
        btn.textContent?.includes("Lainnya"),
      )!;
      await act(async () => otherTab.click());
      expect(container.textContent).toContain("Penyimpanan berkas");
      expect(container.querySelector('a[href="/rph/settings"]')).not.toBeNull();
      expect(container.querySelector('a[href="/students/classes"]')).not.toBeNull();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("restricts teachers to read-only school summary and Akun Saya", () => {
    const teacherData: SchoolGeneralSettingsData = {
      ...principalData,
      role: "TEACHER",
      user: { id: "user-2", name: "Ibu Sari", email: "guru@tk-ceria.test" },
      letterhead: null,
      teachers: [],
      storageUsage: null,
    };

    const html = renderToStaticMarkup(<SchoolSettingsView data={teacherData} />);
    expect(html).toContain("Akun saya");
    expect(html).toContain("Ubah kata sandi");
    expect(html).toContain("TK Ceria");
    expect(html).not.toContain("Reset kata sandi guru");
    expect(html).not.toContain('name="schoolName"');
    expect(html).not.toContain("Penyimpanan berkas");
  });
});
