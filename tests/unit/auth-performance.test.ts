// @vitest-environment node
import { compare, getRounds, hash } from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userFindFirst: vi.fn(),
  userUpdateMany: vi.fn(),
  accountUpdateMany: vi.fn(),
  sessionDeleteMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.stubEnv(
  "BETTER_AUTH_SECRET",
  "perf-test-secret-with-at-least-32-characters",
);
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

vi.mock("../../lib/core/db", () => ({
  db: {
    user: { findFirst: mocks.userFindFirst, updateMany: mocks.userUpdateMany },
    account: { updateMany: mocks.accountUpdateMany },
    session: { deleteMany: mocks.sessionDeleteMany },
    $transaction: mocks.transaction,
  },
}));

import { auth } from "../../lib/core/auth";
import * as authAudit from "../../lib/core/auth-audit";
import { hashControlledPassword } from "../../lib/core/password-policy";

describe("Auth speedups, cookieCache, cost 10, and lazy rehash", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.accountUpdateMany.mockResolvedValue({ count: 1 });
    mocks.userUpdateMany.mockResolvedValue({ count: 1 });
    mocks.transaction.mockImplementation(
      async (
        fnOrOps:
          | ((tx: {
              user: { updateMany: typeof mocks.userUpdateMany };
              account: { updateMany: typeof mocks.accountUpdateMany };
            }) => Promise<unknown>)
          | unknown[],
      ) =>
        typeof fnOrOps === "function"
          ? fnOrOps({
              user: { updateMany: mocks.userUpdateMany },
              account: { updateMany: mocks.accountUpdateMany },
            })
          : fnOrOps,
    );
  });

  it("enables 60-second cookieCache on BetterAuth sessions", () => {
    expect(auth.options.session?.cookieCache).toEqual({
      enabled: true,
      maxAge: 60,
    });
  });

  it("hashes controlled passwords at bcrypt cost 10", async () => {
    const hashed = await hashControlledPassword("SandiBaru123!");
    expect(getRounds(hashed)).toBe(10);
    expect(await compare("SandiBaru123!", hashed)).toBe(true);
  });

  it("returns sign-in response without blocking on audit or rehash writes", async () => {
    const audit = vi.fn(() => new Promise<void>(() => {}));
    const rehash = vi.fn(() => new Promise<void>(() => {}));
    const wrapped = (
      authAudit.withEmailSignInAudit as (
        handler: (req: Request) => Promise<Response>,
        auditFn: (email: string, succeeded: boolean) => Promise<void>,
        rehashFn: (email: string, password: string) => Promise<void>,
      ) => (req: Request) => Promise<Response>
    )(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }), audit, rehash);

    const request = new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "guru@tk.test",
        password: "SecretPassword123!",
      }),
    });

    const response = await wrapped(request);
    expect(response.status).toBe(200);
    expect(audit).toHaveBeenCalledWith("guru@tk.test", true);
    expect(rehash).toHaveBeenCalledWith("guru@tk.test", "SecretPassword123!");
  });

  it("lazily upgrades legacy cost-12 password hashes to cost 10 without revoking sessions", async () => {
    const rehashLegacy = (
      authAudit as unknown as {
        rehashLegacyPasswordIfNeeded?: (
          email: string,
          password: string,
        ) => Promise<void>;
      }
    ).rehashLegacyPasswordIfNeeded;

    expect(typeof rehashLegacy).toBe("function");

    const oldHash = await hash("SandiLama123!", 12);
    mocks.userFindFirst.mockResolvedValue({
      id: "user-legacy",
      passwordHash: oldHash,
      accounts: [{ password: oldHash }],
    });

    await rehashLegacy!("Guru@tk.test", "SandiLama123!");

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.accountUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: "user-legacy",
        providerId: "credential",
        password: oldHash,
      },
      data: { password: expect.any(String) },
    });
    const updatedHash = mocks.accountUpdateMany.mock.calls[0][0].data
      .password as string;
    expect(getRounds(updatedHash)).toBe(10);
    expect(await compare("SandiLama123!", updatedHash)).toBe(true);
    expect(mocks.userUpdateMany).toHaveBeenCalledWith({
      where: { id: "user-legacy", passwordHash: oldHash },
      data: { passwordHash: updatedHash },
    });
    expect(mocks.sessionDeleteMany).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.accountUpdateMany.mockResolvedValue({ count: 0 });
    mocks.userFindFirst.mockResolvedValue({
      id: "user-raced",
      passwordHash: oldHash,
      accounts: [{ password: oldHash }],
    });
    await rehashLegacy!("guru@tk.test", "SandiLama123!");
    expect(mocks.userUpdateMany).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.accountUpdateMany.mockResolvedValue({ count: 1 });
    mocks.userFindFirst.mockResolvedValue({
      id: "user-modern",
      passwordHash: updatedHash,
      accounts: [{ password: updatedHash }],
    });
    await rehashLegacy!("guru@tk.test", "SandiLama123!");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
