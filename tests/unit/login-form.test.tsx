import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signInEmailMock, routerReplaceMock, routerRefreshMock } = vi.hoisted(() => ({
  signInEmailMock: vi.fn(),
  routerReplaceMock: vi.fn(),
  routerRefreshMock: vi.fn(),
}));

vi.mock("better-auth/react", () => ({
  createAuthClient: () => ({
    signIn: { email: signInEmailMock },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: routerReplaceMock, refresh: routerRefreshMock }),
}));

import { LoginForm } from "../../components/auth/login-form";

describe("LoginForm", () => {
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
    signInEmailMock.mockReset();
    routerReplaceMock.mockReset();
    routerRefreshMock.mockReset();
  });

  it("navigates with single router.replace('/dashboard') without redundant router.refresh", async () => {
    signInEmailMock.mockResolvedValue({ data: { user: { id: "u-1" } } });

    await act(async () => root.render(<LoginForm />));

    const identifier = container.querySelector<HTMLInputElement>("#identifier");
    const password = container.querySelector<HTMLInputElement>("#password");
    const form = container.querySelector<HTMLFormElement>("form");
    if (!identifier || !password || !form) {
      throw new Error("Expected login form fields.");
    }

    identifier.value = "principal@tk-ceria.test";
    password.value = "SandiAman123!";

    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });

    expect(routerReplaceMock).toHaveBeenCalledTimes(1);
    expect(routerReplaceMock).toHaveBeenCalledWith("/dashboard");
    expect(routerRefreshMock).not.toHaveBeenCalled();
  });

  it("re-enables submission and shows an Indonesian message after a transport failure", async () => {
    signInEmailMock.mockRejectedValue(new Error("network unavailable"));

    await act(async () => root.render(<LoginForm />));

    expect(container.querySelector('label[for="identifier"]')?.textContent).toBe("Email");

    const identifier = container.querySelector<HTMLInputElement>("#identifier");
    const password = container.querySelector<HTMLInputElement>("#password");
    const form = container.querySelector<HTMLFormElement>("form");
    const button = container.querySelector<HTMLButtonElement>("button");

    if (!identifier || !password || !form || !button) {
      throw new Error("Expected the complete login form fixture.");
    }

    identifier.value = "principal@tk-ceria.test";
    password.value = "SandiAman123!";

    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });

    expect(button.disabled).toBe(false);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Tidak dapat menghubungi server",
    );

    signInEmailMock.mockResolvedValue({ error: { message: "Invalid credentials" } });
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });

    expect(button.disabled).toBe(false);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "Email atau kata sandi tidak sesuai.",
    );
  });
});
