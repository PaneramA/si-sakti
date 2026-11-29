import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("../../components/auth/logout-button", () => ({
  LogoutButton: () => <button>Keluar</button>,
}));

import { SchoolDashboard } from "../../components/dashboard/school-dashboard";

it("uses Indonesian module labels and marks deferred destinations unavailable", () => {
  const html = renderToStaticMarkup(<SchoolDashboard model={{
    kind: "school",
    schoolName: "TK Ceria",
    role: "TEACHER",
    allowedModules: ["DASHBOARD", "STUDENTS", "FINANCE", "INVENTORY"],
  }} />);

  expect(html).toContain("Data murid");
  expect(html).toContain("Keuangan");
  expect(html).toContain("Inventaris");
  expect(html).not.toContain("href=\"#students\"");
  expect(html).not.toContain("href=\"#finance\"");
  expect(html).toContain("Belum tersedia");
});
