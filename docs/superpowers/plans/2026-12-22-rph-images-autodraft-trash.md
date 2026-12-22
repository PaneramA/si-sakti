# RPH Per-Row WebP Images, 2-Layer Auto-Draft, & 30-Day Trash Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable lightweight client-converted `.webp` photo attachments per `Kegiatan inti` row (rendered inline in preview/print and preserved on duplicate), protect unsaved typing via 2-layer auto-draft (`localStorage` + debounced PostgreSQL sync), and replace active `ARCHIVED` status with a 30-day `/rph/trash` workflow that purges both DB records and unreferenced disk files.

**Architecture:** Extend `RphPlan` (`trashedAt`, `previousStatus`) and `RphAttachment` (`inlineActivity`) in Prisma with a non-destructive SQL migration from legacy `ARCHIVED` plans, then upgrade client Canvas optimization (`image/webp` `1280px` `0.76`) and ref-counted disk unlinking (`deleteUnreferencedStorageFiles`) across `/api/files` and server actions. Wire per-row image controls and preview images into the RPH editor/detail components, add `localStorage` + mutex-guarded server auto-draft in `RphEditor` and `RphList`, and add `/rph/trash` with creator/principal role separation and 30-day auto-purge.

**Tech Stack:** Next.js 16.3.5 (App Router, Server Actions, `revalidatePath`, `history.replaceState`), React 19, TypeScript, Prisma 6.19 (PostgreSQL 16), Zod 4, HTML5 Canvas (`toBlob("image/webp", 0.76)`), Tailwind CSS v4, Vitest + JSDOM, Playwright.

**Spec:** [2026-12-22-rph-images-autodraft-trash-design.md](file:///c:/coding/aplikasi-sekolah/docs/superpowers/specs/2026-12-22-rph-images-autodraft-trash-design.md)

## Global Constraints

- Zero native binary `sharp` on server/Docker: all JPG/PNG/WebP conversion to `.webp` runs in browser Canvas (`maxDimension = 1280`, `quality = 0.76`) with safe fallback if browser omits WebP output.
- No premature attachment deletion on `READY` / `DONE` plans: UI edits keep old attachments intact until explicit Save; orphaned `inlineActivity` links and unreferenced files are reconciled atomically on save/discard/trash.
- Completion rules: `DRAFT` & `activityItemSchema` allow photo-only rows; `READY` / `DONE` (`assertCompletePlan` & `hasMainActivities`) still require at least 1 `Kegiatan inti` row with non-empty `activity` text.
- Role isolation: only the creator (`canManagePlan && creatorMembershipId === actor.membershipId`) may move an active plan to Trash (`trashRphPlan`); teachers manage only their own Trash in `/rph/trash`, while Principals (`canManageSettings`) may view, restore, or permanently delete any trashed plan in the active school.
- All file uploads, reads, deletions, list queries, local draft keys (`rph:draft:v1:${schoolId}:${actorMembershipId}:${savedId ?? "new"}`), and disk purges strictly enforce `schoolId` isolation, `360px` mobile compatibility, and `@media print` A4 layout integrity.

## Review Focus

- Cross-scope `imageFileId` injection (`SCHOOL_LOGO`, `FINANCE_RECEIPT_PROOF`, or foreign-school `FileAsset.id`) inside `mainActivityItems` must be rejected by `saveRphPlan` without linking or mutating files *(verified in Task 4 integration test)*.
- Older browsers failing `canvas.toBlob("image/webp")` (`null` or wrong MIME) and multi-dot filenames (`foto.kamera.png`) must fall back safely or produce clean `.webp` names without crashing uploads *(verified in Task 2 unit test)*.
- Concurrent server auto-save debounce firing alongside `+ Foto` upload on `/rph/new` must share a single `ensureSavedDraftId()` promise so only one `RphPlan` draft row is ever created *(verified in Task 6 unit test)*.
- Shared-browser `localStorage` keys across different teachers (`schoolId:actorMembershipId`) and post-save/post-trash page reloads must never leak another user's draft or re-apply stale local edits over fresh DB state *(verified in Task 6 unit test)*.
- Deleting an `RphAttachment` via `?planId=` or permanently deleting a duplicated plan from `/rph/trash` must leave the underlying `.webp` bytes readable and on disk while another non-trashed copy still references it, only unlinking disk bytes once refcount reaches zero *(verified in Task 2 & Task 4 integration tests)*.

---

### Task 1: Schema Prisma & Migrasi SQL `ARCHIVED` → `trashedAt` + `inlineActivity`

**Files:**
- Modify: `prisma/schema.prisma` (`RphPlan`, `RphAttachment`)
- Create: `prisma/migrations/20261222140000_rph_activity_images_and_trash/migration.sql`

**Interfaces:**
- Produces: `RphPlan.trashedAt DateTime?`, `RphPlan.previousStatus RphPlanStatus?`, `@@index([schoolId, trashedAt])`, and `RphAttachment.inlineActivity Boolean @default(false)` on Prisma Client types.

- [ ] **Step 1: Add fields to `prisma/schema.prisma`**

Update `RphPlan` with `trashedAt DateTime?`, `previousStatus RphPlanStatus?`, and `@@index([schoolId, trashedAt])`, and add `inlineActivity Boolean @default(false)` to `RphAttachment`. Keep `RphPlanStatus.ARCHIVED` in enum to avoid unsafe PostgreSQL enum drops.

- [ ] **Step 2: Create migration SQL `prisma/migrations/20261222140000_rph_activity_images_and_trash/migration.sql`**

Add columns and index on `"RphPlan"` and `"RphAttachment"`, then backfill legacy archived rows:
```sql
ALTER TABLE "RphPlan"
  ADD COLUMN "trashedAt" TIMESTAMP(3),
  ADD COLUMN "previousStatus" "RphPlanStatus";

CREATE INDEX "RphPlan_schoolId_trashedAt_idx" ON "RphPlan"("schoolId", "trashedAt");

ALTER TABLE "RphAttachment"
  ADD COLUMN "inlineActivity" BOOLEAN NOT NULL DEFAULT false;

UPDATE "RphPlan"
SET "trashedAt" = COALESCE("updatedAt", CURRENT_TIMESTAMP),
    "previousStatus" = 'READY',
    "status" = 'READY'
WHERE "status" = 'ARCHIVED';
```

- [ ] **Step 3: Apply migration & regenerate Prisma Client**

Run `.env.local` loader + `npx prisma migrate deploy && npx prisma generate`.
Expected: `20261222140000_rph_activity_images_and_trash` applied cleanly and `npx tsc --noEmit` passes.

- [ ] **Step 4: Commit schema & migration**

```bash
git add prisma/schema.prisma prisma/migrations/20261222140000_rph_activity_images_and_trash/migration.sql
git commit -m "feat(db): add RphPlan trash fields, inlineActivity flag, and ARCHIVED data migration"
```

---

### Task 2: Konversi WebP Ringan & Manajemen File Referensi (`/api/files/**`)

**Files:**
- Modify: `lib/core/image-optimize.ts:1-48`
- Modify: `lib/core/storage.ts:1-180`
- Modify: `app/api/files/route.ts:1-173`
- Modify: `app/api/files/[id]/route.ts:1-188`
- Test: `tests/unit/image-optimize-webp.test.ts` *(Create)*
- Test: `tests/integration/rph-isolation.test.ts:290-376`
- Test: `tests/unit/shell-and-file-cache.test.tsx:125-170`

**Interfaces:**
- Consumes: `RphPlan.trashedAt`, `RphAttachment.inlineActivity` (Task 1)
- Produces:
  - `optimizeImageFileIfNeeded(file: File, maxDimension?: number, quality?: number): Promise<File>` (defaults `maxDimension = 1280`, `quality = 0.76`)
  - `deleteUnreferencedStorageFiles(tx: Prisma.TransactionClient, schoolId: string, candidateFileIds: string[]): Promise<void>`

- [ ] **Step 1: Write failing unit & integration tests**

In `tests/unit/image-optimize-webp.test.ts`:
- `converts JPEG/PNG uploads to scaled lightweight image/webp with 1280px max edge and 0.76 quality`
- `preserves original WebP when re-encoded WebP is larger, ignores non-image files, and falls back safely when browser Canvas omits image/webp output`
- `handles multi-dot filenames cleanly when replacing extension with .webp`

In `tests/integration/rph-isolation.test.ts`:
- Add test case verifying: (a) a shared `RPH_ATTACHMENT` referenced by two plans remains readable when `?planId=<first>` deletes only its own `RphAttachment` (disk file still exists), (b) deleting from the final active plan via `?planId=<second>` permanently removes `FileAsset` and unlinks the disk file (`access()` rejects `ENOENT`), (c) files attached only to a trashed plan (`trashedAt != null`) return `404` / `403` and `POST /api/files` accepts `inlineActivity="1"` while rejecting `planId` on trashed plans.

- [ ] **Step 2: Run new tests to verify they fail**

Run `npx vitest run tests/unit/image-optimize-webp.test.ts tests/integration/rph-isolation.test.ts`.
Expected: FAIL on `.jpg` vs `.webp` conversion, `inlineActivity` missing, and `archivedAt` still used instead of `unlink`.

- [ ] **Step 3: Implement WebP optimization, `deleteUnreferencedStorageFiles`, and file routes**

- In `lib/core/image-optimize.ts`: update `optimizeImageFileIfNeeded(file, maxDimension = 1280, quality = 0.76)` to export `canvas.toBlob(..., "image/webp", quality)`. For `image/jpeg` and `image/png`, use the converted WebP file whenever `blob?.type === "image/webp"` (rename extension to `.webp` via `replace(/\.[^.]+$/, "") + ".webp"`); for `image/webp` input, use converted only when scaled or `blob.size < file.size`. Return original `file` unchanged if WebP `toBlob` returns `null` or wrong type.
- In `lib/core/storage.ts`: implement `deleteUnreferencedStorageFiles(tx, schoolId, candidateFileIds)` deduplicating IDs, querying `tx.fileAsset.findMany` where `id in ids`, `schoolId`, `scope: "RPH_ATTACHMENT"`, AND none of `{ rphAttachments, schoolLogo, cashTransaction, inventoryItem }` have remaining references, deleting matching `FileAsset` rows, then `await unlink(resolveSafeStoragePath(storageKey)).catch(() => undefined)` outside DB throw propagation.
- In `app/api/files/route.ts`: check `plan.trashedAt === null && plan.status !== "ARCHIVED"`, read optional `inlineActivity = formData.get("inlineActivity") === "1"`, store on `tx.rphAttachment.create`.
- In `app/api/files/[id]/route.ts`:
  - `GET`: stop using `take: 1`; load all `rphAttachments` for `{ plan: { select: { id: true, creatorMembershipId: true, status: true, trashedAt: true } } }`, filter to `activeAttachments = file.rphAttachments.filter((a) => !a.plan.trashedAt && a.plan.status !== "ARCHIVED")`, return `404` when `RPH_ATTACHMENT` has zero active attachments and verify read access (`creator` or same-school active RPH viewer).
  - `DELETE`: accept optional `?planId=` URL search param (`new URL(request.url).searchParams.get("planId")`). Verify actor owns matching active attachment plan (or all attachments when `planId` omitted for owned non-trashed drafts/plans); delete only matching `RphAttachment` row(s); call `deleteUnreferencedStorageFiles(tx, schoolId, [file.id])`; fall back to `archivedAt` for non-RPH scopes (`FINANCE_RECEIPT_PROOF`, etc.). - Check `GET /api/files/[id]` preserves active mock compatibility (`!attachment.plan.trashedAt && attachment.plan.status !== "ARCHIVED"`), and ensure `tests/unit/shell-and-file-cache.test.tsx` mocks `deleteUnreferencedStorageFiles: vi.fn()` on `@/lib/core/storage` if module resolution evaluates `DELETE`.

- [ ] **Step 4: Run targeted tests**

Run `npx vitest run tests/unit/image-optimize-webp.test.ts tests/integration/rph-isolation.test.ts tests/unit/shell-and-file-cache.test.tsx`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/core/image-optimize.ts lib/core/storage.ts app/api/files/route.ts app/api/files/[id]/route.ts tests/unit/image-optimize-webp.test.ts tests/integration/rph-isolation.test.ts
git commit -m "feat(files): optimize RPH images to WebP and unlink unreferenced RPH attachments"
```

---

### Task 3: Domain Aktivitas Foto & Query RPH / Tempat Sampah 30 Hari

**Files:**
- Modify: `lib/rph/activities.ts:1-167`
- Modify: `lib/rph/rph.ts:1-406`
- Modify: `lib/core/dashboard.ts:165-276`
- Modify: `lib/rph/action-shared.ts:75-84`
- Modify: `components/rph/rph-group-hub.tsx:80-98`
- Test: `tests/unit/rph-activities.test.ts`
- Test: `tests/unit/rph-list.test.tsx:35-65`
- Test: `tests/integration/rph-isolation.test.ts`

**Interfaces:**
- Consumes: Task 1 schema (`trashedAt`, `previousStatus`), `deleteUnreferencedStorageFiles` (Task 2)
- Produces:
  - `RphActivityItem = { time: string; activity: string; imageFileId?: string }`
  - `RPH_TRASH_RETENTION_DAYS = 30`
  - `RphPlanTrashedError`
  - `purgeExpiredTrashedRphPlans(schoolId: string): Promise<number>`
  - `countTrashedRphPlans(): Promise<number>`
  - `listTrashedRphPlans(): Promise<TrashedRphPlanSummary[]>`
  - Updated `listRphPlans`, `listRphGroupsWithStats`, `getRphEditorData`, `getSchoolDashboardStats` (excluding `trashedAt != null`), `refreshRph(planId?: string)` (revalidating `/rph/trash`), plus `trashedCount`, `schoolId`, `actorMembershipId`, `updatedAt` in query return types.

- [ ] **Step 1: Write failing unit & integration tests**

- In `tests/unit/rph-activities.test.ts`: test `normalizeActivityItems` / `withResolvedActivityItems` / `activityItemSchema` retaining optional `imageFileId`, permitting photo-only draft rows `{ time: "", activity: "", imageFileId: "file-1" }`, rejecting `{ time: "08:00", activity: "", imageFileId: undefined }`, and ensuring `formatActivityItemsToText()` omits `imageFileId`.
- In `tests/integration/rph-isolation.test.ts`: test `listRphPlans`, `listRphGroupsWithStats`, `getRphEditorData` (`schoolId` / `actorMembershipId` / `trashedAt`), `listTrashedRphPlans` (teacher sees own trash only; principal sees school trash; foreign school excluded), and `purgeExpiredTrashedRphPlans(schoolId)` purging plans with `trashedAt <= now - 30 days` + orphaned `FileAsset` & disk file while preserving plans `< 30 days` and shared attachments still used by active duplicates.

- [ ] **Step 2: Run tests to verify failure**

Run `npx vitest run tests/unit/rph-activities.test.ts tests/integration/rph-isolation.test.ts`.
Expected: FAIL on missing `imageFileId` preservation, `listTrashedRphPlans`, and `purgeExpiredTrashedRphPlans`.

- [ ] **Step 3: Implement domain activities, queries, dashboard count, and purge helper**

- `lib/rph/activities.ts`: add optional `imageFileId?: string` to `RphActivityItem`; normalize valid non-empty `imageFileId` up to 128 chars; allow item in list/schema when `activity !== "" || Boolean(imageFileId)`; fail validation only when `time !== "" && activity === "" && !imageFileId`. Keep `formatActivityItemsToText` text-only (`[time — ] activity`). Export `collectActivityImageFileIds(items: RphActivityItem[]): string[]` helper.
- `lib/rph/rph.ts`:
  - Replace `RphPlanArchivedError` with `RphPlanTrashedError` (`code = "RPH_PLAN_TRASHED"`, message *"RPH berada di Tempat Sampah. Pulihkan terlebih dahulu untuk mengubahnya."*).
  - Add `RPH_TRASH_RETENTION_DAYS = 30`, `purgeExpiredTrashedRphPlans(schoolId)`: inside `db.$transaction`, find expired `RphPlan` rows (`schoolId`, `trashedAt: { lte: cutoffDate }`), gather `attachments.fileId`, delete those plans, and run `deleteUnreferencedStorageFiles(tx, schoolId, fileIds)`.
  - Call `await purgeExpiredTrashedRphPlans(access.membership.schoolId)` inside `listRphPlans`, `listRphGroupsWithStats`, `listTrashedRphPlans`, and `countTrashedRphPlans`.
  - Filter `trashedAt: null` and `status: { not: "ARCHIVED" }` in `listRphPlans` (remove `"ARCHIVED"` from `filtersSchema.status`), `listRphGroupsWithStats` (remove `archivedCount`, keeping `draftCount`, `readyCount`, `doneCount` in `RphGroupSummary`, `components/rph/rph-group-hub.tsx`, and `tests/unit/rph-list.test.tsx`), `getRphEditorData`, and `getSchoolDashboardStats` (`lib/core/dashboard.ts`: add `trashedAt: null` to `rphPlan.count`).
  - Expose `schoolId`, `actorMembershipId`, `countTrashedRphPlans()` (teacher-scoped vs principal school-scoped), and `listTrashedRphPlans()` (`daysRemaining = Math.max(0, Math.ceil((trashedAt + 30d - now) / dayMs))`). Also filter `plan.attachments` in `getRphEditorData` selector to include `inlineActivity`.
- `lib/rph/action-shared.ts`: add `revalidatePath("/rph/trash")` inside `refreshRph(planId?: string)`.

- [ ] **Step 4: Run targeted tests**

Run `npx vitest run tests/unit/rph-activities.test.ts tests/integration/rph-isolation.test.ts tests/unit/dashboard-model.test.ts`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/rph/activities.ts lib/rph/rph.ts lib/core/dashboard.ts lib/rph/action-shared.ts tests/unit/rph-activities.test.ts tests/integration/rph-isolation.test.ts
git commit -m "feat(rph): add row image domain schema, trash exclusion, and 30-day purge service"
```

---

### Task 4: Server Actions RPH (`saveRphPlan`, `duplicateRphPlan`, `trashRphPlan`, `restoreTrashedRphPlan`, `permanentlyDeleteTrashedRphPlan`)

**Files:**
- Modify: `app/(protected)/rph/plan-actions.ts:1-631`
- Modify: `app/(protected)/rph/workflow-actions.ts:1-64`
- Modify: `components/dashboard/superuser-dashboard.tsx:35-45`
- Test: `tests/integration/rph-actions.test.ts`
- Test: `tests/unit/rph-workflow-actions.test.ts`

**Interfaces:**
- Consumes: Task 2 (`deleteUnreferencedStorageFiles`), Task 3 (`RphPlanTrashedError`, `collectActivityImageFileIds`, `refreshRph`)
- Produces:
  - `saveRphPlan`: validates `mainActivityItems[].imageFileId` (`schoolId`, `scope: "RPH_ATTACHMENT"`, `archivedAt: null`), reconciles `inlineActivity: true` `RphAttachment` rows atomically & cleans orphan files; requires `activity.trim()` non-empty on `READY`/`DONE`.
  - `duplicateRphPlan`: rejects trashed source (`trashedAt != null`), copies valid active `inlineActivity: true` attachments onto duplicate & strips stale `imageFileId`.
  - `trashRphPlan({ planId })` -> workflow wrapper `trashPlan({ planId })`
  - `restoreTrashedRphPlan({ planId })` -> workflow wrapper `restorePlan({ planId })`
  - `permanentlyDeleteTrashedRphPlan({ planId })` -> workflow wrapper `deletePlanPermanently({ planId })`
  - `cleanupUnusedDraftFilesAction` or reusing `DELETE /api/files/[id]?planId=...` for discarding staged `READY`/`DONE` uploads.

- [ ] **Step 1: Write failing integration & unit tests**

- Update `tests/integration/rph-actions.test.ts`:
  - Replace legacy `archiveRphPlan` expectations with `trashRphPlan`, `restoreTrashedRphPlan`, and `permanentlyDeleteTrashedRphPlan`.
  - Add tests:
    - Principal and foreign teachers cannot call `trashRphPlan` on another teacher's active plan (`RphAuthorizationError` / `RphRecordNotFoundError`).
    - Creator can `trashRphPlan` (sets `trashedAt`, preserves `previousStatus`, records `RPH_PLAN_TRASHED`, hidden from active list). Direct `saveRphPlan` / `updateRphStatus` / `reassignRphLearningGroup` / `duplicateRphPlan` on trashed plan reject (`RphPlanTrashedError`).
    - Teacher restores/deletes own trashed plan ONLY (rejects peer teacher's trashed plan); Principal CAN call `restoreTrashedRphPlan` & `permanentlyDeleteTrashedRphPlan` on any active-school trashed plan (and foreign school rejected).
    - `saveRphPlan` rejects `mainActivityItems[].imageFileId` from `SCHOOL_LOGO`, `FINANCE_RECEIPT_PROOF`, or foreign school, accepts valid `RPH_ATTACHMENT`, reconciles removed `inlineActivity` links, and deletes orphaned file + disk file only when unreferenced; `READY` rejects photo-only rows without text while `DRAFT` accepts them.
    - `duplicateRphPlan` copies `inlineActivity: true` `RphAttachment` so permanently deleting Copy B leaves Copy A's file intact on disk, and permanently deleting Copy A then unlinks disk file.
- Update `tests/unit/rph-workflow-actions.test.ts`: test `trashPlan`, `restorePlan`, `deletePlanPermanently`, plus `RphPlanTrashedError` feedback mapping.

- [ ] **Step 2: Run tests to verify failure**

Run `npx vitest run tests/integration/rph-actions.test.ts tests/unit/rph-workflow-actions.test.ts`.
Expected: FAIL (`trashRphPlan`, `restoreTrashedRphPlan`, `permanentlyDeleteTrashedRphPlan` not exported).

- [ ] **Step 3: Implement plan actions, workflow wrappers, and audit labels**

- In `app/(protected)/rph/plan-actions.ts`:
  - Check `trashedAt !== null` in `saveRphPlan`, `duplicateRphPlan`, `updateRphStatus`, `reassignRphLearningGroup` -> throw `RphPlanTrashedError` (or `RphRecordNotFoundError` for non-owners where appropriate).
  - In `saveRphPlan`: extract `referencedImageIds = collectActivityImageFileIds(mainActivityItems)`. Verify all exist in `tx.fileAsset` with `{ id: { in: referencedImageIds }, schoolId, scope: "RPH_ATTACHMENT", archivedAt: null }`, throwing validation error if missing. After saving plan, upsert `RphAttachment` (`inlineActivity: true`) for `referencedImageIds`, find & delete stale `RphAttachment` (`planId`, `inlineActivity: true`, `fileId: { notIn: referencedImageIds }`), and call `deleteUnreferencedStorageFiles(tx, schoolId, removedFileIds)`.
  - Enforce `mainActivityItems.some((i) => i.activity.trim().length > 0)` in `assertCompletePlan`.
  - In `duplicateRphPlan`: fetch `attachments: { where: { inlineActivity: true, file: { scope: "RPH_ATTACHMENT", archivedAt: null } }, select: { fileId: true } }` on source plan; keep only `imageFileId` present in valid `attachments` on cloned `mainActivityItems`; insert corresponding `RphAttachment` (`inlineActivity: true`) rows on duplicate.
  - Replace `archiveRphPlan` with:
    - `trashRphPlan`: requires `requirePlanManager`, matches `{ id, schoolId, creatorMembershipId: actor.membershipId, trashedAt: null }`, saves `trashedAt = new Date()`, `previousStatus = plan.status === "ARCHIVED" ? "READY" : plan.status`, audit `"RPH_PLAN_TRASHED"`.
    - `restoreTrashedRphPlan`: requires `requireRphContext` (`canManagePlan` or `canManageSettings`), filters active school & `trashedAt: { not: null }`, plus `creatorMembershipId: actor.membershipId` unless `actor.canManageSettings`, restores `status = plan.previousStatus === "ARCHIVED" ? "READY" : (plan.previousStatus ?? "DRAFT")`, clears `trashedAt: null`, `previousStatus: null`, audit `"RPH_PLAN_RESTORED"`.
    - `permanentlyDeleteTrashedRphPlan`: same role scoping (`creator` or `canManageSettings`), `trashedAt: { not: null }`, collect all `attachments.fileId`, delete `RphPlan`, invoke `deleteUnreferencedStorageFiles(tx, schoolId, attachmentFileIds)`, audit `"RPH_PLAN_PERMANENTLY_DELETED"`.
- In `app/(protected)/rph/workflow-actions.ts`: export `trashPlan`, `restorePlan`, `deletePlanPermanently` using `feedback(...)`; ensure `RphPlanTrashedError` renders clean user message cleanly via `RphAuthorizationError | ...`.
- In `components/dashboard/superuser-dashboard.tsx`: add `RPH_PLAN_TRASHED`, `RPH_PLAN_RESTORED`, and `RPH_PLAN_PERMANENTLY_DELETED` Indonesian labels to `auditLabels`.

- [ ] **Step 4: Run targeted tests**

Run `npx vitest run tests/integration/rph-actions.test.ts tests/unit/rph-workflow-actions.test.ts`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/(protected)/rph/plan-actions.ts app/(protected)/rph/workflow-actions.ts components/dashboard/superuser-dashboard.tsx tests/integration/rph-actions.test.ts tests/unit/rph-workflow-actions.test.ts
git commit -m "feat(rph): add image reconciliation on save/duplicate and role-scoped trash actions"
```

---

### Task 5: UI Unggah Foto Baris `Kegiatan inti`, Pratinjau/Cetak A4, & Rekonsiliasi `READY`/`DONE`

**Files:**
- Modify: `components/rph/rph-activity-rows.tsx:1-154`
- Modify: `components/rph/rph-detail.tsx:1-294`
- Modify: `components/rph/rph-attachments.tsx:1-130`
- Modify: `components/rph/rph-editor.tsx:1-652`
- Modify: `components/rph/rph-plan-workspace.tsx:1-227`
- Test: `tests/unit/rph-editor.test.tsx`
- Test: `tests/unit/rph-detail-page.test.tsx`

**Interfaces:**
- Consumes: `optimizeImageFileIfNeeded` (Task 2), `POST /api/files` (`inlineActivity="1"`) & `DELETE /api/files/[id]?planId=...`, `trashPlan` & `savePlan` (Task 4)
- Produces:
  - `RphActivityRowsProps.allowRowImages`, `onUploadRowImage?: (rowIndex: number, file: File) => Promise<{ fileId: string }>`, `onRemoveRowImage?: (rowIndex: number, fileId: string) => void`
  - `RphAttachmentsPanel`: passes `?planId=${encodeURIComponent(planId)}` on DELETE and displays `"Dipakai di Kegiatan inti"` badge when `inlineActivity` is true.
  - `RphEditor`: internal single-flight mutex `ensureSavedDraftId(): Promise<string>`, `handleUploadRowImage`, `handleRemoveRowImage`, deferred `READY`/`DONE` staged photo tracking + deletion cleanup on discard, Stage 5 `hasMainActivities` still requiring `item.activity.trim()` or `values.mainActivities?.trim()`, plus `Hapus ke Tempat Sampah` (`trashPlan`) replacing `Arsipkan RPH`.

- [ ] **Step 1: Write failing unit tests**

- In `tests/unit/rph-editor.test.tsx`:
  - Test uploading a photo on a `Kegiatan inti` row in `RphEditor` calls `optimizeImageFileIfNeeded`, triggers `ensureSavedDraftId()` (creates DRAFT once if `/rph/new`), posts `FormData` with `scope="RPH_ATTACHMENT"`, `planId`, `inlineActivity="1"`, updates row preview thumbnail `/api/files/<id>`, allows removing/replacing row photo cleanly, and for `READY` plans holds photo removal until `savePlan` instead of issuing premature `DELETE /api/files/...`.
  - Test `RphDetail` renders `<img src="/api/files/..." />` inline inside `Kegiatan inti` with `break-inside-avoid` wrapper for print compatibility while keeping plain opening/closing text unaffected.
  - Update existing archive confirmation test -> `Hapus RPH` / `Konfirmasi hapus` calling `trashPlan({ planId: "plan-1" })` + clearing draft & redirecting to `/rph`.

- [ ] **Step 2: Run unit tests to verify failure**

Run `npx vitest run tests/unit/rph-editor.test.tsx tests/unit/rph-detail-page.test.tsx`.
Expected: FAIL.

- [ ] **Step 3: Implement row upload UI, A4 inline images, attachment panel badge, and deferred editor handlers**

- `components/rph/rph-activity-rows.tsx`: accept `allowRowImages`, `onUploadRowImage`, `onRemoveRowImage`. Track per-row uploading state and row-level inline error. When `allowRowImages` is true: render hidden `<input accept="image/jpeg,image/png,image/webp" aria-label={`Unggah foto ${label} ${index + 1}`} type="file" />` + camera/photo button (`Foto`); when `item.imageFileId` is set, show compact `<img src={`/api/files/${item.imageFileId}`} className="size-14 sm:size-16 rounded-xl border border-stone-200 object-cover" />` clickable link (`target="_blank"`), plus `Ganti` and `Hapus foto` buttons cleanly wrapped for `360px` mobile without horizontal overflow. When deleting a row (`removeRow`) that has `item.imageFileId`, invoke `onRemoveRowImage?.(index, item.imageFileId)` before removing the row from state.
- `components/rph/rph-detail.tsx`: update `ActivityDetailSection` so items with `imageFileId` render a `break-inside-avoid` figure/image (`src={`/api/files/${encodeURIComponent(item.imageFileId)}`}`, `className="mt-2 max-h-44 rounded-xl border border-stone-200 object-contain"`).
- `components/rph/rph-attachments.tsx`: extend `RphAttachmentItem` with `inlineActivity?: boolean`, show `"Dipakai di Kegiatan inti"` pill when `inlineActivity`, and call `/api/files/${encodeURIComponent(fileId)}?planId=${encodeURIComponent(planId)}` on `DELETE`. Also keep `initialAttachments` reflected in `app/(protected)/rph/[id]/page.tsx`.
- `components/rph/rph-editor.tsx`:
  - Build `ensureSavedDraftId()`: shares an in-flight `draftCreationPromise` ref so concurrent uploads + auto-save create only 1 DB row.
  - On row upload: `await ensureSavedDraftId()`, `await optimizeImageFileIfNeeded(rawFile)`, `POST /api/files` with `inlineActivity="1"`, set `mainActivityItems[rowIndex].imageFileId`, record newly staged `stagedUploadFileIds` if `status !== "DRAFT"`; if `status === "DRAFT"`, persist DB immediately; if `status !== "DRAFT"`, keep in React state + localStorage until explicit save.
  - On `onRemoveRowImage(rowIndex, fileId)` (clicking `Hapus foto` or removing a photo row): clear `imageFileId` from `mainActivityItems[rowIndex]`; if `status === "DRAFT"`, trigger `savePlan` auto-save to reconcile `inlineActivity` attachment and unlink unreferenced disk files; if `status !== "DRAFT"`, defer deletion until explicit save (or immediate `DELETE /api/files/${fileId}?planId=...` if `fileId` is only in `stagedUploadFileIds` and not yet saved to server).
  - Remove `"ARCHIVED"` button branch and convert `Arsipkan RPH` confirmation into `Hapus ke Tempat Sampah` -> `trashPlan({ planId: savedId })` + `router.replace("/rph")`.

- [ ] **Step 4: Run tests**

Run `npx vitest run tests/unit/rph-editor.test.tsx tests/unit/rph-detail-page.test.tsx`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/rph/rph-activity-rows.tsx components/rph/rph-detail.tsx components/rph/rph-attachments.tsx components/rph/rph-editor.tsx components/rph/rph-plan-workspace.tsx app/(protected)/rph/[id]/page.tsx tests/unit/rph-editor.test.tsx tests/unit/rph-detail-page.test.tsx
git commit -m "feat(rph-ui): add per-row WebP activity image controls, A4 inline images, and trash action in editor"
```

---

### Task 6: Auto-Draft 2 Lapis (`localStorage` + Server Sync) & Halaman `/rph/trash`

**Files:**
- Create: `lib/rph/local-draft.ts`
- Create: `components/rph/rph-trash-list.tsx`
- Create: `app/(protected)/rph/trash/page.tsx`
- Modify: `components/rph/rph-editor.tsx`
- Modify: `components/rph/rph-plan-workspace.tsx`
- Modify: `components/rph/rph-list.tsx`
- Modify: `components/rph/rph-row-actions.tsx`
- Modify: `app/(protected)/rph/new/page.tsx`
- Modify: `app/(protected)/rph/[id]/page.tsx`
- Modify: `app/(protected)/rph/page.tsx`
- Test: `tests/unit/rph-local-draft.test.ts` *(Create)*
- Test: `tests/unit/rph-editor.test.tsx`
- Test: `tests/unit/rph-list.test.tsx`
- Test: `tests/unit/rph-row-actions.test.tsx`
- Test: `tests/e2e/rph-workflow.spec.ts`

**Interfaces:**
- Consumes: Task 3 (`listTrashedRphPlans`, `countTrashedRphPlans`, `schoolId`, `actorMembershipId`, `updatedAt`), Task 4 (`trashPlan`, `restorePlan`, `deletePlanPermanently`)
- Produces:
  - `lib/rph/local-draft.ts`: `buildLocalDraftKey(schoolId, actorMembershipId, savedId)`, `readLocalRphDraft(...)`, `writeLocalRphDraft(...)`, `clearLocalRphDraft(...)`, `MAX_LOCAL_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1000`
  - `RphEditorProps`: optional `schoolId?: string`, `actorMembershipId?: string`, `serverUpdatedAt?: string`
  - `/rph/trash` App Router page + `RphTrashList` component (`Pulihkan`, `Hapus permanen`, `Sisa X hari`)
  - Updated `RphList` (`sm:grid-cols-3` cards, `Tempat Sampah` button with count badge, local-draft resume banner) & `RphRowActions` (`trashPlan` + `router.refresh()`)

- [ ] **Step 1: Write failing unit tests for local draft, editor sync, list, and row actions**

- Create `tests/unit/rph-local-draft.test.ts`:
  - Verifies key scoping `rph:draft:v1:${schoolId}:${actorMembershipId}:${savedId ?? "new"}` prevents cross-teacher leakage.
  - Verifies snapshots older than 7 days auto-expire and corrupt JSON fails closed without throwing.
- In `tests/unit/rph-editor.test.tsx`:
  - Verify opening `/rph/new` without typing (`dirty === false`) does NOT trigger `savePlan` auto-save.
  - Verify typing immediately saves `localStorage` snapshot (`dirty === true`), `1800ms` debounce auto-saves server `DRAFT`, migrates key `...:new` -> `...:${id}`, and calls `window.history.replaceState` with `/rph/${id}`; concurrent upload + timer reuses one `savePlan` create call.
  - Verify offline mode (`navigator.onLine === false`) sets `"Offline — tersimpan di perangkat"`, preserves `localStorage` across remount (`"Draf lokal dipulihkan"` + `Mulai ulang draf`), and flushes when `online` event fires.
  - Verify `Mulai ulang draf` clears `localStorage` and calls `DELETE /api/files/${stagedId}?planId=...` for un-saved `READY`/`DONE` staged uploads.
- Update `tests/unit/rph-list.test.tsx` & `tests/unit/rph-row-actions.test.tsx`:
  - Drop `ARCHIVED` status card assertions, verify 3 status cards (`Draf`, `Siap digunakan`, `Selesai`), verify `Tempat Sampah` link (`/rph/trash`) and count badge, verify local-draft recovery banner (`Lanjutkan draf lokal terakhir →`), and verify `RphRowActions` `Hapus` invokes `trashPlan` + `router.refresh()`.
- Add unit tests for `RphTrashList` (`Pulihkan`, inline confirmation for `Hapus permanen`, `Sisa X hari` badge, empty state).

- [ ] **Step 2: Run targeted unit tests to verify failure**

Run `npx vitest run tests/unit/rph-local-draft.test.ts tests/unit/rph-editor.test.tsx tests/unit/rph-list.test.tsx tests/unit/rph-row-actions.test.tsx`.
Expected: FAIL.

- [ ] **Step 3: Implement `local-draft.ts`, `RphEditor` 2-layer auto-draft, `RphList`, `RphRowActions`, and `/rph/trash`**

- Create `lib/rph/local-draft.ts`: isolated key `rph:draft:v1:${schoolId}:${actorMembershipId}:${savedId ?? "new"}`, safe SSR `typeof window === "undefined"` guards, `7`-day expiry check (`MAX_LOCAL_DRAFT_AGE_MS`), and `hasPendingNewLocalDraft(schoolId, actorMembershipId)`.
- Update `components/rph/rph-editor.tsx`:
  - When `schoolId` and `actorMembershipId` are provided, inspect `localStorage` once on mount: restore `new` draft (`< 7 days`) or `[id]` draft if `dirty && updatedAtMs > serverUpdatedAtMs`; show `"Draf lokal dipulihkan"` pill + `Mulai ulang draf` button.
  - On form state edit: mark `dirty = true`, write throttled (`250ms`) local snapshot, schedule `1800ms` server auto-save when `status === "DRAFT"` and valid minimum identity (`learningGroupId`, `date`, `session.trim()`, `durationMinutes >= 1`).
  - Listen for `visibilitychange` (`hidden`), `pagehide`, `online`, and offline transitions; update header status indicator (`Menyimpan draf…` | `Tersimpan otomatis` | `Offline — tersimpan di perangkat`); migrate `new` -> `${id}` and call `window.history.replaceState(null, "", "/rph/" + encodeURIComponent(id))` on first auto-create; clear local snapshot on explicit save or trash.
- Wire `schoolId`, `actorMembershipId`, `serverUpdatedAt` from `app/(protected)/rph/new/page.tsx`, `app/(protected)/rph/[id]/page.tsx`, and `components/rph/rph-plan-workspace.tsx`.
- Update `components/rph/rph-list.tsx` & `app/(protected)/rph/page.tsx`: pass `schoolId`, `actorMembershipId`, `trashedCount`; remove `ARCHIVED` from `statusLabels`/`statusPillClasses` (`sm:grid-cols-3`); render client local-draft banner (`Lanjutkan draf lokal terakhir →`) and **`Tempat Sampah`** link (`/rph/trash`) with count badge for users with `canManagePlan || canManageSettings`.
- Update `components/rph/rph-row-actions.tsx`: remove `ARCHIVED`, switch `archivePlan` -> `trashPlan`, call `router.refresh()` on success.
- Create `components/rph/rph-trash-list.tsx` and `app/(protected)/rph/trash/page.tsx`: guard via `guardPage` allowing `RPH: MANAGE` teachers (own trash) and Principals (school trash); call `listTrashedRphPlans()`; render responsive `360px` card/list with `Sisa X hari`, **`Pulihkan`** (`restorePlan` + `router.refresh()`), and **`Hapus permanen`** with inline confirmation (`deletePlanPermanently` + `router.refresh()`).

- [ ] **Step 4: Run full unit + integration test suite + typecheck + lint**

Run:
```pwsh
.\node_modules\.bin\tsc.cmd --noEmit && npm run lint && npm test
```
Expected: `tsc` 0 errors, `eslint` 0 errors, all Vitest suites PASS.

- [ ] **Step 5: Expand Playwright E2E `tests/e2e/rph-workflow.spec.ts` and run full E2E verification**

- Add E2E scenarios inside `tests/e2e/rph-workflow.spec.ts`:
  1. Teacher uploads PNG photo to `Kegiatan inti` row -> verify `.webp` MIME stored & preview visible in editor + print A4 detail.
  2. Teacher types in `/rph/new`, navigates Back / reloads before manual save -> verify auto-saved draft / local draft recovery restores typed fields seamlessly.
  3. Teacher moves RPH to Trash (`Hapus`) -> verify immediately disappears from `/rph` active list, opens `/rph/trash`, restores one item (returns to `/rph`), trashes again & permanently deletes -> disappears from `/rph/trash` and orphaned attachment returns `404`.
- Run E2E against clean build/server (`npx playwright test tests/e2e/rph-workflow.spec.ts`) at both desktop and `360x800` mobile viewports.

- [ ] **Step 6: Commit**

```bash
git add lib/rph/local-draft.ts components/rph app/(protected)/rph tests/
git commit -m "feat(rph): add 2-layer auto-draft recovery and 30-day Tempat Sampah page"
```
