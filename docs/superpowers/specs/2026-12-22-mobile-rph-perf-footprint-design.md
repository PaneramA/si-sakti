# Desain Perbaikan Mobile RPH Editor, Kecepatan Login/Navigasi, dan Efisiensi Ruang VPS

**Tanggal:** 2026-12-22  
**Status:** Sudah ditinjau Builder Check — menunggu persetujuan pengguna  
**Konteks:** Temuan langsung pasca-deploy di VPS (`1.9 GiB` RAM) dan screenshot editor RPH di layar HP.

---

## 1. Tujuan & Latar Belakang (Intent & Why)

1. **Bug & UX Edit RPH di Mobile (terpotong kanan & sulit dinavigasi):**
   * Di screenshot HP, kontainer `#rph-editor-column` di dalam CSS Grid `RphPlanWorkspace` belum memiliki `min-w-0`, sementara barisan 5 tab langkah `<ol className="flex min-w-max">` mendorong lebar seluruh kartu editor ke ~520px. Karena pembungkus luar `DashboardShell` memakai `overflow-x-hidden`, sisi kanan semua kotak input, tab ke-5, dan tombol **`Lanjut`** terpotong keluar layar dan tidak bisa digeser.
   * Selain terpotong, pada layar `< xl` (`< 1280px`) pratinjau dokumen RPH A4 yang panjang ditampilkan di atas form editor, padding kartu bertumpuk 4–5 lapis, dan seluruh isi Step 1 / Step 3 (*Pembuka + Inti + Penutup + Media*) menumpuk ke bawah jauh melebihi 1 layar HP.
2. **Kecepatan Login & Pindah Tab Lambat di VPS:**
   * **Login:** `bcryptjs` JS murni cost `12` (4.096 putaran) memberatkan CPU VPS saat hash/verifikasi, `withEmailSignInAudit` menunggu query audit DB sebelum mengembalikan response login, dan `LoginForm` memanggil `router.replace("/dashboard")` sekaligus `router.refresh()`.
   * **Pindah tab:** `auth.api.getSession()` memukul DB PostgreSQL pada setiap klik tanpa `cookieCache`; setiap halaman memanggil `SchoolPageShell` secara terpisah (bukan di `layout.tsx`) sehingga sidebar/navbar dibongkar-pasang dan `loading.tsx` menutup layar penuh; jalur otorisasi menjalankan 4–6 query serial per halaman (`requireSession` → `user.activeSchoolId` → `schoolMembership` → `getDashboardModel` → `resolveModuleContext`); endpoint logo `/api/files/[id]` belum mengirim header `Cache-Control`; dan `<Link>` sidebar memicu auto-prefetch bersamaan ke banyak rute sekaligus.
3. **Ukuran Build & Image Docker di VPS:**
   * Output `.next/standalone` membengkak hingga **~166 MB**, di mana **~140 MB** berasal dari folder `@prisma/client` / `.prisma/client` yang ikut membawa file runtime database lain (`mysql`, `sqlite`, `sqlserver`, `cockroachdb`), compiler WASM non-PostgreSQL, dan file sementara/binary non-target.
   * Stage `runner` pada `Dockerfile` mewarisi `corepack`/`pnpm` dari `base`, dan stage `migrator` mewarisi seluruh `deps` termasuk `devDependencies` (Playwright, TypeScript, ESLint, Vitest, Tailwind).

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
* Menghilangkan 100% pemotongan horizontal pada RPH editor & pratinjau di layar HP (`scrollWidth <= viewportWidth`, termasuk tombol `Lanjut` selalu terlihat dan dapat diklik di 360px–390px).
* Membuat alur edit & buat RPH di HP ringkas serta nyaman dalam 1 layar (`[Edit RPH | Pratinjau]` mode switcher di `< xl`, indikator 5 langkah yang muat di 360px, form identitas padat, Step 3 sub-tab ringkas di mobile, serta bar `Kembali` / `Lanjut` menempel rapi di atas navbar HP).
* Mempercepat respons login dan perpindahan antar-tab secara drastis dengan penggabungan query, `cookieCache` sesi 60 detik, audit sign-in non-blocking yang tetap kompatibel unit test, layout persisten di `app/(protected)/layout.tsx`, cache HTTP logo sekolah, dan pengurangan prefetch burst di sidebar.
* Memangkas ukuran `.next/standalone`, image Docker `runner`, dan image `migrator` tanpa memengaruhi fitur maupun proses build, serta melengkapi panduan pembersihan aman cache Docker di VPS.

### Non-Goals
* Tidak menghapus audit log `SIGN_IN_SUCCEEDED` / `SIGN_IN_FAILED` dan tidak melonggarkan isolasi tenant `schoolId` atau otorisasi modul/kepemilikan.
* Tidak mengganti `bcryptjs` ke library C++/Rust native berisiko lintas OS; tetap memakai `bcryptjs` dengan cost `10` (kompatibel penuh membaca hash cost `12` yang sudah ada di DB).
* Tidak mengubah tata letak cetak A4 / PDF (`@media print` di `RphDetail` dan `/finance/receipts/[id]`).
* Tidak menambahkan perintah pembersihan destruktif (`docker system prune --volumes`) terhadap aplikasi lain di VPS.

### Anti-Goals
* Merusak unit/integration test yang me-mock `SchoolDashboard` atau menguji `withEmailSignInAudit`.
* Mengecualikan file `@prisma/client` PostgreSQL yang benar-benar dibutuhkan di runtime Linux container (wajib diverifikasi lewat `docker build` + uji `/api/health`).

---

## 3. Batasan & Risiko Teknis (Constraints)

* **Keamanan pencabutan sesi dengan `cookieCache` & pembaruan latar belakang:** Mengaktifkan `session.cookieCache` (`maxAge: 60`) di BetterAuth berarti saat admin me-reset password atau mencabut sesi pengguna lain, cookie cache lama di browser target dapat bertahan maksimal 60 detik sebelum validasi ulang ke DB. Karena React Server Components tidak dapat mengirim `Set-Cookie`, `DashboardShell` menjalankan sinkronisasi latar belakang ke `/api/auth/get-session` ketika cookie cache belum ada/hampir kedaluwarsa (> 60 detik saat tab aktif) agar tab berikutnya tetap hits cache cookie. Logout di browser sendiri tetap langsung menghapus cookie.
* **Integritas tanda tangan/session saat switch sekolah & kompatibilitas unit test:** Cache keanggotaan tetap dikaitkan ke `user.activeSchoolId` yang dibaca dalam 1 query Prisma `db.user.findUnique` per request agar perubahan sekolah aktif oleh Superuser langsung berefek tanpa delay. Mock unit test `tests/unit/superuser-authorization.test.ts` dan `tests/unit/controlled-password.test.ts` disesuaikan ke shape query tunggal (sementara transaksi tulis `client !== db` dan pemanggilan `getDashboardModel(membership)` terisolasi di `tests/unit/dashboard-model.test.ts` tetap dipertahankan).
* **Kompatibilitas E2E & Unit Test RPH:**
  * `tests/unit/rph-editor.test.tsx` mengandalkan keberadaan teks nama langkah pada `nav[aria-label="Tahapan pengisian RPH"] li` dan daftar tombol form (`["Kembali", "Lanjut"]`), serta `tests/e2e/rph-workflow.spec.ts` menguji pengisian Step 3 (`Pembuka` & `Inti`) dan batas overflow 360px.
  * Step 3 sub-tab mobile menggunakan kelas CSS responsif (atau kontrol ringkas yang tetap mudah diakses di Playwright desktop & mobile, dengan E2E diperbarui bila interaksi mobile membutuhkan klik sub-tab).
* **Keamanan cetak Kuitansi & Dashboard:** Memindahkan `SchoolPageShell` ke `app/(protected)/layout.tsx` berarti halaman anak tidak boleh lagi membungkus dirinya dengan `SchoolPageShell` / `DashboardShell` ganda. `SchoolDashboard` diberi prop `withShell?: boolean` (default `true` agar unit test `school-dashboard-ui.test.tsx` tetap lulus, sedangkan `DashboardPage` mengirim `withShell={false}`).

---

## 4. Pendekatan yang Dipertimbangkan

### Pendekatan 1 *(Dipilih)* — Editor Mobile 1-Layar + Percepat Auth/Navigasi Penuh + Pangkas Image Docker
* Memperbaiki `min-w-0` + mode switcher `[Edit | Pratinjau]` di `< xl` + indikator 5 langkah padat + form Step 1/Step 3 ringkas + sticky `Kembali`/`Lanjut` bar, menyatukan `SchoolPageShell` ke layout + 1 query konteks + `cookieCache` 60s + bcrypt cost 10 + cache header logo + prefetch `false` sidebar, serta memangkas non-PG Prisma runtimes & slim `runner`/`migrator` Dockerfile.

### Pendekatan 2 *(Ditolak)* — Perbaikan Minimal Tanpa `cookieCache` & Tracing Standar
* Memperbaiki bug overflow dan menggabungkan sebagian query tanpa `cookieCache` dan tanpa trimming runtime Prisma non-PostgreSQL.
* **Alasan ditolak:** Tidak memecahkan query sesi berulang di setiap klik tab pada VPS RAM `1.9 GiB`, serta membiarkan `.next/standalone` membengkak ~35–40 MB runtime database yang tidak terpakai.

---

## 5. Spesifikasi Rinci

### 5.1 Mobile RPH Editor Ringkas, Utuh & Muat 1 Layar HP

1. **Perbaikan Overflow Grid & Padding (`app/(protected)/rph/[id]/page.tsx`, `app/(protected)/rph/new/page.tsx`, `components/rph/rph-plan-workspace.tsx`, `components/rph/rph-editor.tsx`):**
   * Tambahkan `min-w-0` pada pembungkus grid/flex (`#rph-editor-column`, kontainer `rph-print-grid`, `<section>` luar `RphEditor`, dan parent `w-full min-w-0`).
   * Pada mobile (`< sm`), perkecil padding pembungkus halaman & form (`px-2.5 py-3 sm:px-5 sm:py-5` pada halaman editor dan `p-3 sm:p-5` pada form `RphEditor`) agar ruang ketik lega.

2. **Mode Switcher Mobile di `RphPlanWorkspace` (`components/rph/rph-plan-workspace.tsx`):**
   * Pada viewport desktop (`>= xl`), layout tetap 2 kolom berdampingan (Pratinjau di kiri + Editor & Lampiran di kanan).
   * Pada viewport `< xl` saat `showEditor === true`, gantikan tautan loncat dengan sakelar segmen 2 tab **`[ Edit RPH | Pratinjau ]`** (`mobileTab: "editor" | "preview"`, default `"editor"` ketika membuka editor / draf baru). Hanya panel yang dipilih yang tampil di layar `< xl` sehingga guru langsung berhadapan dengan editor tanpa perlu scroll melewati seluruh dokumen A4. Tombol **Edit / Tutup editor** tetap berfungsi sinkron di keduanya.

3. **Indikator 5 Langkah Ringkas Muat 360px (`components/rph/rph-editor.tsx`):**
   * Ubah `<ol>` tab di `nav[aria-label="Tahapan pengisian RPH"]` dari `flex min-w-max` menjadi `grid grid-cols-5 gap-1 sm:flex sm:flex-wrap sm:gap-1.5`.
   * Di layar mobile (`< sm`), setiap tombol tahap hanya menampilkan nomor/centang bulat compact (mis. `1`, `2`, `✓`) sementara label teks lengkapnya tetap ada di DOM dalam `<span className="sr-only sm:not-sr-only">` — dengan nama tahap aktif tetap terlihat jelas di judul `<legend>` (`1. Identitas`, `2. Tujuan`, dst.). Seluruh 5 langkah muat 100% di lebar 360px tanpa scroll menyamping.

4. **Kepadatan Form & Sub-Tab Kegiatan Mobile (`components/rph/rph-editor.tsx`, `components/rph/rph-activity-rows.tsx`):**
   * **Step 1 (*Identitas*):** Field pendek disusun berpasangan `grid-cols-2` sejak mobile (`Tanggal` + `Sesi`, `Label dokumen` + `Durasi`), sedangkan `Template`, `Kelompok`, `Tema`, dan `Subtema` full width dengan `space-y-2.5`.
   * **Step 3 (*Kegiatan*):** Tambah bar sub-tab ringkas khusus mobile (`Pembuka`, `Inti`, `Penutup`, `Media`) dengan label `sm:hidden` (`activeActivityTab`, default `"main"` atau `"opening"` — pilih `"opening"` agar urutan alami, dengan badge jumlah kegiatan tiap sub-tab!). Pada layar `< sm`, hanya zona sub-tab aktif yang ditampilkan (`sm:block`, non-aktif `hidden sm:block`) sehingga tetap 1 layar HP dan tetap mempertahankan DOM desktop utuh.
   * **Bar Navigasi `Kembali` / `Lanjut` Sticky (`components/rph/rph-editor.tsx`):**
     * Bar `Kembali` & `Lanjut` dibuat `sticky bottom-[4.35rem] z-20 -mx-3 mt-4 border-t border-stone-200 bg-white/95 px-3 py-2.5 backdrop-blur-xs sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:backdrop-blur-none md:bottom-0`. (Jarak `bottom-[4.35rem]` tepat di atas navbar mobile `h-16` supaya selalu tampak di layar HP.)

### 5.2 Percepatan Login & Perpindahan Tab

1. **Optimasi Auth, Cost Hashing & Cookie Cache (`lib/core/auth.ts`, `lib/core/password-policy.ts`, `prisma/seed.ts`, `lib/core/auth-audit.ts`, `app/api/auth/[...all]/route.ts`, `components/auth/login-form.tsx`, `components/dashboard/dashboard-shell.tsx`):**
   * Aktifkan cache cookie sesi pada `betterAuth` di `lib/core/auth.ts`:
     ```ts
     session: {
       cookieCache: {
         enabled: true,
         maxAge: 60,
       },
     },
     ```
   * Agar `cookieCache` tetap aktif setelah 60 detik (karena RSC tidak bisa menulis `Set-Cookie`), `app/(protected)/layout.tsx` memeriksa keberadaan cookie `better-auth.session_data` dan meneruskan `hasSessionCache` ke `DashboardShell`. Bila `!hasSessionCache` saat mount atau setiap > 62 detik ketika tab aktif (`document.visibilityState === "visible"`), `DashboardShell` memicu `fetch("/api/auth/get-session")` non-blocking di latar belakang untuk memperbarui cookie `session_data`.
   * Turunkan cost hashing `bcryptjs` untuk sandi baru/reset dari `12` ke **`10`** di `lib/core/auth.ts` (`hash(password, 10)`), `lib/core/password-policy.ts` (`hash(passwordSchema.parse(password), 10)`), dan `prisma/seed.ts`.
   * Tambahkan **lazy rehash non-blocking saat login**: ketika `POST /api/auth/sign-in/email` berhasil (`response.ok`), bila hash lama di DB masih cost `> 10` (mis. `$2a$12$` / `$2b$12$` pada akun lama di VPS), perbarui `User.passwordHash` dan `Account.password` secara sinkron ke hash cost `10` di latar belakang tanpa mencabut sesi yang sedang aktif. Login kedua dan seterusnya untuk semua akun lama langsung 4× lebih cepat tanpa perlu reset sandi manual.
   * Di `lib/core/auth-audit.ts`, pada `withEmailSignInAudit`, panggil `audit(email, response.ok)` secara **non-blocking** (`void Promise.resolve(audit(email, response.ok)).catch(...)`) agar respons HTTP sign-in tidak menunggu 2 query database audit terlebih dahulu, namun fungsi `audit` tetap langsung dipanggil sinkron sebelum handler mengembalikan response (menjaga kompatibilitas unit test `auth-audit-handler.test.ts`).
   * Di `components/auth/login-form.tsx`, hapus `router.refresh()` ganda setelah `router.replace("/dashboard")` agar hanya memicu 1 kali render RSC pasca-login.

2. **Konsolidasi Query Konteks Request-Level (`lib/core/school-context.ts`, `lib/core/guards.ts`, `lib/core/dashboard.ts`):**
   * Tambahkan query terpadu berbasis `React.cache()` di `lib/core/school-context.ts` (mis. `getActiveUserContext(client)` / diperluas di `fetchActiveMembership`): dalam **1 query `db.user.findUnique`** mengambil `activeSchoolId` beserta `memberships` (`id`, `schoolId`, `role`, `permissions`, `school { name, logoFile { id, archivedAt } }`).
   * `requireActiveMembership()`, `getDashboardModel()`, dan `resolveModuleContext()` sama-sama memakai hasil cache query tunggal tersebut untuk cabang `client === db` (ketika `includeAssignedClasses: true` di `resolveModuleContext`, hanya menambah query `db.classTeacher.findMany` bila diperlukan).
   * Query DB per klik halaman dari lapisan otorisasi+shell turun dari 4–6 query serial menjadi **1 query**.

3. **Persistent Shell di `(protected)` Layout & Cache HTTP Logo (`app/(protected)/layout.tsx`, halaman anak, `components/dashboard/dashboard-shell.tsx`, `components/dashboard/school-dashboard.tsx`, `components/dashboard/superuser-dashboard.tsx`, `app/api/files/[id]/route.ts`, `app/(protected)/loading.tsx`):**
   * Pindahkan `SchoolPageShell` ke `app/(protected)/layout.tsx` (membungkus `{children}` setelah sesi & keanggotaan aktif terverifikasi; tetap redirect ke `/login` bila belum ada sesi).
   * Bila `MembershipRequiredError` terjadi di `app/(protected)/layout.tsx` / `SchoolPageShell` (pengguna sudah login namun tidak memiliki sekolah aktif atau keanggotaannya dicabut), tangkap error secara eksplisit dan tampilkan layar pemulihan khusus berpesan jelas dalam Bahasa Indonesia lengkap dengan `<LogoutButton />` (mencegah loop redirect `/` → `/dashboard` → `/login` maupun error sibling yang tidak tertangkap `app/(protected)/error.tsx`).
   * Hapus pembungkus `<SchoolPageShell>` duplikat dari seluruh halaman anak di `app/(protected)/**/page.tsx`.
   * Tambahkan prop `withShell?: boolean` (default `true`) pada `SchoolDashboard` dan `SuperuserDashboard`; `app/(protected)/dashboard/page.tsx` mengirim `withShell={false}` agar tidak merender shell ganda sambil menjaga `tests/unit/school-dashboard-ui.test.tsx` lulus tanpa perubahan destruktif.
   * Sesuaikan `app/(protected)/loading.tsx` agar hanya mengisi area konten di sebelah sidebar (`px-3.5 py-4 sm:px-5 lg:px-6`, tanpa `min-h-screen` menutupi seluruh layar).
   * Di `DashboardShell` (`components/dashboard/dashboard-shell.tsx`), tambahkan `prefetch={false}` pada `<Link>` navigasi sidebar & navigasi mobile agar pembukaan `/dashboard` tidak memicu 6 fetch RSC paralel sekaligus ke VPS.
   * Di `app/api/files/[id]/route.ts`, bedakan header `Cache-Control` berdasarkan `file.scope`:
     * Untuk `SCHOOL_LOGO`: kirim `Cache-Control: private, max-age=3600, stale-while-revalidate=86400` (aman karena setiap unggahan logo baru selalu membuat `FileAsset.id` baru).
     * Untuk scope sensitif/berubah (`RPH_ATTACHMENT`, `FINANCE_RECEIPT_PROOF`, `INVENTORY_PHOTO`): kirim `Cache-Control: private, no-store` agar bukti keuangan/lampiran yang dihapus atau dicabut aksesnya tidak tersisa di cache browser komputer bersama setelah logout.

### 5.3 Efisiensi Penyimpanan VPS & Ukuran Image Docker

1. **Trimming Standalone Non-PostgreSQL (`next.config.ts` & `Dockerfile`):**
   * Di `next.config.ts`, tambahkan `outputFileTracingExcludes` untuk `/*` mengecualikan artifact runtime/engine database yang tidak dipakai (`mysql`, `sqlite`, `sqlserver`, `cockroachdb`) serta file sementara Prisma Windows (`*.tmp*`).
   * Di `Dockerfile` stage `builder` setelah `pnpm build`, bersihkan file WASM/compiler non-PostgreSQL yang masih tersisa dalam `.next/standalone/node_modules` sebelum disalin ke `runner`.

2. **Image `runner` & `migrator` Super Ringkas (`Dockerfile`):**
   * Pisahkan `pnpm`/`corepack` agar hanya ada di stage `base-pnpm` (`deps`, `builder`), sementara **`runner`** memakai base `node:22-bookworm-slim` bersih (hanya `openssl` + `ca-certificates` + `.next/standalone` + `.next/static` + `public` + `docker-entrypoint.sh`) — bebas `corepack`, bebas cache `pnpm`.
   * Ubah stage **`migrator`** agar tidak `FROM deps` (yang menarik ratusan MB `playwright`, `vitest`, `typescript`, `eslint`, `tailwindcss`), melainkan stage ramping berbasis `node:22-bookworm-slim` (`openssl` + `ca-certificates`, install `prisma@6.19.0` saja di `/migrator` + salin `prisma/schema.prisma` & `prisma/migrations`).

3. **Panduan Pembersihan Aman di VPS (`docs/deploy-vps.md`):**
   * Tambahkan bagian singkat pembersihan berkala yang aman di VPS bersama aplikasi lain: `docker image prune -f` dan `docker builder prune -f` serta hapus `.tar` transfer setelah `docker load` (tanpa menyentuh volume atau container aplikasi lain).

---

## 6. Yang Diserahkan ke Implementer (What's Left to the Builder)

* Detail kelas CSS responsif sub-tab Step 3 (`Pembuka`, `Inti`, `Penutup`, `Media`) dan penyesuaian E2E di `tests/e2e/rph-workflow.spec.ts` (memastikan 360px mobile scrollWidth <= 360 dan `Lanjut` terlihat/terklik).
* Verifikasi ukuran aktual `.next/standalone` serta image Docker `runner` dan `migrator` (`docker build`) pada Docker Desktop lokal untuk memastikan `/api/health` dan `migrator` berfungsi normal setelah pemangkasan.
* Penambahan/pembaruan unit & integration test untuk cache konteks terpadu, `cookieCache`/cost hash `10`, non-blocking sign-in audit, cache header `GET /api/files/[id]`, dan UI mode mobile `RphPlanWorkspace` + `RphEditor`.
