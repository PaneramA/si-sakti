# SI-SAKTI — Architecture, Performance & Guardrail Cleanup Design

**Date:** 2026-12-05
**Status:** Proposed (Awaiting Approval)
**Scope:** Medium architectural & performance cleanup across routing, data fetching, guard rails, and folder structure

---

## 1. Intent & Why

SI-SAKTI currently delivers core modules cleanly (Auth/Multi-school, Dashboard, Data Murid + Dynamic Excel Import, RPH + PDF Letterhead, Finance SPP/Cash, Inventory, School Users), backed by unit, integration, and Playwright E2E tests. However, rapid feature growth introduced three structural issues:

1. **Per-request backend waterfalls & perceived frontend lag**: `requireSession()` and `requireActiveMembership()` execute uncached DB queries multiple times per HTTP request across layout, loaders, and shell. Some list/detail routes fetch unused data (e.g., `/rph` fetching objectives/templates/letterhead just to read `groups`), no `loading.tsx`/`error.tsx` boundaries exist under `app/(protected)/`, and client views mix `window.location.assign` full reloads with redundant `router.refresh()` calls.
2. **Repeated guard-rail boilerplate**: Each domain module duplicates identical membership/module-permission checks, authorization error classes, and `try/catch -> redirect("/dashboard")` route wrappers.
3. **Flat & bloated code organization**: `lib/` has 22 flat files, UI style constants (`fieldClass`, `buttonClass`) are copy-pasted across 10+ components, and several files exceed 500–800 lines (`app/(protected)/rph/actions.ts` at 836 lines, `finance/actions.ts` at 604 lines, `students/actions.ts` at 553 lines, `lib/student-excel.ts` at 603 lines, `components/finance/finance-forms.tsx` at 575 lines).

The goal is to eliminate frontend–backend lag, centralize guard rails cleanly, and organize folders/files so existing and future features stay fast, predictable, and free of overengineering.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Deduplicate session, active-membership, and school-shell lookups within each server request.
- Provide instant route transition feedback (`loading.tsx`) and graceful fallback (`error.tsx`), eliminate over-fetching in RPH list/detail loaders, and replace `window.location.assign` hard reloads with client-side router navigation.
- Consolidate module authorization/guard rails into simple, reusable helpers.
- Organize `lib/` cleanly by domain, centralize shared form/button UI classes, split oversized action/helper files cleanly, and document simple conventions for future features.
- Keep 100% behavioral compatibility and pass all existing + updated unit, integration, and E2E tests.

### Non-Goals
- Changing database schema (`prisma/schema.prisma`), URL routes, UI visual layout, or business logic/RBAC rules.
- Adding external state managers, ORMs, API gateways, or caching servers (Redis).

### Anti-Goals
- **No overengineering**: Avoid heavy DDD layers, DI containers, abstract repository hierarchies, or premature client-side global stores. Stick to idiomatic Next.js App Router + Server Components + Server Actions + Prisma.

---

## 3. Approaches Considered

| Approach | Summary | Trade-off |
| :--- | :--- | :--- |
| **1. Scoped Performance, Guardrail & Structure Cleanup *(Selected)*** | Deduplicate request context via `React.cache`, add `loading.tsx`/`error.tsx`, fix over-fetching & full reloads, unify module guard helpers, organize `lib/` by domain (`core/`, `students/`, `rph/`, `finance/`, `inventory/`), centralize UI form styles, and split bloated action files cleanly. | Touches imports across files, but completely removes lag and establishes a clean, low-friction structure for future features without changing behavior. |
| **2. Minimal Performance & Guardrail Patch Only** | Only add `React.cache`, `loading.tsx`, remove over-fetch/hard reloads, and add 1 guard helper while leaving `lib/` flat and 600–800 line files untouched. | Fewer import edits now, but leaves folder clutter and oversized files to keep growing on future features. |
| **3. Full Feature-Sliced / DDD Restructure (`src/modules/*`)** | Move routes, components, and services into strict isolated module packages. | Heavy path churn, unnecessary abstraction for school-app scale, higher regression risk. |

**Why Approach 1 fits best:** Approach 1 gives immediate speed gains and cleans up the root structural issues right before future features are built, while staying lightweight and idiomatic to Next.js.

---

## 4. Architecture & Concrete Design

### 4.1 Frontend–Backend Speed & Routing Hygiene
1. **Per-request deduplication via `React.cache` (read paths only)**:
   - `getCachedSession()` in `lib/core/auth.ts`: caches `auth.api.getSession({ headers: await headers() })` per request so `ProtectedLayout`, page loaders, and `SchoolPageShell` share 1 auth check instead of 4–5.
   - `getCachedActiveMembership()` in `lib/core/school-context.ts`: caches `requireActiveMembership(db)` per request when using default `db`; when called inside a Prisma transaction (`client !== db`), it bypasses cache and queries `tx` directly so transactional isolation remains strict.
   - `getDashboardModel()` in `lib/core/dashboard.ts`: wrapped in `React.cache` per request key so `SchoolPageShell` + `/dashboard` reuse the school/role/module lookup.
2. **Eliminate route over-fetching**:
   - Add lightweight `listRphGroups()` in `lib/rph/rph.ts` so `app/(protected)/rph/page.tsx` does **not** call `getRphEditorData()` (avoiding unnecessary `learningObjective`, `rphTemplate`, and letterhead queries on the list view).
   - In `app/(protected)/rph/[id]/page.tsx`, skip loading `groups`, `objectives`, and `templates` when the caller cannot edit (`!canEditPlan` or `plan.status === "ARCHIVED"`).
3. **Instant transitions & error recovery**:
   - Add `app/(protected)/loading.tsx` (lightweight responsive skeleton matching the workspace layout) so menu clicks transition immediately without appearing frozen.
   - Add `app/(protected)/error.tsx` (friendly Indonesian retry boundary).
4. **No full-browser reloads or redundant double refreshes**:
   - Replace `window.location.assign(...)` in `components/students/students-view.tsx` with Next.js client `router.replace` / `router.refresh` (using a small safe wrapper or mocked `useRouter` in unit tests).
   - Audit mutation handlers in `components/rph/` and `components/students/` so Server Actions rely on targeted `revalidatePath(...)` without unnecessary redundant `router.refresh()` calls where the Server Action already revalidates the current route.

### 4.2 Simple, Unified Guard Rails
1. **`lib/core/guards.ts`**:
   - Provide `requireModuleContext(module, client, ErrorClass)` that runs the shared `requireActiveMembership(client)` + `schoolMembership.findFirst({ permissions: { where: { module } } })` + `SUPERUSER` denial + `PRINCIPAL` full-access / `TEACHER` permission evaluation (`VIEW` / `MANAGE`), returning `{ membership, membershipId, level, canManage }`.
   - Domain contexts (`requireFinanceContext`, `requireInventoryContext`, `requireStudentsContext`, `requireRphContext`) remain thin domain wrappers preserving each module's specific error class/messages and extra selects (e.g., `assignedClassIds` for Students).
2. **`lib/core/page-guard.ts`**:
   - Provide a small `guardPage(loader, ...errorClasses)` helper that catches expected domain authorization errors and redirects cleanly to `/dashboard`, replacing repeated `try/catch` boilerplate across `app/(protected)/**/page.tsx`.
3. **`lib/core/action-errors.ts` (optional thin helper)** & centralized Zod/Prisma unique-conflict mapping where duplicated across `actions.ts`.

### 4.3 Clean Folder & Code Structure (Present & Future)
1. **Organize `lib/` by domain**:
   - `lib/core/`: `auth.ts`, `auth-audit.ts`, `db.ts`, `audit.ts`, `permissions.ts`, `school-context.ts`, `guards.ts`, `page-guard.ts`, `dashboard.ts`, `navigation.ts`, `format.ts`, `storage.ts`, `controlled-credentials.ts`, `password-policy.ts`, `image-optimize.ts`
   - `lib/students/`: `students.ts`, `excel.ts`, `import-service.ts`, `import-http.ts`
   - `lib/rph/`: `rph.ts`, `objectives.ts`, `techniques.ts`
   - `lib/finance/`: `finance.ts`
   - `lib/inventory/`: `inventory.ts`
   - Update all imports cleanly across `app/`, `components/`, `prisma/`, and `tests/` (including `vi.mock(...)` targets) so no legacy shadow files remain.
2. **Centralize shared UI styles**:
   - Create `components/ui/styles.ts` exporting shared `fieldClass`, `compactFieldClass`, `primaryButtonClass`, `secondaryButtonClass`, `dangerButtonClass` so components across Finance, RPH, Students, Inventory, and Users stay visually consistent without copy-pasted Tailwind strings.
3. **Split oversized files (>500 lines) cleanly without fracturing**:
   - `app/(protected)/rph/`: separate plan lifecycle actions (`plan-actions.ts`) and school RPH settings actions (`settings-actions.ts`), keeping `actions.ts` as a slim barrel (`"use server"` compatible or direct imports in components/tests). Note: Next.js `"use server"` modules cannot `export * from ...` cleanly without wrapping async exports, so components/tests should import directly from `plan-actions.ts` / `settings-actions.ts` (or keep `actions.ts` exporting explicit async wrappers if needed).
   - `app/(protected)/students/`: split class/year setup (`class-actions.ts`) vs student CRUD (`actions.ts`) if helpful for readability.
   - `components/finance/finance-forms.tsx` & `lib/students/excel.ts`: keep cohesive; extract duplicated helpers (e.g. `FormFeedback` shared across forms, repeated field wrappers) rather than artificially splitting small files.
4. **Convention Guide (`docs/ARCHITECTURE.md`)**:
   - Concise 1-page guide covering where new pages, server actions, guards, DB helpers, UI components, and tests belong for every future feature.

---

## 5. Verification Plan
- `tsc --noEmit` (0 errors)
- `eslint .` (0 errors/warnings)
- Full Vitest unit & integration suite (`vitest.cmd run tests/unit tests/integration --file-parallelism=false`)
- `next build` (0 build errors, verifying route tree & `loading.tsx`/`error.tsx`)
- Full Playwright E2E suite (`playwright.cmd test --workers=1`) against live server + PostgreSQL
