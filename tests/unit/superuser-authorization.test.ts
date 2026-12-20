import { beforeEach, expect, it, vi } from "vitest";

const { session, userContext, membership } = vi.hoisted(() => ({
  session: vi.fn(), userContext: vi.fn(), membership: vi.fn(),
}));
vi.mock("../../lib/core/auth", () => ({ requireSession: session }));
// Only the unavailable persistence boundary is replaced. The session/context
// guards, role check, validation and action entry points are the real code.
vi.mock("../../lib/core/db", () => ({ db: {
  user: { findUnique: userContext },
  schoolMembership: { findFirst: membership },
  $transaction: () => { throw new Error("A write transaction was reached"); },
} }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { addPrincipal, createSchoolAndPrincipal, resetPrincipalPassword, selectSchool } from "../../app/(protected)/superuser/schools/actions";

const input = { schoolName: "TK Pelangi", principalName: "Ibu Dina", principalEmail: "dina@example.test", temporaryPassword: "SandiAman123!" };
beforeEach(() => {
  session.mockResolvedValue({ user: { id: "actor", email: "actor@example.test" } });
  userContext.mockResolvedValue({ activeSchoolId: "active-school" });
  membership.mockImplementation(async ({ where }: { where: { userId: string; schoolId: string } }) => {
    if (where.userId !== "actor" || where.schoolId !== "active-school") throw new Error("Unscoped membership read");
    return { userId: "actor", schoolId: "active-school", role: "TEACHER" };
  });
});

it.each(["TEACHER", "PRINCIPAL"])("denies all management entry points for an active %s before reaching writes", async (role) => {
  membership.mockResolvedValue({ userId: "actor", schoolId: "active-school", role });
  for (const operation of [() => createSchoolAndPrincipal(input), () => addPrincipal(input), () => resetPrincipalPassword({ principalUserId: "target", newPassword: "Replacement123!" }), () => selectSchool("another-school")]) {
    await expect(operation()).rejects.toMatchObject({ name: "SuperuserRequiredError" });
  }
});

it("denies a missing or revoked active school rather than falling back", async () => {
  userContext.mockResolvedValueOnce({ activeSchoolId: null });
  await expect(createSchoolAndPrincipal(input)).rejects.toMatchObject({ name: "MembershipRequiredError" });
  membership.mockResolvedValueOnce(null);
  await expect(addPrincipal(input)).rejects.toMatchObject({ name: "MembershipRequiredError" });
});

it("binds the membership lookup to the session user and persisted active school", async () => {
  await expect(createSchoolAndPrincipal(input)).rejects.toMatchObject({ name: "SuperuserRequiredError" });
});

it("rejects malformed fields and byte-truncated bcrypt credentials before writing", async () => {
  membership.mockResolvedValue({ userId: "actor", schoolId: "active-school", role: "SUPERUSER" });
  for (const invalid of [{ ...input, schoolName: " " }, { ...input, principalName: " " }, { ...input, principalEmail: "invalid" }, { ...input, temporaryPassword: "short" }, { ...input, temporaryPassword: "é".repeat(40) }]) {
    await expect(createSchoolAndPrincipal(invalid)).rejects.toMatchObject({ name: "ZodError" });
  }
});
