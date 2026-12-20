# SI-SAKTI — RPH Timed Activity Rows Design (Pendekatan 2)

**Date:** 2026-12-05
**Status:** Approved
**Size:** Project (DB migration, domain helpers, Server Actions, RPH editor & template UI, A4 print view, tests)

---

## 1. Intent & Why

Currently, Step **3. Kegiatan** in [rph-editor.tsx](../../../components/rph/rph-editor.tsx) and the matching fields in [rph-settings-forms.tsx](../../../components/rph/rph-settings-forms.tsx) (`RphTemplateForm`) use single plain-text `<textarea>` fields for `opening` (*Kegiatan pembuka*), `mainActivities` (*Kegiatan inti*), and `closing` (*Kegiatan penutup*). Teachers must manually format schedules inside free text, which makes filling step-by-step classroom routines slow and inconsistent on printable A4 RPH documents.

Teachers want a Google-Form-style repeatable row builder for those three activity sections (leaving **Media dan bahan** as a standard multiline textarea):
- **Left column:** a single time selector with **15-minute intervals**.
- **Right column:** a concise text input describing the activity at that time.
- **Below each section:** an explicit **Tambah baris** button to append a new row (plus per-row removal).
- **Database-first structure (Pendekatan 2):** persist structured activity items explicitly in PostgreSQL via Prisma across both `RphPlan` and `RphTemplate`, with clean backfill of existing records so future features (per-step metadata, duration math, or schedule queries) have an explicit schema without relying solely on string parsing.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Replace plain textareas for **Kegiatan pembuka**, **Kegiatan inti**, and **Kegiatan penutup** in both [rph-editor.tsx](../../../components/rph/rph-editor.tsx) (`Step 3. Kegiatan`) and [rph-settings-forms.tsx](../../../components/rph/rph-settings-forms.tsx) (`RphTemplateForm`) with a shared repeatable-row component (`RphActivityRows`).
- Provide a single time dropdown per row with 15-minute increments (`06:00` through `18:00`) plus an optional blank option (`Tanpa jam`, value `""`) and dynamic fallback `<option>` preservation if legacy/imported data contains a non-15m timestamp.
- Persist structured JSON arrays (`openingItems`, `mainActivityItems`, `closingItems`) in `RphPlan` and `RphTemplate` alongside existing `opening`, `mainActivities`, and `closing` text columns synced server-side for readable summaries, search/audit compatibility, and fallback rendering.
- Backfill all existing non-empty `RphPlan` and `RphTemplate` rows inside a Prisma migration so no historical plans or templates lose data.
- Render timed activities cleanly in [rph-detail.tsx](../../../components/rph/rph-detail.tsx) (A4 preview and print CSS), showing each row's time on the left and activity description on the right, while preserving clean fallback display when no time is set.
- Keep desktop (`1280px`) and mobile (`360px`) viewports free of horizontal overflow.

### Non-Goals
- **Media dan bahan** (`materials`) remains a single `<textarea>` (explicitly excluded by the user).
- Start–end time ranges (`08:00 – 08:30`) per row are out of scope (user chose single time per row in 15-minute steps).
- Automatic calculation of `durationMinutes` from activity timestamps, drag-and-drop row reordering, or per-row execution checkboxes are deferred to future iterations (enabled cleanly by this schema).

### Anti-Goals
- **No breaking change to existing plans or templates:** Archived/older plans, `RphPlan.duplicateRphPlan`, and `DRAFT` vs `READY` readiness rules must continue working seamlessly.
- **No loss of `READY` validation integrity:** A `READY` or `DONE` plan must still require at least one non-empty activity item in **Kegiatan inti** (`mainActivityItems` / `mainActivities`).
- **No duplication of row-builder UI logic:** `RphEditor` and `RphTemplateForm` must share one reusable component and one pure domain module (`lib/rph/activities.ts`).

---

## 3. Approaches Considered

1. **Pendekatan 1 — Dynamic UI rows serialized strictly into existing `String` columns (no DB change)**
   - **Trade-off:** Fastest to ship and zero migration, but relies purely on parsing/formatting `"HH:MM — text"` lines if structured per-step attributes or queries are added later.
2. **Pendekatan 2 — Structured JSON columns on `RphPlan` & `RphTemplate` + synced text columns + Template UI update (Selected)**
   - **Trade-off:** Adds three `Json` columns (`openingItems`, `mainActivityItems`, `closingItems`, `@default("[]")`) on both `RphPlan` and `RphTemplate` in `prisma/schema.prisma`, a Prisma SQL migration with safe backfill, and updates `RphTemplateForm` as well as `RphEditor`. Avoids N+1 child-table joins across `getRphEditorData`, `saveRphPlan`, `duplicateRphPlan`, and `getRphSettingsData`, keeps `schoolId` tenant isolation intact on parent rows, and gives first-class structured persistence for future features.

*(Alternative 2B — separate normalized `RphActivityItem` child table — was rejected in favor of `Json` arrays on `RphPlan` and `RphTemplate` to match the repo's existing `Student.customData` pattern and avoid multi-table sync/delete complexity inside `duplicateRphPlan` and `saveRphTemplate`, since activity items have no independent foreign keys or cross-row identity references.)*

---

## 4. Decided Architecture & Behavior

### 4.1 Data Model (`prisma/schema.prisma`)
Add three `Json` columns with `@default("[]")` to both `RphPlan` and `RphTemplate`:
- `openingItems Json @default("[]")`
- `mainActivityItems Json @default("[]")`
- `closingItems Json @default("[]")`

Each JSON array element has shape:
```ts
export type RphActivityItem = {
  time: string;     // "" or "HH:MM" (24-hour, e.g. "07:30")
  activity: string; // trimmed short activity text (1..1000 chars when non-empty)
};
```

Retain `opening`, `mainActivities`, and `closing` (`String`) on both `RphPlan` and `RphTemplate` as **server-derived canonical text** computed from the structured items (e.g. `07:30 — Penyambutan anak` or plain text when `time === ""`, joined by `\n`). Server actions are the single source of truth for syncing both columns atomically.

**Migration & Backfill:**
- Create a Prisma migration under `prisma/migrations/` adding the columns and running an idempotent SQL backfill using `regexp_split_to_table` / `jsonb_agg` so existing non-empty `opening`, `mainActivities`, and `closing` strings are converted into structured `[{"time": "", "activity": "<line>"}]` objects (or extracting leading `HH:MM` when formatted with `—` / `-`).

### 4.2 Pure Domain Helper (`lib/rph/activities.ts`)
Create one pure TypeScript module shared by Server Actions, `RphEditor`, `RphTemplateForm`, and `RphDetail`:
- `ACTIVITY_TIME_OPTIONS`: `["06:00", "06:15", "06:30", ..., "18:00"]` (every 15 minutes from `06:00` to `18:00`, 49 slots).
- `activityItemSchema` & `activityListSchema` (Zod): validates optional `HH:MM` (`00:00`–`23:59`, `""` allowed) and trims `activity`; drops completely blank rows (empty `time` AND empty `activity`) before saving, while rejecting a row that selects a `time` without any `activity` text when saved unless ignored/validated clearly. *Builder decision below on blank-time rows!*
  - **Call made:** On save, rows where both `time === ""` and `activity.trim() === ""` are omitted cleanly. If a row has non-empty `time` and empty `activity`, return a clear Indonesian validation message so teachers don't accidentally save orphan timestamps; OR clear orphan empty rows — actually **returning a field-level validation error if `time` is filled while `activity` is blank** prevents silent data loss while letting genuinely empty rows be ignored.
- `normalizeActivityInput({ items, text })`: accepts structured `RphActivityItem[]` OR legacy plain `text` string (so direct action callers / tests passing either format both produce clean `{ items, text }`, keeping `RphPlan` & `RphTemplate` consistent).
- `resolveActivityItems(storedItems, fallbackText)`: reads `Json` array safely (falling back to parsing `fallbackText` lines if `storedItems` is empty/null/legacy).
- `formatActivityItemsToText(items)`: formats non-empty items into `\n`-separated text (`"${time} — ${activity}"` if `time`, else `activity`).

### 4.3 UI Components (`components/rph/`)
- **New `components/rph/rph-activity-rows.tsx` (`RphActivityRows`):**
  - Renders section heading label (`Kegiatan pembuka`, `Kegiatan inti`, `Kegiatan penutup`).
  - Always displays at least **1 empty row** visually when `items` is empty so the teacher sees an immediately usable input without needing to click Add first.
  - Row layout:
    - Desktop (`sm:`): compact 2-column row grid `[time <select> (fixed ~8.5rem) | short <input type="text"> (flex-1) | compact Hapus button]`.
    - Mobile (`<640px`): clean stacked/wrapped controls `[time <select> + Hapus button]` on top and full-width `<input type="text">` underneath so nothing overflows at `360px`.
  - Time `<select>`: default `"Tanpa jam"` (`value=""`) + `06:00`..`18:00` every 15 minutes; if an existing/imported item has another `HH:MM`, include it as an extra `<option>` so it remains visible.
  - Accessibility & semantics: clear accessible group label matching the section title (`aria-label` / `<fieldset>` legend `"Kegiatan pembuka"`, `"Kegiatan inti"`, `"Kegiatan penutup"`), and each row's controls have explicit labels (`Jam kegiatan pembuka #1`, `Isian kegiatan pembuka #1`, `Hapus baris kegiatan pembuka #1`) so screen readers and Playwright tests target rows cleanly.
  - Bottom button: `+ Tambah baris` (`Tambah kegiatan pembuka` / `Tambah baris`) appends a fresh `{ time: "", activity: "" }` row (capped safely at 50 rows per section).
- **Updated `components/rph/rph-editor.tsx`:**
  - Step `3. Kegiatan` replaces the 3 `<textarea>` blocks (`opening`, `mainActivities`, `closing`) with `<RphActivityRows />` while keeping `materials` (`Media dan bahan`) as `<textarea>`.
  - Selecting a **Template kegiatan** in Step `1. Identitas` populates `openingItems`, `mainActivityItems`, and `closingItems` directly from the template's structured items (with text fallback if template came from legacy seed data).
  - Step `5. Tinjau & simpan` completeness check for `Kegiatan inti: Terisi / Belum diisi` checks whether at least one `mainActivityItems` row has non-empty `activity`.
  - Submit payload sends `openingItems`, `mainActivityItems`, `closingItems` (alongside synced `opening`, `mainActivities`, `closing` text for backward compatibility).
- **Updated `components/rph/rph-settings-forms.tsx`:**
  - `RphTemplateForm` uses `<RphActivityRows />` for `Kegiatan pembuka`, `Kegiatan inti`, and `Kegiatan penutup`, serializing hidden JSON or controlled state cleanly on form submission (`saveRphTemplate`).
- **Updated `components/rph/rph-detail.tsx`:**
  - Sections `1. Kegiatan pembuka`, `2. Kegiatan inti`, `3. Kegiatan penutup` parse/read structured items via `resolveActivityItems`:
    - When items exist, render a crisp aligned schedule list (left fixed-width badge/cell showing `07:30` or `—` when untimed; right cell showing the activity text, print-safe and responsive).
    - When empty, display `"Belum diisi"` as before.

### 4.4 Server Actions & Queries
- `app/(protected)/rph/plan-actions.ts`:
  - `planSchema` accepts `openingItems`, `mainActivityItems`, `closingItems` (optional arrays defaulting from `opening`/`mainActivities`/`closing` via `normalizeActivityInput`) and enforces `mainActivityItems.some(i => i.activity.trim().length > 0)` when `status !== "DRAFT"`.
  - Persists both JSON item arrays and derived summary strings on create, update, and `duplicateRphPlan`.
- `app/(protected)/rph/settings-actions.ts`:
  - `templateSchema` similarly normalizes `openingItems`, `mainActivityItems`, `closingItems` and `opening`, `mainActivities`, `closing` cleanly on `saveRphTemplate`.
- `lib/rph/rph.ts`:
  - `getRphEditorData()` and `getRphSettingsData()` return `RphPlan` and `RphTemplate` records naturally (already `include` / `findMany` whole models including new `Json` columns; serialized cleanly for client props).

---

## 5. What's Left to the Builder

- Exact Tailwind spacing/border styling tokens on `RphActivityRows` matching `components/ui/styles.ts` (`fieldClass`, `secondaryButtonClass`).
- Exact SQL expression for backfilling existing `RphPlan` / `RphTemplate` rows in the Prisma migration (tested against PostgreSQL in Docker).
- Default selected time on newly clicked `+ Tambah baris`: start empty (`""`, `"Tanpa jam"`) rather than guessing a clock hour, leaving the teacher in full control.
- Updating unit tests (`tests/unit/rph-editor.test.tsx`, `tests/unit/rph-settings-ui.test.tsx`), integration tests (`tests/integration/rph-actions.test.ts`), and E2E tests (`tests/e2e/rph-workflow.spec.ts`) to cover the repeatable row builder, 15-minute selector, template application, A4 schedule display, `360px` responsiveness, and legacy backfill behavior.
