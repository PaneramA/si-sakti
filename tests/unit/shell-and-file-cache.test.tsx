import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const linkPropsLog: Array<{ href: string; prefetch?: boolean }> = [];

const mocks = vi.hoisted(() => ({
  requireActiveMembership: vi.fn(),
  fileFindFirst: vi.fn(),
  readSchoolFileBuffer: vi.fn(),
  requireRphContext: vi.fn(),
  requireFinanceContext: vi.fn(),
  requireInventoryContext: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    prefetch,
    children,
    ...rest
  }: {
    href: string;
    prefetch?: boolean;
    children: React.ReactNode;
  }) => {
    linkPropsLog.push({ href, prefetch });
    return (
      <a href={href} data-prefetch={String(prefetch)} {...rest}>
        {children}
      </a>
    );
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/core/school-context", () => ({
  requireActiveMembership: mocks.requireActiveMembership,
  MembershipRequiredError: class extends Error {},
}));

vi.mock("@/lib/core/db", () => ({
  db: {
    fileAsset: { findFirst: mocks.fileFindFirst },
  },
}));

vi.mock("@/lib/core/storage", () => ({
  deleteUnreferencedStorageFiles: vi.fn(),
  readSchoolFileBuffer: mocks.readSchoolFileBuffer,
  sanitizeFileName: (name: string) => name,
  unlinkStorageFiles: vi.fn(),
}));

vi.mock("@/lib/rph/rph", () => ({
  RphAuthorizationError: class extends Error {},
  requireRphContext: mocks.requireRphContext,
}));

vi.mock("@/lib/finance/finance", () => ({
  FinanceAuthorizationError: class extends Error {},
  requireFinanceContext: mocks.requireFinanceContext,
}));

vi.mock("@/lib/inventory/inventory", () => ({
  InventoryAuthorizationError: class extends Error {},
  requireInventoryContext: mocks.requireInventoryContext,
}));

import { GET } from "../../app/api/files/[id]/route";
import { DashboardShell } from "../../components/dashboard/dashboard-shell";
import { SchoolDashboard } from "../../components/dashboard/school-dashboard";

describe("File cache headers and persistent DashboardShell", () => {
  beforeEach(() => {
    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    vi.clearAllMocks();
    linkPropsLog.length = 0;
    mocks.requireActiveMembership.mockResolvedValue({
      userId: "u-1",
      schoolId: "s-1",
      role: "PRINCIPAL",
    });
    mocks.readSchoolFileBuffer.mockResolvedValue(Buffer.from("png-bytes"));
    mocks.requireRphContext.mockResolvedValue({
      canManagePlan: true,
      membershipId: "m-1",
    });
    mocks.requireFinanceContext.mockResolvedValue({ canManageFinance: true });
    mocks.requireInventoryContext.mockResolvedValue({
      canManageInventory: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("caches SCHOOL_LOGO privately for 1 hour and forces no-store for sensitive file scopes", async () => {
    const scopeCases: Array<{
      scope:
        | "SCHOOL_LOGO"
        | "RPH_ATTACHMENT"
        | "FINANCE_RECEIPT_PROOF"
        | "INVENTORY_PHOTO";
      expectedCacheControl: string;
    }> = [
      {
        scope: "SCHOOL_LOGO",
        expectedCacheControl:
          "private, max-age=3600, stale-while-revalidate=86400",
      },
      {
        scope: "RPH_ATTACHMENT",
        expectedCacheControl: "private, no-store",
      },
      {
        scope: "FINANCE_RECEIPT_PROOF",
        expectedCacheControl: "private, no-store",
      },
      {
        scope: "INVENTORY_PHOTO",
        expectedCacheControl: "private, no-store",
      },
    ];

    for (const testCase of scopeCases) {
      mocks.fileFindFirst.mockResolvedValueOnce({
        id: `file-${testCase.scope}`,
        schoolId: "s-1",
        scope: testCase.scope,
        originalName: "berkas.png",
        mimeType: "image/png",
        storageKey: `school/s-1/${testCase.scope}.png`,
        rphAttachments:
          testCase.scope === "RPH_ATTACHMENT"
            ? [{ plan: { creatorMembershipId: "m-1", status: "READY" } }]
            : [],
      });

      const response = await GET(new Request("http://localhost:3000/api/files/1"), {
        params: Promise.resolve({ id: "1" }),
      });

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe(
        testCase.expectedCacheControl,
      );
    }
  });

  it("renders SchoolDashboard without sidebar shell when withShell={false}", () => {
    const html = renderToStaticMarkup(
      <SchoolDashboard
        model={{
          kind: "school",
          schoolName: "TK Ceria",
          schoolLogoFileId: "logo-1",
          role: "TEACHER",
          allowedModules: ["DASHBOARD", "RPH"],
        }}
        withShell={false}
      />,
    );

    expect(html).toContain("Dashboard TK Ceria");
    expect(html).not.toContain('aria-label="Navigasi utama"');
    expect(html).not.toContain('aria-label="Navigasi mobile"');
  });

  it("disables automatic prefetch on DashboardShell navigation links and warms session cache only when needed", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    try {
      await act(async () =>
        root.render(
          <DashboardShell
            hasSessionCache={true}
            navigation={[
              { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
              { label: "RPH", href: "/rph", icon: "rph" },
              { label: "Data murid", href: "/students", icon: "students" },
              { label: "Keuangan", href: "/finance", icon: "finance" },
            ]}
            title="TK Ceria"
          >
            <div>Konten</div>
          </DashboardShell>,
        ),
      );

      expect(linkPropsLog.length).toBeGreaterThan(0);
      for (const link of linkPropsLog) {
        expect(link.prefetch).toBe(false);
      }
      const shellRoot = container.firstElementChild;
      expect(shellRoot?.className).toContain("overflow-x-clip");
      expect(shellRoot?.className).not.toContain("overflow-x-hidden");
      expect(fetchMock).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(62_500);
      });
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/get-session",
        expect.objectContaining({
          credentials: "same-origin",
          cache: "no-store",
        }),
      );

      fetchMock.mockClear();
      await act(async () =>
        root.render(
          <DashboardShell
            hasSessionCache={false}
            navigation={[{ label: "RPH", href: "/rph", icon: "rph" }]}
            title="TK Ceria"
          >
            <div>Konten</div>
          </DashboardShell>,
        ),
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
