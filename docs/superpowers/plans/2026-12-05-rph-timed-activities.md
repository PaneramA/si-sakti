# RPH Timed Activity Rows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the plain textareas for **Kegiatan pembuka**, **Kegiatan inti**, and **Kegiatan penutup** in both the RPH plan editor and RPH template settings with a Google-Form-style repeatable row builder (15-minute time dropdown on the left, short text input on the right, `+ Tambah baris` below) backed by structured PostgreSQL `Json` columns and synced readable text.

**Architecture:** Add structured JSON columns (`openingItems`, `mainActivityItems`, `closingItems`, `@default("[]")`) to `RphPlan` and `RphTemplate` in Prisma while keeping `opening`, `mainActivities`, and `closing` text columns synced server-side via one shared domain module (`lib/rph/activities.ts`). Reuse a single responsive client component (`components/rph/rph-activity-rows.tsx`) across `RphEditor` and `RphTemplateForm`, and render timed rows neatly inside the printable A4 `RphDetail` preview.

**Tech Stack:** Next.js 16.3.5 (App Router), React 19, Prisma 6.19.0 (PostgreSQL), Zod v4, Tailwind CSS v4, Vitest 3.2.7, Playwright.

**Spec:** [docs/superpowers/specs/2026-12-05-rph-timed-activities-design.md](../specs/2026-12-05-rph-timed-activities-design.md)

## Global Constraints

- **Media dan bahan** (`materials`) MUST stay a plain `<textarea>` (never turned into timed rows).
- Time selection uses a single time per row in **15-minute intervals** (`06:00` through `18:00`) plus blank (`Tanpa jam`, `""`), preserving any non-15m legacy `HH:MM` value as a selectable option.
- Existing plans and templates must continue working cleanly via Prisma SQL backfill and synced `opening`, `mainActivities`, `closing` text columns; `READY` / `DONE` plans must still require non-empty `Kegiatan inti`.
- Keep relative imports valid under `vitest.config.ts` (no `@/` alias inside `lib/`, `components/`, `app/(protected)/`, or `tests/`).
- Preserve `360px` mobile responsiveness (`scrollWidth <= 360`) and `1280px` desktop layout with printable A4 compatibility.

## Review Focus

1. **Row with time selected but blank activity text:** Saving a plan or template with `{ time: "08:00", activity: "" }` must fail validation with `"Isi uraian kegiatan untuk baris yang memiliki jam."` rather than silently dropping the timestamp or saving an empty row.
2. **Completely blank placeholder rows:** Submitting a plan/template containing extra untouched rows `{ time: "", activity: "" }` alongside valid rows must omit the blank rows cleanly on write.
3. **Legacy non-15m timestamps on edit:** Opening or loading an existing plan containing a non-15m timestamp (e.g. `"07:10"`) must include `"07:10"` in the row's `<select>` options instead of resetting it to `Tanpa jam`.
4. **Clearing the last remaining row:** Clicking remove (`Hapus`) when only 1 non-empty row exists must clear that row back to `{ time: "", activity: "" }` so the section never locks or disappears.
5. **Backfill SQL idempotency & backward compatibility:** Existing multiline plain text (e.g. `"07:30 — Salam\nBerdoa"` or `"Salam\nMenanam"`) must convert deterministically during migration backfill and in `resolveActivityItems()` without losing lines or timestamps.

---

### Task 1: Pure Activity Domain Helper, Schema Columns & SQL Backfill

**Files:**
- Create: `lib/rph/activities.ts`
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_add_rph_activity_items/migration.sql`
- Test: `tests/unit/rph-activities.test.ts`

**Interfaces:**
- Produces in `lib/rph/activities.ts`:
  - `export type RphActivityItem = { time: string; activity: string };`
  - `export const MAX_ACTIVITY_ROWS = 50;`
  - `export const ACTIVITY_TIME_OPTIONS: readonly string[];` (`"06:00"` .. `"18:00"` every 15 mins)
  - `export const activityItemSchema: z.ZodType<RphActivityItem>;`
  - `export const activityListSchema: z.ZodType<RphActivityItem[]>;`
  - `export function parseActivityTextToItems(text: string): RphActivityItem[];`
  - `export function formatActivityItemsToText(items: RphActivityItem[]): string;`
  - `export function resolveActivityItems(storedItems: unknown, fallbackText?: string | null): RphActivityItem[];`
  - `export function normalizeActivityInput(input: { items?: unknown; text?: string | null }): { items: RphActivityItem[]; text: string };`

- [ ] **Step 1: Write failing unit tests in `tests/unit/rph-activities.test.ts`**

Cover:
- `ACTIVITY_TIME_OPTIONS` starts at `"06:00"`, ends at `"18:00"`, steps by 15 minutes (`49` entries).
- `activityListSchema` drops completely empty `{ time: "", activity: "" }` rows, preserves valid rows (`{ time: "07:30", activity: "Berdoa" }`), and throws `ZodError` containing `"Isi uraian kegiatan untuk baris yang memiliki jam."` when `time` is set with blank `activity`.
- `parseActivityTextToItems` extracts leading `HH:MM` separated by `—`, `-`, or `|` and preserves untimed lines cleanly.
- `resolveActivityItems` prefers valid JSON `storedItems`, falls back to `parseActivityTextToItems(fallbackText)` when empty/invalid, and `normalizeActivityInput` keeps `items` + formatted `text` consistent whether given structured `items` or legacy `text`.

- [ ] **Step 2: Run unit test to verify it fails**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/rph-activities.test.ts --file-parallelism=false --maxWorkers=1`
Expected: FAIL because `lib/rph/activities.ts` does not exist.

- [ ] **Step 3: Implement `lib/rph/activities.ts`**

Build `ACTIVITY_TIME_OPTIONS`, `activityItemSchema`, `activityListSchema` (using `.transform` to filter completely empty rows and `.superRefine` to reject `time !== "" && activity === ""`), `parseActivityTextToItems`, `formatActivityItemsToText`, `resolveActivityItems`, and `normalizeActivityInput`.

- [ ] **Step 4: Run `tests/unit/rph-activities.test.ts` to verify pass**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/rph-activities.test.ts --file-parallelism=false --maxWorkers=1`
Expected: PASS.

- [ ] **Step 5: Update `prisma/schema.prisma`, create Prisma migration with SQL backfill, and run `prisma migrate deploy` / `prisma generate`**

Add `openingItems Json @default("[]")`, `mainActivityItems Json @default("[]")`, and `closingItems Json @default("[]")` to `RphTemplate` (`prisma/schema.prisma:275-295`) and `RphPlan` (`prisma/schema.prisma:297-334`). Create the SQL migration with `--create-only`, append PostgreSQL backfill statements converting existing non-empty `opening`, `mainActivities`, and `closing` text rows into structured `jsonb` arrays (`[{"time": "...", "activity": "..."}]`), then apply migration against the local database and regenerate Prisma Client.

---

### Task 2: RPH Server Actions & Queries (`plan-actions.ts`, `settings-actions.ts`, `rph.ts`)

**Files:**
- Modify: `app/(protected)/rph/plan-actions.ts`
- Modify: `app/(protected)/rph/settings-actions.ts`
- Modify: `lib/rph/rph.ts`
- Test: `tests/integration/rph-actions.test.ts`, `tests/integration/rph-isolation.test.ts`

**Interfaces:**
- Consumes `lib/rph/activities.ts` (`RphActivityItem`, `activityListSchema`, `normalizeActivityInput`, `resolveActivityItems`).
- Updates:
  - `SaveRphPlanInput` in `plan-actions.ts`: adds optional `openingItems?: RphActivityItem[]`, `mainActivityItems?: RphActivityItem[]`, `closingItems?: RphActivityItem[]`; keeps `opening`, `mainActivities`, `closing` defaulting to `""` when structured items are provided.
  - `SaveRphTemplateInput` in `settings-actions.ts`: same optional `openingItems`, `mainActivityItems`, `closingItems` + defaults for `opening`, `mainActivities`, `closing`.
  - `getRphEditorData` & `getRphSettingsData` in `lib/rph/rph.ts`: normalize returned `plan` & `templates` activity arrays cleanly as `RphActivityItem[]`.

- [ ] **Step 1: Add failing integration test cases to `tests/integration/rph-actions.test.ts` & `tests/integration/rph-isolation.test.ts`**

Verify:
- `saveRphPlan` persists structured `openingItems`, `mainActivityItems`, `closingItems` + synced formatted `opening`, `mainActivities`, `closing` text when given `items` arrays, rejects `{ time: "08:00", activity: "" }`, enforces `READY` validation on `mainActivityItems`, and `duplicateRphPlan` copies the structured JSON arrays.
- `saveRphTemplate` persists and reloads `openingItems`, `mainActivityItems`, `closingItems` with synced text.
- Existing plain-string `saveRphPlan` / `saveRphTemplate` calls continue passing via fallback normalization.

- [ ] **Step 2: Run integration tests to confirm new assertions fail**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/rph-actions.test.ts tests/integration/rph-isolation.test.ts --file-parallelism=false --maxWorkers=1`
Expected: FAIL on missing `*Items` persistence.

- [ ] **Step 3: Update `plan-actions.ts`, `settings-actions.ts`, and `lib/rph/rph.ts`**

Normalize incoming activity inputs using `normalizeActivityInput` in `planSchema`, `duplicateRphPlan`, and `templateSchema`; keep `assertCompletePlan` validating both `mainActivityItems.length > 0` and `mainActivities.trim().length > 0`; map `openingItems`, `mainActivityItems`, and `closingItems` with `resolveActivityItems(...)` in `getRphEditorData` and `getRphSettingsData`.

- [ ] **Step 4: Run integration tests to verify pass**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/rph-actions.test.ts tests/integration/rph-isolation.test.ts --file-parallelism=false --maxWorkers=1`
Expected: PASS.

---

### Task 3: Shared `RphActivityRows` Builder & Timed `RphDetail` Preview

**Files:**
- Create: `components/rph/rph-activity-rows.tsx`
- Modify: `components/rph/rph-detail.tsx`
- Test: `tests/unit/rph-activity-rows.test.tsx`

**Interfaces:**
- Produces `RphActivityRows`:
  ```tsx
  export function RphActivityRows({
    label,
    namePrefix,
    items,
    disabled,
    maxItems,
    onChange,
  }: {
    label: string;
    namePrefix: string;
    items: RphActivityItem[];
    disabled?: boolean;
    maxItems?: number;
    onChange: (items: RphActivityItem[]) => void;
  }): JSX.Element
  ```
- Consumes `lib/rph/activities.ts` (`ACTIVITY_TIME_OPTIONS`, `MAX_ACTIVITY_ROWS`, `RphActivityItem`, `resolveActivityItems`), `components/ui/styles.ts` (`fieldClass`, `secondaryButtonClass`), `components/ui/icons.tsx` (`PlusIcon`).

- [ ] **Step 1: Write failing unit tests in `tests/unit/rph-activity-rows.test.tsx`**

Test:
- Renders `<select>` time options (`Tanpa jam`, `"06:00"` .. `"18:00"` in 15-minute increments) on the left and text `<input>` on the right, preserving custom legacy timestamp (e.g. `"07:10"`) when present.
- Clicking `+ Tambah baris` appends a new blank row; clicking `Hapus` removes extra rows, and clicking `Hapus` on the final populated row clears `{ time: "", activity: "" }`.
- `RphDetail` renders timed rows cleanly in `C. Langkah-langkah kegiatan pembelajaran` (e.g. displays `"07:30"` beside `"Penyambutan anak"`) and renders `"Belum diisi"` when empty.

- [ ] **Step 2: Run unit test to verify it fails**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/rph-activity-rows.test.tsx --file-parallelism=false --maxWorkers=1`
Expected: FAIL (`rph-activity-rows.tsx` does not exist).

- [ ] **Step 3: Implement `components/rph/rph-activity-rows.tsx` and update `components/rph/rph-detail.tsx`**

- Build `RphActivityRows` using `<fieldset aria-label={label}>`, clean responsive CSS Grid (`grid-cols-1 sm:grid-cols-[9rem_minmax(0,1fr)_auto]`), accessible per-row `aria-label` attributes (`Jam ${label} ${index + 1}`, `Uraian ${label} ${index + 1}`, `Hapus ${label} ${index + 1}`), `+ Tambah baris` button at bottom.
- Update `DetailPlan` and `DetailSection` / `ActivityDetailSection` in `components/rph/rph-detail.tsx` to display timed rows in a crisp tabular/list layout when `items` are present.

- [ ] **Step 4: Run `tests/unit/rph-activity-rows.test.tsx` to verify pass**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/rph-activity-rows.test.tsx --file-parallelism=false --maxWorkers=1`
Expected: PASS.

---

### Task 4: Wire Into `RphEditor`, `RphTemplateForm`, Pages & Full Verification

**Files:**
- Modify: `app/(protected)/rph/[id]/page.tsx`
- Modify: `components/rph/rph-editor.tsx`
- Modify: `components/rph/rph-settings-forms.tsx`
- Modify: `tests/unit/rph-editor.test.tsx`, `tests/unit/rph-settings-ui.test.tsx`, `tests/e2e/rph-workflow.spec.ts`

**Interfaces:**
- Consumes `RphActivityRows` (`components/rph/rph-activity-rows.tsx`) and `lib/rph/activities.ts` (`resolveActivityItems`, `formatActivityItemsToText`).

- [ ] **Step 1: Update `tests/unit/rph-editor.test.tsx` and `tests/unit/rph-settings-ui.test.tsx` assertions for timed activity rows**

Verify:
- Stage 3 in `RphEditor` renders `RphActivityRows` for `Kegiatan pembuka`, `Kegiatan inti`, `Kegiatan penutup` and keeps `<textarea name="materials">` for `Media dan bahan`.
- Applying a template populates structured `openingItems`, `mainActivityItems`, `closingItems` cleanly without overwriting identity or objectives.
- `RphTemplateForm` renders `RphActivityRows` with 15-minute selectors and submits `openingItems`, `mainActivityItems`, `closingItems`.

- [ ] **Step 2: Wire `RphActivityRows` into `components/rph/rph-editor.tsx`, `components/rph/rph-settings-forms.tsx`, and `app/(protected)/rph/[id]/page.tsx`**

- Initialize `openingItems`, `mainActivityItems`, `closingItems` via `resolveActivityItems(...)`.
- Render `<RphActivityRows>` for `Kegiatan pembuka`, `Kegiatan inti`, `Kegiatan penutup` in Stage 3 (`RphEditor`) and `RphTemplateForm`, updating `formatActivityItemsToText(...)` alongside structured arrays on change/submit so `ready` checks and Stage 5 status stay accurate.
- Forward `openingItems`, `mainActivityItems`, `closingItems` on `view: DetailPlan` in `app/(protected)/rph/[id]/page.tsx`.

- [ ] **Step 3: Update `tests/e2e/rph-workflow.spec.ts` for Google-Form timed activity workflow at `1280px` and `360px`**

Update template creation, template edit, template auto-fill verification, adding a timed row in Stage 3 (`Kegiatan inti`), and verifying rendered time + activity in the printable A4 detail view across both desktop (`1280px`) and mobile (`360px`).

- [ ] **Step 4: Run full verification suite after all final edits**

Run:
```powershell
.\node_modules\.bin\tsc.cmd --noEmit
.\node_modules\.bin\eslint.cmd .
$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"
.\node_modules\.bin\vitest.cmd run tests/unit tests/integration --file-parallelism=false --maxWorkers=1
.\node_modules\.bin\next.cmd build
.\node_modules\.bin\playwright.cmd test --workers=1 --reporter=list
```
Expected: `0` TypeScript errors, `0` ESLint errors, `100%` Vitest pass, `next build` exit `0`, and `15/15` Playwright E2E pass cleanly.
