import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

const actions = vi.hoisted(() => ({
  restorePlan: vi.fn(),
  deletePlanPermanently: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

vi.mock("../../app/(protected)/rph/workflow-actions", () => ({
  restorePlan: actions.restorePlan,
  deletePlanPermanently: actions.deletePlanPermanently,
}));

import { RphTrashList } from "../../components/rph/rph-trash-list";
import type { TrashedRphPlanSummary } from "../../lib/rph/rph";

const trashedItems: TrashedRphPlanSummary[] = [
  {
    id: "trash-1",
    theme: "Kebun Sayur",
    subtheme: "Menanam Kangkung",
    date: "2026-12-20",
    session: "Pagi",
    groupName: "Kelompok B",
    creatorMembershipId: "mem-1",
    creatorName: "Bu Nur",
    previousStatus: "READY",
    trashedAt: "2026-12-21T08:00:00.000Z",
    daysRemaining: 29,
  },
];

describe("RphTrashList", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    actions.restorePlan.mockReset();
    actions.deletePlanPermanently.mockReset();
    routerMock.refresh.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("renders empty state when Trash has no items", async () => {
    await act(async () => root.render(<RphTrashList items={[]} />));
    expect(container.textContent).toContain("Tempat Sampah kosong");
    expect(container.querySelector('a[href="/rph"]')).not.toBeNull();
  });

  it("shows 30-day countdown, restores a trashed plan, and confirms permanent deletion", async () => {
    actions.restorePlan.mockResolvedValue({ ok: true, value: null });
    actions.deletePlanPermanently.mockResolvedValue({ ok: true, value: null });

    await act(async () =>
      root.render(<RphTrashList items={trashedItems} showCreator />),
    );

    expect(container.textContent).toContain("Kebun Sayur");
    expect(container.textContent).toContain("Bu Nur");
    expect(container.textContent).toContain("Sisa 29 hari");
    expect(container.textContent).toContain("Siap digunakan");

    const restoreBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Pulihkan",
    )!;
    await act(async () => restoreBtn.click());
    expect(actions.restorePlan).toHaveBeenCalledWith({ planId: "trash-1" });
    expect(routerMock.refresh).toHaveBeenCalledTimes(1);

    // Re-render item to verify inline permanent deletion confirmation
    await act(async () =>
      root.render(<RphTrashList items={trashedItems} showCreator />),
    );
    const deleteBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Hapus permanen",
    )!;
    await act(async () => deleteBtn.click());
    expect(actions.deletePlanPermanently).not.toHaveBeenCalled();

    const confirmBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Ya, hapus permanen",
    )!;
    await act(async () => confirmBtn.click());
    expect(actions.deletePlanPermanently).toHaveBeenCalledWith({ planId: "trash-1" });
    expect(routerMock.refresh).toHaveBeenCalledTimes(2);
  });
});
