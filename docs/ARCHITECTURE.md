# Panduan Struktur & Konvensi Arsitektur SI-SAKTI

Dokumen ini menjadi acuan standar untuk menjaga kode **SI-SAKTI** tetap cepat, aman, rapi, dan bebas *overengineering* saat mengembangkan fitur baru.

## 1. Struktur Folder

```text
app/
├── (auth)/login/                 # Halaman publik login
├── (protected)/                  # Semua rute yang mewajibkan sesi aktif
│   ├── layout.tsx                # Auth guard dasar (requireSession)
│   ├── loading.tsx               # Skeleton transisi antar menu
│   ├── error.tsx                 # Error boundary dengan tombol muat ulang
│   └── <modul>/
│       ├── page.tsx              # Server Component: parse filter -> guardPage -> render view
│       ├── actions.ts            # Server Actions ("use server"); pecah bila >400 baris
│       └── ...                   # Sub-rute modul (mis. /rph/[id], /finance/spp)
└── api/                          # Route Handlers (auth, files, import Excel)

lib/
├── core/                         # Infrastruktur bersama (jangan duplikasi di modul!)
│   ├── auth.ts                   # BetterAuth + requireSession() (ter-cache per request)
│   ├── school-context.ts         # requireActiveMembership() & requireSuperuser()
│   ├── guards.ts                 # resolveModuleContext() untuk semua modul
│   ├── page-guard.ts             # guardPage() wrapper untuk redirect aman di page.tsx
│   ├── db.ts, audit.ts, permissions.ts, dashboard.ts, navigation.ts, storage.ts, format.ts
├── students/                     # Logika domain Data Murid & Import Excel
├── rph/                          # Logika domain RPH, Elemen Tujuan, & Teknik Asesmen
├── finance/                      # Logika domain SPP & Buku Kas
└── inventory/                    # Logika domain Inventaris Sarpras

components/
├── ui/                           # Komponen & style dasar (styles.ts, form-feedback.tsx, modal.tsx, mobile-controls.tsx, icons.tsx)
├── dashboard/                    # Shell navigasi & dashboard ringkas
└── <modul>/                      # Komponen UI spesifik modul
```

## 2. Alur Request & Anti-Lag Rules

1. **Deduplikasi per HTTP Request (`React.cache`)**
   - `requireSession()`, `requireActiveMembership()`, `resolveModuleContext()`, dan `getDashboardModel()` otomatis di-cache per request saat memakai `db` bawaan.
   - Saat memanggil dari dalam transaksi Prisma (`db.$transaction(async (tx) => ...)`), **wajib** teruskan `tx` agar guard membaca data langsung dari transaksi tanpa cache.
2. **Jangan *Over-fetch* di Halaman Daftar**
   - `page.tsx` hanya boleh mengambil kolom & tabel yang benar-benar tampil di layar (contoh: `/rph` memakai `listRphGroups()`, bukan `getRphEditorData()`).
3. **Navigasi & Refresh di Client**
   - Gunakan `router.replace()` / `router.refresh()` atau `revalidatePath()` dari Server Action. Jangan gunakan `window.location.assign()` atau `window.location.reload()` agar aset JS/CSS tidak dimuat ulang dari awal.
   - Hindari memanggil `router.refresh()` berulang bila Server Action sudah memanggil `revalidatePath()` untuk rute yang sama.

## 3. Aturan Guard Rail Setiap Modul Baru

Saat menambah modul baru (misal `PRESENSI` / `RAPOR`):
1. Daftarkan kunci modul di `lib/core/permissions.ts` (`MODULE_KEYS`).
2. Buat `lib/<modul>/<modul>.ts` dan panggil `resolveModuleContext("<MODUL>", client, ...)` dari `lib/core/guards.ts`.
3. Di `app/(protected)/<modul>/page.tsx`, bungkus loader dengan `guardPage(() => ..., { catchErrors: [XxxAuthorizationError] })`.
4. Di setiap `Server Action` mutasi & `API Route`, validasi input dengan `zod`, verifikasi izin `MANAGE` + `schoolId` di dalam transaksi, dan catat `recordAudit(..., tx)`.

## 4. Aturan UI & Ukuran File

- Pakai ulang `fieldClass`, `primaryButtonClass`, `secondaryButtonClass` dari `components/ui/styles.ts` serta `<FormFeedback>` dari `components/ui/form-feedback.tsx`.
- Jaga satu file fokus pada satu tanggung jawab; jika file action/komponen mulai melampaui ~350–400 baris, pisahkan berdasarkan sub-domain (mis. `plan-actions.ts` vs `settings-actions.ts`) tanpa menambah abstraksi yang tidak perlu.
- Selalu gunakan impor relatif di `lib/`, `components/`, `app/(protected)/`, dan `tests/` agar kompatibel penuh dengan Next.js dan Vitest.
