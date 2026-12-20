import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { RphActivityRows } from "../../components/rph/rph-activity-rows";
import { RphDetail, type DetailPlan } from "../../components/rph/rph-detail";
import type { RphActivityItem } from "../../lib/rph/activities";

function Harness({ initial }: { initial: RphActivityItem[] }) {
  const [items, setItems] = useState<RphActivityItem[]>(initial);
  return (
    <RphActivityRows
      items={items}
      label="Kegiatan pembuka"
      namePrefix="opening"
      onChange={setItems}
    />
  );
}

describe("RphActivityRows and timed RphDetail", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("renders 15-minute time dropdowns, preserves legacy times, and handles add/remove rows", async () => {
    await act(async () =>
      root.render(
        <Harness initial={[{ time: "07:10", activity: "Penyambutan awal" }]} />,
      ),
    );

    const select = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Jam Kegiatan pembuka 1"]',
    )!;
    const input = container.querySelector<HTMLInputElement>(
      'input[aria-label="Uraian Kegiatan pembuka 1"]',
    )!;
    expect(select).not.toBeNull();
    expect(input).not.toBeNull();
    expect(select.value).toBe("07:10");
    expect(input.value).toBe("Penyambutan awal");

    const rowControls = Array.from(
      container.querySelectorAll("select, input, button"),
    ).map((element) => element.tagName);
    expect(rowControls.slice(0, 3)).toEqual(["SELECT", "INPUT", "BUTTON"]);

    const optionValues = Array.from(select.options, (option) => option.value);
    expect(optionValues).toContain("");
    expect(optionValues).toContain("07:10");
    expect(optionValues).toContain("06:00");
    expect(optionValues).toContain("06:15");
    expect(optionValues).toContain("18:00");
    expect(optionValues).not.toContain("06:05");

    const addButton = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Tambah baris"),
    )!;
    await act(async () => addButton.click());
    expect(
      container.querySelectorAll('input[aria-label^="Uraian Kegiatan pembuka "]'),
    ).toHaveLength(2);

    const removeFirst = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Hapus Kegiatan pembuka 1"]',
    )!;
    await act(async () => removeFirst.click());
    expect(
      container.querySelectorAll('input[aria-label^="Uraian Kegiatan pembuka "]'),
    ).toHaveLength(1);
    expect(
      container.querySelector<HTMLInputElement>(
        'input[aria-label="Uraian Kegiatan pembuka 1"]',
      )?.value,
    ).toBe("");

    await act(async () =>
      root.render(
        <Harness
          initial={[{ time: "07:30", activity: "Baris" }]}
          key="single"
        />,
      ),
    );
    const clearOnlyRow = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Hapus Kegiatan pembuka 1"]',
    )!;
    await act(async () => clearOnlyRow.click());
    expect(
      container.querySelector<HTMLSelectElement>(
        'select[aria-label="Jam Kegiatan pembuka 1"]',
      )?.value,
    ).toBe("");
    expect(
      container.querySelector<HTMLInputElement>(
        'input[aria-label="Uraian Kegiatan pembuka 1"]',
      )?.value,
    ).toBe("");
  });

  it("renders structured timed activities cleanly in A4 RphDetail preview", () => {
    const plan: DetailPlan = {
      id: "plan-1",
      learningGroupId: "group-1",
      groupName: "Kelompok B",
      creatorName: "Ibu Sari",
      templateId: null,
      date: "2026-09-16",
      session: "Pagi",
      planLabel: "RPH",
      theme: "Kebun Sekolah",
      subtheme: "Menanam",
      durationMinutes: 90,
      opening: "07:30 — Penyambutan anak",
      openingItems: [{ time: "07:30", activity: "Penyambutan anak" }],
      mainActivities: "08:00 — Menanam bibit\nMenyiram tanaman",
      mainActivityItems: [
        { time: "08:00", activity: "Menanam bibit" },
        { time: "", activity: "Menyiram tanaman" },
      ],
      closing: "",
      closingItems: [],
      materials: "Pot dan bibit",
      assessmentFocus: "Kemandirian",
      assessmentTechniques: "Observasi",
      objectiveIds: ["obj-1"],
      objectives: [{ id: "obj-1", code: "JD-1", title: "Mandiri" }],
      status: "READY",
      reflectionSuccess: null,
      reflectionResponse: null,
      reflectionFollowUp: null,
    };

    const html = renderToStaticMarkup(<RphDetail plan={plan} />);
    expect(html).toContain("07:30");
    expect(html).toContain("Penyambutan anak");
    expect(html).toContain("08:00");
    expect(html).toContain("Menanam bibit");
    expect(html).toContain("Menyiram tanaman");
    expect(html).toContain("Belum diisi");
  });
});
