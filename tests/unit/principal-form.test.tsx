import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));
vi.mock("../../app/(protected)/superuser/schools/actions", () => ({
  createSchoolAndPrincipal: createMock,
  addPrincipal: vi.fn(), resetPrincipalPassword: vi.fn(), selectSchool: vi.fn(),
}));
import { PrincipalForm } from "../../components/users/principal-form";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); createMock.mockReset(); });

it("shows a recoverable message after failure and clears the password after successful creation", async () => {
  createMock.mockRejectedValueOnce(new Error("database detail must stay private"));
  await act(async () => root.render(<PrincipalForm mode="school" />));
  const form = container.querySelector("form")!;
  const password = container.querySelector<HTMLInputElement>('input[type="password"]')!;
  for (const field of container.querySelectorAll<HTMLInputElement>("input")) field.value = "Example";
  password.value = "SandiAman123!";
  await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Gagal menyimpan");
  expect(container.textContent).not.toContain("database detail");
  expect(container.querySelector("button")?.disabled).toBe(false);
  createMock.mockResolvedValueOnce({ schoolId: "school", principalUserId: "principal" });
  await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(container.querySelector('[role="status"]')?.textContent).toContain("berhasil");
  expect(password.value).toBe("");
});
