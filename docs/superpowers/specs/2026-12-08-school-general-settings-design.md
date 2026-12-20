# SI-SAKTI — Pengaturan Umum Sekolah, Logo & Nama Dinamis, serta Akun Pengguna

**Date:** 2026-12-08
**Status:** Approved
**Size:** Project (Branding UI across sidebar/header/receipts, new `/school/settings` hub, own-account password/profile actions, RPH & Users navigation consolidation, unit/integration/E2E tests)

---

## 1. Intent & Why

Currently in SI-SAKTI:
1. Although `School.name` is read dynamically from PostgreSQL in [dashboard.ts](../../../lib/core/dashboard.ts) and [school-page-shell.tsx](../../../components/dashboard/school-page-shell.tsx), **neither Principals nor Superusers have any form to edit the school name** after school creation—making *"TK Ceria"* effectively stuck after seeding.
2. Uploadable school logos (`School.logoFileId`, `scope: "SCHOOL_LOGO"`) and letterhead metadata live buried inside **Pengaturan RPH** (`/rph/settings`), and [dashboard-shell.tsx](../../../components/dashboard/dashboard-shell.tsx) still renders a hardcoded `<SchoolBrandIcon />` in both the desktop sidebar and mobile top header rather than displaying the school's uploaded logo. Printed SPP receipts in [receipt-view.tsx](../../../components/finance/receipt-view.tsx) also omit the school logo.
3. Account/user management lives separately at `/school/users`, letterhead/logo lives inside `/rph/settings`, storage quota sits only on the dashboard, and **logged-in users (Principals and Teachers) have no way to update their display name or change their own password** (`lib/core/auth.ts` intentionally disables BetterAuth's unguarded `/change-password` path).

Moving school identity/logo/letterhead out of RPH settings into a dedicated **Pengaturan (`/school/settings`)** page—combined with **Pengguna, Akun Saya, Reset Password Guru**, and **Pengaturan Lainnya**—creates a single coherent control center while making school branding (name + logo) dynamic everywhere.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Dynamic School Name & Logo across the entire app:**
  - Allow Principals to edit **Nama sekolah** (`School.name`) and upload/remove **Logo sekolah** (`School.logoFileId`).
  - Render the active school's logo (with clean fallback to `<SchoolBrandIcon />` when unset or archived) in **both** the desktop sidebar and mobile header of [dashboard-shell.tsx](../../../components/dashboard/dashboard-shell.tsx), while keeping the `SI-SAKTI` label and subtitle intact.
  - Display the school logo and dynamic name consistently on RPH A4 print previews ([letterhead-form.tsx](../../../components/rph/letterhead-form.tsx)) and SPP payment receipts ([receipt-view.tsx](../../../components/finance/receipt-view.tsx)).
- **Dedicated 3-Tab General Settings Hub (`/school/settings`):**
  - Replace scattered general configuration with a clean 3-tab Settings page for **Kepala Sekolah (`PRINCIPAL`)**:
    1. **Profil & Logo Sekolah:** Nama sekolah, upload/hapus logo, nama yayasan/instansi, NPSN, alamat, telepon, email, penandatangan Kepala Sekolah, plus live preview of sidebar branding & kop surat.
    2. **Pengguna, Akun & Reset Password:** Teacher account creation, per-module permissions, teacher password reset, link to class assignments, **plus "Akun saya"** (edit own display name + change own password with current-password verification).
    3. **Lainnya:** School file storage quota usage card + quick shortcuts to **Pengaturan RPH (`/rph/settings`)** and **Tahun Ajaran & Kelas (`/students/classes`)**.
- **Teacher Self-Service Account View:**
  - Teachers (`TEACHER`) visiting `/school/settings` see **Akun saya** (own display name & change own password) plus a read-only school identity summary—zero access to school-wide branding edits, teacher permissions, resets, or quota.
- **Clean RPH & Legacy Route Consolidation:**
  - Remove the letterhead/logo editing modal/form from `/rph/settings` (keeping `/rph/settings` dedicated to RPH curriculum: Kelompok belajar, Tujuan pembelajaran, Template RPH) and replace it with a compact banner linking to `/school/settings`.
  - Keep `/school/users` working seamlessly by redirecting Principals to `/school/settings?tab=pengguna`.
  - Keep existing `saveSchoolLetterhead` compatibility for callers/tests omitting `schoolName`.

### Non-Goals
- **No Prisma database schema migration needed:** `School.name`, `School.logoFileId`, `letterheadSubtitle`, `address`, `phone`, `email`, `npsn`, `principalName`, `storageQuotaBytes`, `User.name`, `User.passwordHash`, `Account.password`, and `Session` already exist in [schema.prisma](../../../prisma/schema.prisma).
- Do not migrate RPH curriculum settings (`/rph/settings`) or academic classes/years (`/students/classes`) into `/school/settings` tabs (user selected the focused 3-tab hub + module shortcuts approach).
- Do not allow changing login email self-service without admin/audit flows.
- Do not allow modifying the app-level `SI-SAKTI` brand badge or tagline per school.

### Anti-Goals
- **No weakening of controlled credential security:** `changeOwnPassword` must still enforce `passwordSchema` (`12..72` UTF-8 bytes), verify `currentPassword` against the stored bcrypt hash (`User.passwordHash` / credential `Account.password`), synchronize both credential stores atomically, revoke all *other* sessions (keeping only the caller's active session), and write an audit log with zero secrets.
- **No cross-school or role privilege escalation:** Teachers and foreign-school principals must receive authorization/not-found errors when attempting to update `School` profile/logo, other users, or module permissions.
- **No horizontal overflow on `360px` viewports** across sidebar, mobile header, settings tabs, forms, or previews.

---

## 3. Approaches Considered

1. **Focused 3-Tab General Settings Hub (`/school/settings`) + Module Shortcuts *(Selected)***
   - Moves School Identity/Logo/Letterhead out of `/rph/settings` into `/school/settings` alongside Users/Reset Password, Own Account (name & password), and Storage/Module Shortcuts. Updates sidebar navigation & DashboardShell to render dynamic logo + school name across all pages.
   - **Trade-off:** Adds `/school/settings`, updates Principal sidebar entry from `Pengguna` to `Pengaturan` (while keeping `/school/users` redirecting to `?tab=pengguna`), and adds `/school/settings` (`Pengaturan`) for Teachers so they can manage *Akun saya*.
2. **Extend Kop Surat inside `/rph/settings` only *(Rejected by user follow-up)***
   - Would have kept school name and logo hidden inside the RPH module alongside teacher curriculum settings.
3. **All-in-One Monolith absorbing `/rph/settings` & `/students/classes` *(Rejected by user)***
   - Would overload a single page with 7+ unrelated CRUD sections and break clean module boundaries.

---

## 4. Decided Architecture & Behavior

### 4.1 Dynamic School Branding (`lib/core/dashboard.ts`, `DashboardShell`, `ReceiptView`)
- Update `loadDashboardModel` in `lib/core/dashboard.ts`:
  - Select `school: { select: { name: true, logoFileId: true, logoFile: { select: { id: true, archivedAt: true } } } }`.
  - Include `schoolLogoFileId: string | null` (non-null only when `logoFile && !logoFile.archivedAt`) in the `kind: "school"` return model.
- Update `DashboardShell` (`components/dashboard/dashboard-shell.tsx`), `SchoolPageShell` (`components/dashboard/school-page-shell.tsx`), and `SchoolDashboard` (`components/dashboard/school-dashboard.tsx`):
  - Accept optional `logoFileId?: string | null`.
  - When `logoFileId` is truthy, both the desktop sidebar brand icon box (`size-10 rounded-xl bg-white p-1`) and mobile sticky header badge (`size-8 rounded-lg bg-white p-0.5`) render `<img alt={`Logo ${title}`} src={`/api/files/${logoFileId}`} className="... object-contain" />` (already authorized for all school members via `/api/files/[id]` `SCHOOL_LOGO` read rule). When null/absent, keep the existing amber/teal `<SchoolBrandIcon />`.
- Update `getReceiptDetail` (`lib/finance/finance.ts`) & `ReceiptView` (`components/finance/receipt-view.tsx`):
  - Include `schoolLogoFileId?: string | null` from `school.logoFile` (non-archived) and display the school logo next to `receipt.schoolName` in the printable receipt header when present.

### 4.2 Unified General Settings Domain (`lib/core/school-settings.ts` & Actions)
- Create `lib/core/school-settings.ts` (clean shared domain service + authorization):
  - `getSchoolGeneralSettings()` (requires active school membership via `requireActiveMembership()`, rejects `SUPERUSER`):
    - Returns current user summary (`id`, `name`, `email`, `role`), `school` summary (`id`, `name`, `logoFile`), and when `role === "PRINCIPAL"`: full letterhead/identity DTO (`getSchoolLetterhead`), active-school `teachers` list (moved/shared cleanly from `/school/users`), and `storageUsage` (`getSchoolStorageUsage`).
  - `updateSchoolProfile(input)` (`PRINCIPAL` only):
    - Accepts `{ schoolName?: string, letterheadSubtitle, address, phone, email, npsn, principalName, logoFileId }`.
    - Validates `schoolName` (when provided: `trim().min(2).max(160)`), validates `logoFileId` belongs to the active school with `scope: "SCHOOL_LOGO"` and `archivedAt: null`, updates `School`, records `SCHOOL_PROFILE_UPDATED` audit log (`metadata` includes updated field flags without sensitive data), and revalidates `revalidatePath("/", "layout")` plus `/dashboard`, `/school/settings`, `/rph`, `/rph/settings`, `/finance`, `/finance/receipts`.
    - Refactor `saveSchoolLetterhead` in `app/(protected)/rph/settings-actions.ts` to delegate cleanly to the shared `saveSchoolProfile` domain logic (preserving `RphAuthorizationError` / `RphRecordNotFoundError` contract for existing letterhead tests while updating `School.name` if provided!).
  - `updateOwnProfile({ name })` (any school member: `PRINCIPAL` or `TEACHER`):
    - Validates `name` (`trim().min(1).max(120)`), updates `User.name`, records `OWN_PROFILE_UPDATED` audit log, revalidates `"/"` layout & `/school/settings`.
  - `changeOwnPassword({ currentPassword, newPassword, confirmPassword })` (any school member: `PRINCIPAL` or `TEACHER`):
    - Validates `newPassword === confirmPassword` and enforces `passwordSchema` (`min 12`, `8..72` UTF-8 bytes).
    - Loads caller's `User.passwordHash` + credential `Account.password` (`db`), verifies `currentPassword` using `bcryptjs.compare`; throws explicit safe error (`"Kata sandi saat ini tidak sesuai."`) if incorrect.
    - Hashes `newPassword` with `hashControlledPassword`, reads current BetterAuth session ID via `auth.api.getSession({ headers: await headers() })`, and runs `db.$transaction`:
      - updates `User.passwordHash` & `Account.password` (via `replaceControlledCredential` OR updated helper that accepts `preserveSessionId?: string` so `session.deleteMany({ where: { userId, ...(preserveSessionId ? { id: { not: preserveSessionId } } : {}) } })` keeps the active browser session logged in while revoking other sessions!),
      - records `OWN_PASSWORD_CHANGED` audit log without passwords.

### 4.3 Navigation, `/school/settings`, `/school/users`, & `/rph/settings`
- **Navigation (`lib/core/navigation.ts` & `components/ui/icons.tsx`):**
  - Add crisp `SettingsIcon` (`svg` gear icon in `components/ui/icons.tsx`).
  - Keep `moduleLabels.USERS = "Pengguna"` untouched for `PermissionEditor` UI & module checks (`USERS` module stays Principal-only internally).
  - Update `buildSchoolNavigation(allowedModules, role)`:
    - Emit standard module entries (`DASHBOARD`, `STUDENTS`, `RPH`, `FINANCE`, `INVENTORY`), skipping separate `USERS` sidebar link, and append `{ label: "Pengaturan", href: "/school/settings", icon: "settings" }` for **both `PRINCIPAL` and `TEACHER`**.
  - Update `SchoolDashboard` (`components/dashboard/school-dashboard.tsx`):
    - Replace Principal's `"Pengguna"` card (`/school/users`) with `"Pengaturan Sekolah"` linking to `/school/settings` (covering profile/logo, user access & password resets, account security, and shortcuts).
- **Routes:**
  - Create `app/(protected)/school/settings/page.tsx` (protected via `guardPage`; redirects `SUPERUSER` to `/superuser/schools`; reads initial `?tab=profil|pengguna|lainnya`) + `app/(protected)/school/settings/actions.ts` (Server Actions with `WorkflowResult` / structured feedback for `saveSchoolIdentity`, `saveOwnProfile`, `saveOwnPassword`).
  - Update `app/(protected)/school/users/page.tsx`: redirect `PRINCIPAL` cleanly to `/school/settings?tab=pengguna` (and non-Principal to `/dashboard`), while preserving `app/(protected)/school/users/actions.ts` for teacher CRUD, module permissions, and teacher password resets (`revalidatePath("/school/settings")` added alongside `"/school/users"`).
  - Update `app/(protected)/rph/settings/page.tsx` & `components/rph/rph-settings.tsx`: remove `LetterheadForm` & `Atur kop surat sekolah` modal from `/rph/settings`, showing instead a compact banner with current `schoolName` / logo preview and a direct link `<Link href="/school/settings?tab=profil">Kelola Nama, Logo & Kop Surat di Pengaturan →</Link>`.

### 4.4 Settings UI Components (`components/settings/` & `components/users/`)
- Refactor `components/users/users-view.tsx` cleanly into a reusable `UsersPanel` (or keep `UsersView` embeddable without outer full-page duplicate `← Dashboard` header when rendered inside Tab `Pengguna & Akun`!).
- Update `components/rph/letterhead-form.tsx` -> `SchoolIdentityForm` (also export alias `LetterheadForm` if imported elsewhere) adding the **Nama sekolah** field at the top of the form, keeping **Logo sekolah** (`SCHOOL_LOGO` uploader + preview + remove), **Nama yayasan / instansi**, **NPSN**, **Alamat lengkap sekolah**, **Nomor telepon**, **Email sekolah**, **Nama kepala sekolah**, AND showing a compact **Pratinjau Tampilan Sidebar & Kop Surat** right above/beside the form so changes to school name & logo are immediately clear!
- Create `components/settings/account-settings-form.tsx`: renders **Profil Akun Saya** (display name form) and **Ubah Kata Sandi** (`Kata sandi saat ini`, `Kata sandi baru`, `Konfirmasi kata sandi baru` + clear inline validation/success feedback).
- Create `components/settings/school-settings-view.tsx`: renders header, role-appropriate tab bar (`Profil & Logo`, `Pengguna & Akun`, `Lainnya` for Principal; only `Akun saya` + school info card for Teacher), tab panels cleanly using `components/ui/styles.ts` and `components/ui/form-feedback.tsx`.

---

## 5. What's Left to the Builder

- Exact Tailwind styling tokens for the 3-tab bar, sidebar live preview mini-card, and mobile `360px` stacking rules inside `components/settings/`.
- Whether `Tab 3 (Lainnya)` displays a quick read-only summary of active `AcademicYear` & RPH group/template counts alongside storage quota and shortcuts (optional clean polish if already cheap to pass without extra waterfalls).
- Updating unit tests (`dashboard-model.test.ts`, `school-dashboard-ui.test.tsx`, `rph-settings-ui.test.tsx`, new `school-settings` unit tests), integration tests (`school-letterhead.test.ts`, new `own-account-settings.test.ts`), and Playwright E2E specs (`login-and-dashboard.spec.ts`, `principal-permissions.spec.ts`, `rph-workflow.spec.ts`, plus verifying sidebar dynamic logo & school name rename live in browser!).
