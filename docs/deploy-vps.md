# Panduan Deploy VPS Sementara (Docker + HTTP IP + Migrasi DB Lokal)

Panduan ini disiapkan untuk menjalankan **SI-SAKTI** di VPS via Docker Compose dengan akses sementara menggunakan IP VPS (`http://<IP_VPS>:3000`) dan memindahkan data + file upload dari laptop lokal.

---

## 1. Export Database & Upload File dari Laptop (Windows)

Pastikan container Postgres lokal sedang berjalan (`docker compose up -d`). Jalankan di terminal project Windows:

```powershell
# 1. Buat dump database lokal (ditulis UTF-8 bersih langsung di container, aman dari BOM PowerShell)
docker compose exec -T postgres pg_dump -U school -d aplikasi_sekolah --clean --if-exists --no-owner --no-privileges -f /tmp/backup-lokal.sql
docker compose cp postgres:/tmp/backup-lokal.sql ./backup-lokal.sql

# 2. Arsipkan file upload lokal (logo sekolah, lampiran RPH, bukti keuangan) bila folder storage/uploads ada
if (Test-Path ./storage/uploads) {
  tar -czf uploads-lokal.tar.gz -C storage uploads
}
```

> Setelah selesai mengirim file ke VPS, hapus `backup-lokal.sql` dan `uploads-lokal.tar.gz` dari repo lokal atau jangan di-commit ke Git.

---

## 2. Siapkan VPS & Kirim Project ke Server

Di VPS (Ubuntu/Debian), pastikan **Docker** dan **Docker Compose plugin** sudah terpasang, dan buka port firewall:

```bash
# Cek Docker
docker --version && docker compose version

# Jika pakai UFW firewall:
sudo ufw allow 22/tcp
sudo ufw allow 3000/tcp
sudo ufw reload
```

Kirim source code (lewat `git push`/`git clone`, atau langsung via `tar`/`scp` dari Windows tanpa `node_modules` & `.next`), lalu kirim `backup-lokal.sql` dan `uploads-lokal.tar.gz` ke folder project di VPS (misal `~/aplikasi-sekolah`):

```powershell
# Contoh cepat kirim source + backup dari Windows lewat tar + scp (atau pakai git clone di VPS):
tar --exclude=node_modules --exclude=.next --exclude=.git --exclude=.env --exclude=.env.local --exclude=storage --exclude=test-results --exclude=playwright-report --exclude=coverage --exclude=debug.log --exclude="*.tar.gz" --exclude="*.sql" -czf source-deploy.tar.gz .
scp source-deploy.tar.gz backup-lokal.sql root@IP_VPS:/root/
# Jika uploads-lokal.tar.gz ada:
scp uploads-lokal.tar.gz root@IP_VPS:/root/
```

Ekstrak di VPS:

```bash
mkdir -p ~/aplikasi-sekolah ~/aplikasi-sekolah/storage/uploads
tar -xzf ~/source-deploy.tar.gz -C ~/aplikasi-sekolah
cd ~/aplikasi-sekolah

# Ekstrak file upload jika ada (hasilnya masuk ke ~/aplikasi-sekolah/storage/uploads)
if [ -f ~/uploads-lokal.tar.gz ]; then
  tar -xzf ~/uploads-lokal.tar.gz -C ~/aplikasi-sekolah/storage
fi
```

---

## 3. Buat `.env` di VPS

```bash
cd ~/aplikasi-sekolah
cp .env.vps.example .env

# Buat secret acak (copy output-nya untuk BETTER_AUTH_SECRET)
openssl rand -base64 32

# Edit .env
nano .env
```

Pastikan 4 nilai ini terisi benar di `.env`:
1. `POSTGRES_PASSWORD` & `DATABASE_URL` (password sama persis, host `postgres:5432`)
2. `BETTER_AUTH_SECRET` (hasil `openssl rand -base64 32`)
3. `BETTER_AUTH_URL="http://IP_VPS_ANDA:3000"` (**harus sama persis** dengan URL yang diketik guru di browser)
4. `ALLOW_DEVELOPMENT_SEED="false"`

---

## 4. Jalankan Database, Restore Data Lokal, lalu Build Aplikasi

```bash
cd ~/aplikasi-sekolah

# 1. Nyalakan Postgres dulu dan tunggu sampai healthy
docker compose -f docker-compose.prod.yml up -d postgres
docker compose -f docker-compose.prod.yml ps

# 2. Restore database lokal ke Postgres VPS
# Sesuaikan sisakti / aplikasi_sekolah jika Anda mengubah POSTGRES_USER / POSTGRES_DB di .env
docker compose -f docker-compose.prod.yml exec -T postgres psql -U sisakti -d aplikasi_sekolah -v ON_ERROR_STOP=1 < ~/backup-lokal.sql

# 3. Build & jalankan aplikasi (jika RAM VPS 1-2 GB, siapkan swap 2 GB dulu sebelum build)
docker compose -f docker-compose.prod.yml up -d --build app
```

> **Tips VPS RAM kecil (1–2 GB):** jika `docker compose build` terhenti karena kehabisan RAM saat `pnpm build`, aktifkan swap 2 GB dulu:
> `sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`

---

## 5. Verifikasi Sebelum Dibagikan ke Guru

```bash
# Cek status container (harus Up / healthy)
docker compose -f docker-compose.prod.yml ps

# Cek health endpoint dari dalam VPS
curl -i http://127.0.0.1:3000/api/health
# Harapannya: HTTP/1.1 200 OK -> {"status":"ok"}

# Cek log aplikasi kalau ada kendala
docker compose -f docker-compose.prod.yml logs -f app
```

Buka `http://IP_VPS_ANDA:3000` dari HP/laptop dengan jaringan luar (bukan localhost), login sebagai Kepala Sekolah/Admin, pastikan nama sekolah, logo, dan pembuatan/pengujian akun guru berjalan normal.

> **Penting:** jika membawa database lokal yang masih memakai password akun demo (`teacher@school.test`, dll.), segera ubah password akun-akun tersebut lewat menu Pengaturan Pengguna atau arsipkan akun yang tidak terpakai sebelum link IP dibagikan.

---

## 6. Menjalankan Migrasi Bila Ada Perubahan Schema Nanti

Jika nanti Anda update kode yang memiliki migrasi Prisma baru:

```bash
docker compose -f docker-compose.prod.yml build app migrate
docker compose -f docker-compose.prod.yml run --rm migrate
docker compose -f docker-compose.prod.yml up -d app
```

---

## 7. Pembersihan Aman Ruang Disk VPS (Jika Berbagi dengan Aplikasi Lain)

Agar penyimpanan VPS tetap lega pasca-update tanpa menyentuh database, volume, maupun container aplikasi lain yang berjalan di server yang sama:

```bash
# Hapus arsip transfer aplikasi jika docker load sudah selesai
rm -f ~/aplikasi-sekolah-app.tar

# Hapus image lama yang sudah tidak terpakai (dangling) & cache build Docker saja
docker image prune -f
docker builder prune -f
```

> **Peringatan:** jangan jalankan `docker system prune --volumes` di VPS yang menampung aplikasi lain karena berisiko menghapus volume/image aplikasi lain yang kebetulan sedang berhenti.
