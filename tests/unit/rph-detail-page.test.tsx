import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRphEditorData: vi.fn(),
}));

vi.mock("../../components/dashboard/school-page-shell", () => ({
  SchoolPageShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("../../lib/rph/rph", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/rph/rph")>()),
  getRphEditorData: mocks.getRphEditorData,
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("not found"); }),
  redirect: vi.fn(() => { throw new Error("redirect"); }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import RphPlanPage from "../../app/(protected)/rph/[id]/page";

describe("RPH detail page workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRphEditorData.mockResolvedValue({
      canEditPlan: false,
      groups: [{ id: "group-1", name: "Kelompok B" }],
      objectives: [{ id: "objective-1", code: "JD-01", title: "Mengenal lingkungan" }],
      templates: [],
      plan: {
        id: "plan-readonly",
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
        status: "DONE",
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

  it("keeps read-only plan content printable without rendering mutation controls", async () => {
    const html = renderToStaticMarkup(
      await RphPlanPage({ params: Promise.resolve({ id: "plan-readonly" }) }),
    );

    for (const text of ["Kebun sekolah", "Selesai", "Cetak / Simpan PDF"]) {
      expect(html).toContain(text);
    }
    expect(html).not.toMatch(
      /Editor RPH|Simpan draf|Tandai siap digunakan|Tandai selesai|Simpan refleksi|Duplikasi RPH|Hapus RPH/,
    );
    expect(html).not.toContain(">Edit<");
  });

  it("opens READY plans in preview mode first with an Edit button inside the preview", async () => {
    const baseData = await mocks.getRphEditorData();
    mocks.getRphEditorData.mockResolvedValue({
      ...baseData,
      canEditPlan: true,
      plan: { ...baseData.plan, id: "plan-ready", status: "READY" },
    });

    const previewHtml = renderToStaticMarkup(
      await RphPlanPage({ params: Promise.resolve({ id: "plan-ready" }) }),
    );
    expect(previewHtml).toContain("Siap digunakan");
    expect(previewHtml).toContain("Cetak / Simpan PDF");
    expect(previewHtml).toContain(">Edit<");
    expect(previewHtml).not.toContain("Editor RPH");

    const editingHtml = renderToStaticMarkup(
      await RphPlanPage({
        params: Promise.resolve({ id: "plan-ready" }),
        searchParams: Promise.resolve({ edit: "1" }),
      }),
    );
    expect(editingHtml).toContain("Editor RPH");
    expect(editingHtml).toContain("Tutup editor");
    expect(editingHtml).toContain("Edit RPH");
    expect(editingHtml).toContain("Pratinjau");
    expect(editingHtml).toMatch(/id="rph-editor-column"[^>]*min-w-0|class="[^"]*min-w-0[^"]*"[^>]*id="rph-editor-column"/);
  });

  it("renders Duplikat on peer read-only detail view for MANAGE teachers and Pindah kelompok for principals", async () => {
    const baseData = await mocks.getRphEditorData();
    mocks.getRphEditorData.mockResolvedValueOnce({
      ...baseData,
      canEditPlan: false,
      access: {
        canManagePlan: true,
        canManageSettings: false,
        membershipId: "mem-peer",
        level: "MANAGE",
      },
      plan: { ...baseData.plan, id: "plan-peer", status: "DONE" },
    });

    const peerTeacherHtml = renderToStaticMarkup(
      await RphPlanPage({ params: Promise.resolve({ id: "plan-peer" }) }),
    );
    expect(peerTeacherHtml).toContain("Duplikat");
    expect(peerTeacherHtml).not.toContain(">Edit<");
    expect(peerTeacherHtml).not.toContain("Pindah kelompok");

    mocks.getRphEditorData.mockResolvedValueOnce({
      ...baseData,
      canEditPlan: false,
      access: {
        canManagePlan: false,
        canManageSettings: true,
        membershipId: "mem-principal",
        level: "MANAGE",
      },
      groups: [
        { id: "group-0", name: "Inklusi" },
        { id: "group-1", name: "Kelompok B" },
      ],
      plan: { ...baseData.plan, id: "plan-peer", status: "DONE" },
    });

    const principalHtml = renderToStaticMarkup(
      await RphPlanPage({ params: Promise.resolve({ id: "plan-peer" }) }),
    );
    expect(principalHtml).toContain("Pindah kelompok");
    expect(principalHtml).not.toContain("Duplikat");
    expect(principalHtml).not.toContain(">Edit<");
  });

  it("renders Kegiatan inti row images inline inside break-inside-avoid print containers", async () => {
    const baseData = await mocks.getRphEditorData();
    mocks.getRphEditorData.mockResolvedValueOnce({
      ...baseData,
      canEditPlan: false,
      plan: {
        ...baseData.plan,
        id: "plan-with-photo",
        status: "READY",
        mainActivities: "08:00 — Mengamati tanaman",
        mainActivityItems: [
          { time: "08:00", activity: "Mengamati tanaman", imageFileId: "file-webp-42" },
          { time: "", activity: "", imageFileId: "file-webp-only" },
        ],
        attachments: [
          {
            id: "att-1",
            inlineActivity: true,
            file: {
              id: "file-webp-42",
              originalName: "foto-kebun.webp",
              mimeType: "image/webp",
              sizeBytes: 24576,
            },
          },
        ],
      },
    });

    const html = renderToStaticMarkup(
      await RphPlanPage({ params: Promise.resolve({ id: "plan-with-photo" }) }),
    );
    expect(html).toContain('src="/api/files/file-webp-42"');
    expect(html).toContain('src="/api/files/file-webp-only"');
    expect(html).toContain("break-inside-avoid");
    expect(html).toContain("Dipakai di Kegiatan inti");
  });
});
