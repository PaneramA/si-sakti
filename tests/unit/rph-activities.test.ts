import { describe, expect, it } from "vitest";

import {
  ACTIVITY_TIME_OPTIONS,
  activityListSchema,
  collectActivityImageFileIds,
  formatActivityItemsToText,
  normalizeActivityInput,
  parseActivityTextToItems,
  resolveActivityItems,
} from "../../lib/rph/activities";

describe("RPH timed activities helper", () => {
  it("generates 15-minute time slots from 06:00 through 18:00", () => {
    expect(ACTIVITY_TIME_OPTIONS[0]).toBe("06:00");
    expect(ACTIVITY_TIME_OPTIONS[1]).toBe("06:15");
    expect(ACTIVITY_TIME_OPTIONS[2]).toBe("06:30");
    expect(ACTIVITY_TIME_OPTIONS[ACTIVITY_TIME_OPTIONS.length - 1]).toBe("18:00");
    expect(ACTIVITY_TIME_OPTIONS).toHaveLength(49);
  });

  it("drops completely blank rows and rejects rows with a time but blank activity", () => {
    const parsed = activityListSchema.parse([
      { time: "", activity: "   " },
      { time: "07:30", activity: "  Penyambutan anak  " },
      { time: "", activity: "Bermain bebas" },
    ]);

    expect(parsed).toEqual([
      { time: "07:30", activity: "Penyambutan anak" },
      { time: "", activity: "Bermain bebas" },
    ]);

    expect(() =>
      activityListSchema.parse([{ time: "08:00", activity: "   " }]),
    ).toThrow(/Isi uraian kegiatan untuk baris yang memiliki jam/);

    expect(() =>
      activityListSchema.parse([{ time: "99:99", activity: "Salah" }]),
    ).toThrow();
  });

  it("parses and formats lines consistently while preserving legacy timestamps", () => {
    const parsed = parseActivityTextToItems(
      "07:10 — Baris pagi\n07:30 - Berdoa\n08:00 | Bermain balok\nKegiatan penutup biasa",
    );

    expect(parsed).toEqual([
      { time: "07:10", activity: "Baris pagi" },
      { time: "07:30", activity: "Berdoa" },
      { time: "08:00", activity: "Bermain balok" },
      { time: "", activity: "Kegiatan penutup biasa" },
    ]);

    expect(formatActivityItemsToText(parsed)).toBe(
      "07:10 — Baris pagi\n07:30 — Berdoa\n08:00 — Bermain balok\nKegiatan penutup biasa",
    );
  });

  it("resolves structured stored items first and falls back to plain text when empty", () => {
    expect(
      resolveActivityItems([{ time: "08:15", activity: "Inti" }], "Teks lama"),
    ).toEqual([{ time: "08:15", activity: "Inti" }]);

    expect(resolveActivityItems([], "07:45 — Salam\nMenanam")).toEqual([
      { time: "07:45", activity: "Salam" },
      { time: "", activity: "Menanam" },
    ]);

    expect(resolveActivityItems(null, "")).toEqual([]);
  });

  it("normalizes either structured items or legacy plain text into synced items and text", () => {
    expect(
      normalizeActivityInput({
        items: [
          { time: "07:30", activity: "Salam" },
          { time: "", activity: "" },
        ],
      }),
    ).toEqual({
      items: [{ time: "07:30", activity: "Salam" }],
      text: "07:30 — Salam",
    });

    expect(
      normalizeActivityInput({
        text: "08:00 — Senam pagi\nMinum air",
      }),
    ).toEqual({
      items: [
        { time: "08:00", activity: "Senam pagi" },
        { time: "", activity: "Minum air" },
      ],
      text: "08:00 — Senam pagi\nMinum air",
    });

    // Legacy spread record where *Items is [] but text column is populated
    expect(
      normalizeActivityInput({
        items: [],
        text: "07:45 — Salam hangat",
      }),
    ).toEqual({
      items: [{ time: "07:45", activity: "Salam hangat" }],
      text: "07:45 — Salam hangat",
    });

    // Explicit clear from UI where both items and text are empty
    expect(
      normalizeActivityInput({
        items: [],
        text: "",
      }),
    ).toEqual({
      items: [],
      text: "",
    });
  });

  it("retains imageFileId on photo rows, permits photo-only draft rows, and excludes IDs from plain text", () => {
    const parsed = activityListSchema.parse([
      { time: "", activity: "", imageFileId: "file-photo-1" },
      { time: "08:30", activity: "  Menggambar kebun  ", imageFileId: "file-photo-2" },
      { time: "", activity: "", imageFileId: "   " },
    ]);

    expect(parsed).toEqual([
      { time: "", activity: "", imageFileId: "file-photo-1" },
      { time: "08:30", activity: "Menggambar kebun", imageFileId: "file-photo-2" },
    ]);

    expect(formatActivityItemsToText(parsed)).toBe("08:30 — Menggambar kebun");
    expect(collectActivityImageFileIds(parsed)).toEqual(["file-photo-1", "file-photo-2"]);

    expect(() =>
      activityListSchema.parse([{ time: "08:30", activity: "   " }]),
    ).toThrow(/Isi uraian kegiatan untuk baris yang memiliki jam/);

    expect(
      resolveActivityItems([{ time: "", activity: "", imageFileId: "file-photo-1" }], ""),
    ).toEqual([{ time: "", activity: "", imageFileId: "file-photo-1" }]);
  });
});
