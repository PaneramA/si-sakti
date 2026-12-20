import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("../../components/auth/logout-button", () => ({
  LogoutButton: () => <button>Keluar</button>,
}));

import { SchoolDashboard } from "../../components/dashboard/school-dashboard";

it("uses Indonesian module labels and links every active module", () => {
  const html = renderToStaticMarkup(
    <SchoolDashboard
      model={{
        kind: "school",
        schoolName: "TK Ceria",
        role: "TEACHER",
        allowedModules: ["DASHBOARD", "STUDENTS", "RPH", "FINANCE", "INVENTORY"],
      }}
      stats={{
        activeStudentCount: 12,
        classCount: 1,
        rphReadyOrDoneCount: 4,
        rphDraftCount: 1,
        unpaidBillsCount: 3,
        inventoryAttentionCount: 1,
        storageUsage: null,
      }}
    />,
  );

  expect(html).toContain("Data murid");
  expect(html).toContain("Keuangan");
  expect(html).toContain("Inventaris");
  expect(html).toContain("Pengaturan");
  expect(html).toContain("href=\"/students\"");
  expect(html).toContain("href=\"/rph\"");
  expect(html).toContain("href=\"/finance\"");
  expect(html).toContain("href=\"/inventory\"");
  expect(html).toContain("href=\"/school/settings\"");
  expect(html).not.toContain("Belum tersedia");
});
