# Desain Perbaikan RPH: Kelompok Belajar, Kolaborasi Guru, Duplikat Cepat, dan Assign Kelompok

**Tanggal:** 2026-12-21  
**Status:** Siap ditinjau & disetujui pengguna  
**Konteks:** 6 temuan langsung dari uji coba lapangan bersama guru-guru TK di VPS.

---

## 1. Tujuan & Latar Belakang (Intent & Why)

Pada uji coba langsung bersama guru-guru TK, muncul 6 hambatan nyata pada modul RPH:
1. **Bentrok tanggal antar guru:** Saat satu guru membuat RPH di suatu tanggal & kelompok (sesi default `Pagi`), guru lain ditolak sistem karena aturan unik database `(schoolId, learningGroupId, date, session)`.
2. **Kelompok belajar baru tidak muncul di RPH:** Kepala sekolah membuat kelas baru (`Inklusi`, `Kelompok A`) di **Data murid → Tahun ajaran dan kelas** (`/students/classes`), tetapi dropdown *Buat RPH* hanya membaca tabel `LearningGroup` dari **Pengaturan RPH** (`/rph/settings`) sehingga hanya `Kelompok B` yang tampil. Selain itu `refreshRph()` belum ikut me-revalidate `/rph/new`.
3. **Navigasi RPH Kepala Sekolah terlalu datar:** Kepala sekolah ingin melihat **kartu Kelompok Belajar** dulu di halaman awal `/rph`, baru masuk ke daftar RPH di dalam kelompok tersebut.
4. **Pembuat RPH tidak tampak dari luar & guru belum bisa melihat RPH rekan:** Pengguna ingin **Kepala Sekolah dan Guru** sama-sama bisa melihat RPH satu sekolah, dengan **nama pembuat RPH (sesuai tanda tangan guru kelas)** tampil langsung di tabel daftar RPH.
5. **Kepala Sekolah belum bisa assign/memindahkan RPH ke kelompok lain:** RPH yang sudah terlanjur dibuat di kelompok yang salah (misalnya semua masuk `Kelompok B` saat uji coba) perlu bisa dipindahkan oleh Kepala Sekolah ke kelompok belajar yang tepat.
6. **Duplikat RPH sulit ditemukan & terbatas milik sendiri:** Fitur duplikat saat ini tersembunyi di lipatan *Opsi lanjutan* di bagian bawah editor dan hanya bisa menduplikat RPH milik sendiri. Guru butuh tombol **Duplikat** yang langsung terlihat agar bisa menyalin RPH sendiri maupun rekan lalu mengoreksi bagian yang berubah.

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
* Menghapus batasan bentrok tanggal/sesi/kelompok/tema saat menyimpan, menduplikat, atau memindahkan RPH.
* Menyingkronkan otomatis pembuatan/perubahan kelas di `/students/classes` ke `LearningGroup`, serta melakukan *backfill* migrasi aman untuk kelas existing di VPS (`Inklusi`, `Kelompok A`) agar langsung muncul di RPH tanpa input ulang.
* Menyediakan tampilan awal `/rph` berbasis **kartu Kelompok Belajar** terlebih dahulu (dengan pintasan *Semua RPH* dan *RPH Saya*), lalu masuk ke daftar RPH kelompok tersebut.
* Menampilkan kolom **Pembuat (Guru)** di tabel dan kartu mobile daftar RPH, sesuai nama guru pada tanda tangan dokumen RPH.
* Menerapkan model kolaborasi satu sekolah (**Opsi A**): guru dengan akses RPH (`VIEW`/`MANAGE`) dapat melihat & mencetak semua RPH di sekolah aktifnya; guru `MANAGE` dapat menduplikat RPH mana pun di sekolah aktifnya (hasil duplikat menjadi draf atas nama guru yang menduplikat); **Edit, Ubah Status, Lampiran, dan Hapus/Arsip** tetap eksklusif milik pembuat asli RPH.
* Menambahkan aksi **Pindah kelompok** khusus Kepala Sekolah pada daftar RPH dan halaman detail RPH, tercatat di `AuditLog`.

### Non-Goals
* Tidak mengubah isolasi antar-sekolah (`schoolId` tenant isolation tetap ketat di seluruh query, action, dan file API).
* Tidak mengizinkan Kepala Sekolah mengedit isi RPH, mengubah status, atau membuat RPH baru.
* Tidak mengizinkan guru mengedit, mengarsipkan, atau mengunggah/menghapus lampiran pada RPH milik guru lain.
* Tidak menyalin lampiran file (`RphAttachment`) saat menduplikat RPH (lampiran foto/dokumen spesifik pada pelaksanaan RPH asal).
* Tidak menghapus tabel `LearningGroup` atau memaksa RPH bergantung pada `AcademicYear`.

### Anti-Goals
* Migrasi destruktif yang berisiko menghapus atau merusak data `RphPlan` / `SchoolClass` yang sudah berjalan di VPS.
* Memaksa Kepala Sekolah menginput nama kelompok yang sama dua kali di menu Kelas dan Pengaturan RPH.
* Merusak tata letak cetak A4 / PDF pada `RphDetail`.

---

## 3. Batasan & Risiko Teknis (Constraints)

* **Keamanan migrasi VPS live:** Database VPS saat ini menjalankan PostgreSQL 16 via Docker (`docker-compose.prod.yml` dengan service `migrate`). Semua perubahan schema & backfill harus dijalankan melalui Prisma migration SQL yang idempoten dan non-destruktif.
* **Isolasi multi-sekolah:** Semua query RPH, duplikasi, pindah kelompok, sinkronisasi kelas, dan pembacaan lampiran file wajib memverifikasi `schoolId` milik sesi aktif.
* **Hak akses lampiran file:** `app/api/files/[id]/route.ts` saat ini membatasi `mode === "read"` pada `RPH_ATTACHMENT` hanya untuk `PRINCIPAL` atau pembuat RPH. Karena guru sekarang boleh melihat & mencetak RPH rekan satu sekolah, izin baca (`read`) lampiran RPH harus diselaraskan ke seluruh anggota sekolah aktif yang memiliki akses modul RPH (`VIEW`/`MANAGE`), sementara `delete` dan `POST` unggah tetap khusus pembuat RPH (`MANAGE`).
* **Timezone default tanggal duplikat:** Container Docker VPS berjalan dalam UTC; tanggal default duplikat harus memakai zona waktu `Asia/Jakarta` agar tidak mundur 1 hari setelah pukul 17.00 WIB.
* **Pengujian existing:** Beberapa test lama secara eksplisit menguji bentrok unik `P2002` dan penolakan guru melihat/menduplikat RPH guru lain (`tests/unit/rph-domain.test.ts`, `tests/integration/rph-isolation.test.ts`, `tests/integration/rph-actions.test.ts`, `tests/e2e/rph-workflow.spec.ts`). Test tersebut harus diperbarui agar mencerminkan aturan kolaborasi baru sambil tetap menguji isolasi antar-sekolah dan batas kepemilikan edit/hapus.

---

## 4. Pendekatan yang Dipertimbangkan (Approaches)

### Pendekatan 1 *(Dipilih)* — Sinkron Otomatis `SchoolClass ↔ LearningGroup` + Hub Kartu Kelompok di `/rph`
* Mempertahankan tabel `LearningGroup` sambil menyinkronkan otomatis dari `saveSchoolClass` dan melakukan backfill SQL untuk kelas existing tanpa `learningGroupId`.
* Menjadikan `/rph` 2-tahap (kartu kelompok → daftar RPH kelompok), mengangkat tombol **Duplikat** & **Pindah kelompok** langsung ke daftar dan detail RPH, serta membuka visibilitas baca/duplikat satu sekolah bagi guru.
* **Trade-off:** Ada logika sinkronisasi ringan antara `SchoolClass` dan `LearningGroup`, namun migrasi 100% aman untuk DB VPS existing, tetap mendukung arsip RPH lintas tahun ajaran, dan tidak butuh input ganda.

### Pendekatan 2 *(Ditolak)* — Hapus `LearningGroup`, RPH langsung merujuk ke `SchoolClass`
* Menghilangkan `LearningGroup` dan memigrasikan `RphPlan.learningGroupId` menjadi `classId`.
* **Alasan ditolak:** `SchoolClass` wajib terikat `AcademicYear`; berisiko tinggi saat migrasi data VPS yang sudah ada, memaksa pembuatan Tahun Ajaran sebelum bisa memakai RPH, dan menyulitkan penelusuran arsip RPH lintas tahun.

### Pendekatan 3 *(Ditolak)* — Pertahankan pemisahan manual, hanya tambah petunjuk UI
* Hanya menambah teks panduan agar Kepala Sekolah membuat kelompok ulang di Pengaturan RPH.
* **Alasan ditolak:** Tidak menyelesaikan akar kebingungan UX yang terjadi di lapangan.

---

## 5. Spesifikasi Rinci

### 5.1 Menghapus Bentrok Tanggal, Sesi, Kelompok, dan Judul RPH
* **Schema (`prisma/schema.prisma`):**
  * Hapus `@@unique([schoolId, learningGroupId, date, session])` pada model `RphPlan`.
  * Tambahkan index non-unik `@@index([schoolId, learningGroupId, date])`.
* **Perilaku aplikasi:**
  * Beberapa guru (maupun guru yang sama) dapat menyimpan RPH dengan kelompok, tanggal, sesi, dan tema yang sama persis. Setiap entri dibedakan oleh `id` unik, `creatorMembershipId`, dan `createdAt`.
  * Memindahkan kelompok oleh Kepala Sekolah atau menduplikat RPH tidak lagi gagal karena bentrok tanggal/sesi.

### 5.2 Sinkronisasi Otomatis Kelas ↔ Kelompok Belajar & Backfill VPS
* **Migrasi SQL Backfill (sekali jalan di dalam file migrasi Prisma):**
  * Untuk setiap `SchoolClass` dengan `learningGroupId IS NULL`:
    1. Cocokkan terlebih dahulu ke `LearningGroup` existing pada `schoolId` yang sama dengan kesamaan nama `LOWER(BTRIM(name))`.
    2. Jika belum ada, buat `LearningGroup` baru (dideduplikasi per `(schoolId, LOWER(BTRIM(name)))` memakai `ageBand` kelas terkait, ID unik berbasis prefix `lg_` + md5/gen) lalu set `SchoolClass.learningGroupId` ke kelompok tersebut.
* **Perilaku runtime di `saveSchoolClass` (`app/(protected)/students/actions.ts`):**
  * Jika `learningGroupId` tidak dipilih (`null` / kosong):
    * Cari `LearningGroup` di `schoolId` aktif dengan `name` sama (case-insensitive, trimmed). Jika ada, hubungkan ke kelompok tersebut; jika belum ada, buat `LearningGroup` baru dengan `name` dan `ageBand` dari kelas tersebut lalu hubungkan.
  * Saat mengubah kelas existing yang sudah terhubung ke sebuah `LearningGroup` (dan user tidak memindahkannya ke kelompok lain secara eksplisit):
    * *(Keputusan teknis)* Hanya perbarui `name` & `ageBand` pada `LearningGroup` terhubung bila **keduanya** terpenuhi: (a) `LearningGroup` tersebut hanya direferensikan oleh **1 kelas ini saja** (`schoolClass.count === 1`), **dan** (b) nama kelas sebelumnya cocok dengan nama `LearningGroup` tersebut (`LOWER(TRIM(existing.name)) === LOWER(TRIM(linkedGroup.name))`). Aturan ini menjaga kelas yang secara sengaja dihubungkan ke kelompok lebih luas (misal `Kelompok B1` → `Kelompok B`) agar tidak ikut mengubah nama `Kelompok B`.
    * *(Keputusan teknis)* Jika perubahan nama kelas 1:1 tersebut kebetulan sama dengan nama `LearningGroup` lain yang **sudah ada** di sekolah yang sama, sistem **tidak membuat dua kelompok bernama kembar** di `/rph`: kelas dialihkan (*re-link*) ke `LearningGroup` yang sudah ada. `LearningGroup` lama tetap dipertahankan jika masih memiliki RPH, dan hanya dibersihkan jika benar-benar kosong (`0` RPH dan `0` kelas lain) agar tidak menyisakan kartu kosong di hub `/rph`.
* **UI Form Kelas (`components/students/classes-settings-forms.tsx`):**
  * Ubah label opsi kosong pada dropdown *Kelompok belajar RPH* dari `"Tidak dihubungkan"` menjadi `"Buat / hubungkan otomatis sesuai nama kelas"`.
* **Revalidasi cache lintas halaman:**
  * `refreshRph(planId?)` di `lib/rph/action-shared.ts` menambahkan `revalidatePath("/rph/new")` dan `revalidatePath("/students/classes")`.
  * `refreshStudents()` di `app/(protected)/students/actions.ts` menambahkan `revalidatePath("/rph")`, `revalidatePath("/rph/new")`, dan `revalidatePath("/rph/settings")`.

### 5.3 Navigasi Hub Kelompok & Daftar RPH (`/rph`)
* **Query ringkasan kelompok (`listRphGroupsWithStats` di `lib/rph/rph.ts`):**
  * Mengembalikan daftar seluruh `LearningGroup` sekolah aktif (`id`, `name`, `ageBand`) beserta hitungan RPH (`total`, `draftCount`, `readyCount`, `doneCount`, `archivedCount`) yang dihitung langsung di database (`groupBy` / agregasi Prisma), tanpa memuat seluruh teks isi RPH.
* **Mode tampilan halaman `/rph` (berlaku untuk Kepala Sekolah dan Guru):**
  * **Mode 1 — Hub Kelompok (default saat `/rph` dibuka tanpa query `learningGroupId`, `view=all`, `scope=mine`, `status`, `from`, `to`):**
    * Header: judul *Rencana Pembelajaran*, tombol **`+ Buat RPH`** (guru `MANAGE`), tombol **`Pengaturan RPH`** (Kepala Sekolah), serta pintasan navigasi cepat **`Semua RPH`** (`/rph?view=all`) dan **`RPH Saya`** (`/rph?scope=mine`, tampil untuk guru).
    * Grid kartu Kelompok Belajar: tiap kartu menampilkan nama kelompok, rentang usia, total RPH, ringkasan status singkat (`Draf`, `Siap`, `Selesai`), dan klik menuju `/rph?learningGroupId=<id>`.
    * Jika belum ada kelompok belajar, tampilkan state kosong yang mengarahkan ke pembuatan kelas / pengaturan RPH.
  * **Mode 2 — Daftar RPH (saat `learningGroupId`, `view=all`, `scope=mine`, atau filter aktif):**
    * Breadcrumb/tautan kembali: **`← Semua kelompok`** menuju `/rph`.
    * Penanda konteks aktif di header (mis. nama kelompok + rentang usia, atau *Semua RPH*, atau *RPH Saya*).
    * Jika guru `MANAGE` berada di dalam suatu kelompok (`/rph?learningGroupId=<id>`), tombol **`+ Buat RPH`** mengarah ke `/rph/new?learningGroupId=<id>` agar dropdown kelompok di form otomatis terpilih sesuai kelompok tersebut.
    * Ringkasan 4 kartu status + panel filter collapsible (mempertahankan mode `view`/`scope` saat submit filter, dengan tautan reset kembali ke scope aktif atau `/rph`).
    * **Tabel Desktop & Kartu Mobile:**
      * Menampilkan kolom **Pembuat** (`plan.creatorMembership.user.name`) secara langsung di tampilan awal daftar RPH, sesuai dengan nama pada blok tanda tangan RPH. Jika `plan.creatorMembershipId === currentMembershipId`, tampilkan label kecil **`Anda`** di samping nama pembuat.
      * Pada mode *Semua RPH* / *RPH Saya*, kolom **Kelompok** tetap tampil; pada mode satu kelompok tertentu, info kelompok sudah jelas di judul halaman sehingga ruang tabel lebih lega untuk `Tanggal / Sesi`, `Pembuat`, `Tema / Subtema`, `Status`, dan `Aksi`.

### 5.4 Visibilitas Kolaborasi Guru & Batas Kepemilikan (Opsi A)
* **Baca & Cetak (`listRphPlans`, `getRphEditorData`):**
  * Semua anggota sekolah aktif dengan izin `RPH: VIEW` atau `RPH: MANAGE` (Guru dan Kepala Sekolah) dapat melihat daftar, membuka halaman detail, mencetak PDF, dan membuka lampiran file (`RPH_ATTACHMENT` mode `read`) milik semua RPH di **sekolah aktif yang sama**.
  * `listRphPlans` menerima filter opsional `scope?: "all" | "mine"`; hanya saat `scope === "mine"` query memfilter `creatorMembershipId: context.membershipId`.
* **Edit, Ubah Status, Unggah/Hapus Lampiran, Arsip:**
  * Tetap eksklusif milik pembuat RPH (`creatorMembershipId === actor.membershipId`) dengan izin `RPH: MANAGE` (`canManagePlan`), dan tidak berstatus `ARCHIVED`.
  * Di daftar RPH (`RphRowActions`):
    * RPH milik sendiri (guru `MANAGE`): `Ubah` (bila `DRAFT`) atau `Lihat`, **`Duplikat`**, `Hapus` (bila belum `ARCHIVED`), `Cetak`.
    * RPH milik rekan guru lain (guru `MANAGE`): `Lihat`, **`Duplikat`**, `Cetak` (tanpa tombol `Ubah` atau `Hapus`).
    * Guru `VIEW`-only: `Lihat`, `Cetak`.
    * Kepala Sekolah: `Lihat`, **`Pindah kelompok`**, `Cetak`.

### 5.5 Duplikat Cepat RPH untuk Guru
* **Backend (`duplicateRphPlan` di `app/(protected)/rph/plan-actions.ts`):**
  * Hanya memerlukan `requirePlanManager()` (guru dengan `RPH: MANAGE`, bukan Kepala Sekolah).
  * Lookup `source` hanya memfilter `{ id: parsed.planId, schoolId }` (bukan lagi `creatorMembershipId: actor.membershipId`), sehingga guru dapat menduplikat RPH miliknya sendiri maupun RPH rekan satu sekolah, dari status apa pun (`DRAFT`, `READY`, `DONE`, maupun `ARCHIVED`).
  * Jika `date` tidak dikirim, pakai tanggal hari ini dalam zona waktu **`Asia/Jakarta`**. Jika `session` tidak dikirim, gunakan `source.session` (fallback `"Pagi"`).
  * RPH baru selalu tersimpan dengan `creatorMembershipId: actor.membershipId`, `status: "DRAFT"`, refleksi dikosongkan (`null`), serta menyalin `learningGroupId`, `templateId`, `planLabel`, `theme`, `subtheme`, `durationMinutes`, kegiatan pembuka/inti/penutup beserta `openingItems`/`mainActivityItems`/`closingItems`, `materials`, `assessmentFocus`, `assessmentTechniques`, dan relasi `objectives`.
  * Audit log mencatat `action: "RPH_PLAN_DUPLICATED"` dengan `metadata: { sourcePlanId: source.id, sourceCreatorMembershipId: source.creatorMembershipId }`.
* **UI:**
  * Tombol **`Duplikat`** tersedia langsung di baris daftar RPH (`RphRowActions`) dan di bar aksi atas halaman pratinjau RPH (`RphDetail` / `RphPlanWorkspace`) untuk guru dengan `canManagePlan`.
  * Begitu diklik, langsung memanggil `duplicatePlan({ planId })` tanpa modal tambahan, lalu mengarahkan (`router.push` / `router.replace`) ke `/rph/<id-baru>` yang otomatis terbuka dalam mode edit (`status === "DRAFT"`).
  * Bagian duplikasi dengan pilih tanggal/sesi khusus di lipatan *Opsi lanjutan* editor tetap dipertahankan agar kompatibel dengan alur lama.

### 5.6 Kepala Sekolah Assign / Pindah Kelompok Belajar RPH
* **Backend (`reassignRphLearningGroup` di `app/(protected)/rph/plan-actions.ts` + wrapper `reassignPlanGroup` di `app/(protected)/rph/workflow-actions.ts`):**
  * Otorisasi: `requireSettingsManager()` (khusus `PRINCIPAL` di sekolah aktif).
  * Validasi input: `{ planId: idSchema, learningGroupId: idSchema }`.
  * Memastikan `plan` dan `learningGroup` tujuan keduanya berada di `schoolId` aktif.
  * Mengubah hanya field `learningGroupId` pada `RphPlan` (diizinkan untuk semua status termasuk `DRAFT`, `READY`, `DONE`, dan `ARCHIVED`). Jika `learningGroupId` sama dengan nilai saat ini, langsung selesai tanpa menulis audit log duplikat.
  * Mencatat `AuditLog` dengan `action: "RPH_PLAN_GROUP_REASSIGNED"`, `entityType: "RphPlan"`, `entityId: plan.id`, `metadata: { fromLearningGroupId, toLearningGroupId }`, lalu memanggil `refreshRph(plan.id)`.
  * Tidak mengubah `creatorMembershipId`, isi kegiatan, status, maupun lampiran.
* **Data loader detail (`getRphEditorData`):**
  * Memuat `groups` baik saat `context.canManagePlan` (guru editor) **maupun** saat `context.canManageSettings` (Kepala Sekolah) agar halaman detail RPH memiliki daftar kelompok untuk modal pindah kelompok.
* **UI:**
  * Komponen modal ringan bersama (`RphReassignGroupModal`) digunakan dari:
    1. Tombol **`Pindah kelompok`** pada baris daftar RPH (khusus Kepala Sekolah).
    2. Tombol **`Pindah kelompok`** pada bar aksi atas `RphDetail` / `RphPlanWorkspace` (khusus Kepala Sekolah).
  * Modal menampilkan info singkat RPH (tema & pembuat), dropdown pilihan `LearningGroup` sekolah aktif (default terpilih kelompok saat ini), tombol `Simpan` & `Batal`, dan umpan balik status lalu `router.refresh()`.

---

## 6. Yang Diserahkan ke Implementer (What's Left to the Builder)

* Pemilihan nama persis file migrasi Prisma & ekspresi SQL backfill PostgreSQL 16 (harus idempoten & aman bila ada spasi/beda huruf besar-kecil nama kelas).
* Detail tata letak responsif (lebar kolom CSS grid desktop & susunan kartu mobile) untuk `RphList`, kartu hub kelompok, dan `RphRowActions` agar tombol-tombol tetap rapi tanpa berdesakan.
* Penyesuaian test suite unit, integrasi, dan E2E yang terdampak perubahan aturan unik & kolaborasi guru, serta penambahan test baru untuk:
  * Multi-guru & guru sama menyimpan RPH di tanggal/sesi/kelompok/tema yang sama.
  * Auto-sync `saveSchoolClass` → `LearningGroup` (termasuk rename single-class vs shared group) dan validasi backfill SQL.
  * Kolaborasi guru (baca/cetak/lampiran/duplikat RPH rekan + blokir edit/hapus/hapus-lampiran RPH rekan + blokir lintas sekolah).
  * `reassignRphLearningGroup` khusus Kepala Sekolah (sukses + audit + tolak guru + tolak lintas sekolah).
  * UI hub kartu kelompok, tampilan pembuat di daftar RPH, tombol Duplikat, dan modal Pindah kelompok.
