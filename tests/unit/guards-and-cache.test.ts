import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
  requireActiveMembership: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("../../lib/core/school-context", () => ({
  requireActiveMembership: mocks.requireActiveMembership,
}));

vi.mock("../../lib/core/db", () => ({
  db: {
    schoolMembership: { findFirst: mocks.findFirst },
  },
}));

import { db } from "../../lib/core/db";
import { resolveModuleContext } from "../../lib/core/guards";
import { guardPage } from "../../lib/core/page-guard";

class SampleAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SampleAuthError";
  }
}

describe("Shared guard rails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("denies SUPERUSER and NONE permission, grants PRINCIPAL MANAGE, and scopes TEACHER levels", async () => {
    mocks.requireActiveMembership.mockResolvedValue({
      userId: "u-1",
      schoolId: "s-1",
      role: "SUPERUSER",
    });
    mocks.findFirst.mockResolvedValue({ id: "m-1", permissions: [{ level: "MANAGE" }] });

    await expect(
      resolveModuleContext("RPH", db, (msg) => new SampleAuthError(msg)),
    ).rejects.toBeInstanceOf(SampleAuthError);

    mocks.requireActiveMembership.mockResolvedValue({
      userId: "u-2",
      schoolId: "s-1",
      role: "PRINCIPAL",
    });
    await expect(
      resolveModuleContext("RPH", db, (msg) => new SampleAuthError(msg)),
    ).resolves.toMatchObject({
      membershipId: "m-1",
      level: "MANAGE",
      canManage: true,
    });

    mocks.requireActiveMembership.mockResolvedValue({
      userId: "u-3",
      schoolId: "s-1",
      role: "TEACHER",
    });
    mocks.findFirst.mockResolvedValue({ id: "m-3", permissions: [{ level: "NONE" }] });
    await expect(
      resolveModuleContext("RPH", db, (msg) => new SampleAuthError(msg)),
    ).rejects.toBeInstanceOf(SampleAuthError);

    mocks.findFirst.mockResolvedValue({
      id: "m-3",
      permissions: [{ level: "VIEW" }],
      assignedClasses: [{ classId: "cls-1" }],
    });
    await expect(
      resolveModuleContext("STUDENTS", db, (msg) => new SampleAuthError(msg), {
        includeAssignedClasses: true,
      }),
    ).resolves.toEqual({
      membership: { userId: "u-3", schoolId: "s-1", role: "TEACHER" },
      membershipId: "m-3",
      level: "VIEW",
      canManage: false,
      assignedClassIds: ["cls-1"],
    });
  });

  it("bypasses default db client and queries custom transaction client directly", async () => {
    const txFindFirst = vi.fn().mockResolvedValue({
      id: "m-tx",
      permissions: [{ level: "MANAGE" }],
    });
    const fakeTx = { schoolMembership: { findFirst: txFindFirst } } as unknown as typeof db;
    mocks.requireActiveMembership.mockResolvedValue({
      userId: "u-4",
      schoolId: "s-1",
      role: "TEACHER",
    });

    const res = await resolveModuleContext("FINANCE", fakeTx, (msg) => new SampleAuthError(msg));
    expect(txFindFirst).toHaveBeenCalledOnce();
    expect(mocks.findFirst).not.toHaveBeenCalled();
    expect(res.membershipId).toBe("m-tx");
  });

  it("redirects on expected auth error in guardPage and rethrows unexpected errors", async () => {
    await expect(
      guardPage(
        async () => {
          throw new SampleAuthError("denied");
        },
        { catchErrors: [SampleAuthError], redirectTo: "/dashboard" },
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/dashboard");
    expect(mocks.redirect).toHaveBeenCalledWith("/dashboard");

    await expect(
      guardPage(
        async () => {
          throw new Error("boom");
        },
        { catchErrors: [SampleAuthError] },
      ),
    ).rejects.toThrow("boom");
  });
});
