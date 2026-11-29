import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RphRowActions } from "../../components/rph/rph-row-actions";

const actions = vi.hoisted(() => ({ archivePlan: vi.fn(), refresh: vi.fn() }));

vi.mock("../../app/(protected)/rph/workflow-actions", () => ({ archivePlan: actions.archivePlan }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: actions.refresh }) }));

describe("RPH row actions", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    actions.archivePlan.mockReset();
    actions.refresh.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("requires confirmation before archiving and refreshes after success", async () => {
    actions.archivePlan.mockResolvedValue({ ok: true, value: null });
    await act(async () => root.render(<RphRowActions canManage planId="plan-1" status="READY" />));

    const button = [...container.querySelectorAll("button")].find((item) => item.textContent === "Hapus")!;
    await act(async () => button.click());
    expect(actions.archivePlan).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Hapus RPH ini?");
    expect(container.querySelector('[aria-label="Konfirmasi hapus RPH"]')?.className).not.toContain("absolute");

    const confirm = [...container.querySelectorAll("button")].find((item) => item.textContent === "Ya, hapus")!;
    await act(async () => confirm.click());

    expect(actions.archivePlan).toHaveBeenCalledWith({ planId: "plan-1" });
    expect(actions.refresh).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("RPH berhasil dihapus dari daftar aktif.");
  });

  it("keeps confirmation open and shows safe feedback when archive fails", async () => {
    actions.archivePlan.mockResolvedValue({ ok: false, message: "Tidak dapat menghapus RPH." });
    await act(async () => root.render(<RphRowActions canManage planId="plan-1" status="READY" />));
    await act(async () => [...container.querySelectorAll("button")].find((item) => item.textContent === "Hapus")!.click());
    await act(async () => [...container.querySelectorAll("button")].find((item) => item.textContent === "Ya, hapus")!.click());

    expect(actions.refresh).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Tidak dapat menghapus RPH.");
    expect(container.textContent).toContain("Hapus RPH ini?");
  });
});
