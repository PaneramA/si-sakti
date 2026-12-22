import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  savePlan: vi.fn(),
  duplicatePlan: vi.fn(),
  trashPlan: vi.fn(),
  createObjective: vi.fn(),
  optimizeImage: vi.fn(async (file: File) => file),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("../../app/(protected)/rph/workflow-actions", () => ({
  savePlan: actions.savePlan,
  saveAutoDraftPlan: actions.savePlan,
  duplicatePlan: actions.duplicatePlan,
  trashPlan: actions.trashPlan,
  createObjective: actions.createObjective,
}));
vi.mock("../../lib/core/image-optimize", () => ({
  optimizeImageFileIfNeeded: actions.optimizeImage,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: actions.replace, refresh: actions.refresh }) }));

import { RphEditor, type RphEditorProps } from "../../components/rph/rph-editor";
import { RphDetail } from "../../components/rph/rph-detail";

const props: RphEditorProps = {
  today: "2026-09-16",
  groups: [{ id: "group-1", name: "Kelompok B" }],
  objectives: [{ id: "obj-1", code: "NA-1", title: "Mengenal tanaman" }],
  templates: [{ id: "template-1", name: "Kebun", planLabel: "RPPH", theme: "Alam", subtheme: "Tanaman", opening: "Salam", mainActivities: "Menanam", closing: "Berbagi", materials: "Biji", assessmentFocus: "Kerja sama", assessmentTechniques: "Observasi" }],
};
const plan = { id: "plan-1", learningGroupId: "group-1", templateId: null, date: "2026-09-16", session: "Pagi", planLabel: "RPH" as const, theme: "Lingkunganku", subtheme: "Kebun", durationMinutes: 90, opening: "Salam", mainActivities: "Menanam", closing: "Berbagi", materials: "Biji", assessmentFocus: "Kerja sama", assessmentTechniques: "Observasi", objectiveIds: ["obj-1"], status: "READY" as const, reflectionSuccess: null, reflectionResponse: null, reflectionFollowUp: null };

describe("RPH editor", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function submit(status: string) {
    const button = container.querySelector<HTMLButtonElement>(`button[value="${status}"]`)!;
    await act(async () => { button.form!.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter: button })); });
  }

  async function clickFormButton(label: string) {
    const button = Array.from(container.querySelectorAll<HTMLButtonElement>("form button"))
      .find((candidate) => candidate.textContent?.trim() === label);
    expect(button, `form button ${label}`).toBeDefined();
    await act(async () => button!.click());
  }

  async function goToStage(stage: number) {
    for (let current = 1; current < stage; current += 1) await clickFormButton("Lanjut");
  }

  it("shows one stage at a time and navigates between the five labelled stages", async () => {
    await act(async () => root.render(<RphEditor {...props} />));

    expect(container.querySelector("legend")?.textContent).toBe("1. Identitas");
    expect(container.querySelectorAll("legend")).toHaveLength(1);
    expect(container.querySelector('select[name="templateId"]')).not.toBeNull();
    expect(container.querySelector('input[name="objectiveIds"]')).toBeNull();
    expect(container.querySelector('textarea[name="opening"]')).toBeNull();
    expect(container.querySelector('nav[aria-label="Tahapan pengisian RPH"] [aria-current="step"]')?.textContent).toContain("Identitas");
    expect(Array.from(container.querySelectorAll('nav[aria-label="Tahapan pengisian RPH"] li'), (node) => node.textContent)).toEqual([
      expect.stringContaining("Identitas"),
      expect.stringContaining("Tujuan"),
      expect.stringContaining("Kegiatan"),
      expect.stringContaining("Asesmen"),
      expect.stringContaining("Tinjau & simpan"),
    ]);
    expect(Array.from(container.querySelectorAll<HTMLButtonElement>("form button"), (button) => button.textContent?.trim())).toEqual(["Kembali", "Lanjut"]);
    expect(Array.from(container.querySelectorAll<HTMLButtonElement>("form button")).find((button) => button.textContent?.trim() === "Kembali")?.disabled).toBe(true);

    await clickFormButton("Lanjut");
    expect(container.querySelector("legend")?.textContent).toBe("2. Tujuan");
    expect(container.querySelector('select[name="templateId"]')).toBeNull();
    expect(container.querySelector('input[name="objectiveIds"]')).not.toBeNull();
    expect(container.querySelector('nav[aria-label="Tahapan pengisian RPH"] [aria-current="step"]')?.textContent).toContain("Tujuan");

    await clickFormButton("Kembali");
    expect(container.querySelector("legend")?.textContent).toBe("1. Identitas");
  });

  it("shows workflow actions only on the review stage for each status", async () => {
    const cases = [
      { status: "DRAFT" as const, expected: ["Simpan draf", "Tandai siap digunakan"] },
      { status: "READY" as const, expected: ["Simpan perubahan", "Tandai selesai"] },
      { status: "DONE" as const, expected: ["Simpan refleksi"] },
    ];

    for (const { status, expected } of cases) {
      await act(async () => root.render(<RphEditor key={status} {...props} plan={{ ...plan, status }} />));
      expect(container.querySelector('form button[type="submit"]')).toBeNull();
      await goToStage(5);
      expect(container.querySelector("legend")?.textContent).toBe("5. Tinjau & simpan");
      const actions = Array.from(
        container.querySelectorAll<HTMLButtonElement>('form button[type="submit"]'),
        (button) => ({ label: button.textContent, status: button.value }),
      );
      expect(actions.map(({ label }) => label)).toEqual(expected);
      expect(actions.map(({ status: value }) => value)).toEqual(
        status === "DRAFT" ? ["DRAFT", "READY"] : status === "READY" ? ["READY", "DONE"] : ["DONE"],
      );
    }
  });

  it("sends incomplete drafts explicitly and renders server READY validation inline", async () => {
    actions.savePlan.mockResolvedValueOnce({ ok: true, value: { id: "plan-new", status: "DRAFT" } });
    await act(async () => root.render(<RphEditor {...props} />));
    await goToStage(5);
    await submit("DRAFT");
    expect(actions.savePlan).toHaveBeenLastCalledWith(expect.objectContaining({ status: "DRAFT", objectiveIds: [], mainActivities: "", assessmentFocus: "" }));
    expect(container.textContent).toContain("berhasil disimpan");
    actions.savePlan.mockResolvedValueOnce({ ok: false, message: "Pilih tujuan aktif, isi kegiatan inti, dan fokus asesmen sebelum menandai siap." });
    await submit("READY");
    expect(actions.savePlan).toHaveBeenLastCalledWith(expect.objectContaining({ id: "plan-new", status: "READY" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("tujuan aktif");
  });

  it("applies reusable template fields without changing identity or objectives", async () => {
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "plan-1", status: "DRAFT" } });
    await act(async () => root.render(<RphEditor {...props} plan={plan} />));
    const selector = container.querySelector<HTMLSelectElement>('select[name="templateId"]')!;
    await act(async () => { selector.value = "template-1"; selector.dispatchEvent(new Event("change", { bubbles: true })); });
    await goToStage(5);
    await submit("READY");
    expect(actions.savePlan).toHaveBeenCalledWith(expect.objectContaining({ templateId: "template-1", opening: "Salam", theme: "Alam", planLabel: "RPH", date: "2026-09-16", learningGroupId: "group-1", session: "Pagi", durationMinutes: 90, objectiveIds: ["obj-1"] }));
  });

  it("allows READY to finish without reflection and retains reflection controls for DONE", async () => {
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "plan-1", status: "DONE" } });
    await act(async () => root.render(<RphEditor {...props} plan={plan} />));
    await goToStage(5);
    for (const text of ["Tandai selesai", "Yang berjalan baik", "Respons anak", "Tindak lanjut"]) expect(container.textContent).toContain(text);
    await submit("DONE");
    expect(actions.savePlan).toHaveBeenCalledWith(expect.objectContaining({ status: "DONE", reflectionSuccess: "", reflectionResponse: "", reflectionFollowUp: "" }));
    expect(container.textContent).toContain("Refleksi belum diisi");
    expect(container.querySelector('button[value="DONE"]')?.textContent).toContain("Simpan refleksi");
  });

  it("preselects legacy template techniques and removes them completely when unchecked", async () => {
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "plan-new", status: "DRAFT" } });
    await act(async () => root.render(<RphEditor {...props} templates={[{ ...props.templates[0], assessmentTechniques: "observasi dan catatan anekdot." }]} />));
    const selector = container.querySelector<HTMLSelectElement>('select[name="templateId"]')!;
    await act(async () => { selector.value = "template-1"; selector.dispatchEvent(new Event("change", { bubbles: true })); });
    await goToStage(4);
    for (const value of ["Observasi", "Catatan anekdot"]) {
      const checkbox = container.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
      expect(checkbox.checked).toBe(true);
      await act(async () => checkbox.click());
    }
    await clickFormButton("Lanjut");
    await submit("DRAFT");
    expect(actions.savePlan).toHaveBeenLastCalledWith(expect.objectContaining({ assessmentTechniques: "" }));
  });

  it("shows a retained archived template reference without making it a new selection", async () => {
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: plan.id, status: "DRAFT" } });
    await act(async () => root.render(<RphEditor {...props} templates={[]} plan={{ ...plan, templateId: "archived-template" }} />));
    const selector = container.querySelector<HTMLSelectElement>('select[name="templateId"]')!;
    expect(selector.value).toBe("archived-template");
    expect(selector.selectedOptions[0].disabled).toBe(true);
    expect(selector.selectedOptions[0].textContent).toContain("diarsipkan");
    await goToStage(5);
    await submit("READY");
    expect(actions.savePlan).toHaveBeenLastCalledWith(expect.objectContaining({ templateId: "archived-template" }));
    for (let stage = 5; stage > 1; stage -= 1) await clickFormButton("Kembali");
    const liveSelector = container.querySelector<HTMLSelectElement>('select[name="templateId"]')!;
    await act(async () => { liveSelector.value = ""; liveSelector.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(liveSelector.querySelector('option[value="archived-template"]')).toBeNull();
  });

  it("requires trash confirmation and displays friendly duplicate collisions", async () => {
    actions.duplicatePlan.mockResolvedValue({ ok: false, message: "RPH untuk kelompok, tanggal, dan sesi tersebut sudah ada. Pilih sesi lain." });
    actions.trashPlan.mockResolvedValue({ ok: true, value: null });
    await act(async () => root.render(<RphEditor {...props} plan={plan} />));
    const buttons = () => Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
    await act(async () => buttons().find((button) => button.textContent === "Duplikasi RPH")!.click());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Pilih sesi lain");
    await act(async () => buttons().find((button) => button.textContent === "Hapus RPH")!.click());
    expect(actions.trashPlan).not.toHaveBeenCalled();
    expect(container.querySelector('[role="group"][aria-label="Konfirmasi hapus"]')).not.toBeNull();
    await act(async () => buttons().find((button) => button.textContent === "Ya, hapus")!.click());
    expect(actions.trashPlan).toHaveBeenCalledWith({ planId: "plan-1" });
    expect(actions.replace).toHaveBeenCalledWith("/rph");
  });

  it("prints structured detail without mutation controls", () => {
    const html = renderToStaticMarkup(<RphDetail plan={{ ...plan, groupName: "Kelompok B", creatorName: "Bu Ani", objectives: [{ id: "obj-1", code: "NA-1", title: "Mengenal tanaman" }], reflectionSuccess: "Anak bekerja sama" }} />);
    for (const text of ["Kelompok B", "Mengenal tanaman", "Menanam", "Kerja sama", "Anak bekerja sama", "Cetak / Simpan PDF"]) expect(html).toContain(text);
    expect(html).not.toMatch(/Simpan draf|Arsipkan|Duplikasi|setujui|persetujuan|approval/i);
  });

  it("prevents overlapping saves while a request is pending", async () => {
    let resolveSave!: (value: unknown) => void;
    actions.savePlan.mockImplementation(() => new Promise((resolve) => { resolveSave = resolve; }));
    await act(async () => root.render(<RphEditor {...props} />));
    await goToStage(5);
    await submit("DRAFT");
    await submit("READY");
    expect(actions.savePlan).toHaveBeenCalledTimes(1);
    expect(container.querySelector("fieldset")?.disabled).toBe(true);
    await act(async () => resolveSave({ ok: true, value: { id: "plan-new", status: "DRAFT" } }));
    expect(container.querySelector("fieldset")?.disabled).toBe(false);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("berhasil disimpan");
  });

  it("opens browser print from the detail print control", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    try {
      await act(async () => root.render(<RphDetail plan={{ ...plan, groupName: "Kelompok B", creatorName: "Bu Ani", objectives: [] }} />));
      const button = container.querySelector<HTMLButtonElement>("button[data-print-hidden]")!;
      await act(async () => button.click());
      expect(print).toHaveBeenCalledOnce();
    } finally { print.mockRestore(); }
  });

  it("allows jumping directly to any stage via clickable stage pills and renders letterhead on RphDetail", async () => {
    await act(async () => root.render(<RphEditor {...props} />));
    const navButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('nav[aria-label="Tahapan pengisian RPH"] button'),
    );
    expect(navButtons).toHaveLength(5);
    await act(async () => navButtons[4]!.click());
    expect(container.querySelector("legend")?.textContent).toBe("5. Tinjau & simpan");

    const html = renderToStaticMarkup(
      <RphDetail
        letterhead={{
          schoolName: "TK Ceria",
          letterheadSubtitle: "YAYASAN CERIA MANDIRI",
          address: "Jl. Melati No. 12 Bandung",
          phone: "022-7654321",
          email: "info@tk-ceria.test",
          npsn: "20265432",
          principalName: "Hj. Siti Aminah, S.Pd.",
          logoFile: { id: "logo-1", originalName: "logo.png" },
        }}
        plan={{ ...plan, groupName: "Kelompok B", creatorName: "Bu Ani", objectives: [] }}
      />,
    );
    for (const text of [
      "TK Ceria",
      "YAYASAN CERIA MANDIRI",
      "Jl. Melati No. 12 Bandung",
      "022-7654321",
      "NPSN: 20265432",
      "Hj. Siti Aminah, S.Pd.",
      "/api/files/logo-1",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("lets teachers open the objective pop-up modal, apply a preset, create and auto-select the new objective", async () => {
    actions.createObjective.mockResolvedValue({
      ok: true,
      value: {
        id: "obj-created",
        element: "NILAI_AGAMA_DAN_BUDI_PEKERTI",
        code: "NABP-1",
        title: "Berdoa sebelum dan sesudah melakukan kegiatan",
        description: "Anak terbiasa melafalkan doa harian dengan sikap tertib dan penuh rasa syukur.",
      },
    });

    await act(async () => root.render(<RphEditor {...props} />));
    await goToStage(2);

    const openBtn = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      btn.textContent?.includes("Tambah tujuan"),
    )!;
    expect(openBtn).toBeDefined();
    await act(async () => openBtn.click());

    const dialog = container.querySelector<HTMLDivElement>('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    const presetBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      btn.textContent?.includes("Berdoa sebelum dan sesudah"),
    )!;
    await act(async () => presetBtn.click());

    const modalForm = dialog.querySelector<HTMLFormElement>('form[aria-label="Form tambah tujuan pembelajaran"]')!;
    await act(async () => {
      modalForm.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    });

    expect(actions.createObjective).toHaveBeenCalledWith({
      element: "NILAI_AGAMA_DAN_BUDI_PEKERTI",
      code: "NABP-1",
      title: "Berdoa sebelum dan sesudah melakukan kegiatan",
      description: "Anak terbiasa melafalkan doa harian dengan sikap tertib dan penuh rasa syukur.",
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    const newCheckbox = container.querySelector<HTMLInputElement>('input[type="checkbox"][value="obj-created"]')!;
    expect(newCheckbox).not.toBeNull();
    expect(newCheckbox.checked).toBe(true);
  });

  it("renders timed Google-Form rows in Stage 3 while keeping Media dan bahan as a textarea", async () => {
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "plan-timed", status: "DRAFT" } });
    await act(async () => root.render(<RphEditor {...props} />));
    await goToStage(3);

    expect(container.querySelector("legend")?.textContent).toBe("3. Kegiatan");
    expect(container.querySelector('textarea[name="opening"]')).toBeNull();
    expect(container.querySelector('textarea[name="mainActivities"]')).toBeNull();
    expect(container.querySelector('textarea[name="closing"]')).toBeNull();
    expect(container.querySelector('textarea[name="materials"]')).not.toBeNull();

    const mainTime = container.querySelector<HTMLSelectElement>('select[aria-label="Jam Kegiatan inti 1"]')!;
    const mainActivity = container.querySelector<HTMLInputElement>('input[aria-label="Uraian Kegiatan inti 1"]')!;
    expect(Array.from(mainTime.options, (option) => option.value)).toContain("08:15");

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      mainTime.value = "08:15";
      mainTime.dispatchEvent(new Event("change", { bubbles: true }));
      setter.call(mainActivity, "Eksperimen menanam biji");
      mainActivity.dispatchEvent(new Event("input", { bubbles: true }));
      mainActivity.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const addButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).filter((btn) =>
      btn.textContent?.includes("Tambah baris"),
    );
    expect(addButtons).toHaveLength(3);
    await act(async () => addButtons[1]!.click());
    expect(container.querySelector('input[aria-label="Uraian Kegiatan inti 2"]')).not.toBeNull();

    await clickFormButton("Lanjut");
    await clickFormButton("Lanjut");
    await submit("DRAFT");
    expect(actions.savePlan).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mainActivities: "08:15 — Eksperimen menanam biji",
        mainActivityItems: [
          { time: "08:15", activity: "Eksperimen menanam biji" },
          { time: "", activity: "" },
        ],
      }),
    );
  });

  it("keeps the 5-step indicator in a 5-column mobile grid and pins sticky mobile navigation", async () => {
    await act(async () => root.render(<RphEditor {...props} />));

    const ol = container.querySelector('nav[aria-label="Tahapan pengisian RPH"] ol');
    expect(ol?.className).toContain("grid-cols-5");
    expect(ol?.className).not.toContain("min-w-max");

    const stepLabels = container.querySelectorAll(
      'nav[aria-label="Tahapan pengisian RPH"] li button > span:last-child',
    );
    expect(stepLabels.length).toBe(5);
    expect(stepLabels[0]?.className).toContain("sr-only");
    expect(stepLabels[0]?.className).toContain("sm:not-sr-only");

    const nextButton = Array.from(container.querySelectorAll<HTMLButtonElement>("form button")).find(
      (btn) => btn.textContent?.trim() === "Lanjut",
    );
    const navBar = nextButton?.parentElement;
    expect(navBar?.className).toContain("sticky");
    expect(navBar?.className).toContain("bottom-[4.35rem]");
  });

  it("renders Stage 3 mobile activity sub-tabs and toggles active section panels", async () => {
    await act(async () => root.render(<RphEditor {...props} />));
    await goToStage(3);

    const subTabNav = container.querySelector('[aria-label="Subbagian kegiatan RPH"]');
    expect(subTabNav).not.toBeNull();
    const tabButtons = Array.from(subTabNav!.querySelectorAll<HTMLButtonElement>("button"));
    expect(tabButtons.map((b) => b.textContent?.replace(/\d+/g, "").trim())).toEqual([
      "Pembuka",
      "Inti",
      "Penutup",
      "Media",
    ]);
    expect(tabButtons[0]?.getAttribute("aria-pressed")).toBe("true");

    const mainSection = container.querySelector('[data-activity-section="main"]');
    const openingSection = container.querySelector('[data-activity-section="opening"]');
    expect(openingSection?.className).not.toContain("hidden");
    expect(mainSection?.className).toContain("hidden");
    expect(mainSection?.className).toContain("sm:block");

    await act(async () => tabButtons[1]!.click());
    expect(tabButtons[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(mainSection?.className).not.toContain("hidden");
    expect(openingSection?.className).toContain("hidden");
  });

  it("uploads WebP photo per Kegiatan inti row, persists new DRAFT once, and defers deletion on READY plans until save", async () => {
    const convertedFile = new File(["webp"], "kegiatan.webp", { type: "image/webp" });
    actions.optimizeImage.mockResolvedValue(convertedFile);
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "draft-auto-1", status: "DRAFT" } });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ file: { id: "file-webp-1" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    vi.useFakeTimers();
    await act(async () => root.render(<RphEditor {...props} actorMembershipId="mem-upload" schoolId="school-1" />));
    await goToStage(3);

    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"][aria-label="Unggah foto Kegiatan inti 1"]',
    );
    expect(fileInput).not.toBeNull();
    expect(
      container.querySelector('input[type="file"][aria-label="Unggah foto Kegiatan pembuka 1"]'),
    ).toBeNull();

    const rawFile = new File(["raw-png"], "kebun.png", { type: "image/png" });
    await act(async () => {
      Object.defineProperty(fileInput!, "files", { value: [rawFile], configurable: true });
      fileInput!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(actions.optimizeImage).toHaveBeenCalledWith(rawFile);
    expect(actions.savePlan).toHaveBeenCalledTimes(2); // Exact: 1 ensureSavedDraftId + 1 immediate sync, no 3rd trailing timer save
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/files",
      expect.objectContaining({ method: "POST" }),
    );
    const sentForm = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect(sentForm.get("scope")).toBe("RPH_ATTACHMENT");
    expect(sentForm.get("planId")).toBe("draft-auto-1");
    expect(sentForm.get("inlineActivity")).toBe("1");
    expect(container.querySelector('img[src="/api/files/file-webp-1"]')).not.toBeNull();
    expect(container.textContent).toContain("Tersimpan otomatis");
    vi.useRealTimers();

    // On READY plans, removing persisted row photo must NOT call DELETE /api/files/... before Save
    fetchMock.mockClear();
    actions.savePlan.mockClear();
    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          key="ready-img"
          plan={{
            ...plan,
            status: "READY",
            mainActivityItems: [
              { time: "08:00", activity: "Menanam", imageFileId: "file-existing-1" },
            ],
          }}
        />,
      ),
    );
    await goToStage(3);
    expect(container.querySelector('img[src="/api/files/file-existing-1"]')).not.toBeNull();
    const removePhotoBtn = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
      (btn) => btn.textContent?.trim() === "Hapus foto",
    )!;
    await act(async () => removePhotoBtn.click());
    expect(container.querySelector('img[src="/api/files/file-existing-1"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(actions.savePlan).not.toHaveBeenCalled();
  });

  it("does not auto-create empty DB drafts on mount, syncs dirty edits after 1800ms with replaceState, and restores local offline drafts cleanly", async () => {
    vi.useFakeTimers();
    const replaceStateSpy = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "draft-99", status: "DRAFT" } });

    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          actorMembershipId="mem-teacher-1"
          schoolId="school-1"
        />,
      ),
    );

    // Opening /rph/new without editing must NOT save an empty draft
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(actions.savePlan).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("rph:draft:v1:school-1:mem-teacher-1:new")).toBeNull();

    // Typing updates localStorage immediately and auto-saves to server after 1800ms
    const themeInput = container.querySelector<HTMLInputElement>('input[name="theme"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(themeInput, "Tema Ketik Offline");
      themeInput.dispatchEvent(new Event("input", { bubbles: true }));
      themeInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(window.localStorage.getItem("rph:draft:v1:school-1:mem-teacher-1:new")).toContain(
      "Tema Ketik Offline",
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1700);
    });
    expect(actions.savePlan).toHaveBeenCalledTimes(1);
    expect(replaceStateSpy).toHaveBeenCalledWith(null, "", "/rph/draft-99");
    expect(window.localStorage.getItem("rph:draft:v1:school-1:mem-teacher-1:new")).toBeNull();

    // Offline edit persists locally, restores on remount, and flushes cleanly when back online
    replaceStateSpy.mockRestore();
    actions.savePlan.mockClear();
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });
    window.localStorage.setItem(
      "rph:draft:v1:school-1:mem-teacher-1:new",
      JSON.stringify({
        values: {
          ...props,
          learningGroupId: "group-1",
          templateId: null,
          date: "2026-09-16",
          session: "Pagi",
          planLabel: "RPH",
          theme: "Tema Disimpan Offline",
          subtheme: "",
          durationMinutes: 90,
          opening: "",
          openingItems: [],
          mainActivities: "",
          mainActivityItems: [],
          closing: "",
          closingItems: [],
          materials: "",
          assessmentFocus: "",
          assessmentTechniques: "",
          objectiveIds: [],
          status: "DRAFT",
          reflectionSuccess: null,
          reflectionResponse: null,
          reflectionFollowUp: null,
        },
        currentStage: 0,
        updatedAtMs: Date.now(),
        dirty: true,
      }),
    );

    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          actorMembershipId="mem-teacher-1"
          key="offline-remount"
          schoolId="school-1"
        />,
      ),
    );
    expect(container.textContent).toContain("Draf lokal dipulihkan");
    expect(container.textContent).toContain("Offline — tersimpan di perangkat");
    expect(container.querySelector<HTMLInputElement>('input[name="theme"]')?.value).toBe(
      "Tema Disimpan Offline",
    );

    // Clicking "Mulai ulang draf" discards restored draft without touching server
    const resetBtn = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
      (b) => b.textContent?.trim() === "Mulai ulang draf",
    )!;
    await act(async () => resetBtn.click());
    expect(window.localStorage.getItem("rph:draft:v1:school-1:mem-teacher-1:new")).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="theme"]')?.value).toBe("");
    expect(actions.savePlan).not.toHaveBeenCalled();
  });

  it("shares a single ensureSavedDraftId lock when concurrent photo upload and timer fire", async () => {
    vi.useFakeTimers();
    let resolveCreate!: (val: { ok: true; value: { id: string; status: "DRAFT" } }) => void;
    let calls = 0;
    actions.savePlan.mockImplementation(() => {
      calls += 1;
      if (calls === 1) {
        return new Promise((resolve) => {
          resolveCreate = resolve;
        });
      }
      return Promise.resolve({ ok: true, value: { id: "draft-single-lock", status: "DRAFT" } });
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ file: { id: "file-concurrent" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          actorMembershipId="mem-teacher-2"
          schoolId="school-1"
        />,
      ),
    );

    // Type to make draft dirty, navigate to Stage 3, trigger photo upload while 1800ms timer ticks
    const themeInput = container.querySelector<HTMLInputElement>('input[name="theme"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(themeInput, "Tema Concurrent");
      themeInput.dispatchEvent(new Event("input", { bubbles: true }));
      themeInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await goToStage(3);

    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"][aria-label="Unggah foto Kegiatan inti 1"]',
    )!;
    const rawFile = new File(["raw"], "foto.webp", { type: "image/webp" });
    await act(async () => {
      Object.defineProperty(fileInput, "files", { value: [rawFile], configurable: true });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.advanceTimersByTimeAsync(2000);
    });

    // Only 1 create call should be in-flight even after debounce timer elapsed
    expect(calls).toBe(1);

    await act(async () => {
      resolveCreate({ ok: true, value: { id: "draft-single-lock", status: "DRAFT" } });
      await Promise.resolve();
      await Promise.resolve();
    });

    // Never sends id: undefined a second time
    const createCallsWithoutId = actions.savePlan.mock.calls.filter(
      (call) => !call[0]?.id,
    );
    expect(createCallsWithoutId).toHaveLength(1);
  });

  it("removes a photo row via single-owner callback on DRAFT and READY plans without leaving stale rows", async () => {
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "plan-draft-rm", status: "DRAFT" } });
    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          plan={{
            ...plan,
            id: "plan-draft-rm",
            status: "DRAFT",
            mainActivityItems: [
              { time: "08:00", activity: "Baris Foto", imageFileId: "file-row-1" },
              { time: "08:30", activity: "Baris Kedua" },
            ],
          }}
        />,
      ),
    );
    await goToStage(3);
    expect(container.querySelector('img[src="/api/files/file-row-1"]')).not.toBeNull();

    const removeRowBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Hapus Kegiatan inti 1"]',
    )!;
    await act(async () => removeRowBtn.click());
    expect(container.querySelector('img[src="/api/files/file-row-1"]')).toBeNull();
    expect(container.querySelectorAll('input[aria-label^="Uraian Kegiatan inti "]')).toHaveLength(1);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Uraian Kegiatan inti 1"]')?.value).toBe("Baris Kedua");
    expect(actions.savePlan).toHaveBeenCalledTimes(1);
    expect(actions.savePlan).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "plan-draft-rm",
        status: "DRAFT",
        mainActivityItems: [{ time: "08:30", activity: "Baris Kedua" }],
      }),
    );

    actions.savePlan.mockClear();
    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "plan-ready-rm", status: "READY" } });
    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          key="ready-remove-row"
          plan={{
            ...plan,
            id: "plan-ready-rm",
            status: "READY",
            mainActivityItems: [
              { time: "08:00", activity: "Baris Foto", imageFileId: "file-row-ready" },
              { time: "08:30", activity: "Baris Tetap" },
            ],
          }}
        />,
      ),
    );
    await goToStage(3);
    const removeReadyRowBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Hapus Kegiatan inti 1"]',
    )!;
    await act(async () => removeReadyRowBtn.click());
    expect(actions.savePlan).not.toHaveBeenCalled();
    expect(container.querySelector('img[src="/api/files/file-row-ready"]')).toBeNull();

    await clickFormButton("Lanjut");
    await clickFormButton("Lanjut");
    await submit("READY");
    expect(actions.savePlan).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "plan-ready-rm",
        status: "READY",
        mainActivityItems: [{ time: "08:30", activity: "Baris Tetap" }],
      }),
    );
  });

  it("flushes recovered offline draft on online event, shows error badge on rejected auto-save, and flushes local edits on immediate unmount", async () => {
    vi.useFakeTimers();
    const key = "rph:draft:v1:school-1:mem-net:new";
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });
    window.localStorage.setItem(
      key,
      JSON.stringify({
        values: {
          ...props,
          learningGroupId: "group-1",
          templateId: null,
          date: "2026-09-16",
          session: "Pagi",
          planLabel: "RPH",
          theme: "Pulih Saat Online",
          subtheme: "",
          durationMinutes: 90,
          opening: "",
          openingItems: [],
          mainActivities: "",
          mainActivityItems: [],
          closing: "",
          closingItems: [],
          materials: "",
          assessmentFocus: "",
          assessmentTechniques: "",
          objectiveIds: [],
          status: "DRAFT",
          reflectionSuccess: null,
          reflectionResponse: null,
          reflectionFollowUp: null,
        },
        currentStage: 0,
        updatedAtMs: Date.now(),
        dirty: true,
      }),
    );

    actions.savePlan.mockResolvedValue({ ok: true, value: { id: "draft-online-1", status: "DRAFT" } });
    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          actorMembershipId="mem-net"
          schoolId="school-1"
        />,
      ),
    );
    expect(container.textContent).toContain("Offline — tersimpan di perangkat");

    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(actions.savePlan).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Tersimpan otomatis");
    expect(container.textContent).not.toContain("Draf lokal dipulihkan");
    expect(window.localStorage.getItem(key)).toBeNull();

    // Auto-save error renders visible rose error pill and preserves local snapshot
    actions.savePlan.mockClear();
    actions.savePlan.mockResolvedValue({ ok: false, message: "Server sementara penuh" });
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      const input = container.querySelector<HTMLInputElement>('input[name="theme"]')!;
      setter.call(input, "Edit Gagal Sync");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1900);
    });
    expect(container.textContent).toContain("Gagal sinkronisasi draf — tersimpan lokal");

    // Unmounting < 250ms after editing flushes dirty snapshot synchronously before timer expires
    actions.savePlan.mockClear();
    const unmountKey = "rph:draft:v1:school-1:mem-unmount:new";
    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          actorMembershipId="mem-unmount"
          key="fast-unmount"
          schoolId="school-1"
        />,
      ),
    );
    await act(async () => {
      const input = container.querySelector<HTMLInputElement>('input[name="theme"]')!;
      setter.call(input, "Ketik Cepat Sebelum Back");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      root.unmount();
    });
    expect(window.localStorage.getItem(unmountKey)).toContain("Ketik Cepat Sebelum Back");
    expect(actions.savePlan).not.toHaveBeenCalled();
    root = createRoot(container);
  });

  it("waits for in-flight ensureSavedDraftId creation before manual submit sends READY savePlan", async () => {
    let resolveCreate!: (val: { ok: true; value: { id: string; status: "DRAFT" } }) => void;
    let callCount = 0;
    actions.savePlan.mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise((resolve) => {
          resolveCreate = resolve;
        });
      }
      return Promise.resolve({ ok: true, value: { id: "draft-locked-submit", status: "READY" } });
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ file: { id: "file-wait" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () =>
      root.render(
        <RphEditor
          {...props}
          actorMembershipId="mem-submit-lock"
          schoolId="school-1"
        />,
      ),
    );

    // Stage 3 photo upload triggers ensureSavedDraftId (callCount === 1, still pending)
    await goToStage(3);
    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"][aria-label="Unggah foto Kegiatan inti 1"]',
    )!;
    const rawFile = new File(["raw"], "foto.webp", { type: "image/webp" });
    await act(async () => {
      Object.defineProperty(fileInput, "files", { value: [rawFile], configurable: true });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(callCount).toBe(1);

    // User jumps to Stage 5 and submits READY while ensureSavedDraftId is still pending
    await clickFormButton("Lanjut");
    await clickFormButton("Lanjut");
    await submit("READY");
    expect(callCount).toBe(1);

    await act(async () => {
      resolveCreate({ ok: true, value: { id: "draft-locked-submit", status: "DRAFT" } });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const readyCall = actions.savePlan.mock.calls.find((c) => c[0]?.status === "READY");
    expect(readyCall?.[0]?.id).toBe("draft-locked-submit");
  });
});
