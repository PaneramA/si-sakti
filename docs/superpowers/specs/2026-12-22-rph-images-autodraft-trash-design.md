1# Desain Gambar Kegiatan Inti (WebP), Auto-Draft Tahan Offline, & Tempat Sampah RPH 30 Hari

**Tanggal:** 2026-12-22  
**Status:** Sudah ditinjau Builder Check — menunggu persetujuan pengguna  
**Konteks:** Pengembangan lanjutan pasca `fix/mobile-rph-perf-footprint` berdasarkan uji lapangan guru (foto langkah kegiatan inti, proteksi kehilangan ketikan, serta penghapusan RPH bersih dengan jaring pengaman 30 hari).

---

## 1. Tujuan & Latar Belakang (Intent & Why)

1. **Gambar per Baris di `Kegiatan inti` (otomatis `.webp` ringan):**
   * Saat menyusun RPH di Step 3 (`3. Kegiatan`), guru perlu melampirkan foto ilustrasi/alat peraga tepat pada masing-masing baris **Kegiatan inti** agar guru lain dan kepala sekolah melihat visual langkah belajar langsung di editor maupun pratinjau/cetak A4 RPH.
   * Saat ini unggah foto hanya ada di panel terpisah **Lampiran & foto RPH** di bagian bawah `/rph/[id]` (tidak muncul pada baris kegiatan maupun cetak A4), dan [lib/core/image-optimize.ts](file:///c:/coding/aplikasi-sekolah/lib/core/image-optimize.ts) hanya menghasilkan `.jpg`/`.png`, belum mengonversi ke **`.webp`**.
2. **Auto-Draft Otomatis Saat `Back`, Putus Internet, atau Aplikasi Tertutup:**
   * Saat ini `/rph/new` hanya menyimpan ke database ketika guru menekan tombol `Simpan draf` di Step 5. Jika guru menekan tombol kembali (`Back`), sinyal internet terputus, atau aplikasi/tab browser tertutup mendadak, seluruh ketikan hilang.
3. **Menghapus Status `Arsip` yang Membingungkan → `Tempat Sampah` 30 Hari:**
   * Di screenshot halaman `/rph`, menekan `Hapus` hanya mengubah status menjadi `Arsip` (`ARCHIVED`) yang masih tampil di daftar RPH aktif dan masih menyimpan file lampiran secara fisik di disk VPS (`archivedAt`).
   * Pengguna menginginkan RPH terhapus **langsung hilang dari daftar aktif**, namun tetap memiliki halaman **Tempat Sampah** sementara selama 30 hari (dapat dipulihkan jika salah klik) dan **dihapus permanen** dari database beserta file fisiknya setelah 1 bulan.

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
* Tombol unggah foto yang ringkas pada setiap baris **`Kegiatan inti`** (1 foto WebP per baris), otomatis mengubah gambar JPG/PNG/WebP di browser ke `.webp` beresolusi hemat (`maks 1280px`, kualitas `0.76`), ikut tampil rapi pada pratinjau & cetak A4 [RphDetail](file:///c:/coding/aplikasi-sekolah/components/rph/rph-detail.tsx), dan ikut terbawa saat `Duplikat`.
* Menyimpan draf RPH secara otomatis dalam 2 lapis: **`localStorage`** seketika per perubahan (tahan putus internet total / crash) + **auto-save `Draf` ke PostgreSQL** (ketika online dan identitas minimum sudah valid, memutakhirkan URL `/rph/new` → `/rph/<id>` via `history.replaceState` tanpa reload).
* Memindahkan RPH terhapus dari daftar aktif (`trashedAt != null`), menyediakan halaman khusus **`/rph/trash` (Tempat Sampah RPH)** lengkap dengan **Pulihkan**, **Hapus permanen**, hitung mundur 30 hari, serta penghapusan otomatis >30 hari termasuk pembersihan file fisik `.webp`/lampiran yang tidak dirujuk lagi di `storage/uploads`.

### Non-Goals
* Tidak memasang native C++ binary `sharp` di server/Docker (seluruh konversi `.webp` berjalan di browser Canvas agar image Docker VPS tetap ringan dan RAM 1.9 GiB tidak terbebani).
* Tidak mengubah panel **Lampiran & foto RPH** untuk berkas pelengkap non-baris seperti PDF/DOC/DOCX (tetap tersedia).
* Tidak menerapkan `Tempat Sampah` untuk modul Keuangan/Inventaris atau mengubah aturan retensi audit bukti pembayaran (`FINANCE_RECEIPT_PROOF` tetap tidak dihapus fisik).

### Anti-Goals
* Menciptakan puluhan baris `Draf` kosong di PostgreSQL hanya karena guru sekadar membuka `/rph/new` lalu langsung menekan Back tanpa mengetik apa pun.
* Membocorkan draf `localStorage` milik satu guru ke guru lain yang memakai browser yang sama (kunci wajib memuat `schoolId` dan `actorMembershipId`).
* Menghapus file fisik `storage/uploads` yang masih dipakai oleh salinan RPH lain hasil `Duplikat`.
* Memutus kompatibilitas cetak A4 (`@media print`) atau menyebabkan horizontal overflow di viewport mobile `360px`.

---

## 3. Batasan & Risiko Teknis (Constraints)

* **Konversi WebP di browser:** Modern Chromium/Edge/Safari/Firefox mendukung `HTMLCanvasElement.toBlob("image/webp", 0.76)`. Jika sebuah browser lama gagal mengekspor `image/webp` (`blob === null` atau `blob.type !== "image/webp"`), helper melakukan fallback aman ke berkas hasil kompresi/asli tanpa memblokir unggahan.
* **Sinkronisasi Auto-Draft & Foto pada RPH `READY` / `DONE`:**
  * Auto-save server hanya berjalan otomatis ketika `status === "DRAFT"` dan pengguna sudah mulai mengedit (`isDirty`) dengan identitas valid (`learningGroupId`, `date`, `session`, `durationMinutes >= 1`).
  * Untuk RPH `READY` atau `DONE`, perubahan teks maupun perubahan/penghapusan foto `Kegiatan inti` dijaga oleh snapshot `localStorage` **tanpa** menimpa atau menghapus foto lama di server sampai guru menekan `Simpan perubahan` / `Tandai selesai` secara eksplisit (sehingga jika guru menekan Back/batal, dokumen aktif berikut foto lamanya di server tetap utuh 100%).
  * Server action & upload foto harus memastikan tidak terjadi balapan duplikat `create` saat guru menekan `+ Foto` di `/rph/new` bersamaan dengan timer debounce auto-save (gunakan mutex/promise lock tunggal `ensureSavedDraftId()`).
* **Otorisasi Hapus & Tempat Sampah per Peran:**
  * Menghapus RPH aktif ke Tempat Sampah (`trashRphPlan`) hanya boleh dilakukan oleh **pembuatnya** (`canManagePlan && creatorMembershipId === actor.membershipId`), menjaga batasan saat ini bahwa Kepala Sekolah tidak mengedit/menghapus RPH aktif guru.
  * Di `/rph/trash` (dan badge jumlahnya di `/rph`): guru (`RPH: MANAGE`) hanya melihat, memulihkan, atau menghapus permanen **sampah miliknya sendiri**; Kepala Sekolah (`canManageSettings`) melihat seluruh RPH di Tempat Sampah sekolah dan dapat memulihkan atau menghapus permanen bila diperlukan (guru `VIEW`/`NONE` tidak memiliki akses).
* **Migrasi Status `ARCHIVED` ke `trashedAt`:**
  * RPH lama berstatus `ARCHIVED` di DB VPS dimigrasikan pada skrip migrasi menjadi `trashedAt = COALESCE("updatedAt", NOW()), previousStatus = 'READY', status = 'READY'` sehingga data lama otomatis pindah dari tabel aktif ke `/rph/trash`.
  * Enum `RphPlanStatus.ARCHIVED` di `schema.prisma` boleh tetap dipertahankan atau dijaga untuk mencegah `DROP TYPE` yang kompleks di PostgreSQL; seluruh query aktif (`listRphPlans`, `listRphGroupsWithStats`, `getSchoolDashboardStats`) wajib memfilter `trashedAt: null` dan `status: { not: "ARCHIVED" }`.
* **Isolasi & Keamanan:** Semua operasi `trash`, `restore`, `permanentlyDelete`, `purgeExpired`, dan `DELETE /api/files/[id]` tetap tunduk pada `schoolId`, otorisasi `creatorMembershipId` atau Kepala Sekolah (`canManageSettings`), serta kuota penyimpanan sekolah.

---

## 4. Pendekatan yang Dipertimbangkan

### Pendekatan 1 *(Dipilih)* — Foto WebP per Baris `Kegiatan inti` + Auto-Draft 2 Lapis (`localStorage` + DB) + `/rph/trash` 30 Hari
* Memperluas `RphActivityItem` dengan `imageFileId?: string`, mengekspor gambar ke `image/webp` di browser, menggabungkan penyimpanan lokal instan + auto-save draf DB, dan mengganti alur arsip menjadi `trashedAt` + `/rph/trash` dengan auto-purge 30 hari beserta cleanup file fisik berbasis reference-count.

### Pendekatan 2 *(Ditolak)* — Galeri Umum + Auto-Save Server Saja + Hapus Permanen Langsung
* Tanpa penempatan gambar per baris, tanpa `localStorage` offline fallback, dan tanpa Tempat Sampah 30 hari.
* **Alasan ditolak:** Tidak memenuhi kebutuhan visual gambar per baris kegiatan, gagal melindungi ketikan saat koneksi terputus total sebelum request server pertama berhasil, dan berisiko kehilangan data permanen tanpa opsi pemulihan 30 hari yang dipilih pengguna.

---

## 5. Spesifikasi Rinci

### 5.1 Gambar per Baris `Kegiatan inti` & Konversi Otomatis WebP

1. **Konversi Otomatis WebP Ringan (`lib/core/image-optimize.ts` & `lib/core/storage.ts`):**
   * Perbarui `optimizeImageFileIfNeeded(file, maxDimension = 1280, quality = 0.76)`:
     * Menerima raster image (`image/jpeg`, `image/png`, `image/webp`), melakukan scale down proporsional bila sisi terpanjang > `1280px`.
     * Mengekspor via `canvas.toBlob(..., "image/webp", quality)`.
     * Jika `blob` valid dengan `blob.type === "image/webp"`: untuk input `JPEG`/`PNG` selalu gunakan hasil `.webp` agar format konsisten ringan (atau tetap pakai file asli jika asli sudah `image/webp` dan hasilnya lebih besar), dengan nama file berakhiran `.webp`.
     * `DEFAULT_MAX_UPLOAD_BYTES` & `image/webp` di `ALLOWED_MIME_BY_SCOPE.RPH_ATTACHMENT` tetap kompatibel penuh.

2. **Model Data Baris & Duplikasi (`lib/rph/activities.ts`, `app/(protected)/rph/plan-actions.ts`):**
   * Perluas `RphActivityItem`:
     ```ts
     export type RphActivityItem = {
       time: string;
       activity: string;
       imageFileId?: string;
     };
     ```
   * Perbarui `activityItemSchema` untuk menerima `imageFileId: z.string().trim().min(1).max(128).optional()`, dan mengizinkan baris di draf yang berisi gambar saja (`time !== "" || activity !== "" || Boolean(imageFileId)` — bila baris hanya punya `time` tanpa `activity` maupun `imageFileId`, minta isi uraian atau foto). Sedangkan untuk menandai `READY` atau `DONE` (`assertCompletePlan` & `hasMainActivities` di editor), tetap wajib ada minimal 1 baris `Kegiatan inti` dengan uraian teks (`activity.trim().length > 0`) agar naskah RPH cetak selalu memiliki instruksi teks yang jelas.
   * `formatActivityItemsToText()` tetap hanya memformat `[jam — ] uraian` agar representasi teks biasa tidak tercemar ID teknis.
   * Tambahkan kolom `inlineActivity Boolean @default(false)` pada model `RphAttachment` (untuk membedakan foto baris Kegiatan inti dari lampiran manual bawah).
   * Di `saveRphPlan`: validasi keamanan bahwa seluruh `imageFileId` pada aktivitas benar-benar terdaftar sebagai `FileAsset` aktif (`archivedAt: null`, `schoolId`, **dan wajib `scope: "RPH_ATTACHMENT"`** sehingga file dari modul Keuangan/Logo tidak dapat disuntikkan), serta tautkan ke `RphAttachment` (`inlineActivity: true`). Saat `saveRphPlan` sukses, bersihkan `RphAttachment` (`inlineActivity: true`) milik plan tersebut yang `fileId`-nya tidak lagi tercantum di aktivitas terbaru lalu hapus file yatim via `deleteUnreferencedStorageFiles`.
   * Di `duplicateRphPlan`: ikut menyalin `RphAttachment` (`inlineActivity: true`) untuk berkas aktif ber-`scope: "RPH_ATTACHMENT"` yang dirujuk di `mainActivityItems` (dan membersihkan `imageFileId` yang sudah terhapus/tidak ditemukan pada duplikat) agar gambar baris inti tampil di RPH hasil duplikat dan otorisasi `GET /api/files/[id]` tetap berlaku.

3. **UI Unggah Baris & Pembersihan Lampiran (`components/rph/rph-activity-rows.tsx`, `components/rph/rph-editor.tsx`, `components/rph/rph-detail.tsx`, `app/api/files/[id]/route.ts`):**
   * Tambahkan prop opsional pada `RphActivityRows`:
     * `allowRowImages?: boolean` (diaktifkan khusus pada zone **`Kegiatan inti`** di `RphEditor`).
     * `onUploadRowImage?: (rowIndex: number, file: File) => Promise<{ fileId: string }>`
     * `onRemoveRowImage?: (rowIndex: number, fileId: string) => Promise<void>`
   * Di setiap baris **`Kegiatan inti`**:
     * Di sebelah kiri tombol `Hapus` baris (atau di baris kontrol gambar ringkas yang responsif di `360px`), tampilkan tombol manis berikon kamera/foto (`Foto` bila kosong).
     * Ketika baris memiliki `imageFileId`, tampilkan preview thumbnail compact (`/api/files/${imageFileId}`, `size-14 sm:size-16 rounded-xl object-cover border`) beserta aksi ringkas **`Ganti`** dan **`Hapus foto`** (dan klik thumbnail dapat membuka gambar di tab baru).
     * Jika guru menghapus satu baris `Kegiatan inti` yang memiliki `imageFileId`, panggil callback pembersihan lampiran agar `FileAsset` yatim ikut terhapus.
   * Di `RphEditor`:
     * `handleUploadRowImage`: memanggil `ensureSavedDraftId()` (jika `/rph/new` belum memiliki `savedId`, langsung buat `DRAFT` di DB dulu), mengoptimalkan gambar via `optimizeImageFileIfNeeded`, mengunggah ke `POST /api/files` (`scope="RPH_ATTACHMENT"`, `planId`, `inlineActivity="1"`), memperbarui `mainActivityItems[rowIndex].imageFileId`. Jika `status === "DRAFT"`, langsung memicu simpan DB (`savePlan`); jika `status === "READY" | "DONE"`, tahan di state/snapshot lokal hingga guru klik tombol simpan (`handleResetLocalDraft` akan menghapus file baru yang batal disimpan).
     * `handleRemoveRowImage` / hapus baris berfoto: cukup hapus `imageFileId` dari state editor (`savePlan` yang akan melepaskan `RphAttachment` dan membersihkan file yatim secara atomik saat disimpan, sehingga `READY`/`DONE` tidak pernah meninggalkan tautan foto rusak bila pengeditan dibatalkan).
   * Di `GET /api/files/[id]` dan `DELETE /api/files/[id]`: perbaiki query `rphAttachments` agar tidak memakai `take: 1` buta; filter `GET` pada `rphAttachments: { some: { plan: { trashedAt: null } } }` (atau `planId` query param bila ada) sehingga foto tetap dapat dibaca selama masih dipakai oleh minimal satu RPH aktif maupun duplikatnya. Pada `DELETE /api/files/[id]`, terima `?planId=<id>` (dikirim oleh `RphAttachmentsPanel`), verifikasi pemilik plan aktif (`trashedAt: null`, `status !== "ARCHIVED"`), hapus hanya `RphAttachment` pada `planId` tersebut, lalu bila `FileAsset` bertipe `RPH_ATTACHMENT` sudah **tidak punya referensi lagi** di `rphAttachments` (maupun tabel lain), hapus permanen baris `FileAsset` dan `unlink` file fisik di disk.
   * Di `RphDetail` (`ActivityDetailSection`): setiap baris `Kegiatan inti` yang memiliki `imageFileId` menampilkan gambar WebP-nya secara rapi di bawah teks uraian (`max-h-44 rounded-xl border border-stone-200 object-contain`, `break-inside-avoid` agar rapi saat cetak A4 / Simpan PDF).
   * Catatan `RphAttachmentsPanel`: gambar yang sudah disematkan ke baris `Kegiatan inti` tetap boleh tersimpan di `RphAttachment` untuk otorisasi & kuota, atau ditandai ringan *"Dipakai di Kegiatan inti"* agar guru tidak bingung jika melihatnya di panel lampiran.

### 5.2 Auto-Draft Otomatis 2 Lapis (`localStorage` + Server Sync)

1. **Kunci & Struktur Snapshot Lokal (`lib/rph/local-draft.ts`):**
   * Format kunci: `rph:draft:v1:${schoolId}:${actorMembershipId}:${savedId ?? "new"}`.
   * Payload: `{ values: SaveRphPlanInput; currentStage: number; savedId?: string; baseServerUpdatedAt?: string; updatedAtMs: number; dirty: boolean }`.
   * Sertakan `schoolId`, `actorMembershipId`, dan `updatedAt: plan.updatedAt.toISOString()` sebagai prop `RphEditor` dari `NewRphPage` (`app/(protected)/rph/new/page.tsx`) dan `RphPlanPage` (`app/(protected)/rph/[id]/page.tsx`).

2. **Siklus Pemulihan & Penyimpanan (`components/rph/rph-editor.tsx` & `components/rph/rph-list.tsx`):**
   * **Saat mengetik / pindah tab / ubah checkbox / tambah baris:** `RphEditor` langsung menandai `dirty = true` dan menulis snapshot ke `localStorage` (throttle ringan ~250ms).
   * **Saat membuka `/rph/new`:** Jika ditemukan snapshot lokal `"new"` yang belum usang (`< 7 hari`), otomatis pulihkan `values` & `currentStage`, tampilkan badge *"Draf lokal dipulihkan"* dan tombol **`Mulai ulang draf`** (menghapus kunci lokal dan mengembalikan nilai default kosong).
   * **Saat membuka `/rph/[id]`:** Jika terdapat snapshot lokal untuk `plan.id` yang `dirty === true` dan `updatedAtMs > new Date(serverUpdatedAt).getTime()`, pulihkan ketikan lokal tersebut dan segera sinkronkan ke DB bila online (jika `status === "DRAFT"`).
   * **Banner di `/rph` (`RphList`):** Komponen klien kecil di header/atas `RphList` memeriksa apakah ada snapshot lokal `"new"` untuk `${schoolId}:${actorMembershipId}` dan menampilkan tautan cepat **`Lanjutkan draf lokal terakhir →`** ke `/rph/new` jika koneksi sebelumnya putus sebelum draf sempat masuk server.
   * **Auto-Save Server (`DRAFT`):**
     * Mutex tunggal `ensureSavedDraftId()` mencegah balapan saat debounce auto-save, `pagehide`, atau unggah gambar row berjalan berdekatan.
     * Debounce `1800ms` berjalan otomatis ketika `status === "DRAFT"`, `dirty === true`, dan field minimal identitas valid (`learningGroupId`, `date`, `session`, `durationMinutes >= 1`).
     * Listener `visibilitychange` (saat `hidden`), `pagehide`, `window.addEventListener("online", ...)`, serta `router.replace`/back internal berusaha menyimpan sebelum meninggalkan halaman (`localStorage` menjadi jaring pengaman instan jika `fetch`/action tidak selesai saat tab dimatikan paksa atau offline).
     * Ketika `/rph/new` pertama kali sukses auto-save menjadi `id`: migrasi kunci `localStorage` dari `...:new` ke `...:${id}`, perbarui `savedId`, dan panggil `window.history.replaceState(null, "", `/rph/${encodeURIComponent(id)}`)` tanpa refresh/mengganggu fokus kursor.
     * Indikator status halus di header `RphEditor`: `Menyimpan draf…` | `Tersimpan otomatis` | `Offline — tersimpan di perangkat`.
     * Simpan manual (`Simpan draf`, `Tandai siap digunakan`, `Simpan perubahan`, `Tandai selesai`) membersihkan snapshot `dirty` lokal setelah sukses.

### 5.3 Tempat Sampah RPH (`/rph/trash`), Hapus Permanen, & Auto-Purge 30 Hari

1. **Schema Prisma & Migrasi (`prisma/schema.prisma`, `prisma/migrations/...`):**
   * Tambahkan pada `RphPlan`:
     ```prisma
     trashedAt      DateTime?
     previousStatus RphPlanStatus?
     ```
     dan indeks `@@index([schoolId, trashedAt])`.
   * Migrasi SQL memindahkan semua RPH berstatus `ARCHIVED` lama ke Tempat Sampah:
     ```sql
     UPDATE "RphPlan"
     SET "trashedAt" = COALESCE("updatedAt", NOW()),
         "previousStatus" = 'READY',
         "status" = 'READY'
     WHERE "status" = 'ARCHIVED';
     ```

2. **Query Aktif & Pembersihan Otomatis 30 Hari (`lib/rph/rph.ts`, `lib/core/dashboard.ts`, `lib/core/storage.ts`):**
   * Tambah konstanta `RPH_TRASH_RETENTION_DAYS = 30`.
   * Tambah helper `deleteUnreferencedStorageFiles(tx, schoolId, fileIds)` di `lib/core/storage.ts`: menghapus baris `FileAsset` (`scope: "RPH_ATTACHMENT"`) yang sudah tidak memiliki baris pada `RphAttachment`, `CashTransaction`, `InventoryItem`, maupun `School.logoFileId`, serta memanggil `unlink` pada file fisiknya di `storage/uploads` (dibungkus try/catch aman agar `ENOENT` tidak membatalkan transaksi DB).
   * Tambah `purgeExpiredTrashedRphPlans(schoolId)`: menghapus permanen seluruh `RphPlan` dengan `trashedAt <= now - 30 hari` (mengumpulkan `fileId` lampirannya lebih dulu lalu membersihkan `FileAsset` yatim + file fisiknya). Dipanggil otomatis saat memuat `listRphPlans`, `listRphGroupsWithStats`, `listTrashedRphPlans`.
   * Semua query daftar & ringkasan aktif (`listRphPlans`, `listRphGroupsWithStats`, `getSchoolDashboardStats`, `getRphEditorData`, `saveRphPlan`, `duplicateRphPlan`, `reassignRphLearningGroup`, `POST /api/files`, `GET/DELETE /api/files/[id]`) menolak/mengabaikan RPH dengan `trashedAt !== null` (khusus `RphRecordNotFoundError` / `RphPlanTrashedError` di action terkait).

3. **Server Actions & Halaman `/rph/trash` (`app/(protected)/rph/plan-actions.ts`, `app/(protected)/rph/workflow-actions.ts`, `app/(protected)/rph/trash/page.tsx`, `components/rph/rph-trash-list.tsx`, `components/rph/rph-list.tsx`, `components/rph/rph-row-actions.tsx`, `components/rph/rph-editor.tsx`):**
   * **Aksi Hapus → Masuk Tempat Sampah (`trashRphPlan`):**
     * Hanya pembuat RPH (`canManagePlan && creatorMembershipId === actor.membershipId`) yang dapat memindahkan RPH aktif ke Tempat Sampah (Kepala Sekolah tidak menghapus RPH aktif milik guru).
     * Mengisi `trashedAt = new Date()` dan `previousStatus = plan.status === "ARCHIVED" ? "READY" : plan.status`, audit `RPH_PLAN_TRASHED`, dan memanggil `refreshRph(plan.id)` (`/rph`, `/rph/trash`, `/dashboard`).
     * Tombol `Hapus` di `RphRowActions` memanggil `trashPlan` + `router.refresh()` sehingga baris langsung hilang dari tabel; tombol `Hapus RPH` di `RphEditor` memanggil `trashPlan`, menghapus snapshot lokal, lalu `router.replace("/rph")`.
     * Untuk menjaga kompatibilitas test/pemanggil lama bila masih mengimpor `archivePlan`/`archiveRphPlan`, sesuaikan `archiveRphPlan` atau ubah perilaku/test secara jelas di rencana implementasi.
   * **Aksi Pulihkan (`restoreTrashedRphPlan` / `restorePlan`):**
     * Memverifikasi `trashedAt !== null` dan otorisasi (pemilik atau kepala sekolah `canManageSettings`).
     * Mengembalikan `status = plan.previousStatus ?? "DRAFT"`, mengosongkan `trashedAt = null` & `previousStatus = null`, mencatat audit `RPH_PLAN_RESTORED`, dan `refreshRph(plan.id)`.
   * **Aksi Hapus Permanen (`permanentlyDeleteTrashedRphPlan` / `deletePlanPermanently`):**
     * Memverifikasi `trashedAt !== null` dan otorisasi (pemilik atau kepala sekolah).
     * Mengumpulkan seluruh `fileId` lampiran RPH tersebut, menghapus `RphPlan` (`onDelete: Cascade` membersihkan `RphPlanObjective` & `RphAttachment`), menghapus `FileAsset` yatim + `unlink` file fisik `.webp`/PDF di disk, mencatat audit `RPH_PLAN_PERMANENTLY_DELETED`, dan merevalidasi `/rph` + `/rph/trash` + `/dashboard`.
   * **UI `/rph` & `/rph/trash`:**
     * Di `RphList`: ringkasan status hanya 3 kartu aktif (`Draf`, `Siap digunakan`, `Selesai`) dalam `sm:grid-cols-3`, ditambah tautan tombol **`Tempat Sampah`** (`/rph/trash`, menampilkan jumlah item di sampah jika `> 0`) untuk pengguna dengan izin kelola RPH / Kepala Sekolah.
     * Di `/rph/trash`: daftar kartu/tabel RPH terhapus menampilkan judul tema, kelompok, pembuat, status sebelumnya, sisa hari sebelum terhapus otomatis (`Sisa X hari`), tombol **`Pulihkan`**, dan tombol **`Hapus permanen`** (dengan konfirmasi inline aman).

---

## 6. Yang Diserahkan ke Implementer (What's Left to the Builder)

* Detail komponen visual thumbnail foto per baris di `RphActivityRows`, banner recovery `localStorage` di `RphList`, dan layout responsif `360px` pada `/rph/trash`.
* Penyelarasan unit/integration/E2E test (`tests/integration/rph-actions.test.ts`, `tests/unit/rph-list.test.tsx`, `tests/unit/rph-row-actions.test.tsx`, `tests/unit/rph-detail-page.test.tsx`) dari semantik `ARCHIVED` di daftar aktif ke `Tempat Sampah` (`/rph/trash`), plus test baru untuk:
  1. Konversi WebP (`optimizeImageFileIfNeeded` mock Canvas) + unggah foto per baris `Kegiatan inti` + render A4 preview + duplikasi menyalin lampiran foto tanpa menghapus fisik milik duplikat.
  2. Pemulihan draf `localStorage` saat offline/Back/reload + auto-save server dengan mutex + tidak membuat draf kosong saat membuka `/rph/new` tanpa mengetik.
  3. Masuk Tempat Sampah langsung hilang dari `/rph` & dashboard, `Pulihkan`, `Hapus permanen`, dan `purgeExpiredTrashedRphPlans` (>30 hari) menghapus DB + `unlink` file fisik di disk.
