# SI-SAKTI Architecture, Performance & Guardrail Cleanup Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate frontend–backend navigation/query lag, consolidate duplicated auth/module guard rails into simple helpers, organize `lib/` and bloated action/UI files by domain without overengineering, and document the clean folder convention for future features.

**Architecture:** Use Next.js `React.cache` on read-only per-request auth/membership/shell lookups (keeping transaction clients uncached), add `loading.tsx`/`error.tsx` route boundaries, remove RPH list/detail over-fetching and `window.location.assign` full reloads, unify module permission checking in `lib/core/guards.ts` + `lib/core/page-guard.ts`, organize `lib/` into domain directories (`core`, `students`, `rph`, `finance`, `inventory`), centralize UI form styles, and split oversized `app/(protected)/rph/actions.ts`.

**Tech Stack:** Next.js 16.3.5 (App Router, Turbopack), React 19.2.8 (`cache`), Prisma 6.19.0 (PostgreSQL), BetterAuth 1.7.4, Zod v4, Tailwind CSS v4, Vitest 3.2.7, Playwright.

**Spec:** [docs/superpowers/specs/2026-12-05-architecture-cleanup-design.md](../specs/2026-12-05-architecture-cleanup-design.md)

## Global Constraints

- Zero changes to `prisma/schema.prisma`, database columns, URL routes, or RBAC/isolation behavior.
- Zero new external dependencies or overengineered framework layers (DI containers, global stores, abstract repositories).
- Relative imports in `lib/`, `components/`, `app/(protected)/`, and `tests/` must remain valid under `vitest.config.ts` (no unconfigured `@/` imports inside Vitest-loaded files).
- `"use server"` action modules must only export async functions (types stripped at compile time).
- All verification suites (`tsc --noEmit`, `eslint .`, Vitest unit+integration, `next build`, Playwright E2E) must pass after final edits.

## Review Focus

- **Prisma transaction isolation under `React.cache`**: Passing `tx` (`client !== db`) to `requireActiveMembership(tx)` or `requireModuleContext(..., tx)` must never hit a cached result from outside the transaction. Covered by Task 2 tests.
- **Test-runner multi-actor switches (`actAs`)**: Integration tests call `actAs(userA)` then `actAs(userB)` within a single Vitest test (outside React's server request store). `React.cache` must not leak across sequential calls in Node test execution. Covered by running the full integration suite in Task 2.
- **Read-only vs editable RPH detail optimization**: Hiding `groups`/`objectives`/`templates` queries in `app/(protected)/rph/[id]/page.tsx` when read-only must not break archived or Principal preview rendering (`tests/unit/rph-detail-page.test.tsx`). Covered by Task 3 tests.
- **`window.location.assign` replacement in `StudentsView`**: Calling `useRouter()` inside `StudentsView` must not throw when rendered via `renderToStaticMarkup` in `tests/unit/students-ui.test.tsx`. Covered by Task 3.
- **Next.js `"use server"` export rules after splitting `rph/actions.ts`**: Splitting `plan-actions.ts` and `settings-actions.ts` must compile cleanly under Turbopack `next build` and keep `workflow-actions.ts` + all test imports working. Covered by Task 4.

---

### Task 1: Organize `lib/` into Domain Folders

**Files:**
- Move & organize:
  - `lib/core/`: `audit.ts`, `auth-audit.ts`, `auth.ts`, `controlled-credentials.ts`, `dashboard.ts`, `db.ts`, `format.ts`, `image-optimize.ts`, `navigation.ts`, `password-policy.ts`, `permissions.ts`, `school-context.ts`, `storage.ts`
  - `lib/students/`: `students.ts`, `excel.ts` (was `student-excel.ts`), `import-service.ts` (was `student-import.ts`), `import-http.ts` (was `student-import-http.ts`)
  - `lib/rph/`: `rph.ts`, `objectives.ts` (was `rph-objectives.ts`), `techniques.ts` (was `rph-techniques.ts`)
  - `lib/finance/`: `finance.ts`
  - `lib/inventory/`: `inventory.ts`
- Modify imports across: `app/**`, `components/**`, `prisma/seed.ts`, `tests/**` (including `vi.mock(...)` module paths).

**Interfaces:**
- Produces clean domain paths:
  - `lib/core/*`
  - `lib/students/{students,excel,import-service,import-http}`
  - `lib/rph/{rph,objectives,techniques}`
  - `lib/finance/finance`
  - `lib/inventory/inventory`

- [ ] **Step 1: Move `lib/` files into their domain subfolders cleanly and update internal relative imports inside `lib/`**
- [ ] **Step 2: Update all imports and `vi.mock(...)` targets across `app/`, `components/`, `prisma/`, and `tests/`**
- [ ] **Step 3: Remove empty old files in root `lib/` and verify TypeScript + Vitest**

Run:
```powershell
.\node_modules\.bin\tsc.cmd --noEmit
$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/unit tests/integration --file-parallelism=false
```
Expected: `tsc` exits `0`, all 34 Vitest files pass.

---

### Task 2: Request Deduplication (`React.cache`) & Unified Guard Rails

**Files:**
- Create: `lib/core/guards.ts`, `lib/core/page-guard.ts`, `tests/unit/guards-and-cache.test.ts`
- Modify: `lib/core/auth.ts`, `lib/core/school-context.ts`, `lib/core/dashboard.ts`
- Modify: `lib/students/students.ts`, `lib/rph/rph.ts`, `lib/finance/finance.ts`, `lib/inventory/inventory.ts`
- Modify: `app/(protected)/students/page.tsx`, `app/(protected)/students/classes/page.tsx`, `app/(protected)/inventory/page.tsx`, `app/(protected)/finance/finance-page-loader.ts`, `app/(protected)/rph/page.tsx`, `app/(protected)/rph/[id]/page.tsx`, `app/(protected)/rph/new/page.tsx`, `app/(protected)/rph/settings/page.tsx`

**Interfaces:**
- Consumes: `lib/core/{auth,school-context,permissions,db}`
- Produces:
  - `resolveModuleContext<TError extends Error>(module: ModuleKey, client: Prisma.TransactionClient, createDeniedError: (message: string) => TError): Promise<{ membership: ActiveMembership; membershipId: string; level: "VIEW" | "MANAGE"; canManage: boolean }>`
  - `guardPage<T>(loader: () => Promise<T>, ...errorClasses: Array<abstract new (...args: never[]) => Error>): Promise<T>` (redirects to `"/dashboard"` on match, rethrows otherwise)

- [ ] **Step 1: Write failing unit tests in `tests/unit/guards-and-cache.test.ts`**
  - Assert `resolveModuleContext` denies `SUPERUSER` with the custom error factory, grants `"MANAGE"` to `PRINCIPAL`, scopes `TEACHER` to `VIEW`/`MANAGE`/`NONE`, and queries directly against custom `tx` client rather than caching across `tx`.
  - Assert `guardPage` catches matching domain auth errors and triggers `redirect("/dashboard")`, while letting unexpected errors propagate.
- [ ] **Step 2: Run unit test to verify failure**
  - Run: `.\node_modules\.bin\vitest.cmd run tests/unit/guards-and-cache.test.ts`
  - Expected: FAIL (`Cannot find module '../../lib/core/guards'`).
- [ ] **Step 3: Implement `React.cache` in `auth.ts`, `school-context.ts`, `dashboard.ts`, plus `lib/core/guards.ts` and `lib/core/page-guard.ts`**
  - Wrap `getCachedSession = cache(...)` in `lib/core/auth.ts`.
  - Wrap `loadActiveMembership = cache(async () => ...)` in `lib/core/school-context.ts`, only used when `client === db`.
  - Wrap `getDashboardModel = cache(...)` in `lib/core/dashboard.ts` (note: check `tests/unit/dashboard-model.test.ts` still calls `getDashboardModel` normally).
  - Refactor `requireStudentsContext`, `requireRphContext`, `requireFinanceContext`, `requireInventoryContext` to call `resolveModuleContext`, and replace repeated `try/catch -> redirect("/dashboard")` in `app/(protected)/**/page.tsx` with `guardPage`.
- [ ] **Step 4: Verify tests pass**
  - Run: `.\node_modules\.bin\tsc.cmd --noEmit` and Vitest full unit+integration suite.
  - Expected: All tests pass.

---

### Task 3: Eliminate Route Over-Fetching, Hard Reloads & Add `loading.tsx` / `error.tsx`

**Files:**
- Create: `app/(protected)/loading.tsx`, `app/(protected)/error.tsx`
- Modify: `lib/rph/rph.ts`, `app/(protected)/rph/page.tsx`, `app/(protected)/rph/[id]/page.tsx`
- Modify: `components/students/students-view.tsx`, `tests/unit/students-ui.test.tsx`

**Interfaces:**
- Produces:
  - `listRphGroups(): Promise<Array<{ id: string; name: string }>>` in `lib/rph/rph.ts`
  - Conditional read-only query mode in `getRphPlanDetail(planId)` / `getRphEditorData(planId, options?: { skipMetadataIfReadOnly?: boolean })`

- [ ] **Step 1: Add unit test in `tests/unit/rph-detail-page.test.tsx` or `tests/integration/rph-isolation.test.ts` covering `listRphGroups` returning only current-school groups**
- [ ] **Step 2: Run targeted test to confirm initial state**
- [ ] **Step 3: Implement `listRphGroups()`, wire `app/(protected)/rph/page.tsx` to use it, and update `app/(protected)/rph/[id]/page.tsx` so read-only / archived requests skip loading unused editor templates/objectives**
- [ ] **Step 4: Add `app/(protected)/loading.tsx` (responsive card/table skeleton matching `#FAF8F5`) and `app/(protected)/error.tsx` (reset button + Beranda link)**
- [ ] **Step 5: Replace `window.location.assign` in `components/students/students-view.tsx` with Next.js `useRouter().replace` + `useRouter().refresh()`, and add `vi.mock("next/navigation", ...)` in `tests/unit/students-ui.test.tsx`**
- [ ] **Step 6: Verify `tsc`, `eslint`, and Vitest pass**

---

### Task 4: Centralize Shared UI Styles, Split Bloated RPH Actions & Write `docs/ARCHITECTURE.md`

**Files:**
- Create: `components/ui/styles.ts`, `components/ui/form-feedback.tsx`
- Create: `app/(protected)/rph/plan-actions.ts`, `app/(protected)/rph/settings-actions.ts`
- Modify: `app/(protected)/rph/actions.ts` (slim or clean split), `app/(protected)/rph/workflow-actions.ts`, `components/rph/*.tsx`, `components/students/*.tsx`, `components/finance/*.tsx`, `components/inventory/*.tsx`, `components/users/*.tsx`, `tests/**/rph*`
- Create: `docs/ARCHITECTURE.md`

**Interfaces:**
- Produces:
  - `components/ui/styles.ts`: `fieldClass`, `compactFieldClass`, `primaryButtonClass`, `secondaryButtonClass`, `dangerButtonClass`, `tablePrimaryButtonClass`, `tableSecondaryButtonClass`
  - `components/ui/form-feedback.tsx`: `FormFeedback`
  - `app/(protected)/rph/plan-actions.ts`: `saveRphPlan`, `duplicateRphPlan`, `updateRphStatus`, `archiveRphPlan`, `createTeacherLearningObjective`, plus input types
  - `app/(protected)/rph/settings-actions.ts`: `saveLearningGroup`, `saveLearningObjective`, `saveRphTemplate`, `archiveRphTemplate`, `saveSchoolLetterhead`, plus input types

- [ ] **Step 1: Create `components/ui/styles.ts` and `components/ui/form-feedback.tsx` and update components to reuse them instead of copy-pasted strings**
- [ ] **Step 2: Split `app/(protected)/rph/actions.ts` (836 lines) into `plan-actions.ts` and `settings-actions.ts`, and update imports in `workflow-actions.ts`, `components/rph/*`, and RPH tests (keeping `actions.ts` removed cleanly or as re-export-free split)**
- [ ] **Step 3: Write `docs/ARCHITECTURE.md` documenting directory layout, request lifecycle, adding a new module, and guard rail rules**
- [ ] **Step 4: Run full verification suite after all final edits**

Run:
```powershell
.\node_modules\.bin\tsc.cmd --noEmit
.\node_modules\.bin\eslint.cmd .
$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"
.\node_modules\.bin\vitest.cmd run tests/unit tests/integration --file-parallelism=false
.\node_modules\.bin\next.cmd build
.\node_modules\.bin\playwright.cmd test --workers=1
```
Expected: TypeScript 0 errors, ESLint 0 errors/warnings, 100% Vitest pass, `next build` exit 0, 100% Playwright E2E pass.
