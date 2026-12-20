# School General Settings, Dynamic Branding & Account Controls Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move school identity, logo, and letterhead settings out of RPH settings into a dedicated 3-tab General Settings page (`/school/settings`) alongside teacher user/permission/reset-password controls, self-service account/password updates, and module shortcuts, while rendering the school name and uploaded logo dynamically in the sidebar, mobile header, dashboard, RPH letterhead, and SPP receipts.

**Architecture:** Reuse the existing `School`, `FileAsset` (`SCHOOL_LOGO`), `User`, `Account`, and `Session` schema (zero DB migration). Introduce a shared domain module (`lib/core/school-settings.ts`), hydrate active-school `schoolLogoFileId` in `loadDashboardModel` & `getReceiptDetail` for `DashboardShell` and `ReceiptView`, consolidate Principal navigation onto `/school/settings` (redirecting `/school/users` -> `/school/settings?tab=pengguna`), and expose **Akun saya** self-service name/password changes for both Principals and Teachers.

**Tech Stack:** Next.js 16.3.5 (App Router), React 19, Prisma 6.19.0 (PostgreSQL), BetterAuth 1.7.4, bcryptjs, Zod v4, Tailwind CSS v4, Vitest 3.2.7, Playwright.

**Spec:** [docs/superpowers/specs/2026-12-08-school-general-settings-design.md](../specs/2026-12-08-school-general-settings-design.md)

## Global Constraints

- **Zero changes to `prisma/schema.prisma`** (reuse `School.name`, `School.logoFileId`, `letterheadSubtitle`, `address`, `phone`, `email`, `npsn`, `principalName`).
- **Keep `SI-SAKTI` label and tagline intact** in [dashboard-shell.tsx](../../../components/dashboard/dashboard-shell.tsx); make `title` (`School.name`) and logo badge (`School.logoFileId` or `<SchoolBrandIcon />` fallback) dynamic.
- **Keep relative imports valid** under `vitest.config.ts` across `lib/`, `components/`, `app/(protected)/`, and `tests/`.
- **Strict credential & tenant security:** Own-password changes must verify `currentPassword` via `bcryptjs.compare`, enforce `passwordSchema` (`12..72` UTF-8 bytes), update both `User.passwordHash` and `Account.password`, preserve only the caller's active session while revoking others, and never leak passwords/hashes in audit logs or responses.
- **Responsive at `360px` & `1280px`** (`scrollWidth <= 360`).

## Review Focus

1. **Removing uploaded school logo reverts branding immediately:** Clearing `logoFileId` (`null`) and saving must remove the `<img src="/api/files/...">` from desktop sidebar, mobile header, kop A4, and SPP receipt, falling back cleanly to `<SchoolBrandIcon />`.
2. **Changing own password rejects mismatched confirmation or wrong current password without revoking the active session:** Submitting wrong `currentPassword` or mismatched `confirmPassword` must fail safely with a clear Indonesian message without altering DB hashes or sessions; succeeding must invalidate *other* sessions while keeping the current browser logged in.
3. **Teacher visiting `/school/settings` cannot escalate privileges:** Teachers see only **Akun saya** and read-only school summary; calling `saveSchoolIdentityAction` or user-management actions as a `TEACHER` or cross-school actor fails authorization before any DB write.
4. **Clearing or omitting `schoolName` on legacy callers vs UI form:** Direct legacy callers of `saveSchoolLetterhead` omitting `schoolName` retain the existing `School.name` unchanged, while `SchoolIdentityForm` validates `Nama sekolah` (`min 2` chars) and updates `School.name` across sidebar, dashboard, kop, and receipts.
5. **Archived `SCHOOL_LOGO` file handling:** If the referenced `FileAsset` has `archivedAt !== null`, queries treat `logoFileId` / `logoFile` as `null` rather than rendering a broken `/api/files/<id>` image in sidebar, header, or receipts.

---

### Task 1: Dynamic School Branding & Safe Session-Preserving Credential Helper

**Files:**
- Modify: `lib/core/auth.ts`
- Modify: `lib/core/controlled-credentials.ts`
- Modify: `lib/core/dashboard.ts`
- Modify: `lib/finance/finance.ts`
- Modify: `components/ui/icons.tsx`
- Modify: `components/dashboard/dashboard-shell.tsx`
- Modify: `components/dashboard/school-page-shell.tsx`
- Modify: `components/dashboard/school-dashboard.tsx`
- Modify: `components/finance/receipt-view.tsx`
- Test: `tests/unit/school-branding.test.tsx`, `tests/unit/dashboard-model.test.ts`

**Interfaces:**
- Produces in `lib/core/auth.ts`: `export async function getOptionalSessionId(): Promise<string | null>`
- Updates `replaceControlledCredential(tx, userId, passwordHash, options?: { preserveSessionId?: string | null })` in `lib/core/controlled-credentials.ts`.
- Updates `loadDashboardModel` in `lib/core/dashboard.ts`: `kind: "school"` includes `schoolLogoFileId: string | null`.
- Updates `getReceiptDetail` in `lib/finance/finance.ts` & `ReceiptDetailView` in `components/finance/receipt-view.tsx`: adds optional `schoolLogoFileId?: string | null`.
- Updates `DashboardShell` in `components/dashboard/dashboard-shell.tsx`: accepts optional `logoFileId?: string | null` and renders `<img src={`/api/files/${logoFileId}`} />` in desktop sidebar & mobile header when non-null.
- Produces `SettingsIcon` in `components/ui/icons.tsx`.

- [ ] **Step 1: Write failing unit tests in `tests/unit/school-branding.test.tsx` and update `tests/unit/dashboard-model.test.ts`**

Cover:
- `getDashboardModel` returns `schoolLogoFileId` when school has an active `logoFile`, and returns `null` when `logoFile` is `null` or `archivedAt` is set.
- `DashboardShell` renders `<img src="/api/files/logo-1" alt="Logo TK Bunga" />` in both desktop sidebar and mobile header when `logoFileId="logo-1"`, and falls back to `<svg>` `SchoolBrandIcon` when `logoFileId` is omitted/null.
- `ReceiptView` renders `<img src="/api/files/logo-1" ... />` when `schoolLogoFileId="logo-1"`.

- [ ] **Step 2: Run unit tests to verify failure**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/school-branding.test.tsx tests/unit/dashboard-model.test.ts --file-parallelism=false --maxWorkers=1`
Expected: FAIL (`schoolLogoFileId` / `logoFileId` not supported yet).

- [ ] **Step 3: Implement branding & credential session helper updates**

- Add `getOptionalSessionId()` in `lib/core/auth.ts` (calling `auth.api.getSession({ headers: await headers() })` inside `try/catch`, returning `session?.session?.id ?? null`).
- Add `options?: { preserveSessionId?: string | null }` to `replaceControlledCredential` in `lib/core/controlled-credentials.ts` (`where: { userId, ...(options?.preserveSessionId ? { id: { not: options.preserveSessionId } } : {}) }`).
- Select non-archived `logoFile` in `lib/core/dashboard.ts` (`loadDashboardModel`) and `lib/finance/finance.ts` (`getReceiptDetail`).
- Add `SettingsIcon` in `components/ui/icons.tsx`.
- Wire `logoFileId` cleanly in `components/dashboard/dashboard-shell.tsx`, `components/dashboard/school-page-shell.tsx`, `components/dashboard/school-dashboard.tsx`, and `components/finance/receipt-view.tsx`.

- [ ] **Step 4: Run `tests/unit/school-branding.test.tsx` & `tests/unit/dashboard-model.test.ts` to verify pass**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/school-branding.test.tsx tests/unit/dashboard-model.test.ts --file-parallelism=false --maxWorkers=1`
Expected: PASS.

---

### Task 2: General Settings Domain Service & Server Actions (`school-settings.ts`, `settings/actions.ts`, `rph/settings-actions.ts`)

**Files:**
- Create: `lib/core/school-settings.ts`
- Create: `app/(protected)/school/settings/actions.ts`
- Modify: `app/(protected)/rph/settings-actions.ts`
- Modify: `app/(protected)/school/users/actions.ts`
- Test: `tests/integration/school-settings.test.ts`

**Interfaces:**
- Produces in `lib/core/school-settings.ts`:
  - `export class SchoolSettingsAuthorizationError extends Error`
  - `export class SchoolSettingsValidationError extends Error`
  - `export class SchoolSettingsNotFoundError extends Error`
  - `export async function saveSchoolProfile(input: SaveSchoolProfileInput, options?: { forRphCompatibility?: boolean }): Promise<{ id: string; schoolName: string }>`
  - `export async function getSchoolGeneralSettings(): Promise<SchoolGeneralSettingsData>`
  - `export async function updateOwnProfile(input: { name: string }): Promise<{ name: string }>`
  - `export async function changeOwnPassword(input: { currentPassword: string; newPassword: string; confirmPassword: string }): Promise<void>`
- Produces in `app/(protected)/school/settings/actions.ts`:
  - `export type SettingsActionResult<T = void> = { ok: true; message: string; value?: T } | { ok: false; message: string }`
  - `export async function saveSchoolIdentityAction(input: SaveSchoolProfileInput)`
  - `export async function saveOwnProfileAction(input: { name: string })`
  - `export async function changeOwnPasswordAction(input: { currentPassword: string; newPassword: string; confirmPassword: string })`

- [ ] **Step 1: Write failing integration tests in `tests/integration/school-settings.test.ts`**

Verify:
- Principal updates `schoolName` ("TK Permata Baru"), `logoFileId`, letterhead, and contacts -> `School.name`, `School.logoFileId`, `getSchoolLetterhead`, and `getDashboardModel` reflect the new name/logo immediately; audit `SCHOOL_PROFILE_UPDATED` is written.
- Principal fails with foreign school `logoFileId` or archived logo; Teacher fails `saveSchoolProfile` authorization without DB change.
- Principal & Teacher can each call `updateOwnProfile` and `changeOwnPassword`: verifies `currentPassword` (`bcryptjs.compare`), rejects wrong `currentPassword` or mismatched `confirmPassword`, hashes & syncs both `User.passwordHash` and `Account.password`, revokes *other* sessions while keeping `preserveSessionId`, and logs `OWN_PASSWORD_CHANGED` without secrets.
- `getSchoolGeneralSettings()` returns full `teachers` + `storageUsage` + `letterhead` for Principal, and excludes `teachers` & `storageUsage` for Teacher.

- [ ] **Step 2: Run `tests/integration/school-settings.test.ts` to verify failure**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/school-settings.test.ts --file-parallelism=false --maxWorkers=1`
Expected: FAIL (`school-settings.ts` does not exist).

- [ ] **Step 3: Implement `lib/core/school-settings.ts`, `app/(protected)/school/settings/actions.ts`, and update `rph/settings-actions.ts` & `school/users/actions.ts`**

- Implement strict Zod validation (`schoolName`: optional `trim().min(2).max(160)` when provided, `logoFileId`: active school + `SCHOOL_LOGO` + unarchived), `bcryptjs.compare` check against `User.passwordHash ?? credentialAccount.password`, `replaceControlledCredential(..., { preserveSessionId })`, non-secret audits, and `revalidatePath("/", "layout")` in Settings actions.
- Update `saveSchoolLetterhead` in `app/(protected)/rph/settings-actions.ts` to reuse `saveSchoolProfile` while preserving `RphAuthorizationError` / `RphRecordNotFoundError` classes for backward compatibility.
- Add `revalidatePath("/school/settings")` inside `refreshTeacherControls()` in `app/(protected)/school/users/actions.ts`.

- [ ] **Step 4: Run `tests/integration/school-settings.test.ts` & `tests/integration/school-letterhead.test.ts` to verify pass**

Run: `$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"; .\node_modules\.bin\vitest.cmd run tests/integration/school-settings.test.ts tests/integration/school-letterhead.test.ts --file-parallelism=false --maxWorkers=1`
Expected: PASS.

---

### Task 3: General Settings Hub UI (`/school/settings`), Navigation & RPH/Users Consolidation

**Files:**
- Create: `components/settings/account-settings-form.tsx`
- Create: `components/settings/school-settings-view.tsx`
- Create: `app/(protected)/school/settings/page.tsx`
- Modify: `components/rph/letterhead-form.tsx`
- Modify: `components/users/users-view.tsx`
- Modify: `components/rph/rph-settings.tsx`
- Modify: `app/(protected)/rph/settings/page.tsx`
- Modify: `app/(protected)/school/users/page.tsx`
- Modify: `lib/core/navigation.ts`
- Modify: `components/dashboard/school-dashboard.tsx`
- Test: `tests/unit/school-settings-ui.test.tsx`, `tests/unit/rph-settings-ui.test.tsx`, `tests/unit/school-dashboard-ui.test.tsx`

**Interfaces:**
- Produces `AccountSettingsForm` (`components/settings/account-settings-form.tsx`).
- Produces `SchoolSettingsView` (`components/settings/school-settings-view.tsx`) accepting `data` from `getSchoolGeneralSettings()` + `initialTab?: "profil" | "pengguna" | "lainnya"`.
- Exports `UsersPanel` (`components/users/users-view.tsx`) alongside `UsersView` for clean reuse inside Tab `Pengguna & Akun` without duplicating headings.
- Exports `SchoolIdentityForm` alongside `LetterheadForm` alias (`components/rph/letterhead-form.tsx`) with `Nama sekolah` field, live sidebar/kop preview, and custom submit callback / `saveSchoolIdentityAction` support.

- [ ] **Step 1: Write failing UI unit tests in `tests/unit/school-settings-ui.test.tsx` and update `rph-settings-ui.test.tsx`**

Verify:
- `SchoolSettingsView` for `PRINCIPAL` renders all 3 tabs (`Profil & Logo`, `Pengguna & Akun`, `Lainnya`), includes `Nama sekolah` prefilled with `"TK Ceria"`, logo upload/remove controls, embedded `UsersPanel` teacher cards + password reset, `AccountSettingsForm` (`Ubah kata sandi`), and storage quota + links to `/rph/settings` and `/students/classes`.
- `SchoolSettingsView` for `TEACHER` renders **Akun saya** and read-only school summary, hiding `Nama sekolah` edit input, logo uploader, teacher reset buttons, and storage quota.
- `RphSettings` renders curriculum controls (`Kelompok belajar`, `Tujuan pembelajaran`, `Template RPH`) and a link to `/school/settings?tab=profil` instead of the embedded letterhead edit modal.

- [ ] **Step 2: Run UI unit tests to verify failure**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/school-settings-ui.test.tsx tests/unit/rph-settings-ui.test.tsx --file-parallelism=false --maxWorkers=1`
Expected: FAIL.

- [ ] **Step 3: Implement General Settings UI components, `/school/settings` route, and navigation/RPH updates**

- Update `components/rph/letterhead-form.tsx`: add **Nama sekolah** input, live preview of sidebar brand card + kop surat, update hint labels (*"Tampil di sidebar, header HP, kop surat RPH, dan kuitansi"*), call `saveSchoolIdentityAction`.
- Extract `UsersPanel` in `components/users/users-view.tsx`.
- Build `components/settings/account-settings-form.tsx` and `components/settings/school-settings-view.tsx`.
- Create `app/(protected)/school/settings/page.tsx` (`guardPage` + `getSchoolGeneralSettings()` + `SUPERUSER` redirect to `/superuser/schools`).
- Update `app/(protected)/school/users/page.tsx` to redirect `PRINCIPAL` to `/school/settings?tab=pengguna` (and others to `/dashboard`).
- Update `components/rph/rph-settings.tsx` & `app/(protected)/rph/settings/page.tsx` to remove `LetterheadForm` modal and show a compact banner linking to `/school/settings?tab=profil`.
- Update `lib/core/navigation.ts` (`Pengaturan` -> `/school/settings` with `SettingsIcon` for both `PRINCIPAL` and `TEACHER`, keeping `USERS` permission label `"Pengguna"`) and update `components/dashboard/school-dashboard.tsx` card to `"Pengaturan Sekolah"` (`/school/settings`).

- [ ] **Step 4: Run UI unit tests to verify pass**

Run: `.\node_modules\.bin\vitest.cmd run tests/unit/school-settings-ui.test.tsx tests/unit/rph-settings-ui.test.tsx tests/unit/school-dashboard-ui.test.tsx --file-parallelism=false --maxWorkers=1`
Expected: PASS.

---

### Task 4: E2E Coverage & Full Post-Edit Verification

**Files:**
- Modify: `tests/e2e/login-and-dashboard.spec.ts`
- Modify: `tests/e2e/principal-permissions.spec.ts`
- Modify: `tests/e2e/rph-workflow.spec.ts`
- Create: `tests/e2e/school-settings.spec.ts`

- [ ] **Step 1: Update existing E2E navigation/letterhead expectations & add `tests/e2e/school-settings.spec.ts`**

- Update `tests/e2e/login-and-dashboard.spec.ts`: check `Pengaturan` link in mobile navigation for Principal cleanly; verify seeded Teacher still cannot see `Keuangan`.
- Update `tests/e2e/principal-permissions.spec.ts`: `/school/users` redirects to `/school/settings?tab=pengguna` and existing teacher creation + Finance permission + teacher password reset flow passes cleanly.
- Update `tests/e2e/rph-workflow.spec.ts`: configure school letterhead from `/school/settings`, verify `/rph/settings` displays link to `/school/settings`, and verify A4 detail reflects letterhead.
- Add `tests/e2e/school-settings.spec.ts`:
  - Principal opens **Pengaturan** (`/school/settings`) -> renames school (`"TK Ceria"` -> `"TK Nusantara E2E"` -> restores cleanly in `finally`), uploads PNG logo, saves -> immediately verifies sidebar & mobile header render new name + `<img src="/api/files/...">`, verifies `Account` self-service password change works & old password stops working (restoring cleanly in `finally`), and verifies Teacher opening `/school/settings` sees only `Akun saya` without school branding controls, at both `1280px` & `360px`.

- [ ] **Step 2: Run full static, Vitest, build, and Playwright E2E verification after all final edits**

Run:
```powershell
.\node_modules\.bin\tsc.cmd --noEmit
.\node_modules\.bin\eslint.cmd .
$env:DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"
.\node_modules\.bin\vitest.cmd run tests/unit tests/integration --file-parallelism=false --maxWorkers=1
.\node_modules\.bin\next.cmd build
.\node_modules\.bin\playwright.cmd test --workers=1 --reporter=list
```
Expected: `0` TypeScript errors, `0` ESLint errors, `100%` Vitest pass, `next build` exit `0`, and `100%` Playwright E2E pass.
