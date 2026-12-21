# RPH Learning Groups, Teacher Collaboration, Quick Duplicate & Group Assignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate RPH date/session collisions, auto-sync classes with RPH learning groups (including backfilling existing VPS classes), add a group-first `/rph` hub with visible creator names and school-wide teacher read/duplicate collaboration, and let principals reassign an existing RPH to any learning group.

**Architecture:** We keep `LearningGroup` as the stable RPH grouping entity while non-destructively backfilling and auto-syncing unlinked `SchoolClass` saves to `LearningGroup` records. `RphPlan` drops its `(schoolId, learningGroupId, date, session)` unique constraint, RPH read/attachment-read/duplicate queries become school-scoped for teachers while mutations stay creator-scoped, principals gain a dedicated audited `reassignRphLearningGroup` action, and `/rph` gains a two-stage Group Hub → Plan List UX with direct Duplicate and Reassign controls.

**Tech Stack:** Next.js 16.3.5 (App Router, Server Components, Server Actions), React 19, TypeScript 5, Prisma 6.19 (PostgreSQL 16), Tailwind CSS 4, Vitest 3, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-rph-groups-collaboration-design.md`

## Global Constraints

- Tenant isolation (`schoolId`) remains mandatory on every Prisma query, Server Action, and `/api/files` route.
- Teachers with `RPH: VIEW` or `RPH: MANAGE` may view, print, and read attachments of any RPH in their active school; teachers with `RPH: MANAGE` may duplicate any RPH in their active school into a new `DRAFT` owned by the caller.
- Editing content, changing status, uploading/deleting attachments, and archiving an RPH remain strictly restricted to the plan's creator (`creatorMembershipId === actor.membershipId`) with `RPH: MANAGE` on non-`ARCHIVED` plans.
- Principals (`PRINCIPAL`) remain read-only on RPH content, status, creation, duplication, and archiving, with the sole new mutation `reassignRphLearningGroup` (audited as `RPH_PLAN_GROUP_REASSIGNED`).
- All database migrations must be idempotent and non-destructive for live VPS PostgreSQL 16 data (`prisma migrate deploy`).
- Default duplicate dates must resolve using `Asia/Jakarta` calendar date rather than container UTC.
- On this Windows workspace, database-backed Vitest runs require `DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"` (Docker container `postgres` running via `docker compose up -d`), and CLI binaries can be invoked via `.\node_modules\.bin\vitest.cmd`, `.\node_modules\.bin\prisma.cmd`, `.\node_modules\.bin\tsc.cmd`, `.\node_modules\.bin\eslint.cmd` if `pnpm` is not on the shell `PATH`.

## Review Focus

1. Editing a single `SchoolClass` that was explicitly linked to a broader, differently named `LearningGroup` (e.g., `Kelompok B1` → `Kelompok B`) must NOT overwrite `LearningGroup.name` to `"Kelompok B1"`.
2. Renaming a 1:1 synced `SchoolClass` to a name (case-insensitive, trimmed) that already exists on another `LearningGroup` in the same school must re-link to the existing `LearningGroup` instead of creating twin duplicate group cards, while never deleting an old `LearningGroup` that still owns RPH plans.
3. A teacher with `RPH: MANAGE` viewing a colleague's RPH in the same school can read its `/api/files/[id]` attachment (`200`), but attempting `DELETE /api/files/[id]`, `saveRphPlan`, `updateRphStatus`, or `archiveRphPlan` on that colleague's plan must be rejected without state mutation.
4. Duplicating a colleague's `DONE` or `ARCHIVED` RPH without explicit `date` or `session` (including after 17:00 WIB when UTC date differs from Jakarta date) must use the `Asia/Jakarta` date, preserve `source.session`, assign `creatorMembershipId` to the duplicating teacher, reset `status` to `"DRAFT"`, and clear all reflection fields.
5. Principal reassigning a `DONE` or `ARCHIVED` RPH into a `LearningGroup` that already contains another RPH on the exact same `date` and `session` must succeed without collision or altering `creatorMembershipId`, while a teacher caller or foreign-school `learningGroupId` must be rejected.

---

### Task 1: Prisma Schema & Migration — Drop RPH Date/Session Unique Constraint and Backfill Unlinked Classes

**Files:**
- Modify: `prisma/schema.prisma:330-340`
- Create: `prisma/migrations/20261221140000_rph_groups_sync_and_collab/migration.sql`
- Modify: `tests/unit/rph-domain.test.ts:145-185`

**Interfaces:**
- Produces:
  - `RphPlan` without `@@unique([schoolId, learningGroupId, date, session])`, indexed by `@@index([schoolId, learningGroupId, date])`.
  - Backfilled `LearningGroup` records and `SchoolClass.learningGroupId` foreign keys for any pre-existing `SchoolClass` with `learningGroupId IS NULL`.

- [ ] **Step 1: Update `tests/unit/rph-domain.test.ts` to expect multiple RPHs on the same group, date, session, and theme (and test backfill SQL behavior)**

Replace the old `"rejects duplicate group date and session with P2002"` test in `tests/unit/rph-domain.test.ts` with:

```ts
  it("allows multiple plans on the same group, date, session, and theme by the same or different teachers", async () => {
    const peerUser = await db.user.create({
      data: {
        email: `peer-${crypto.randomUUID()}@example.test`,
        name: "Peer Teacher",
        passwordHash: "test-hash",
      },
    });
    const peerMembership = await db.schoolMembership.create({
      data: { schoolId, userId: peerUser.id, role: "TEACHER" },
    });

    try {
      const first = await db.rphPlan.create({
        data: planData({ session: "Pagi", theme: "Lingkunganku" }),
      });
      const secondByPeer = await db.rphPlan.create({
        data: planData({
          creatorMembershipId: peerMembership.id,
          session: "Pagi",
          theme: "Lingkunganku",
        }),
      });
      const thirdBySameTeacher = await db.rphPlan.create({
        data: planData({ session: "Pagi", theme: "Lingkunganku" }),
      });

      expect(new Set([first.id, secondByPeer.id, thirdBySameTeacher.id]).size).toBe(3);
    } finally {
      await db.rphPlan.deleteMany({ where: { creatorMembershipId: peerMembership.id } });
      await db.schoolMembership.delete({ where: { id: peerMembership.id } });
      await db.user.delete({ where: { id: peerUser.id } });
    }
  });
```

- [ ] **Step 2: Run the domain test to verify it fails with `P2002`**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/unit/rph-domain.test.ts`
Expected: FAIL with `Unique constraint failed on the fields: (schoolId,learningGroupId,date,session)`.

- [ ] **Step 3: Update `prisma/schema.prisma` and create migration `prisma/migrations/20261221140000_rph_groups_sync_and_collab/migration.sql`**

In `prisma/schema.prisma` on `model RphPlan`, remove `@@unique([schoolId, learningGroupId, date, session])` and add `@@index([schoolId, learningGroupId, date])`.

Write `prisma/migrations/20261221140000_rph_groups_sync_and_collab/migration.sql`:

```sql
-- 1. Drop unique constraint/index blocking multi-teacher RPH on same group, date, and session
DROP INDEX IF EXISTS "RphPlan_schoolId_learningGroupId_date_session_key";

-- 2. Add non-unique composite lookup index for group + date filtering
CREATE INDEX IF NOT EXISTS "RphPlan_schoolId_learningGroupId_date_idx"
  ON "RphPlan"("schoolId", "learningGroupId", "date");

-- 3. Link unlinked SchoolClass rows to existing matching LearningGroup by case-insensitive trimmed name
UPDATE "SchoolClass" AS sc
SET "learningGroupId" = lg."id",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "LearningGroup" AS lg
WHERE sc."learningGroupId" IS NULL
  AND sc."schoolId" = lg."schoolId"
  AND LOWER(BTRIM(sc."name")) = LOWER(BTRIM(lg."name"));

-- 4. Insert deduplicated LearningGroup rows for remaining unlinked SchoolClass rows
INSERT INTO "LearningGroup" ("id", "schoolId", "name", "ageBand", "createdAt", "updatedAt")
SELECT
  'lg_' || md5(sc."schoolId" || ':' || LOWER(BTRIM(sc."name"))),
  sc."schoolId",
  BTRIM(MIN(sc."name")),
  BTRIM(MIN(sc."ageBand")),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "SchoolClass" AS sc
WHERE sc."learningGroupId" IS NULL
GROUP BY sc."schoolId", LOWER(BTRIM(sc."name"))
ON CONFLICT DO NOTHING;

-- 5. Attach newly created LearningGroup rows back to remaining unlinked SchoolClass rows
UPDATE "SchoolClass" AS sc
SET "learningGroupId" = lg."id",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "LearningGroup" AS lg
WHERE sc."learningGroupId" IS NULL
  AND sc."schoolId" = lg."schoolId"
  AND LOWER(BTRIM(sc."name")) = LOWER(BTRIM(lg."name"));
```

Apply migration and regenerate client:
Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\prisma.cmd migrate deploy; .\node_modules\.bin\prisma.cmd generate`

- [ ] **Step 4: Re-run `tests/unit/rph-domain.test.ts` to verify it passes**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/unit/rph-domain.test.ts`
Expected: PASS (all 6 tests pass).

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20261221140000_rph_groups_sync_and_collab/migration.sql tests/unit/rph-domain.test.ts
git commit -m "feat(db): drop RPH date-session unique constraint and backfill class learning groups"
```

---

### Task 2: Auto-Sync `SchoolClass ↔ LearningGroup` & Cross-Module Revalidation

**Files:**
- Modify: `app/(protected)/students/actions.ts:112-120, 210-310`
- Modify: `lib/rph/action-shared.ts:67-72`
- Modify: `components/students/classes-settings-forms.tsx:224-237`
- Test: `tests/integration/students-and-classes.test.ts`

**Interfaces:**
- Produces:
  - `saveSchoolClass(input: SaveSchoolClassInput): Promise<{ id: string }>` automatically links or creates a matching `LearningGroup` when `learningGroupId` is omitted/blank, safely syncs 1:1 renames, and avoids creating duplicate-named `LearningGroup` records on collision.
  - `refreshRph(planId?: string): void` additionally revalidates `"/rph/new"` and `"/students/classes"`.
  - `refreshStudents(): void` additionally revalidates `"/rph"`, `"/rph/new"`, and `"/rph/settings"`.

- [ ] **Step 1: Write failing integration tests in `tests/integration/students-and-classes.test.ts`**

Add a test in `tests/integration/students-and-classes.test.ts` covering:
1. Creating a `SchoolClass` (`name: "Inklusi"`, `ageBand: "4–7 Tahun"`, `learningGroupId: null`) automatically creates & links a `LearningGroup` (`name: "Inklusi"`, `ageBand: "4–7 Tahun"`), and creating a second class in another academic year with `name: " inklusi "` reuses that same `LearningGroup`.
2. Renaming a 1:1 auto-linked class (`"Kelompok A"` → `"Kelompok A Pagi"`, `ageBand: "3–4 Tahun"`) renames its linked `LearningGroup` when `classCount === 1` and previous names matched.
3. Editing a single class explicitly linked to a broader, differently named `LearningGroup` (`"Kelompok B1"` → `LearningGroup "Kelompok B"`) preserves `LearningGroup.name === "Kelompok B"` (Review Focus #1).
4. Renaming a 1:1 class (`"Inklusi Baru"`) to match an already-existing `LearningGroup` (`"Kelompok B"`) re-links the class to `"Kelompok B"` without creating twin `"Kelompok B"` groups, removes the old empty `"Inklusi Baru"` group if it had `0` RPHs, and preserves the old group if an `RphPlan` already referenced it (Review Focus #2).

- [ ] **Step 2: Run `tests/integration/students-and-classes.test.ts` to verify failure**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/students-and-classes.test.ts`
Expected: FAIL because `learningGroupId` remains `null` when omitted.

- [ ] **Step 3: Implement auto-sync in `saveSchoolClass`, update `refreshStudents` & `refreshRph`, and update `SchoolClassForm` option label**

In `app/(protected)/students/actions.ts`:
- Update `refreshStudents()` to also call `revalidatePath("/rph")`, `revalidatePath("/rph/new")`, and `revalidatePath("/rph/settings")`.
- Inside `saveSchoolClass`'s transaction:
  - Fetch `existing` with `{ id: true, name: true, learningGroupId: true }`.
  - Helper `findGroupByName(tx, schoolId, name)`: queries `tx.learningGroup.findMany({ where: { schoolId } })` and matches `g.name.trim().toLowerCase() === name.trim().toLowerCase()`.
  - When `parsed.learningGroupId` is null:
    - If `existing?.learningGroupId`: load `linkedGroup` with `_count: { select: { classes: true, rphPlans: true } }`.
    - Actually note: in the edit form, if the class already had `learningGroupId`, `SchoolClassForm` sends `parsed.learningGroupId = existing.learningGroupId` unless the user explicitly picked the blank option `""` ("Buat / hubungkan otomatis sesuai nama kelas")!
    - Handle **both** cases cleanly:
      1. **User left `parsed.learningGroupId` blank (`null`)**: find existing `LearningGroup` matching `parsed.name` (case-insensitive, trimmed), or create a new `LearningGroup` (`{ schoolId, name: parsed.name, ageBand: parsed.ageBand }`), and set `resolvedGroupId` to it. (If `existing?.learningGroupId` was different and now has `0` classes and `0` `rphPlans` after the class update, delete that orphaned empty `LearningGroup`.)
      2. **Editing an existing class where `parsed.learningGroupId === existing.learningGroupId` (non-null)**: inspect `linkedGroup` (`id`, `name`, `_count: { select: { classes: true, rphPlans: true } }`). If `linkedGroup._count.classes === 1` AND `existing.name.trim().toLowerCase() === linkedGroup.name.trim().toLowerCase()`:
         - Check if `findGroupByName(tx, schoolId, parsed.name)` finds a *different* existing group `collisionGroup` (`collisionGroup.id !== linkedGroup.id`).
         - If `collisionGroup` exists: re-link class to `collisionGroup.id`, and after updating `SchoolClass`, if `linkedGroup._count.rphPlans === 0`, delete `linkedGroup`.
         - Otherwise update `linkedGroup` in place with `{ name: parsed.name, ageBand: parsed.ageBand }`.

In `lib/rph/action-shared.ts`:
- Update `refreshRph(planId?: string)` to also call `revalidatePath("/rph/new")` and `revalidatePath("/students/classes")`.

In `components/students/classes-settings-forms.tsx`:
- Change `<option value="">Tidak dihubungkan</option>` to `<option value="">Buat / hubungkan otomatis sesuai nama kelas</option>`.

- [ ] **Step 4: Run tests to verify `students-and-classes` and `rph-actions` pass**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/students-and-classes.test.ts tests/unit/students-ui.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/(protected)/students/actions.ts lib/rph/action-shared.ts components/students/classes-settings-forms.tsx tests/integration/students-and-classes.test.ts
git commit -m "feat(classes): auto-sync school classes with RPH learning groups"
```

---

### Task 3: School-Wide RPH Read Visibility, Group Stats Query, & Attachment Read Access

**Files:**
- Modify: `lib/rph/rph.ts:10-16, 145-315`
- Modify: `app/api/files/[id]/route.ts:34-50`
- Modify: `tests/integration/rph-isolation.test.ts`

**Interfaces:**
- Produces in `lib/rph/rph.ts`:
  - `RphAccess`: adds `membershipId: string` (`{ membership: ActiveMembership; membershipId: string; level: "VIEW" | "MANAGE"; canManagePlan: boolean; canManageSettings: boolean }`).
  - `RphGroupSummary`: `{ id: string; name: string; ageBand: string; totalPlans: number; draftCount: number; readyCount: number; doneCount: number; archivedCount: number }`.
  - `listRphGroupsWithStats(): Promise<RphGroupSummary[]>`.
  - `listRphPlans(input?: { status?: RphPlanStatus; learningGroupId?: string; from?: Date; to?: Date; scope?: "all" | "mine" })`: returns all matching plans in `context.membership.schoolId` (filtering `creatorMembershipId: context.membershipId` ONLY when `scope === "mine"`).
  - `getRphEditorData(planId?: string)`: allows any member of `schoolId` with `RPH` access (`VIEW`/`MANAGE`) to read `plan`; keeps `canEditPlan` strictly `context.canManagePlan && (!plan || (plan.creatorMembershipId === context.membershipId && plan.status !== "ARCHIVED"))`; loads `groups` whenever `context.canManagePlan || context.canManageSettings`.

- [ ] **Step 1: Update and add failing tests in `tests/integration/rph-isolation.test.ts`**

Update `tests/integration/rph-isolation.test.ts` to verify:
1. `listRphPlans()` for `teacherA` (`MANAGE`) and `otherTeacherA` (`VIEW`) returns **all plans in `schoolA`** (`planAId` and `otherPlanAId`) with `creatorMembership.user.name`, while strictly excluding `planBId` from `schoolB`.
2. `listRphPlans({ scope: "mine" })` returns only `teacherA`'s own plans (`[planAId]`), and `getRphAccess()` includes `membershipId: teacherA.membershipId`.
3. `getRphEditorData(otherPlanAId)` as `teacherA` succeeds for reading (`plan.id === otherPlanAId`), sets `canEditPlan: false`, and still throws `RphRecordNotFoundError` for `planBId` (foreign school).
4. `getRphEditorData(planAId)` as `principalA` returns `canEditPlan: false` AND loads `groups` (`groups.length > 0`) for reassignment UI.
5. `listRphGroupsWithStats()` returns accurate per-group status counts (`totalPlans`, `draftCount`, `readyCount`, `doneCount`, `archivedCount`) scoped strictly to `schoolA`.
6. Calling `GET /api/files/[id]` on an `RPH_ATTACHMENT` attached to `otherPlanAId` succeeds (`200`) for `teacherA` in the same school, while `DELETE /api/files/[id]` on `otherPlanAId`'s attachment returns `403`, and `teacherB` (foreign school) gets `404` (Review Focus #3).

- [ ] **Step 2: Run `tests/integration/rph-isolation.test.ts` to verify failure**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/rph-isolation.test.ts`
Expected: FAIL because `listRphPlans` and `getRphEditorData` currently filter by `creatorMembershipId` for teachers, `listRphGroupsWithStats` is undefined, and `/api/files/[id]` denies peer teacher `GET`.

- [ ] **Step 3: Implement changes in `lib/rph/rph.ts` and `app/api/files/[id]/route.ts`**

In `lib/rph/rph.ts`:
- Include `membershipId: string` on `RphAccess` (returned by `getRphAccess()` and `getRphEditorData().access`).
- Extend `listInputSchema` with `scope: z.enum(["all", "mine"]).optional()`.
- In `listRphPlans`: filter `creatorMembershipId: parsed.scope === "mine" ? context.membershipId : undefined` (never expose foreign `schoolId`).
- Implement `listRphGroupsWithStats(): Promise<RphGroupSummary[]>` using `Promise.all([db.learningGroup.findMany(...), db.rphPlan.groupBy({ by: ["learningGroupId", "status"], where: { schoolId }, _count: { _all: true } })])`.
- In `getRphEditorData`: remove `creatorMembershipId: teacherPlanScope` from `db.rphPlan.findFirst`, load `groups` when `context.canManagePlan || context.canManageSettings`, keep `objectives` and `templates` loaded when `context.canManagePlan`, and preserve `canEditPlan`.

In `app/api/files/[id]/route.ts`:
- In `authorizeFileAccess` for `file.scope === "RPH_ATTACHMENT"`: after `const ctx = await requireRphContext(); const attachment = file.rphAttachments[0]; if (!attachment) return false;`, return `true` when `mode === "read"`, keeping `mode === "delete"` strictly `ctx.canManagePlan && attachment.plan.creatorMembershipId === ctx.membershipId && attachment.plan.status !== "ARCHIVED"`.

- [ ] **Step 4: Run `tests/integration/rph-isolation.test.ts` to verify all tests pass**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/rph-isolation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/rph/rph.ts app/api/files/[id]/route.ts tests/integration/rph-isolation.test.ts
git commit -m "feat(rph): enable school-wide RPH read visibility and group stats query"
```

---

### Task 4: Peer-Safe Quick Duplicate & Principal Group Reassignment Actions

**Files:**
- Modify: `app/(protected)/rph/plan-actions.ts:85-100, 225-235, 325-395`
- Modify: `app/(protected)/rph/workflow-actions.ts:1-55`
- Modify: `tests/integration/rph-actions.test.ts`
- Modify: `tests/unit/rph-workflow-actions.test.ts`

**Interfaces:**
- Produces in `app/(protected)/rph/plan-actions.ts`:
  - `duplicateRphPlan(input: { planId: string; date?: string; session?: string }): Promise<{ id: string }>` — allows any `RPH: MANAGE` teacher to duplicate any same-school RPH (own or peer, any status including `ARCHIVED`), defaults `date` to `Asia/Jakarta` today (`jakartaDateOnly()`), defaults `session` to `source.session` (fallback `"Pagi"`) when `input.session` is omitted/blank, sets `creatorMembershipId: actor.membershipId`, `status: "DRAFT"`, clears reflections, and audits `RPH_PLAN_DUPLICATED` with `{ sourcePlanId, sourceCreatorMembershipId }`.
  - `ReassignRphGroupInput = { planId: string; learningGroupId: string }`.
  - `reassignRphLearningGroup(input: ReassignRphGroupInput): Promise<{ id: string; learningGroupId: string }>` — Principal-only (`requireSettingsManager`), validates both `plan` and target `learningGroup` belong to `schoolId`, updates `learningGroupId` across any status (`DRAFT` | `READY` | `DONE` | `ARCHIVED`), audits `RPH_PLAN_GROUP_REASSIGNED` with `{ fromLearningGroupId, toLearningGroupId }` when changed (no-op without duplicate audit if unchanged), and calls `refreshRph(plan.id)`.
- Produces in `app/(protected)/rph/workflow-actions.ts`:
  - `reassignPlanGroup(input: ReassignRphGroupInput): Promise<WorkflowResult<{ id: string; learningGroupId: string }>>`.

- [ ] **Step 1: Update and add failing tests in `tests/integration/rph-actions.test.ts` and `tests/unit/rph-workflow-actions.test.ts`**

In `tests/integration/rph-actions.test.ts`:
1. Update the old `"denies 'duplicate' for another teacher's plan"` test into `"allows a MANAGE teacher to duplicate another teacher's DONE or ARCHIVED plan into an actor-owned DRAFT using Jakarta date and source session"` (verifying `creatorMembershipId === manager.membershipId`, `status === "DRAFT"`, `session === source.session`, reflections cleared, objectives copied, original peer plan untouched, and `jakartaDateOnly(new Date("2026-12-21T18:30:00.000Z"))` resolves to `"2026-12-22"`) — while keeping `'update'`, `'status change'`, and `'archive'` denied for another teacher's plan and keeping `'duplicate'` denied for `VIEW`/`NONE` teachers, `PRINCIPAL`, and foreign-school plans (Review Focus #3 & #4).
2. Update the old `"surfaces duplicate date and session collisions without revalidation"` test to assert that duplicating onto an existing `(learningGroupId, date, session)` now **succeeds** and creates a distinct `DRAFT` record.
3. Also verify `saveRphPlan` calls `revalidatePath("/rph/new")` and `revalidatePath("/students/classes")` from Task 2 if asserted.
4. Add tests for `reassignRphLearningGroup`:
   - Principal reassigns a teacher's `DONE` and `ARCHIVED` plan to another same-school `LearningGroup` that already has an RPH on the same `date` & `session`, preserving `creatorMembershipId`, content, and status while recording `RPH_PLAN_GROUP_REASSIGNED` with `{ fromLearningGroupId, toLearningGroupId }` (Review Focus #5).
   - Reassigning to the same `learningGroupId` succeeds as a no-op without writing a redundant audit log.
   - Rejects `TEACHER` callers (`RphAuthorizationError`) and foreign-school `planId` or `learningGroupId` (`RphRecordNotFoundError`).

In `tests/unit/rph-workflow-actions.test.ts`:
- Add unit tests for `reassignPlanGroup` success and authorization/not-found error mapping.

- [ ] **Step 2: Run the action tests to verify they fail**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/rph-actions.test.ts tests/unit/rph-workflow-actions.test.ts`
Expected: FAIL (`reassignRphLearningGroup` / `reassignPlanGroup` missing, and peer duplicate still throws `RphRecordNotFoundError`).

- [ ] **Step 3: Implement `jakartaDateOnly`, peer-safe `duplicateRphPlan`, `reassignRphLearningGroup`, and `reassignPlanGroup`**

In `app/(protected)/rph/plan-actions.ts`:
- Change `duplicateSchema` so `session` is optional: `session: z.string().trim().min(1).max(40).optional()`.
- Export `function jakartaDateOnly(now = new Date()): Date` using `new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)` → `new Date(`${ymd}T00:00:00.000Z`)`.
- In `duplicateRphPlan`: look up `source` by `{ id: parsed.planId, schoolId }` (no `creatorMembershipId` filter), use `date: parsed.date ?? jakartaDateOnly()`, `session: parsed.session ?? (source.session || "Pagi")`, and include `sourceCreatorMembershipId: source.creatorMembershipId` in audit metadata.
- Implement `reassignRphLearningGroup(input: ReassignRphGroupInput)` using `requireSettingsManager()`.

In `app/(protected)/rph/workflow-actions.ts`:
- Export `reassignPlanGroup(input: ReassignRphGroupInput)` wrapped with `feedback(..., "Pilih RPH dan kelompok belajar tujuan yang valid.")`.

- [ ] **Step 4: Run `tests/integration/rph-actions.test.ts` and `tests/unit/rph-workflow-actions.test.ts` to verify pass**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/rph-actions.test.ts tests/unit/rph-workflow-actions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/(protected)/rph/plan-actions.ts app/(protected)/rph/workflow-actions.ts tests/integration/rph-actions.test.ts tests/unit/rph-workflow-actions.test.ts
git commit -m "feat(rph): support peer RPH quick duplication and principal group reassignment"
```

---

### Task 5: Group-First `/rph` Hub, Creator Column, Quick Duplicate & Principal Reassign UI

**Files:**
- Create: `components/rph/rph-group-hub.tsx`
- Create: `components/rph/rph-reassign-group-modal.tsx`
- Modify: `components/rph/rph-row-actions.tsx`
- Modify: `components/rph/rph-list.tsx`
- Modify: `components/rph/rph-detail.tsx`
- Modify: `components/rph/rph-plan-workspace.tsx`
- Modify: `components/rph/rph-editor.tsx:73-112`
- Modify: `app/(protected)/rph/page.tsx`
- Modify: `app/(protected)/rph/new/page.tsx`
- Modify: `app/(protected)/rph/[id]/page.tsx`
- Modify: `tests/unit/rph-list.test.tsx`
- Modify: `tests/unit/rph-row-actions.test.tsx`
- Modify: `tests/unit/rph-detail-page.test.tsx`

**Interfaces:**
- Consumes: `listRphGroupsWithStats`, `listRphPlans`, `getRphAccess`, `getRphEditorData`, `duplicatePlan`, `reassignPlanGroup`.
- Produces:
  - `parseRphFilters(params)` in `components/rph/rph-list.tsx`: returns `RphFilters = { status?: PlanStatus; learningGroupId?: string; from?: Date; to?: Date; view?: "all"; scope?: "mine" }`.
  - `isRphHubMode(filters: RphFilters): boolean` — `true` iff `!filters.learningGroupId && !filters.view && !filters.scope && !filters.status && !filters.from && !filters.to`.
  - `RphGroupHub` (`components/rph/rph-group-hub.tsx`): renders group cards (`name`, `ageBand`, `totalPlans`, status counts, link to `/rph?learningGroupId=<id>`) plus header shortcuts (`Semua RPH` → `/rph?view=all`, `RPH Saya` → `/rph?scope=mine` for teachers, `+ Buat RPH` → `/rph/new`, `Pengaturan RPH` → `/rph/settings` for principals).
  - `RphReassignGroupModal` (`components/rph/rph-reassign-group-modal.tsx`): client modal using `Modal` (`components/ui/modal.tsx`) calling `reassignPlanGroup({ planId, learningGroupId })` + `router.refresh()`.
  - `RphRowActions` props: `{ planId: string; planTheme: string; creatorName: string; currentGroupId: string; groups?: Array<{ id: string; name: string }>; status: RowStatus; canManageOwn: boolean; canDuplicate: boolean; canReassignGroup?: boolean }`.
  - `RphEditor` optional prop `defaultLearningGroupId?: string` (pre-selects group when navigating from `/rph?learningGroupId=<id>` → `/rph/new?learningGroupId=<id>`).

- [ ] **Step 1: Write failing UI unit tests in `tests/unit/rph-list.test.tsx`, `tests/unit/rph-row-actions.test.tsx`, and `tests/unit/rph-detail-page.test.tsx`**

Update/extend:
1. `tests/unit/rph-list.test.tsx`:
   - Default `/rph` (`filters = {}`) renders the **Group Hub** showing group cards (`Inklusi`, `Kelompok B`, age bands, plan counts, links to `/rph?learningGroupId=...`), `Semua RPH`, and role-appropriate actions (`Buat RPH` + `RPH Saya` for teachers; `Pengaturan RPH` for principals).
   - List mode (`filters = { learningGroupId: "group-1" }` or `{ view: "all" }`) renders `← Semua kelompok`, displays creator name (`"Bu Nur"`) with `"Anda"` badge when `creatorMembershipId === currentMembershipId`, shows `Ubah`/`Duplikat`/`Hapus`/`Cetak` on owned draft, `Lihat`/`Duplikat`/`Cetak` (no `Ubah` or `Hapus`) on a colleague's plan, and `Lihat`/`Pindah kelompok`/`Cetak` for Principal.
   - `parseRphFilters` parses `view: "all"` and `scope: "mine"` while ignoring invalid values.
2. `tests/unit/rph-row-actions.test.tsx`:
   - Clicking `Duplikat` calls `duplicatePlan({ planId: "plan-1" })` and navigates via `router.push("/rph/new-dup-id")`.
   - Clicking `Pindah kelompok` opens the modal, selects another group, submits `reassignPlanGroup({ planId: "plan-1", learningGroupId: "group-2" })`, and calls `router.refresh()`.
3. `tests/unit/rph-detail-page.test.tsx`:
   - Verifies `Duplikat` button renders on `RphDetail` for `canDuplicate` teachers (even when `canEdit` is `false` on a peer's plan) and `Pindah kelompok` renders for Principal (`canReassignGroup`).

- [ ] **Step 2: Run UI unit tests to verify they fail**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/rph-list.test.tsx tests/unit/rph-row-actions.test.tsx tests/unit/rph-detail-page.test.tsx`
Expected: FAIL on missing hub/creator/duplicate/reassign UI.

- [ ] **Step 3: Implement `RphGroupHub`, `RphReassignGroupModal`, and update `RphRowActions`, `RphList`, `RphDetail`, `RphPlanWorkspace`, `RphEditor`, and `/rph` pages**

- Create `components/rph/rph-reassign-group-modal.tsx`: uses `Modal` from `../ui/modal`, displays plan theme & creator name, `<select aria-label="Kelompok belajar tujuan">`, calls `reassignPlanGroup`, shows error banner if `!result.ok`, or closes & calls `router.refresh()`.
- Create `components/rph/rph-group-hub.tsx`: renders responsive cards (`<article>` with heading `group.name`, `group.ageBand`, total RPH count, Draf/Siap/Selesai badges, and `<Link href={/rph?learningGroupId=...}>Buka daftar RPH →</Link>`), plus empty state when `groups.length === 0`.
- Update `components/rph/rph-row-actions.tsx`:
  - Renders `Ubah` (only when `canManageOwn && status === "DRAFT"`) else `Lihat`.
  - Renders `Duplikat` button when `canDuplicate` (calls `duplicatePlan({ planId })` → `router.push(\`/rph/\${encodeURIComponent(result.value.id)}\`)`).
  - Renders `Pindah kelompok` button when `canReassignGroup` (opens `RphReassignGroupModal`).
  - Renders `Hapus` button only when `canManageOwn && status !== "ARCHIVED"`.
  - Renders `Cetak` link.
- Update `components/rph/rph-list.tsx` & `app/(protected)/rph/page.tsx`:
  - When `isRphHubMode(filters)` is `true`, `app/(protected)/rph/page.tsx` loads `listRphGroupsWithStats()` (skipping `listRphPlans`) and `RphList` renders `RphGroupHub` with header buttons (`+ Buat RPH`, `Pengaturan RPH`, `Semua RPH`, and for teachers `RPH Saya`).
  - When in list mode, renders `← Semua kelompok` link to `/rph`, context heading/badge, `+ Buat RPH` linking to `/rph/new?learningGroupId=...` when `filters.learningGroupId` is set, hidden inputs in filter form to preserve `view` / `scope`, and the **Pembuat** column showing `plan.creatorName` + `"Anda"` badge when `plan.creatorMembershipId === currentMembershipId`.
- Update `app/(protected)/rph/new/page.tsx` & `components/rph/rph-editor.tsx`:
  - Read `searchParams?.learningGroupId` in `NewRphPage`, validate it exists in `data.groups`, and pass `defaultLearningGroupId` to `RphEditor` (`learningGroupId: plan?.learningGroupId ?? defaultLearningGroupId ?? groups[0]?.id ?? ""`).
- Update `components/rph/rph-detail.tsx`, `components/rph/rph-plan-workspace.tsx`, and `app/(protected)/rph/[id]/page.tsx`:
  - Pass `canDuplicate={data.access.canManagePlan}` and `canReassignGroup={data.access.canManageSettings}` down to `RphPlanWorkspace` → `RphDetail` (with `data-print-hidden` on all action buttons so A4 PDF print output stays unchanged!).

- [ ] **Step 4: Run all unit tests, TypeScript check, and ESLint**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/unit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; .\node_modules\.bin\tsc.cmd --noEmit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; .\node_modules\.bin\eslint.cmd`
Expected: PASS with 0 errors.

- [ ] **Step 5: Commit**

```bash
git add components/rph app/(protected)/rph tests/unit/rph-list.test.tsx tests/unit/rph-row-actions.test.tsx tests/unit/rph-detail-page.test.tsx
git commit -m "feat(rph-ui): add group-first hub, creator column, quick duplicate, and group reassignment modal"
```

---

### Task 6: End-to-End Browser Flow & Full Regression Verification

**Files:**
- Modify: `tests/e2e/rph-workflow.spec.ts:215-270`

**Interfaces:**
- Verifies all 6 user-facing requirements end-to-end across desktop (`1280x900`) and mobile (`360x800`) viewports, plus full unit + integration + production build checks.

- [ ] **Step 1: Update `tests/e2e/rph-workflow.spec.ts` for the Group Hub, Creator display, Quick Duplicate, and Principal Reassignment**

In `tests/e2e/rph-workflow.spec.ts`:
- When `teacherPage.goto("/rph")` runs after saving a READY plan in `groupName`:
  1. Assert the Group Hub card for `groupName` is visible and click its `"Buka daftar RPH"` link to enter `/rph?learningGroupId=...`.
  2. Assert creator name `"Guru TK Ceria"` is visible on `readyCard`, along with `"Lihat"` and `"Duplikat"`.
  3. Click `"Lihat"` and continue the existing edit → `DONE` → reflection → print assertions.
- When `page.goto("/rph")` runs as Principal (`principal@tk-ceria.test`):
  1. Click into `groupName` from the Group Hub, verify `"Guru TK Ceria"` creator indicator and `"Pindah kelompok"` button on `planCard` (while `expectReadOnly(page)` still holds for lesson editing!).
  2. Reassign the plan via `"Pindah kelompok"` modal to `"Kelompok B"`, then navigate to `"Kelompok B"` card and confirm the plan now resides under `"Kelompok B"` with creator `"Guru TK Ceria"` intact.
- Also test 1-click `"Duplikat"` from `teacherPage` on that `DONE` plan, verifying navigation to a new `/rph/<newId>` draft ready to edit (and clean up the duplicated plan ID in `finally` — note the `finally` block in `rph-workflow.spec.ts:271` already cleans up all plans matching `creatorMembershipId` / `theme` or `schoolId`!).

- [ ] **Step 2: Run full Vitest suite (unit + integration), TypeScript, ESLint, and Playwright E2E**

Run:
```powershell
$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"
.\node_modules\.bin\vitest.cmd run
.\node_modules\.bin\tsc.cmd --noEmit
.\node_modules\.bin\eslint.cmd
.\node_modules\.bin\playwright.cmd test tests/e2e/rph-workflow.spec.ts --workers=1
```
Expected: All Vitest files PASS, `tsc` 0 errors, `eslint` 0 errors, and Playwright desktop + mobile specs PASS.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/rph-workflow.spec.ts
git commit -m "test(e2e): cover RPH group hub, creator indicator, quick duplicate, and principal reassignment"
```
