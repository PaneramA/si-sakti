import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

const actions = vi.hoisted(() => ({
  archivePlan: vi.fn(),
  duplicatePlan: vi.fn(),
  reassignPlanGroup: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

vi.mock("../../app/(protected)/rph/workflow-actions", () => ({
  archivePlan: actions.archivePlan,
  duplicatePlan: actions.duplicatePlan,
  reassignPlanGroup: actions.reassignPlanGroup,
}));

import { RphRowActions } from "../../components/rph/rph-row-actions";

describe("RPH row actions", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    actions.archivePlan.mockReset();
    actions.duplicatePlan.mockReset();
    actions.reassignPlanGroup.mockReset();
    routerMock.push.mockReset();
    routerMock.replace.mockReset();
    routerMock.refresh.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("requires confirmation before archiving an owned plan", async () => {
    actions.archivePlan.mockResolvedValue({ ok: true, value: null });
    await act(async () =>
      root.render(<RphRowActions canManageOwn planId="plan-1" status="READY" />),
    );

    const button = [...container.querySelectorAll("button")].find((item) => item.textContent === "Hapus")!;
    await act(async () => button.click());
    expect(actions.archivePlan).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Hapus RPH ini?");
    expect(container.querySelector('[aria-label="Konfirmasi hapus RPH"]')?.className).not.toContain("absolute");

    const confirm = [...container.querySelectorAll("button")].find((item) => item.textContent === "Ya, hapus")!;
    await act(async () => confirm.click());

    expect(actions.archivePlan).toHaveBeenCalledWith({ planId: "plan-1" });
    expect(container.textContent).toContain("RPH berhasil dihapus dari daftar aktif.");
  });

  it("keeps confirmation open and shows safe feedback when archive fails", async () => {
    actions.archivePlan.mockResolvedValue({ ok: false, message: "Tidak dapat menghapus RPH." });
    await act(async () =>
      root.render(<RphRowActions canManageOwn planId="plan-1" status="READY" />),
    );
    await act(async () => [...container.querySelectorAll("button")].find((item) => item.textContent === "Hapus")!.click());
    await act(async () => [...container.querySelectorAll("button")].find((item) => item.textContent === "Ya, hapus")!.click());

    expect(container.textContent).toContain("Tidak dapat menghapus RPH.");
    expect(container.textContent).toContain("Hapus RPH ini?");
  });

  it("duplicates a plan in 1 click and navigates directly to the new draft editor", async () => {
    actions.duplicatePlan.mockResolvedValue({ ok: true, value: { id: "plan-copy-99" } });
    await act(async () =>
      root.render(
        <RphRowActions
          canDuplicate
          canManageOwn={false}
          planId="plan-peer-1"
          status="DONE"
        />,
      ),
    );

    const dupBtn = [...container.querySelectorAll("button")].find((item) => item.textContent === "Duplikat")!;
    await act(async () => dupBtn.click());

    expect(actions.duplicatePlan).toHaveBeenCalledWith({ planId: "plan-peer-1" });
    expect(routerMock.push).toHaveBeenCalledWith("/rph/plan-copy-99");
  });

  it("lets a principal open Pindah kelompok modal and reassign the plan group", async () => {
    actions.reassignPlanGroup.mockResolvedValue({
      ok: true,
      value: { id: "plan-1", learningGroupId: "group-inklusi" },
    });
    await act(async () =>
      root.render(
        <RphRowActions
          canManageOwn={false}
          canReassignGroup
          creatorName="Bu Nur"
          currentGroupId="group-b"
          groups={[
            { id: "group-inklusi", name: "Inklusi" },
            { id: "group-b", name: "Kelompok B" },
          ]}
          planId="plan-1"
          planTheme="Kebun Sekolah"
          status="READY"
        />,
      ),
    );

    const reassignBtn = [...container.querySelectorAll("button")].find(
      (item) => item.textContent === "Pindah kelompok",
    )!;
    await act(async () => reassignBtn.click());

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("Kebun Sekolah");
    expect(dialog?.textContent).toContain("Bu Nur");

    const select = dialog!.querySelector("select") as HTMLSelectElement;
    await act(async () => {
      select.value = "group-inklusi";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const submitBtn = [...dialog!.querySelectorAll("button")].find((item) =>
      item.textContent?.includes("Simpan kelompok"),
    )!;
    await act(async () => submitBtn.click());

    expect(actions.reassignPlanGroup).toHaveBeenCalledWith({
      planId: "plan-1",
      learningGroupId: "group-inklusi",
    });
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it("prevents duplicate double-submit while in flight and shows safe error feedback if duplicatePlan rejects", async () => {
    let resolveDup!: (value: { ok: true; value: { id: string } }) => void;
    actions.duplicatePlan.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDup = resolve;
        }),
    );

    await act(async () =>
      root.render(
        <RphRowActions
          canDuplicate
          canManageOwn={false}
          planId="plan-peer-1"
          status="READY"
        />,
      ),
    );

    const dupBtn = [...container.querySelectorAll("button")].find(
      (item) => item.textContent === "Duplikat",
    )!;

    await act(async () => {
      dupBtn.click();
      dupBtn.click();
    });
    expect(actions.duplicatePlan).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveDup({ ok: true, value: { id: "plan-once" } });
    });
    expect(routerMock.push).toHaveBeenCalledTimes(1);

    actions.duplicatePlan.mockRejectedValueOnce(new Error("network down"));
    await act(async () => {
      dupBtn.click();
    });
    expect(container.textContent).toContain("Tidak dapat menghubungi server");
  });
});
