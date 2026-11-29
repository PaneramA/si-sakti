import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { signOut, replace, refresh } = vi.hoisted(() => ({
  signOut: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("better-auth/react", () => ({
  createAuthClient: () => ({ signOut }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

import { LogoutButton } from "../../components/auth/logout-button";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  signOut.mockReset();
  replace.mockReset();
  refresh.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("signs out and returns protected navigation to login", async () => {
  signOut.mockResolvedValue({ data: { success: true }, error: null });
  await act(async () => root.render(<LogoutButton />));

  const button = container.querySelector("button");
  if (!button) throw new Error("Expected logout button.");
  await act(async () => button.click());

  expect(button.textContent).toBe("Keluar");
  expect(signOut).toHaveBeenCalledOnce();
  expect(replace).toHaveBeenCalledWith("/login");
  expect(refresh).toHaveBeenCalledOnce();
});
