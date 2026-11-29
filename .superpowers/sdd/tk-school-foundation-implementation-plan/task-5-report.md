# Task 5 report — Principal teacher accounts and module permissions

## Status

Implemented and committed scope for Principal-only teacher account management in the foundation worktree. The database-backed integration and E2E coverage remains in place, but local PostgreSQL was unavailable at `127.0.0.1:5433`, so those checks could not complete in this environment.

## Files changed

- `lib/permissions.ts`
  - Added `MODULE_KEYS`.
  - Added `TEACHER_DEFAULT_PERMISSIONS` with Teacher `FINANCE: NONE`.
- `app/(protected)/school/users/actions.ts`
  - Added `createTeacher(input)`.
  - Added `updateModulePermission(input)`.
  - Added `resetTeacherPassword(input)`.
- `app/(protected)/school/users/page.tsx`
  - Added Principal-only teacher management page.
- `components/users/teacher-form.tsx`
  - Added create and reset password forms.
- `components/users/permission-editor.tsx`
  - Added per-module permission controls with Indonesian labels.
- `tests/integration/principal-teacher-actions.test.ts`
  - Added Principal success coverage, Teacher denial coverage, cross-school denial coverage, bcrypt assertions, session revocation assertions, and audit assertions.
- `tests/e2e/principal-permissions.spec.ts`
  - Added browser coverage for create Teacher, grant Finance manage access, reset password, old-password denial, new-password success, and Teacher denial from `/school/users`.

## Security decisions

- Every server action authenticates through `requireActiveMembership()` and requires the persisted active membership role to be `PRINCIPAL`.
- `createTeacher` accepts `schoolId` only for interface compatibility. The value is compared against the Principal's persisted active school before and inside the transaction, and the teacher is always written to the persisted active school.
- `updateModulePermission` and `resetTeacherPassword` re-read the target membership inside the transaction and require `id + schoolId + role: TEACHER`, so a Principal cannot affect another school's membership or a non-Teacher.
- Teacher passwords are bcrypt-hashed into both `User.passwordHash` and the Better Auth credential account password field.
- Resetting a Teacher password deletes all existing sessions for that Teacher.
- Audit writes use the authorized action's persisted active school only:
  - `TEACHER_CREATED`
  - `MODULE_PERMISSION_CHANGED`
  - `TEACHER_PASSWORD_RESET`
- Audit reads in the integration test use `auditActionsForCurrentSession()`, which derives actor and school from the current session.
- Permission assertions for Teachers use the authoritative `{ userId, schoolId }` context required by `permissionFor`; no membership-only permission helper was introduced.

## UI decisions

- `/school/users` redirects non-Principals to `/dashboard`.
- The page shows teacher name, email, assigned-class placeholder (`Belum ditugaskan`), account status (`Aktif`), and module permission controls.
- Permission levels are rendered as `Tidak ada akses`, `Lihat`, and `Kelola`.
- Principal users see save/action controls; the reusable permission editor can render read-only labels when `canManage` is false.
- The reset form is placed behind a native disclosure control to keep repeated teacher cards compact on mobile and desktop.

## Red/green evidence

- TDD red evidence was inherited from the prior Task 5 agent per handoff: "TDD red was already observed." I preserved and inspected the partial tests before changing production code.
- `pnpm vitest run tests/integration/principal-teacher-actions.test.ts`
  - Result: failed before test logic because the package runner could not resolve `vitest` in this environment (`'vitest' is not recognized as an internal or external command`).
- `.\\node_modules\\.bin\\vitest.CMD run tests/integration/principal-teacher-actions.test.ts`
  - Result: failed under sandbox while loading `vitest.config.ts` (`Cannot read directory "../../../../../../../..": Access is denied`).
- `.\\node_modules\\.bin\\vitest.CMD run tests/integration/principal-teacher-actions.test.ts` with elevated filesystem access
  - Result: failed before DB setup because `DATABASE_URL` was unset.
- `$env:DATABASE_URL='postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public'; .\\node_modules\\.bin\\vitest.CMD run tests/integration/principal-teacher-actions.test.ts`
  - Result: 8 tests failed because Prisma could not reach PostgreSQL at `127.0.0.1:5433`.
- `.\\node_modules\\.bin\\tsc.CMD --noEmit`
  - Result: passed.
- `.\\node_modules\\.bin\\eslint.CMD .`
  - Result: passed.
- `.\\node_modules\\.bin\\next.CMD build`
  - First result after static checks: failed because `app/(protected)/school/users/actions.ts` exported non-async error classes from a `"use server"` module. Root cause was confirmed against Next server-action docs.
  - Fix: made action-specific error classes module-private while preserving their `name` values.
- `$env:BETTER_AUTH_SECRET='local-build-secret-for-task-5-only'; $env:BETTER_AUTH_URL='http://localhost:3000'; .\\node_modules\\.bin\\next.CMD build`
  - Result: passed cleanly.
- `$env:DATABASE_URL='postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public'; $env:BETTER_AUTH_SECRET='local-e2e-secret-for-task-5-only'; $env:BETTER_AUTH_URL='http://127.0.0.1:3000'; $env:ALLOW_DEVELOPMENT_SEED='true'; pnpm test:e2e tests/e2e/principal-permissions.spec.ts`
  - Result: failed because Prisma could not reach PostgreSQL at `127.0.0.1:5433`. The failure occurred with the browser still on the login page after the DB-backed login could not complete.

## Blockers

- Local PostgreSQL/Docker service is unavailable at `127.0.0.1:5433`, so DB-backed integration and E2E tests are retained but blocked.
- The package runner form `pnpm vitest ...` did not resolve the local Vitest binary in this environment; the local binary path did resolve once filesystem sandboxing was lifted.
