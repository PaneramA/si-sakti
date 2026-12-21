import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { RphList, isRphHubMode, parseRphFilters } from "../../components/rph/rph-list";

const plans = [
  {
    id: "plan-own",
    date: "2026-09-16",
    session: "Pagi",
    theme: "Lingkunganku",
    subtheme: "Kebun",
    status: "READY" as const,
    creatorMembershipId: "mem-1",
    creatorName: "Bu Nur",
    learningGroup: { id: "group-1", name: "Kelompok B" },
  },
  {
    id: "plan-peer",
    date: "2026-09-16",
    session: "Pagi",
    theme: "Diriku",
    subtheme: "Tubuhku",
    status: "DRAFT" as const,
    creatorMembershipId: "mem-2",
    creatorName: "Bu Wila",
    learningGroup: { id: "group-1", name: "Kelompok B" },
  },
];

const groups = [
  { id: "group-0", name: "Inklusi" },
  { id: "group-1", name: "Kelompok B" },
];

const groupSummaries = [
  {
    id: "group-0",
    name: "Inklusi",
    ageBand: "4–7 Tahun",
    totalPlans: 2,
    draftCount: 1,
    readyCount: 1,
    doneCount: 0,
    archivedCount: 0,
  },
  {
    id: "group-1",
    name: "Kelompok B",
    ageBand: "5–6 tahun",
    totalPlans: 5,
    draftCount: 1,
    readyCount: 2,
    doneCount: 2,
    archivedCount: 0,
  },
];

describe("RPH list and group hub", () => {
  it("renders group-first hub by default for principals and teachers with group cards and shortcuts", () => {
    expect(isRphHubMode({})).toBe(true);
    expect(isRphHubMode({ learningGroupId: "group-1" })).toBe(false);
    expect(isRphHubMode({ view: "all" })).toBe(false);
    expect(isRphHubMode({ scope: "mine" })).toBe(false);

    const principalHubHtml = renderToStaticMarkup(
      <RphList
        canManagePlan={false}
        canManageSettings
        groupSummaries={groupSummaries}
        groups={groups}
        plans={[]}
      />,
    );
    for (const label of [
      "Inklusi",
      "4–7 Tahun",
      "Kelompok B",
      "5–6 tahun",
      "Buka daftar RPH",
      "Semua RPH",
      "Pengaturan RPH",
    ]) {
      expect(principalHubHtml).toContain(label);
    }
    expect(principalHubHtml).toContain('href="/rph?learningGroupId=group-0"');
    expect(principalHubHtml).toContain('href="/rph?view=all"');
    expect(principalHubHtml).not.toContain("Buat RPH");

    const teacherHubHtml = renderToStaticMarkup(
      <RphList
        canManagePlan
        canManageSettings={false}
        currentMembershipId="mem-1"
        groupSummaries={groupSummaries}
        groups={groups}
        plans={[]}
      />,
    );
    expect(teacherHubHtml).toContain("Buat RPH");
    expect(teacherHubHtml).toContain("RPH Saya");
    expect(teacherHubHtml).toContain('href="/rph?scope=mine"');
  });

  it("shows creator indicator, Anda badge, Duplikat on all rows, and Ubah/Hapus only on own plans for MANAGE teachers", () => {
    const ownDraftHtml = renderToStaticMarkup(
      <RphList
        canManagePlan
        canManageSettings={false}
        currentMembershipId="mem-1"
        filters={{ learningGroupId: "group-1" }}
        groups={groups}
        plans={[
          { ...plans[0], status: "DRAFT" },
          plans[1],
        ]}
      />,
    );

    expect(ownDraftHtml).toContain("Semua kelompok");
    expect(ownDraftHtml).toContain('href="/rph/new?learningGroupId=group-1"');
    expect(ownDraftHtml).toContain("Bu Nur");
    expect(ownDraftHtml).toContain("Anda");
    expect(ownDraftHtml).toContain("Bu Wila");
    expect(ownDraftHtml).toContain("Duplikat");

    // Peer DRAFT plan (plan-peer) gets Lihat + Duplikat + Cetak, NOT Ubah or Hapus
    const peerOnlyHtml = renderToStaticMarkup(
      <RphList
        canManagePlan
        canManageSettings={false}
        currentMembershipId="mem-1"
        filters={{ view: "all" }}
        groups={groups}
        plans={[plans[1]]}
      />,
    );
    expect(peerOnlyHtml).toContain("Bu Wila");
    expect(peerOnlyHtml).toContain("Lihat");
    expect(peerOnlyHtml).toContain("Duplikat");
    expect(peerOnlyHtml).not.toContain(">Ubah<");
    expect(peerOnlyHtml).not.toContain("Hapus");
    expect(peerOnlyHtml).not.toContain("Pindah kelompok");
  });

  it("gives principals creator info, Lihat, Pindah kelompok, Cetak, and settings controls without teacher edit/duplicate controls", () => {
    const html = renderToStaticMarkup(
      <RphList
        canManagePlan={false}
        canManageSettings
        filters={{ learningGroupId: "group-1" }}
        groups={groups}
        plans={plans}
      />,
    );
    expect(html).toContain("Bu Nur");
    expect(html).toContain("Bu Wila");
    expect(html).toContain("Lihat");
    expect(html).toContain("Pindah kelompok");
    expect(html).toContain("Cetak");
    expect(html).toContain("Pengaturan RPH");
    expect(html).not.toMatch(/Buat RPH|>Ubah<|Hapus|Duplikat|Arsipkan/);
  });

  it("does not offer delete for archived own plans while keeping Duplikat available", () => {
    const html = renderToStaticMarkup(
      <RphList
        canManagePlan
        canManageSettings={false}
        currentMembershipId="mem-1"
        filters={{ scope: "mine" }}
        groups={groups}
        plans={[{ ...plans[0], status: "ARCHIVED" }]}
      />,
    );
    expect(html).toContain("Arsip");
    expect(html).toContain("Duplikat");
    expect(html).toContain("Cetak");
    expect(html).not.toContain("Hapus");
  });

  it("keeps view-only teachers read-only without create, duplicate, or reassign actions", () => {
    const html = renderToStaticMarkup(
      <RphList
        canManagePlan={false}
        canManageSettings={false}
        currentMembershipId="mem-view"
        filters={{ view: "all" }}
        groups={groups}
        plans={[]}
      />,
    );
    expect(html).toContain("Belum ada RPH");
    expect(html).not.toContain("/rph/new");
    expect(html).not.toContain("/rph/settings");
  });

  it("parses view=all and scope=mine alongside valid filters while ignoring invalid values", () => {
    expect(
      parseRphFilters({
        status: "__proto__",
        learningGroupId: ["group-1"],
        from: "2026-02-30",
        to: "x",
        view: "hack",
        scope: "everybody",
      }),
    ).toEqual({});
    expect(parseRphFilters({ from: "2026-09-20", to: "2026-09-01" })).toEqual({});
    expect(
      parseRphFilters({
        status: "READY",
        learningGroupId: " group-1 ",
        from: "2026-09-16",
        view: "all",
        scope: "mine",
      }),
    ).toEqual({
      status: "READY",
      learningGroupId: "group-1",
      from: new Date("2026-09-16T00:00:00.000Z"),
      view: "all",
      scope: "mine",
    });
  });

  it("omits redundant Kelompok table column in single-group mode and uses xl desktop grid breakpoint to avoid tablet clipping", () => {
    const singleGroupHtml = renderToStaticMarkup(
      <RphList
        canManagePlan
        canManageSettings={false}
        currentMembershipId="mem-1"
        filters={{ learningGroupId: "group-1" }}
        groups={groups}
        plans={plans}
      />,
    );
    expect(singleGroupHtml).toContain("xl:grid-cols-");
    expect(singleGroupHtml).not.toContain("md:overflow-hidden");
    expect(singleGroupHtml).not.toContain('<span class="px-3.5 py-2.5">Kelompok</span>');

    const allGroupsHtml = renderToStaticMarkup(
      <RphList
        canManagePlan
        canManageSettings={false}
        currentMembershipId="mem-1"
        filters={{ view: "all" }}
        groups={groups}
        plans={plans}
      />,
    );
    expect(allGroupsHtml).toContain('<span class="px-3.5 py-2.5">Kelompok</span>');
    expect(allGroupsHtml).toContain("Kelompok B");
  });
});
