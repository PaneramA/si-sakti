import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { RphSettings } from "../../components/rph/rph-settings";

it("renders the principal settings composition without approval controls", () => {
  const html = renderToStaticMarkup(
    <RphSettings
      groups={[{ id: "group-1", name: "Kelompok B", ageBand: "5–6 tahun" }]}
      objectives={[
        {
          id: "objective-1",
          code: "NA-1",
          title: "Menunjukkan rasa syukur",
          description: "Anak mengenal ciptaan Tuhan.",
          element: "NILAI_AGAMA_DAN_BUDI_PEKERTI",
          active: true,
        },
      ]}
      templates={[
        {
          id: "template-1",
          name: "Kebun sekolah",
          planLabel: "RPH",
          theme: "Lingkunganku",
          subtheme: "Kebun sekolah",
          opening: "Salam", mainActivities: "Menanam", closing: "Berbagi", materials: "Biji", assessmentFocus: "Kolaborasi", assessmentTechniques: "Observasi",
        },
      ]}
    />,
  );

  expect(html).toContain("Kelompok belajar");
  expect(html).toContain("Tujuan pembelajaran");
  expect(html).toContain("Template RPH");
  expect(html).toContain('href="/rph"');
  expect(html).toContain("Kelompok belajar baru");
  expect(html).toContain("Tujuan pembelajaran baru");
  expect(html).toContain("Template RPH baru");
  const container = document.createElement("div");
  container.innerHTML = html;
  const elementOptions = Array.from(
    container.querySelectorAll<HTMLSelectElement>('select[name="element"] option'),
    (option) => option.textContent?.trim(),
  );
  expect(elementOptions).toEqual([
    "Nilai Agama dan Budi Pekerti",
    "Jati Diri",
    "Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni",
  ]);
  expect(html).not.toMatch(/setujui|persetujuan|approval/i);
});
