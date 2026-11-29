# Aplikasi Sekolah Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the responsive multi-school foundation: authentication, Superuser controls, school membership and permissions, and role-specific dashboards.

**Architecture:** A Next.js App Router application serves the responsive interface and server-side actions. PostgreSQL stores every tenant-owned record with a `schoolId`; Prisma owns schema migrations and typed access. Better Auth handles credentials and sessions, while a small authorization service checks the active membership and module permission before any protected action.

**Tech Stack:** Next.js, TypeScript, Tailwind CSS, PostgreSQL, Prisma ORM, Better Auth, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/tk-school-dashboard-mvp-spec.md`

## Global Constraints

- Build a web application only; mobile support is responsive browser UI, not a native app.
- Use white surfaces, blue gradients only as accents, and 4–8px component corner radii.
- Every school-owned query and mutation must filter by `schoolId` on the server.
- Do not create parent accounts, payment-gateway code, QR inventory code, health/alergy records, or RPH approval states.
- Permission levels are exactly `NONE`, `VIEW`, and `MANAGE`; default teacher finance permission is `NONE`.
- Password resets and permission changes must create immutable audit records.
- Use Node.js 20 or later and pnpm.

## Project Structure

```text
aplikasi-sekolah/
  app/
    (auth)/login/page.tsx
    (protected)/layout.tsx
    (protected)/dashboard/page.tsx
    (protected)/superuser/schools/page.tsx
    (protected)/school/users/page.tsx
    api/auth/[...all]/route.ts
    globals.css
    layout.tsx
  components/
    auth/login-form.tsx
    dashboard/dashboard-shell.tsx
    dashboard/superuser-dashboard.tsx
    dashboard/school-dashboard.tsx
    users/permission-editor.tsx
  lib/
    auth.ts
    db.ts
    permissions.ts
    audit.ts
    school-context.ts
    validations.ts
  prisma/
    schema.prisma
    seed.ts
  tests/
    unit/permissions.test.ts
    unit/audit.test.ts
    integration/school-isolation.test.ts
    e2e/login-and-dashboard.spec.ts
  docs/superpowers/specs/
  docs/superpowers/plans/
```

Future plans, deliberately separate from this foundation, are: `student-class`, `rph-files`, `finance-receipts`, and `inventory`.

---

### Task 1: Scaffold the responsive application and test tooling

**Files:**
- Create: `package.json`, `next.config.ts`, `tailwind.config.ts`, `app/layout.tsx`, `app/globals.css`, `app/page.tsx`
- Create: `vitest.config.ts`, `playwright.config.ts`, `tests/e2e/smoke.spec.ts`
- Create: `.env.example`, `.gitignore`, `README.md`

**Produces:** A runnable Next.js App Router project with TypeScript, Tailwind, Vitest and Playwright commands.

- [ ] **Step 1: Scaffold the project in the requested folder**

  Run: `pnpm create next-app@latest . --ts --tailwind --eslint --app --use-pnpm --import-alias "@/*"`

- [ ] **Step 2: Add test dependencies and scripts**

  Run: `pnpm add -D vitest @vitejs/plugin-react jsdom @playwright/test`

  Add scripts `test`, `test:watch`, `test:e2e`, and `test:e2e:install` to `package.json`.

- [ ] **Step 3: Write the failing smoke test**

  ```ts
  import { test, expect } from "@playwright/test";

  test("redirects anonymous visitor to login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });
  ```

- [ ] **Step 4: Run the smoke test to verify it fails**

  Run: `pnpm test:e2e tests/e2e/smoke.spec.ts`
  Expected: FAIL because authentication routing has not been installed.

- [ ] **Step 5: Add the initial layout and route placeholder**

  Create a root layout with Indonesian language metadata and global styles defining white surfaces, `#2563eb`/`#60a5fa` accents, and 4–8px radii. Make `app/page.tsx` redirect to `/login`.

- [ ] **Step 6: Run lint and the temporary smoke test**

  Run: `pnpm lint && pnpm build`
  Expected: PASS.

- [ ] **Step 7: Commit**

  Run: `git add . && git commit -m "chore: scaffold aplikasi sekolah"`

### Task 2: Model multi-school identity, memberships, permissions, and audit records

**Files:**
- Create: `prisma/schema.prisma`, `prisma/seed.ts`, `lib/db.ts`, `lib/permissions.ts`, `lib/audit.ts`
- Create: `tests/unit/permissions.test.ts`, `tests/unit/audit.test.ts`, `tests/integration/school-isolation.test.ts`

**Interfaces:**

```ts
export type ModuleKey = "DASHBOARD" | "STUDENTS" | "RPH" | "FINANCE" | "INVENTORY" | "USERS";
export type PermissionLevel = "NONE" | "VIEW" | "MANAGE";
export type ActiveMembership = { userId: string; schoolId: string; role: "SUPERUSER" | "PRINCIPAL" | "TEACHER" };
export function canAccess(level: PermissionLevel, required: "VIEW" | "MANAGE"): boolean;
export async function listSchoolMembers(schoolId: string): Promise<Array<{ schoolId: string; userId: string }>>;
export async function permissionFor(context: Pick<ActiveMembership, "userId" | "schoolId">, membershipId: string, module: ModuleKey): Promise<PermissionLevel>;
export async function recordAudit(input: { actorUserId: string; schoolId: string | null; action: string; entityType: string; entityId: string; metadata: Record<string, string> }): Promise<void>;
```

Audit reads are intentionally deferred to Task 3, where caller identity can be derived from the authenticated server session rather than accepted as a target user ID.

- [ ] **Step 1: Write failing permission tests**

  ```ts
  expect(canAccess("NONE", "VIEW")).toBe(false);
  expect(canAccess("VIEW", "VIEW")).toBe(true);
  expect(canAccess("VIEW", "MANAGE")).toBe(false);
  expect(canAccess("MANAGE", "MANAGE")).toBe(true);
  ```

- [ ] **Step 2: Run unit tests to verify failure**

  Run: `pnpm vitest run tests/unit/permissions.test.ts`
  Expected: FAIL because `canAccess` is not defined.

- [ ] **Step 3: Define Prisma models and enums**

  Add `User`, `School`, `SchoolMembership`, `ModulePermission`, and `AuditLog`. `SchoolMembership` has a unique `(userId, schoolId)` key. `ModulePermission` has a unique `(membershipId, module)` key. `AuditLog` stores actor, optional school, action, entity type/id, JSON metadata, and `createdAt`.

- [ ] **Step 4: Implement authorization helpers and audit writer**

  Implement `canAccess` as `MANAGE` satisfying both required levels and `VIEW` satisfying only `VIEW`. Implement `recordAudit` with Prisma `auditLog.create`.

- [ ] **Step 5: Write and run school-isolation integration test**

  ```ts
  expect(await listSchoolMembers(schoolA.id)).toEqual([
    expect.objectContaining({ schoolId: schoolA.id }),
  ]);
  expect(await listSchoolMembers(schoolA.id)).not.toContainEqual(
    expect.objectContaining({ schoolId: schoolB.id }),
  );
  ```

  Run: `pnpm vitest run tests/unit tests/integration`
  Expected: PASS.

- [ ] **Step 6: Generate and apply the first migration**

  Run: `pnpm prisma migrate dev --name foundation_identity`

- [ ] **Step 7: Commit**

  Run: `git add prisma lib tests && git commit -m "feat: add multi-school permission foundation"`

### Task 3: Add credential login, sessions, and protected route guards

**Files:**
- Create: `lib/auth.ts`, `app/api/auth/[...all]/route.ts`, `app/(auth)/login/page.tsx`, `components/auth/login-form.tsx`, `app/(protected)/layout.tsx`, `lib/school-context.ts`
- Modify: `app/page.tsx`, `prisma/schema.prisma`, `lib/audit.ts`
- Test: `tests/e2e/login-and-dashboard.spec.ts`

**Interfaces:**

```ts
export async function requireSession(): Promise<{ user: { id: string; email: string } }>;
export async function requireActiveMembership(): Promise<ActiveMembership>;
export async function requireModulePermission(module: ModuleKey, level: "VIEW" | "MANAGE"): Promise<ActiveMembership>;
export async function auditActionsForCurrentSession(): Promise<string[]>;
```

- [ ] **Step 1: Write the failing login E2E test**

  ```ts
  test("principal signs in and reaches the school dashboard", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email atau NIP").fill("principal@tk-ceria.test");
    await page.getByLabel("Kata sandi").fill("SandiAman123!");
    await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  ```

- [ ] **Step 2: Run the E2E test to verify failure**

  Run: `pnpm test:e2e tests/e2e/login-and-dashboard.spec.ts`
  Expected: FAIL because the login form and auth route do not exist.

- [ ] **Step 3: Install and configure Better Auth with Prisma**

  Run: `pnpm add better-auth @prisma/client bcryptjs zod`

  Configure email/password credentials, Prisma persistence, and a server-only auth secret. Add `BETTER_AUTH_SECRET` and `DATABASE_URL` to `.env.example` without real values.

- [ ] **Step 4: Implement login UI and route protection**

  The login form contains labeled Email/NIP and Kata sandi inputs, an Indonesian validation message, and a blue-gradient submit button. The protected layout calls `requireSession`; anonymous requests redirect to `/login`.

- [ ] **Step 5: Seed deterministic Superuser, principal, teacher, school, and permissions**

  Seed `principal@tk-ceria.test` with a Principal membership in TK Ceria and `teacher@tk-ceria.test` with default Teacher permissions including `FINANCE: NONE`.

- [ ] **Step 6: Run login and authorization tests**

  Run: `pnpm vitest run && pnpm test:e2e tests/e2e/login-and-dashboard.spec.ts`
  Expected: PASS.

- [ ] **Step 7: Commit**

  Run: `git add app components lib prisma tests .env.example && git commit -m "feat: add protected credential login"`

### Task 4: Implement Superuser school and principal controls

**Files:**
- Create: `app/(protected)/superuser/schools/page.tsx`, `app/(protected)/superuser/schools/actions.ts`, `components/dashboard/superuser-dashboard.tsx`, `components/users/principal-form.tsx`
- Modify: `lib/school-context.ts`, `lib/audit.ts`
- Test: `tests/integration/superuser-school-actions.test.ts`, `tests/e2e/superuser-school-management.spec.ts`

**Interfaces:**

```ts
export async function createSchoolAndPrincipal(input: { schoolName: string; principalName: string; principalEmail: string; temporaryPassword: string }): Promise<{ schoolId: string; principalUserId: string }>;
export async function resetPrincipalPassword(input: { principalUserId: string; newPassword: string }): Promise<void>;
```

- [ ] **Step 1: Write failing Superuser action tests**

  ```ts
  await expect(createSchoolAndPrincipal({ schoolName: "TK Pelangi", principalName: "Ibu Dina", principalEmail: "dina@tk-pelangi.test", temporaryPassword: "SandiAman123!" })).resolves.toEqual(expect.objectContaining({ schoolId: expect.any(String) }));
  expect(await auditActionsForCurrentSession()).toContain("SCHOOL_CREATED");
  ```

- [ ] **Step 2: Run the action tests to verify failure**

  Run: `pnpm vitest run tests/integration/superuser-school-actions.test.ts`
  Expected: FAIL because Superuser actions do not exist.

- [ ] **Step 3: Implement server actions with Superuser-only guards**

  Create the school, User, Principal membership, default permissions, and audit records in one database transaction. Reject a non-Superuser before any write. Hash password values before persistence.

- [ ] **Step 4: Build the Superuser dashboard and school list**

  Show active schools, principal count, total teacher count, recent audit activity, and actions to add school, add principal, and reset a principal password. Use white cards with 5px radii and blue-gradient primary buttons.

- [ ] **Step 5: Verify cross-school isolation and reset audit logging**

  Run: `pnpm vitest run tests/integration/superuser-school-actions.test.ts tests/integration/school-isolation.test.ts`
  Expected: PASS.

- [ ] **Step 6: Commit**

  Run: `git add app components lib tests && git commit -m "feat: add superuser school controls"`

### Task 5: Implement principal teacher accounts and module permissions

**Files:**
- Create: `app/(protected)/school/users/page.tsx`, `app/(protected)/school/users/actions.ts`, `components/users/permission-editor.tsx`, `components/users/teacher-form.tsx`
- Modify: `lib/permissions.ts`, `lib/audit.ts`
- Test: `tests/integration/principal-teacher-actions.test.ts`, `tests/e2e/principal-permissions.spec.ts`

**Interfaces:**

```ts
export async function createTeacher(input: { name: string; email: string; temporaryPassword: string; schoolId: string }): Promise<{ membershipId: string }>;
export async function updateModulePermission(input: { membershipId: string; module: ModuleKey; level: PermissionLevel }): Promise<void>;
export async function resetTeacherPassword(input: { membershipId: string; newPassword: string }): Promise<void>;
```

- [ ] **Step 1: Write failing principal permission tests**

  ```ts
  await updateModulePermission({ membershipId: teacherMembership.id, module: "FINANCE", level: "MANAGE" });
  expect(await permissionFor(activePrincipalMembership, teacherMembership.id, "FINANCE")).toBe("MANAGE");
  expect(await auditActionsForCurrentSession()).toContain("MODULE_PERMISSION_CHANGED");
  ```

- [ ] **Step 2: Run tests to verify failure**

  Run: `pnpm vitest run tests/integration/principal-teacher-actions.test.ts`
  Expected: FAIL because principal teacher actions do not exist.

- [ ] **Step 3: Implement principal-scoped server actions**

  Require a Principal membership and confirm the requested membership belongs to the same `schoolId`. Create teacher records with default module permissions, change one permission at a time, reset passwords, and write audit entries for every action.

- [ ] **Step 4: Build teacher management and permission editor UI**

  Show name, assigned class placeholder, account status, and each module with `Tidak ada akses`, `Lihat`, `Kelola` controls. Make Finance initially `Tidak ada akses`; show the save action only for a principal.

- [ ] **Step 5: Add denial coverage**

  Test that a teacher cannot create users, cannot change permissions, and cannot change a membership from another school.

- [ ] **Step 6: Run integration and E2E tests**

  Run: `pnpm vitest run tests/integration/principal-teacher-actions.test.ts && pnpm test:e2e tests/e2e/principal-permissions.spec.ts`
  Expected: PASS.

- [ ] **Step 7: Commit**

  Run: `git add app components lib tests && git commit -m "feat: add principal teacher permissions"`

### Task 6: Render responsive dashboards from real access context

**Files:**
- Create: `app/(protected)/dashboard/page.tsx`, `components/dashboard/dashboard-shell.tsx`, `components/dashboard/school-dashboard.tsx`
- Create: `lib/dashboard.ts`, `tests/unit/dashboard-model.test.ts`
- Modify: `app/(protected)/layout.tsx`, `tests/e2e/login-and-dashboard.spec.ts`

**Interfaces:**

```ts
export async function getDashboardModel(membership: ActiveMembership): Promise<
  | { kind: "superuser"; schoolCount: number; principalCount: number; teacherCount: number }
  | { kind: "school"; schoolName: string; role: "PRINCIPAL" | "TEACHER"; allowedModules: ModuleKey[] }
>;
```

- [ ] **Step 1: Write failing dashboard model tests**

  ```ts
  expect(await getDashboardModel(superuserMembership)).toMatchObject({ kind: "superuser", schoolCount: 1 });
  expect(await getDashboardModel(teacherMembership)).toMatchObject({ kind: "school", role: "TEACHER" });
  ```

- [ ] **Step 2: Run tests to verify failure**

  Run: `pnpm vitest run tests/unit/dashboard-model.test.ts`
  Expected: FAIL because `getDashboardModel` is not defined.

- [ ] **Step 3: Implement dashboard model and role-aware navigation**

  Build the navigation server-side from allowed modules. Superuser sees central school controls. Principal sees school operational placeholders. Teacher sees only permitted modules; Finance is hidden unless that membership has at least `VIEW`.

- [ ] **Step 4: Implement responsive dashboard components**

  On small screens, use a compact header and bottom/overflow navigation. On desktop, use the blue sidebar. Ensure tables collapse to priority fields rather than horizontal overflow.

- [ ] **Step 5: Extend E2E coverage**

  Add assertions that the seeded teacher cannot see Finance, the principal can see Users, and a 390px viewport has no horizontal page scroll.

- [ ] **Step 6: Run the complete foundation verification suite**

  Run: `pnpm lint && pnpm vitest run && pnpm test:e2e && pnpm build`
  Expected: PASS.

- [ ] **Step 7: Commit**

  Run: `git add app components lib tests && git commit -m "feat: add role-aware responsive dashboards"`

## Coverage Self-Review

- Multi-school isolation: Tasks 2, 4, 5, and 6.
- Superuser school/principal/password controls: Task 4.
- Principal teacher creation, password reset, and granular module access: Task 5.
- Responsive login and dashboards: Tasks 1, 3, and 6.
- Audit requirements: Tasks 2, 4, and 5.
- RPH, student, finance, file storage, receipts, and inventory are intentionally separated into the four future implementation plans named above.
