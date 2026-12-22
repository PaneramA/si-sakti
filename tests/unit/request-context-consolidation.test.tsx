import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  userFindUnique: vi.fn(),
  membershipFindFirst: vi.fn(),
  schoolFindMany: vi.fn(),
  cacheStores: [] as Array<Map<string, unknown>>,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    // Model Next.js RSC per-request React.cache() lifecycle inside Vitest jsdom.
    cache: <T extends (...args: never[]) => unknown>(fn: T) => {
      const store = new Map<string, unknown>();
      mocks.cacheStores.push(store);
      return ((...args: Parameters<T>) => {
        const key = JSON.stringify(args);
        if (!store.has(key)) {
          store.set(key, fn(...args));
        }
        return store.get(key) as ReturnType<T>;
      }) as T;
    },
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("../../lib/core/auth", () => ({
  requireSession: mocks.requireSession,
}));

vi.mock("../../lib/core/db", () => ({
  db: {
    user: { findUnique: mocks.userFindUnique },
    schoolMembership: { findFirst: mocks.membershipFindFirst },
    school: { findMany: mocks.schoolFindMany },
  },
}));

import { SchoolPageShell } from "../../components/dashboard/school-page-shell";
import { getDashboardModel } from "../../lib/core/dashboard";
import { db } from "../../lib/core/db";
import { resolveModuleContext } from "../../lib/core/guards";
import {
  MembershipRequiredError,
  requireActiveMembership,
} from "../../lib/core/school-context";

class DeniedError extends Error {}

describe("Request context consolidation and recovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const store of mocks.cacheStores) {
      store.clear();
    }
    mocks.membershipFindFirst.mockRejectedValue(
      new Error("Redundant schoolMembership.findFirst should not run"),
    );
  });

  it("reuses one user.findUnique query across requireActiveMembership, getDashboardModel, and resolveModuleContext", async () => {
    mocks.requireSession.mockResolvedValue({
      user: { id: "u-1", email: "guru@tk.test" },
    });
    mocks.userFindUnique.mockResolvedValue({
      activeSchoolId: "s-1",
      memberships: [
        {
          id: "m-1",
          userId: "u-1",
          schoolId: "s-1",
          role: "TEACHER",
          school: {
            name: "TK Ceria",
            logoFile: { id: "logo-1", archivedAt: null },
          },
          permissions: [
            { module: "DASHBOARD", level: "VIEW" },
            { module: "RPH", level: "MANAGE" },
            { module: "STUDENTS", level: "VIEW" },
            { module: "FINANCE", level: "NONE" },
          ],
          assignedClasses: [{ classId: "cls-1" }],
        },
      ],
    });

    const membership = await requireActiveMembership();
    const model = await getDashboardModel(membership);
    const context = await resolveModuleContext(
      "RPH",
      db,
      (message) => new DeniedError(message),
      { includeAssignedClasses: true },
    );

    expect(mocks.userFindUnique).toHaveBeenCalledTimes(1);
    expect(mocks.membershipFindFirst).not.toHaveBeenCalled();
    expect(model).toEqual({
      kind: "school",
      schoolName: "TK Ceria",
      schoolLogoFileId: "logo-1",
      role: "TEACHER",
      allowedModules: ["DASHBOARD", "RPH", "STUDENTS"],
    });
    expect(context).toEqual({
      membership: { userId: "u-1", schoolId: "s-1", role: "TEACHER" },
      membershipId: "m-1",
      level: "MANAGE",
      canManage: true,
      assignedClassIds: ["cls-1"],
    });
  });

  it("renders recovery message and LogoutButton when SchoolPageShell catches MembershipRequiredError", async () => {
    mocks.requireSession.mockResolvedValue({
      user: { id: "u-no-school", email: "orphan@tk.test" },
    });
    mocks.userFindUnique.mockResolvedValue({
      activeSchoolId: null,
      memberships: [],
    });

    const html = renderToStaticMarkup(
      await SchoolPageShell({
        children: <div>Halaman Terlindungi</div>,
      }) as ReactNode,
    );

    expect(html).toContain("Keluar");
    expect(html).toContain("sekolah aktif");
    expect(html).not.toContain("Halaman Terlindungi");
  });

  it("throws MembershipRequiredError when activeSchoolId does not match any membership", async () => {
    mocks.requireSession.mockResolvedValue({
      user: { id: "u-mismatch", email: "mismatch@tk.test" },
    });
    mocks.userFindUnique.mockResolvedValue({
      activeSchoolId: "s-revoked",
      memberships: [],
    });

    await expect(requireActiveMembership()).rejects.toBeInstanceOf(
      MembershipRequiredError,
    );
  });
});
