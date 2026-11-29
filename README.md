# Aplikasi Sekolah

Fondasi aplikasi web responsif untuk administrasi sekolah. Dibangun dengan Next.js App Router, TypeScript, Tailwind CSS, Vitest, dan Playwright.

## Prasyarat

- Node.js 20 atau lebih baru
- pnpm
- PostgreSQL, atau Docker Desktop untuk database lokal

## Perintah

```bash
pnpm dev
pnpm lint
pnpm build
pnpm test
pnpm test:e2e:install
pnpm test:e2e
```

Salin `.env.example` menjadi `.env.local` bila perlu dan isi `BETTER_AUTH_SECRET` dengan nilai rahasia lokal. Halaman akar mengarahkan pengunjung anonim ke `/login`; sesi yang sudah masuk diarahkan ke `/dashboard`.

## Akun pengembangan lokal

Seed akun contoh hanya berjalan dengan `NODE_ENV=development` dan persetujuan eksplisit `ALLOW_DEVELOPMENT_SEED=true`. Seed selalu menolak lingkungan produksi. Setelah database lokal aktif, jalankan di PowerShell:

```powershell
$env:DATABASE_URL = "postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"
pnpm prisma migrate deploy
$env:NODE_ENV = "development"
$env:ALLOW_DEVELOPMENT_SEED = "true"
pnpm prisma db seed
Remove-Item Env:ALLOW_DEVELOPMENT_SEED
Remove-Item Env:NODE_ENV
```

Akun kepala sekolah untuk uji lokal: `principal@tk-ceria.test`, kata sandi `SandiAman123!`. Seed juga membuat superuser dan guru; akses Keuangan guru tetap `NONE`. Identitas dan kata sandi contoh ini hanya untuk pengembangan.

## Modul RPH

Modul **Rencana Pembelajaran** tersedia dari navigasi RPH di dashboard. Kepala sekolah mengelola kelompok, tujuan pembelajaran, dan template melalui Pengaturan RPH, serta melihat dan mencetak rencana guru di sekolah aktif tanpa mengubah atau menyetujuinya. Guru dengan izin `RPH: MANAGE` mengelola rencana miliknya; izin `VIEW` hanya untuk melihat dan mencetak rencana sendiri. Guru dengan izin `NONE` tidak dapat membuka modul ini.

Alur kerja: `DRAF -> SIAP -> SELESAI -> ARSIP`. Guru memilih tujuan, mengisi kegiatan dan asesmen, menyimpan secara eksplisit, lalu melengkapi refleksi setelah pembelajaran. RPH menggunakan data terstruktur tanpa unggahan Word, PDF, atau foto. Tombol **Cetak / Simpan PDF** menggunakan cetak browser; berkas PDF tidak disimpan di server.

Setelah migrasi dan seed lokal dijalankan, uji browser terfokus (desktop, ponsel, dan batas izin) dengan `DATABASE_URL` seperti pada bagian Test database:

```bash
pnpm test:e2e tests/e2e/rph-workflow.spec.ts --workers=1
```

## Test database

Test unit database dan integrasi membaca `DATABASE_URL` dari environment proses. Untuk PostgreSQL Docker lokal proyek, jalankan:

```powershell
docker compose up -d
$env:DATABASE_URL = "postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public"
pnpm prisma migrate dev
pnpm vitest run tests/unit tests/integration
```

Pada shell POSIX, muat URL untuk satu command dengan `DATABASE_URL="postgresql://school:school@127.0.0.1:5433/aplikasi_sekolah?schema=public" pnpm vitest run tests/unit tests/integration`. Nilai yang sama tersedia sebagai contoh di `.env.example`; kredensial produksi tidak boleh disimpan di repository.
