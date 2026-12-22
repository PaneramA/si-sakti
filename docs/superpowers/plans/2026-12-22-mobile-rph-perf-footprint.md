# Mobile RPH Editor, Speed & VPS Footprint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate horizontal cutoff and fit RPH editing onto a single mobile screen (`360px`), slash login and tab-navigation latency on the `1.9 GiB` VPS, and shrink `.next/standalone` plus Docker `runner`/`migrator` images without breaking any existing workflows or tests.

**Architecture:** Request-scoped context consolidation attaches an in-memory `WeakMap` snapshot to the `React.cache()`-memoized `ActiveMembership` object so `SchoolPageShell`, `getDashboardModel()`, and `resolveModuleContext()` share a single `db.user.findUnique` call per render while preserving isolated test mocks. Moving `SchoolPageShell` to `app/(protected)/layout.tsx` keeps navigation persistent, pairs `cookieCache` (`maxAge: 60`) with a non-blocking background `/api/auth/get-session` keepalive, upgrades legacy `$2b$12$` password hashes lazily to cost `10`, restricts browser file caching strictly to `SCHOOL_LOGO`, and trims non-PostgreSQL Prisma artifacts plus `corepack`/dev dependencies from production Docker stages.

**Tech Stack:** Next.js 16.3.5 (App Router, `output: "standalone"`), React 19, Prisma 6.19.0 (PostgreSQL), BetterAuth 1.7.4, `bcryptjs` 3.0.3, Tailwind CSS v4, Vitest 3.2.4, Playwright 1.63.0, Docker (`node:22-bookworm-slim`).

**Spec:** [docs/superpowers/specs/2026-12-22-mobile-rph-perf-footprint-design.md](file:///c:/coding/aplikasi-sekolah/docs/superpowers/specs/2026-12-22-mobile-rph-perf-footprint-design.md)

## Global Constraints

- Mobile RPH viewport width `360px`–`390px` MUST satisfy `document.documentElement.scrollWidth <= window.innerWidth`, with `Lanjut` visible and clickable above the fixed bottom navbar (`bottom-[4.35rem]`).
- Desktop (`>= xl`) RPH layout keeps 2-column side-by-side preview + editor, and `@media print` layouts (`RphDetail`, `/finance/receipts/[id]`) remain unchanged.
- Preserve existing DOM contracts relied upon by `tests/unit/rph-editor.test.tsx` (`nav[aria-label="Tahapan pengisian RPH"] li` step labels and `form button` labels `["Kembali", "Lanjut"]`), `tests/unit/school-dashboard-ui.test.tsx` (`SchoolDashboard` default shell rendering), `tests/unit/auth-audit-handler.test.ts` (synchronous call to `audit(email, response.ok)`), `tests/unit/guards-and-cache.test.ts`, and `tests/unit/dashboard-model.test.ts`.
- Keep `SIGN_IN_SUCCEEDED` / `SIGN_IN_FAILED` audit logging and strict `schoolId` tenant isolation intact; never run destructive Docker volume/container commands (`docker system prune --volumes`) on the shared VPS.
- Use PostgreSQL + `bcryptjs` cost `10` (compatible with existing `$2b$12$` hashes via lazy upgrade).

## Review Focus

- **Stale `cookieCache` past 60s when RSC renders after idle:** Verify `DashboardShell` triggers background `/api/auth/get-session` on mount when `hasSessionCache={false}` and after 62s when visible, while skipping redundant calls on mount when `hasSessionCache={true}` — Task 3 owns this test.
- **File HTTP cache exposure on shared school PCs after logout or revocation:** Verify `GET /api/files/[id]` sends `private, max-age=3600, stale-while-revalidate=86400` **only** for `SCHOOL_LOGO` and `private, no-store` for `RPH_ATTACHMENT`, `FINANCE_RECEIPT_PROOF`, and `INVENTORY_PHOTO` — Task 3 owns this test.
- **Authenticated user without active school (`MembershipRequiredError`) in `(protected)/layout.tsx`:** Verify `SchoolPageShell` renders a clear Indonesian recovery UI with `<LogoutButton />` rather than crashing past sibling `error.tsx` or looping `/` → `/dashboard` → `/login` — Task 1 owns this test.
- **360px mobile overflow and hidden Step 3 sub-tab panels:** Verify Playwright `360x800` workflow keeps `scrollWidth <= 360`, defaults to `[Edit RPH]` tab, allows switching between `Pembuka` / `Inti` / `Penutup` / `Media`, and clicks sticky `Lanjut` — Task 4 owns this test.
- **Docker standalone / Prisma over-pruning breaking PostgreSQL runtime on Linux:** Verify `pnpm build` output excludes non-PostgreSQL runtimes (`mysql`, `sqlite`, `sqlserver`, `cockroachdb`, `*.tmp*`) while Docker `runner` boots and responds `200` on `/api/health` and `migrator` executes Prisma CLI cleanly — Task 5 owns this check.

---

### Task 1: Consolidated Request Context & `MembershipRequiredError` Recovery

**Files:**
- Create: `lib/core/request-snapshot.ts`
- Modify: `lib/core/school-context.ts`
- Modify: `lib/core/guards.ts`
- Modify: `lib/core/dashboard.ts`
- Modify: `components/dashboard/school-page-shell.tsx`
- Test: `tests/unit/request-context-consolidation.test.ts`

**Interfaces:**
- Produces in `lib/core/request-snapshot.ts`:
  - `export type ActiveMembershipSnapshot = { membershipId: string; schoolName: string; schoolLogoFileId: string | null; permissions: Array<{ module: ModuleKey; level: PermissionLevel }>; assignedClassIds: string[] }`
  - `export const requestMembershipSnapshots = new WeakMap<ActiveMembership, ActiveMembershipSnapshot>()`
- Consumes in `lib/core/guards.ts` and `lib/core/dashboard.ts`: `requestMembershipSnapshots.get(membership)` when `client === db`.
- Produces in `components/dashboard/school-page-shell.tsx`: catches `MembershipRequiredError` and renders recovery card with `<LogoutButton />`.

- [ ] **Step 1: Write failing tests for single-query context consolidation and `MembershipRequiredError` UI recovery**

Create `tests/unit/request-context-consolidation.test.ts` testing:
1. `"reuses one user.findUnique query across requireActiveMembership, getDashboardModel, and resolveModuleContext"`: mock `requireSession()` returning `{ user: { id: "u-1", email: "guru@tk.test" } }` and `db.user.findUnique` returning `{ activeSchoolId: "s-1", memberships: [{ id: "m-1", userId: "u-1", schoolId: "s-1", role: "TEACHER", school: { name: "TK Ceria", logoFile: { id: "logo-1", archivedAt: null } }, permissions: [{ module: "RPH", level: "MANAGE" }, { module: "STUDENTS", level: "VIEW" }], assignedClasses: [{ classId: "cls-1" }] }] }`; spy on `db.schoolMembership.findFirst` throwing if called; assert `user.findUnique` is called **once**, `getDashboardModel(membership)` returns `schoolName: "TK Ceria"`, `schoolLogoFileId: "logo-1"`, `allowedModules: ["RPH", "STUDENTS"]`, and `resolveModuleContext("RPH", db, err, { includeAssignedClasses: true })` returns `membershipId: "m-1"`, `canManage: true`, `assignedClassIds: ["cls-1"]` with **zero** `schoolMembership.findFirst` calls.
2. `"renders recovery message and LogoutButton when SchoolPageShell catches MembershipRequiredError"`: render `await SchoolPageShell({ children: <div>Child</div> })` when `requireActiveMembership` rejects with `new MembershipRequiredError()`, assert output contains `"Keluar"` and does not throw.

- [ ] **Step 2: Run unit test to verify it fails**

Run: `corepack pnpm exec vitest run tests/unit/request-context-consolidation.test.ts`
Expected: FAIL (`Cannot find module '../../lib/core/request-snapshot'`).

- [ ] **Step 3: Implement `lib/core/request-snapshot.ts` and single-query consolidation across `school-context.ts`, `guards.ts`, `dashboard.ts`**

1. Create `lib/core/request-snapshot.ts` with `ActiveMembershipSnapshot` and `requestMembershipSnapshots = new WeakMap<ActiveMembership, ActiveMembershipSnapshot>()`.
2. Update `fetchActiveMembership(client)` in `lib/core/school-context.ts`:
   - For `client === db`: query `client.user.findUnique` selecting `{ activeSchoolId: true, memberships: { select: { id: true, userId: true, schoolId: true, role: true, school: { select: { name: true, logoFile: { select: { id: true, archivedAt: true } } } }, permissions: { select: { module: true, level: true } }, assignedClasses: { select: { classId: true } } } } }`.
   - Preserve compatibility with minimal unit test mocks (`superuser-authorization.test.ts`, `controlled-password.test.ts`): if `!("memberships" in userContext)` or `client !== db`, retain the `client.schoolMembership.findFirst` query for transactional / legacy mock callers.
   - Otherwise match `const active = userContext.memberships.find((m) => m.schoolId === userContext.activeSchoolId)`, throw `MembershipRequiredError` if missing, construct `const result: ActiveMembership = { userId: active.userId, schoolId: active.schoolId, role: active.role }`, store snapshot in `requestMembershipSnapshots.set(result, ...)` (setting `schoolLogoFileId` to `null` if `archivedAt` is non-null), and return `result`.
3. Update `loadModuleContext` in `lib/core/guards.ts`: when `client === db`, check `requestMembershipSnapshots.get(membership)` after `requireActiveMembership(client)` and derive `membershipId`, `level`, `canManage`, and `assignedClassIds` without calling `client.schoolMembership.findFirst` when snapshot exists.
4. Update `getDashboardModel(membership)` in `lib/core/dashboard.ts`: when `membership.role !== "SUPERUSER"`, check `requestMembershipSnapshots.get(membership)` first and compute `allowedModules` using `MODULE_KEYS` & `TEACHER_DEFAULT_PERMISSIONS` fallback (preserving existing `getDashboardModel` rules) before calling `loadDashboardModel`.
5. Update `components/dashboard/school-page-shell.tsx`: wrap `requireActiveMembership()` + `getDashboardModel()` in `try / catch`, catch `MembershipRequiredError` (rethrow unexpected errors and Next.js `redirect` errors), and return a centered card UI in Indonesian explaining no active school membership is available with `<LogoutButton />`.

- [ ] **Step 4: Run targeted unit & regression tests**

Run: `corepack pnpm exec vitest run tests/unit/request-context-consolidation.test.ts tests/unit/guards-and-cache.test.ts tests/unit/dashboard-model.test.ts tests/unit/superuser-authorization.test.ts tests/unit/controlled-password.test.ts`
Expected: PASS on all 5 test files.

- [ ] **Step 5: Commit**

Run: `git add lib/core/request-snapshot.ts lib/core/school-context.ts lib/core/guards.ts lib/core/dashboard.ts components/dashboard/school-page-shell.tsx tests/unit/request-context-consolidation.test.ts && git commit -m "perf(auth): consolidate request membership context into single query"`

---

### Task 2: Login Speedup, `cookieCache`, Non-Blocking Audit & Lazy Bcrypt Rehash

**Files:**
- Modify: `lib/core/auth.ts`
- Modify: `lib/core/password-policy.ts`
- Modify: `prisma/seed.ts:65`
- Modify: `lib/core/auth-audit.ts`
- Modify: `components/auth/login-form.tsx`
- Test: `tests/unit/auth-performance.test.ts`

**Interfaces:**
- Produces in `lib/core/auth-audit.ts`:
  - `export async function rehashLegacyPasswordIfNeeded(email: string, plainPassword: string): Promise<void>` (checks credential hash cost via `bcryptjs` `getRounds(hash) > 10`, rehashes with `hash(plainPassword, 10)` if `compare(plainPassword, hash)` succeeds, and syncs `User.passwordHash` + `Account.password` via `$transaction` **without** deleting `Session` rows).
  - `export function withEmailSignInAudit(handler: AuthPostHandler, audit?: SignInAuditor, onLegacyUpgrade?: LegacyPasswordUpgrader): AuthPostHandler` (keeps 2nd arg default `auditEmailSignInAttempt`; defaults `onLegacyUpgrade` to `rehashLegacyPasswordIfNeeded` only when using default `audit` so custom unit mocks in `auth-audit-handler.test.ts` never touch DB; dispatches both non-blockingly via `void Promise.resolve(...).catch(...)`).

- [ ] **Step 1: Write failing tests in `tests/unit/auth-performance.test.ts` and update `tests/unit/login-form.test.tsx`**

1. Create `tests/unit/auth-performance.test.ts` asserting:
   - `auth.options.session?.cookieCache` equals `{ enabled: true, maxAge: 60 }`.
   - `hashControlledPassword("SandiBaru123!")` produces a hash starting with `$2a$10$` or `$2b$10$`.
   - `withEmailSignInAudit` returns HTTP `200` immediately even when `audit` and `onLegacyUpgrade` return unresolved pending Promises (proving sign-in response is not blocked by DB audit/rehash writes), while both `audit("guru@tk.test", true)` and `onLegacyUpgrade("guru@tk.test", "Secret123!")` are invoked before `handler` returns.
   - `rehashLegacyPasswordIfNeeded` upgrades a `$2b$12$` hash to cost `10` on both `User.passwordHash` and `Account.password` without calling `session.deleteMany`, and is a no-op when the stored hash is already `$2b$10$`.
2. In `tests/unit/login-form.test.tsx`, add a test verifying successful submit calls `router.replace("/dashboard")` once and does NOT call `router.refresh()`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `corepack pnpm exec vitest run tests/unit/auth-performance.test.ts tests/unit/login-form.test.tsx`
Expected: FAIL (`cookieCache` undefined, bcrypt cost `12`, `withEmailSignInAudit` blocks on pending audit, `router.refresh` still called).

- [ ] **Step 3: Implement auth, hashing, lazy rehash, and login form optimizations**

1. Update `lib/core/auth.ts`: add `session: { cookieCache: { enabled: true, maxAge: 60 } }` to `betterAuth({...})` and change `hash(password, 12)` → `hash(password, 10)`.
2. Update `lib/core/password-policy.ts`: change `hash(passwordSchema.parse(password), 12)` → `hash(passwordSchema.parse(password), 10)`.
3. Update `prisma/seed.ts:65`: change `hash(identity.password, 12)` → `hash(identity.password, 10)`.
4. Update `lib/core/auth-audit.ts`: parse both `email` and `password` from `request.clone().json()`, dispatch `void Promise.resolve(audit(email, response.ok)).catch(...)` without awaiting before returning `response`, and when `response.ok && email && password` dispatch `void Promise.resolve(onLegacyUpgrade(email, password)).catch(...)`; implement `rehashLegacyPasswordIfNeeded(email, plainPassword)` safely checking `password` length `<= 72` UTF-8 bytes and only updating `user.passwordHash` + `account.password` if stored hash rounds `> 10` and `compare` matches.
5. Update `components/auth/login-form.tsx`: remove `router.refresh();` after `router.replace("/dashboard");`.

- [ ] **Step 4: Run auth & login tests**

Run: `corepack pnpm exec vitest run tests/unit/auth-performance.test.ts tests/unit/auth-audit-handler.test.ts tests/unit/auth-endpoint-policy.test.ts tests/unit/login-form.test.tsx`
Expected: PASS on all 4 test files.

- [ ] **Step 5: Commit**

Run: `git add lib/core/auth.ts lib/core/password-policy.ts prisma/seed.ts lib/core/auth-audit.ts components/auth/login-form.tsx tests/unit/auth-performance.test.ts tests/unit/login-form.test.tsx && git commit -m "perf(auth): enable session cookieCache, cost-10 hashing, and non-blocking sign-in"`

---

### Task 3: Persistent Layout Shell, Background Cache Warmup, Prefetch Trim & Scoped Logo HTTP Cache

**Files:**
- Modify: `app/(protected)/layout.tsx`
- Modify: `app/(protected)/loading.tsx`
- Modify: `components/dashboard/school-page-shell.tsx`
- Modify: `components/dashboard/dashboard-shell.tsx`
- Modify: `components/dashboard/school-dashboard.tsx`
- Modify: `components/dashboard/superuser-dashboard.tsx`
- Modify: `app/(protected)/dashboard/page.tsx`
- Modify: `app/(protected)/finance/page.tsx`, `finance/cash/page.tsx`, `finance/receipts/[id]/page.tsx`, `finance/spp/page.tsx`, `inventory/page.tsx`, `rph/page.tsx`, `rph/new/page.tsx`, `rph/settings/page.tsx`, `rph/[id]/page.tsx`, `school/settings/page.tsx`, `students/page.tsx`, `students/classes/page.tsx`, `superuser/schools/page.tsx`
- Modify: `app/api/files/[id]/route.ts`
- Test: `tests/unit/shell-and-file-cache.test.tsx`

**Interfaces:**
- Produces in `components/dashboard/dashboard-shell.tsx`: optional prop `hasSessionCache?: boolean` (defaults to `true` so direct unit renders do not fire network requests).
- Produces in `components/dashboard/school-dashboard.tsx` & `superuser-dashboard.tsx`: optional prop `withShell?: boolean` (defaults to `true` so `tests/unit/school-dashboard-ui.test.tsx` passes unmodified).

- [ ] **Step 1: Write failing unit tests in `tests/unit/shell-and-file-cache.test.tsx`**

Test:
1. `GET /api/files/[id]`:
   - When `file.scope === "SCHOOL_LOGO"`, response `Cache-Control` equals `"private, max-age=3600, stale-while-revalidate=86400"`.
   - For `"RPH_ATTACHMENT"`, `"FINANCE_RECEIPT_PROOF"`, and `"INVENTORY_PHOTO"`, response `Cache-Control` equals `"private, no-store"`.
2. `SchoolDashboard`: when `withShell={false}`, renders dashboard content cleanly **without** the outer `<aside>` sidebar or mobile navbar; when `withShell` is omitted (`true`), still renders navigation links.
3. `DashboardShell`:
   - Sidebar & mobile nav `<Link>` elements render with `prefetch={false}` (verify via `vi.mock("next/link")` capturing `prefetch` prop on every rendered link!).
   - When `hasSessionCache={false}`, mounts and calls `fetch("/api/auth/get-session", ...)` once in background; when `hasSessionCache={true}`, makes zero immediate `/api/auth/get-session` fetch on mount, and refreshes after `> 62_000`ms while visible (using `vi.useFakeTimers()`).

- [ ] **Step 2: Run unit test to verify it fails**

Run: `corepack pnpm exec vitest run tests/unit/shell-and-file-cache.test.tsx`
Expected: FAIL (`Cache-Control` null, `withShell` unsupported, `prefetch` not `false`).

- [ ] **Step 3: Move `SchoolPageShell` to layout, update `DashboardShell`, pages, `loading.tsx`, and `/api/files/[id]`**

1. Update `components/dashboard/dashboard-shell.tsx`:
   - Add `hasSessionCache?: boolean` (`default = true`).
   - Add `prefetch={false}` to desktop sidebar links and mobile bottom navigation links (`<Link ... prefetch={false}>`).
   - Add `useEffect` that triggers `void fetch("/api/auth/get-session", { credentials: "same-origin", cache: "no-store" }).catch(() => undefined)` once on mount if `!hasSessionCache`, plus on a `62_000`ms interval (and `visibilitychange` when hidden `>= 60_000`ms) only when `document.visibilityState === "visible"`.
2. Update `components/dashboard/school-page-shell.tsx` to accept `hasSessionCache?: boolean` and forward it to `<DashboardShell>`.
3. Update `app/(protected)/layout.tsx`: call `await requireSession()`, detect `hasSessionCache` via `(await cookies()).getAll().some((c) => (c.name.startsWith("better-auth.session_data") || c.name.startsWith("__Secure-better-auth.session_data")) && Boolean(c.value))`, and wrap `{children}` in `<SchoolPageShell hasSessionCache={hasSessionCache}>`.
4. Add `withShell = true` prop to `SchoolDashboard` and `SuperuserDashboard`; update `app/(protected)/dashboard/page.tsx` to pass `withShell={false}`; remove redundant `<SchoolPageShell>` wrappers and unused imports from all 13 child route pages (`finance/page.tsx`, `finance/cash/page.tsx`, `finance/receipts/[id]/page.tsx`, `finance/spp/page.tsx`, `inventory/page.tsx`, `rph/page.tsx`, `rph/new/page.tsx`, `rph/settings/page.tsx`, `rph/[id]/page.tsx`, `school/settings/page.tsx`, `students/page.tsx`, `students/classes/page.tsx`, `superuser/schools/page.tsx` — keeping `rph/[id]` & `rph/new` outer spacing adjustments for Task 4).
5. Update `app/(protected)/loading.tsx`: remove `min-h-screen` full-screen takeover and tighten padding (`px-3.5 py-4 sm:px-5 lg:px-6`) so the persistent sidebar stays visible during transitions.
6. Update `app/api/files/[id]/route.ts`: set `"Cache-Control": file.scope === "SCHOOL_LOGO" ? "private, max-age=3600, stale-while-revalidate=86400" : "private, no-store"`.

- [ ] **Step 4: Run unit & detail page tests**

Run: `corepack pnpm exec vitest run tests/unit/shell-and-file-cache.test.tsx tests/unit/school-dashboard-ui.test.tsx tests/unit/rph-detail-page.test.tsx`
Expected: PASS on all 3 files.

- [ ] **Step 5: Commit**

Run: `git add "app/(protected)" components/dashboard app/api/files/\[id\]/route.ts tests/unit/shell-and-file-cache.test.tsx && git commit -m "perf(navigation): persist layout shell, add background cookie warmup, and cache logos"`

---

### Task 4: Mobile 1-Screen RPH Editor & Zero Horizontal Overflow

**Files:**
- Modify: `components/rph/rph-plan-workspace.tsx`
- Modify: `components/rph/rph-editor.tsx`
- Modify: `app/(protected)/rph/[id]/page.tsx`
- Modify: `app/(protected)/rph/new/page.tsx`
- Modify: `tests/unit/rph-editor.test.tsx`
- Modify: `tests/e2e/rph-workflow.spec.ts`

- [ ] **Step 1: Add failing mobile UX & overflow unit tests in `tests/unit/rph-editor.test.tsx` and mobile E2E assertions in `tests/e2e/rph-workflow.spec.ts`**

1. In `tests/unit/rph-editor.test.tsx`, add assertions:
   - Step indicator `<ol>` inside `nav[aria-label="Tahapan pengisian RPH"]` uses `grid-cols-5` (never `min-w-max`), while each `li` still exposes step labels for accessibility and existing unit assertions (`"Identitas"`, `"Tujuan"`, `"Kegiatan"`, `"Asesmen"`, `"Tinjau & simpan"`).
   - Step 3 (`Kegiatan`) renders mobile sub-tab buttons (`Pembuka`, `Inti`, `Penutup`, `Media`) defaulting `"opening"` active; clicking `"Inti"` switches the active panel cleanly (`hidden sm:block` on non-active mobile panels).
   - Navigation action bar wrapping `Kembali` and `Lanjut` contains sticky positioning clearing mobile navbar (`sticky` and `bottom-[4.35rem]`).
2. Add workspace unit assertions in `tests/unit/rph-detail-page.test.tsx` verifying `RphPlanWorkspace` when editing renders `[ Edit RPH ]` and `[ Pratinjau ]` toggle buttons (`mobileTab` defaulting `"editor"`), `#rph-editor-column` carries `min-w-0`, and desktop keeps `xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]`.
3. Extend `tests/e2e/rph-workflow.spec.ts` `360x800` viewport branch: assert `scrollWidth <= innerWidth` on `/rph/new` and `/rph/[id]?edit=1`, assert `[Edit RPH]` / `[Pratinjau]` toggle works on 360px, switch to Step 3 `Inti` mobile sub-tab before typing `Kegiatan inti`, and assert `Lanjut` button bounding box fits within viewport width (`right <= 360`) and clicks cleanly through to completion.

- [ ] **Step 2: Run unit test to verify it fails**

Run: `corepack pnpm exec vitest run tests/unit/rph-editor.test.tsx tests/unit/rph-detail-page.test.tsx`
Expected: FAIL (missing `grid-cols-5`, `[Edit RPH | Pratinjau]`, Step 3 sub-tabs, sticky classes).

- [ ] **Step 3: Implement mobile 1-screen RPH workspace and editor improvements**

1. Update `app/(protected)/rph/[id]/page.tsx` & `app/(protected)/rph/new/page.tsx`: use compact mobile padding (`px-2.5 py-3 sm:px-5 sm:py-5`) and ensure outer wrappers carry `min-w-0`.
2. Update `components/rph/rph-plan-workspace.tsx`:
   - Add `min-w-0` on `rph-print-grid` and `#rph-editor-column`.
   - When `showEditor === true`, track `mobileTab: "editor" | "preview"` (default `"editor"`). Render segmented `[ Edit RPH | Pratinjau ]` bar (`xl:hidden`) replacing the old anchor jump link, hide preview (`hidden xl:block`) when `mobileTab === "editor"`, and hide editor column (`hidden xl:block`) when `mobileTab === "preview"`.
3. Update `components/rph/rph-editor.tsx`:
   - Add `w-full min-w-0` on outer `<section>` and tighter padding (`p-3 sm:p-5`) on `<form>`.
   - Change `nav[aria-label="Tahapan pengisian RPH"] ol` to `grid grid-cols-5 gap-1 sm:flex sm:flex-wrap sm:gap-1.5` showing compact step circle + number/check on `< sm` and `<span className="sr-only sm:not-sr-only">{step}</span>` so all 5 steps fit 360px with accessible text preserved.
   - Step 1 (*Identitas*): pair `Tanggal` + `Sesi` and `Label dokumen` + `Durasi` in `grid grid-cols-2 gap-2.5` from mobile up, with `space-y-2.5` for full-width fields (`Template`, `Kelompok`, `Tema`, `Subtema`).
   - Step 3 (*Kegiatan*): track `activeActivityTab: "opening" | "main" | "closing" | "materials"` (default `"opening"`). Render compact mobile sub-tab bar (`sm:hidden`) showing `"Pembuka"`, `"Inti"`, `"Penutup"`, `"Media"` plus active item count badge per activity stage; toggle `hidden sm:block` on non-active mobile zones so desktop keeps all 4 sections visible while mobile stays within 1 screen.
   - Make `Kembali` / `Lanjut` bar `sticky bottom-[4.35rem] z-20 -mx-3 mt-4 border-t border-stone-200 bg-white/95 px-3 py-2.5 backdrop-blur-xs sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:backdrop-blur-none md:bottom-0`.

- [ ] **Step 4: Run RPH unit tests**

Run: `corepack pnpm exec vitest run tests/unit/rph-editor.test.tsx tests/unit/rph-detail-page.test.tsx tests/unit/rph-activity-rows.test.tsx`
Expected: PASS on all 3 files.

- [ ] **Step 5: Commit**

Run: `git add components/rph/rph-plan-workspace.tsx components/rph/rph-editor.tsx "app/(protected)/rph/[id]/page.tsx" "app/(protected)/rph/new/page.tsx" tests/unit/rph-editor.test.tsx tests/unit/rph-detail-page.test.tsx tests/e2e/rph-workflow.spec.ts && git commit -m "fix(rph): eliminate 360px mobile overflow and streamline single-screen RPH editor"`

---

### Task 5: Standalone Trimming, Slim `Dockerfile` (`runner` + `migrator`), and Safe VPS Cleanup Docs

**Files:**
- Modify: `next.config.ts`
- Modify: `Dockerfile`
- Modify: `.gitignore`
- Modify: `docs/deploy-vps.md`

- [ ] **Step 1: Add `outputFileTracingExcludes` in `next.config.ts`**

Add `outputFileTracingExcludes` under `"/*"` excluding non-PostgreSQL Prisma engines/compilers/temp files while preserving PostgreSQL and Linux Debian query engines:
- `**/node_modules/@prisma/client/runtime/*cockroachdb*`
- `**/node_modules/@prisma/client/runtime/*mysql*`
- `**/node_modules/@prisma/client/runtime/*sqlite*`
- `**/node_modules/@prisma/client/runtime/*sqlserver*`
- `**/node_modules/.prisma/client/*.tmp*`
(Double-check actual Next.js 16 traced output in Step 3.)

- [ ] **Step 2: Slim `Dockerfile` stages and update `.gitignore` + `docs/deploy-vps.md`**

1. Update `Dockerfile`:
   - Rename core base (`FROM node:22-bookworm-slim AS base`) with `NEXT_TELEMETRY_DISABLED=1`, `openssl`, `ca-certificates` (`WORKDIR /app`).
   - Create `FROM base AS base-pnpm` enabling `corepack` and `pnpm@11.19.0`.
   - `deps` and `builder` derive from `base-pnpm`; in `builder` right after `RUN pnpm build`, strip any residual non-PostgreSQL WASM/compiler files inside `/app/.next/standalone/node_modules` (`find /app/.next/standalone/node_modules \( -name '*mysql*' -o -name '*sqlite*' -o -name '*sqlserver*' -o -name '*cockroachdb*' -o -name '*.tmp*' \) -delete`).
   - Create `FROM base AS migrator`: install only `prisma@6.19.0` cleanly inside `/migrator` (`npm install --prefix /migrator --no-save prisma@6.19.0 && npm cache clean --force`), copy `prisma ./prisma`, and set `CMD ["/migrator/node_modules/.bin/prisma", "migrate", "deploy"]`.
   - Create `FROM base AS runner`: clean Node 22 runtime without `corepack` or `pnpm`, keeping `nextjs` user, `.next/standalone`, `.next/static`, `public`, `docker-entrypoint.sh`, and `/api/health` healthcheck.
2. Add `/*.tar` to `.gitignore` and remove leftover untracked `aplikasi-sekolah-app.tar` in workspace root if present.
3. Append Section `7. Pembersihan Aman Ruang Disk VPS (Jika Berbagi dengan Aplikasi Lain)` to `docs/deploy-vps.md` documenting safe cleanup (`rm -f ~/aplikasi-sekolah-app.tar`, `docker image prune -f`, `docker builder prune -f`) and warning never to run `docker system prune --volumes` or touch other apps' volumes/containers.

- [ ] **Step 3: Build production standalone bundle and verify traced output size**

Run cleanly in PowerShell:
`corepack pnpm build` and inspect `.next/standalone` total MB + search `.next/standalone` for `mysql|sqlite|sqlserver|cockroachdb|\.tmp` (must return zero matches, while PostgreSQL engine remains present).

- [ ] **Step 4: Build & smoke-test Docker `runner` and `migrator` stages locally (when Docker Desktop daemon is active)**

Run:
`docker build --target migrator -t aplikasi-sekolah-migrator:check . && docker build --target runner -t aplikasi-sekolah-runner:check . && docker image ls aplikasi-sekolah-runner:check aplikasi-sekolah-migrator:check`
Expected: Both images build cleanly and are substantially smaller than previous single-base builds (`runner` without corepack/pnpm/non-PG WASM, `migrator` without Playwright/Vitest/Tailwind).

- [ ] **Step 5: Commit**

Run: `git add next.config.ts Dockerfile .gitignore docs/deploy-vps.md && git commit -m "build(docker): trim non-postgresql prisma runtimes and slim runner and migrator images"`

---

### Task 6: Full Suite Verification & Whole-Branch Review

- [ ] **Step 1: Typecheck, Lint, and Full Vitest Suite (with DB)**

1. Start local Postgres container if needed (`docker compose up -d postgres`).
2. Run: `corepack pnpm exec tsc --noEmit && corepack pnpm lint && corepack pnpm test`
Expected: `0` TypeScript errors, `0` ESLint errors, all unit + integration Vitest suites PASS.

- [ ] **Step 2: End-to-End Playwright Verification (Desktop + Mobile `360x800`)**

1. Ensure test DB is migrated & seeded for Playwright (`npx prisma migrate deploy && npx tsx prisma/seed.ts` as configured).
2. Run targeted E2E suites first (`login-and-dashboard.spec.ts`, `rph-workflow.spec.ts`, `school-settings.spec.ts`) and full Playwright suite `corepack pnpm test:e2e`.
Expected: All E2E specs pass on desktop and `360x800` mobile with zero horizontal overflow (`scrollWidth <= innerWidth`).

- [ ] **Step 3: Fresh Whole-Branch Code Review**

Dispatch one fresh reviewer (`research`, `pro`) against `git diff main...HEAD` and the updated spec to check for regressions before finishing.
