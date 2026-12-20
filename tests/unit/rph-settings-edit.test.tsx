import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveLearningGroup: vi.fn(), saveLearningObjective: vi.fn(), saveRphTemplate: vi.fn(), archiveRphTemplate: vi.fn() }));
vi.mock("../../app/(protected)/rph/settings-actions", () => actions);
import { RphSettings } from "../../components/rph/rph-settings";

let container: HTMLDivElement;
let root: Root;
const group = { id: "group-1", name: "Kelompok B", ageBand: "5–6 tahun" };
const objective = { id: "objective-1", code: "JD-1", title: "Kerja sama", description: "Bermain bersama", element: "JATI_DIRI" as const, active: true };
const template = { id: "template-1", name: "Kebun", planLabel: "RPPH" as const, theme: "Tanaman", subtheme: "Biji", opening: "Salam", mainActivities: "Menanam", closing: "Berbagi", materials: "Biji", assessmentFocus: "Kolaborasi", assessmentTechniques: "Observasi, Hasil karya" };

beforeEach(async () => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root.render(<RphSettings groups={[group]} objectives={[objective]} templates={[template]} />));
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

async function edit(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find((node) => node.textContent === label);
  expect(button).toBeDefined();
  await act(async () => button!.click());
}
async function submit(form: HTMLFormElement) {
  await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
}

it("prefills an existing group and submits its id instead of creating another", async () => {
  await edit("Ubah kelompok");
  const form = container.querySelector<HTMLFormElement>('form[aria-label="Ubah kelompok belajar"]')!;
  expect(form.querySelector<HTMLInputElement>('[name="name"]')!.value).toBe("Kelompok B");
  form.querySelector<HTMLInputElement>('[name="name"]')!.value = "Kelompok A";
  await submit(form);
  expect(actions.saveLearningGroup).toHaveBeenCalledWith({ id: group.id, name: "Kelompok A", ageBand: group.ageBand });
  expect(form.querySelector<HTMLInputElement>('[name="name"]')!.value).toBe("Kelompok A");
});

it("prefills all objective fields and submits deactivation against the same id", async () => {
  await edit("Ubah tujuan");
  const form = container.querySelector<HTMLFormElement>('form[aria-label="Ubah tujuan pembelajaran"]')!;
  expect(form.querySelector<HTMLSelectElement>('[name="element"]')!.value).toBe("JATI_DIRI");
  await act(async () => form.querySelector<HTMLInputElement>('[name="active"]')!.click());
  await submit(form);
  expect(actions.saveLearningObjective).toHaveBeenCalledWith({ ...objective, active: false });
});

it("prefills template content and submits only checked canonical techniques", async () => {
  await edit("Ubah template");
  const form = container.querySelector<HTMLFormElement>('form[aria-label="Ubah template RPH"]')!;
  expect(form.querySelector<HTMLInputElement>('[name="mainActivitiesActivity"]')!.value).toBe("Menanam");
  const checkbox = form.querySelector<HTMLInputElement>('input[value="Hasil karya"]')!;
  expect(checkbox.checked).toBe(true);
  await act(async () => checkbox.click());
  await submit(form);
  expect(actions.saveRphTemplate).toHaveBeenCalledWith({
    ...template,
    openingItems: [{ time: "", activity: "Salam" }],
    mainActivityItems: [{ time: "", activity: "Menanam" }],
    closingItems: [{ time: "", activity: "Berbagi" }],
    assessmentTechniques: "Observasi",
  });
});

it("archives the selected template and removes it from settings after success", async () => {
  await edit("Arsipkan template");
  expect(actions.archiveRphTemplate).toHaveBeenCalledWith({ templateId: template.id });
  expect(container.querySelectorAll("article")).toHaveLength(2);
  expect(container.textContent).toContain("Template berhasil diarsipkan");
});
