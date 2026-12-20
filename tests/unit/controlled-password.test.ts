import { beforeEach, expect, it, vi } from "vitest";
import { compare } from "bcryptjs";

const state = vi.hoisted(() => ({ role: "PRINCIPAL", memberships: [] as { schoolId: string; role: string }[], passwordHash: "original", accountPassword: "original", sessions: 1, audits: [] as unknown[] }));
vi.mock("../../lib/core/auth", () => ({ requireSession: async () => ({ user: { id: "actor", email: "actor@example.test" } }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/core/db", () => {
  const client = {
    user: {
      findUnique: async () => ({ activeSchoolId: "school" }),
      findFirst: async () => ({ id: "target" }),
      update: async ({ data }: { data: { passwordHash: string } }) => { state.passwordHash = data.passwordHash; },
    },
    schoolMembership: {
      findFirst: async ({ where }: { where: { userId?: string } }) => where.userId === "actor"
        ? { userId: "actor", schoolId: "school", role: state.role }
        : { id: "membership", userId: "target" },
      findMany: async ({ where }: { where: { userId: string } }) => {
        if (where.userId !== "target") throw new Error("Wrong reset identity");
        return state.memberships;
      },
    },
    account: { upsert: async ({ update }: { update: { password: string } }) => { state.accountPassword = update.password; } },
    session: { deleteMany: async () => { state.sessions = 0; } },
    auditLog: { create: async ({ data }: { data: unknown }) => { state.audits.push(data); } },
  };
  return { db: { ...client, $transaction: async (fn: (tx: typeof client) => unknown) => fn(client) } };
});
import { resetTeacherPassword } from "../../app/(protected)/school/users/actions";
import { resetPrincipalPassword } from "../../app/(protected)/superuser/schools/actions";

beforeEach(() => {
  state.role = "PRINCIPAL";
  state.memberships = [{ schoolId: "school", role: "TEACHER" }];
  state.passwordHash = "original";
  state.accountPassword = "original";
  state.sessions = 1;
  state.audits = [];
});

for (const targetRole of ["TEACHER", "PRINCIPAL"] as const) {
  const reset = () => targetRole === "TEACHER"
    ? resetTeacherPassword({ membershipId: "membership", newPassword: "Replacement123!" })
    : resetPrincipalPassword({ principalUserId: "target", newPassword: "Replacement123!" });
  it.each(["TEACHER", "PRINCIPAL", "SUPERUSER"])(`denies a local ${targetRole} reset when the same account has a %s membership elsewhere`, async (otherRole) => {
    state.role = targetRole === "TEACHER" ? "PRINCIPAL" : "SUPERUSER";
    state.memberships = [{ schoolId: "school", role: targetRole }, { schoolId: "elsewhere", role: otherRole }];
    await expect(reset()).rejects.toMatchObject({ name: "SharedAccountResetDeniedError" });
    expect([state.passwordHash, state.accountPassword, state.sessions, state.audits]).toEqual(["original", "original", 1, []]);
  });
  it(`resets a single-school ${targetRole}, synchronizes hashes, revokes sessions and audits without secrets`, async () => {
    state.role = targetRole === "TEACHER" ? "PRINCIPAL" : "SUPERUSER";
    state.memberships = [{ schoolId: "school", role: targetRole }];
    await reset();
    expect(await compare("Replacement123!", state.passwordHash)).toBe(true);
    expect(state.accountPassword).toBe(state.passwordHash);
    expect(state.sessions).toBe(0);
    expect(state.audits).toEqual([expect.objectContaining({ actorUserId: "actor", schoolId: "school", action: `${targetRole}_PASSWORD_RESET` })]);
    expect(JSON.stringify(state.audits)).not.toContain("Replacement123!");
    expect(JSON.stringify(state.audits)).not.toContain(state.passwordHash);
  });
}
