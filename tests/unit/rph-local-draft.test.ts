import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildLocalDraftKey,
  clearLocalRphDraft,
  hasPendingNewLocalDraft,
  MAX_LOCAL_DRAFT_AGE_MS,
  readLocalRphDraft,
  writeLocalRphDraft,
  type LocalRphDraftSnapshot,
} from "../../lib/rph/local-draft";

const sampleSnapshot = (
  overrides: Partial<LocalRphDraftSnapshot> = {},
): LocalRphDraftSnapshot => ({
  values: {
    learningGroupId: "group-1",
    templateId: null,
    date: "2026-12-22",
    session: "Pagi",
    planLabel: "RPH",
    theme: "Kebun Kita",
    subtheme: "Merawat Tanaman",
    durationMinutes: 90,
    opening: "",
    openingItems: [],
    mainActivities: "08:00 — Menyiram bunga",
    mainActivityItems: [{ time: "08:00", activity: "Menyiram bunga" }],
    closing: "",
    closingItems: [],
    materials: "Gembor",
    assessmentFocus: "Kepedulian",
    assessmentTechniques: "Observasi",
    objectiveIds: ["obj-1"],
    status: "DRAFT",
    reflectionSuccess: null,
    reflectionResponse: null,
    reflectionFollowUp: null,
  },
  currentStage: 2,
  updatedAtMs: 1_000_000,
  dirty: true,
  ...overrides,
});

describe("RPH local draft storage helpers", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("isolates draft keys per school, actor membership, and plan id", () => {
    expect(buildLocalDraftKey("school-1", "mem-a", null)).toBe(
      "rph:draft:v1:school-1:mem-a:new",
    );
    expect(buildLocalDraftKey("school-1", "mem-b", "plan-9")).toBe(
      "rph:draft:v1:school-1:mem-b:plan-9",
    );

    const snap = sampleSnapshot();
    writeLocalRphDraft("school-1", "mem-a", snap);

    expect(readLocalRphDraft("school-1", "mem-a", "new", 1_005_000)).toEqual(snap);
    expect(hasPendingNewLocalDraft("school-1", "mem-a", 1_005_000)).toBe(true);

    // Different teacher or different school in same browser cannot see Teacher A's draft
    expect(readLocalRphDraft("school-1", "mem-b", "new", 1_005_000)).toBeNull();
    expect(hasPendingNewLocalDraft("school-1", "mem-b", 1_005_000)).toBe(false);
    expect(readLocalRphDraft("school-2", "mem-a", "new", 1_005_000)).toBeNull();
  });

  it("auto-expires snapshots older than 7 days and handles corrupt JSON safely", () => {
    const snap = sampleSnapshot({ updatedAtMs: 1_000 });
    writeLocalRphDraft("school-1", "mem-a", snap);

    const expiredAt = 1_000 + MAX_LOCAL_DRAFT_AGE_MS + 1;
    expect(readLocalRphDraft("school-1", "mem-a", "new", expiredAt)).toBeNull();
    expect(window.localStorage.getItem(buildLocalDraftKey("school-1", "mem-a", "new"))).toBeNull();

    window.localStorage.setItem(buildLocalDraftKey("school-1", "mem-a", "new"), "{broken-json");
    expect(readLocalRphDraft("school-1", "mem-a", "new", 2_000)).toBeNull();
    expect(window.localStorage.getItem(buildLocalDraftKey("school-1", "mem-a", "new"))).toBeNull();

    writeLocalRphDraft("school-1", "mem-a", sampleSnapshot());
    clearLocalRphDraft("school-1", "mem-a");
    expect(hasPendingNewLocalDraft("school-1", "mem-a", 1_005_000)).toBe(false);
  });

  it("sanitizes and deduplicates stagedUploadFileIds while omitting empty values", () => {
    const key = buildLocalDraftKey("school-1", "mem-a", "plan-1");
    window.localStorage.setItem(
      key,
      JSON.stringify({
        ...sampleSnapshot({ savedId: "plan-1" }),
        stagedUploadFileIds: [" file-a ", "", "file-a", 42, "file-b"],
      }),
    );

    const restored = readLocalRphDraft("school-1", "mem-a", "plan-1", 1_005_000);
    expect(restored?.stagedUploadFileIds).toEqual(["file-a", "file-b"]);
  });
});
