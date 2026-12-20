import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { RphSettings } from "../../components/rph/rph-settings";

it("renders the principal settings composition without approval controls", async () => {
  const props = {
    groups: [{ id: "group-1", name: "Kelompok B", ageBand: "5–6 tahun" }],
    objectives: [
      {
        id: "objective-1",
        code: "NA-1",
        title: "Menunjukkan rasa syukur",
        description: "Anak mengenal ciptaan Tuhan.",
        element: "NILAI_AGAMA_DAN_BUDI_PEKERTI" as const,
        active: true,
      },
    ],
    templates: [
      {
        id: "template-1",
        name: "Kebun sekolah",
        planLabel: "RPH" as const,
        theme: "Lingkunganku",
        subtheme: "Kebun sekolah",
        opening: "Salam",
        mainActivities: "Menanam",
        closing: "Berbagi",
        materials: "Biji",
        assessmentFocus: "Kolaborasi",
        assessmentTechniques: "Observasi",
      },
    ],
    schoolName: "TK Ceria",
  };

  const html = renderToStaticMarkup(<RphSettings {...props} />);

  expect(html).toContain("Kelompok belajar");
  expect(html).toContain("Tujuan pembelajaran");
  expect(html).toContain("Template RPH");
  expect(html).toContain('href="/rph"');
  expect(html).toContain('href="/school/settings?tab=profil"');
  expect(html).not.toContain("Atur kop surat sekolah");
  expect(html).toContain("Kelompok belajar baru");
  expect(html).toContain("Tujuan pembelajaran baru");
  expect(html).toContain("Template RPH baru");
  expect(html).not.toMatch(/setujui|persetujuan|approval/i);

  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  try {
    await act(async () => {
      root.render(<RphSettings {...props} />);
    });
    const createObjectiveBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Tujuan pembelajaran baru"),
    );
    expect(createObjectiveBtn).toBeDefined();
    await act(async () => {
      createObjectiveBtn!.click();
    });

    const elementOptions = Array.from(
      container.querySelectorAll<HTMLSelectElement>('select[name="element"] option'),
      (option) => option.textContent?.trim(),
    );
    expect(elementOptions).toEqual([
      "Nilai Agama dan Budi Pekerti",
      "Jati Diri",
      "Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni",
    ]);
  } finally {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  }
});
