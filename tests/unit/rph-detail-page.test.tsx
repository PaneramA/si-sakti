import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRphAccess: vi.fn(),
  getRphEditorData: vi.fn(),
}));

vi.mock("../../lib/rph", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/rph")>()),
  getRphAccess: mocks.getRphAccess,
  getRphEditorData: mocks.getRphEditorData,
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("not found"); }),
  redirect: vi.fn(() => { throw new Error("redirect"); }),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

import RphPlanPage from "../../app/(protected)/rph/[id]/page";

describe("archived RPH detail page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRphAccess.mockResolvedValue({});
    mocks.getRphEditorData.mockResolvedValue({
      canEditPlan: true,
      groups: [{ id: "group-1", name: "Kelompok B" }],
      objectives: [{ id: "objective-1", code: "JD-01", title: "Mengenal lingkungan" }],
      templates: [],
      plan: {
        id: "plan-archived",
        schoolId: "school-1",
        learningGroupId: "group-1",
        creatorMembershipId: "membership-1",
        templateId: null,
        date: new Date("2026-09-16T00:00:00.000Z"),
        session: "Pagi",
        planLabel: "RPH",
        theme: "Kebun sekolah",
        subtheme: "Tanaman tomat",
        durationMinutes: 90,
        opening: "Salam dan doa",
        mainActivities: "Mengamati tanaman",
        closing: "Bercerita",
        materials: "Tanaman",
        assessmentFocus: "Rasa ingin tahu",
        assessmentTechniques: "Observasi",
        status: "ARCHIVED",
        reflectionSuccess: null,
        reflectionResponse: null,
        reflectionFollowUp: null,
        learningGroup: { id: "group-1", name: "Kelompok B", ageBand: "5-6 tahun" },
        template: null,
        creatorMembership: { user: { id: "user-1", name: "Bu Ani" } },
        objectives: [{ objective: { id: "objective-1", code: "JD-01", title: "Mengenal lingkungan" } }],
      },
    });
  });

  it("keeps archived content printable without rendering mutation controls", async () => {
    const html = renderToStaticMarkup(
      await RphPlanPage({ params: Promise.resolve({ id: "plan-archived" }) }),
    );

    for (const text of ["Kebun sekolah", "Arsip", "Cetak / Simpan PDF"]) {
      expect(html).toContain(text);
    }
    expect(html).not.toMatch(
      /Editor RPH|Simpan draf|Tandai siap digunakan|Tandai selesai|Simpan refleksi|Duplikasi RPH|Arsipkan RPH/,
    );
  });
});
