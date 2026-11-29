import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { RphList, parseRphFilters } from "../../components/rph/rph-list";

const plans = [{ id: "plan-1", date: "2026-09-16", session: "Pagi", theme: "Lingkunganku", subtheme: "Kebun", status: "READY" as const, learningGroup: { id: "group-1", name: "Kelompok B" } }];
const groups = [{ id: "group-1", name: "Kelompok B" }];

describe("RPH list", () => {
  it("gives teachers direct edit, print and safe delete actions", () => {
    const html = renderToStaticMarkup(<RphList plans={plans} groups={groups} canManagePlan canManageSettings={false} />);
    for (const label of ["Kelompok B", "16 September 2026", "Lingkunganku", "Kebun", "Siap digunakan", "Ubah", "Hapus", "Cetak", "Buat RPH"]) expect(html).toContain(label);
    expect(html).toContain('href="/rph/plan-1"');
    expect(html).toContain('href="/rph/plan-1?print=1"');
    expect(html).not.toMatch(/setujui|persetujuan|approval/i);
  });

  it("gives principals view and settings controls, without teacher mutation controls", () => {
    const html = renderToStaticMarkup(<RphList plans={plans} groups={groups} canManagePlan={false} canManageSettings />);
    expect(html).toContain("Lihat");
    expect(html).toContain("Cetak");
    expect(html).toContain("Pengaturan RPH");
    expect(html).not.toMatch(/Buat RPH|Ubah|Hapus|Duplikasi|Arsipkan/);
  });

  it("does not offer delete for archived plans", () => {
    const html = renderToStaticMarkup(<RphList plans={[{ ...plans[0], status: "ARCHIVED" }]} groups={groups} canManagePlan canManageSettings={false} />);
    expect(html).toContain("Arsip");
    expect(html).toContain("Cetak");
    expect(html).not.toContain("Hapus");
  });

  it("keeps view-only teachers read-only and offers create only to managers in the empty state", () => {
    const html = renderToStaticMarkup(<RphList plans={[]} groups={groups} canManagePlan={false} canManageSettings={false} />);
    expect(html).toContain("Belum ada RPH");
    expect(html).not.toContain("/rph/new");
    expect(html).not.toContain("/rph/settings");
  });

  it("ignores arrays, unknown statuses, invalid dates and reversed periods", () => {
    expect(parseRphFilters({ status: "__proto__", learningGroupId: ["group-1"], from: "2026-02-30", to: "x" })).toEqual({});
    expect(parseRphFilters({ from: "2026-09-20", to: "2026-09-01" })).toEqual({});
    expect(parseRphFilters({ status: "READY", learningGroupId: " group-1 ", from: "2026-09-16" })).toEqual({ status: "READY", learningGroupId: "group-1", from: new Date("2026-09-16T00:00:00.000Z") });
  });
});
