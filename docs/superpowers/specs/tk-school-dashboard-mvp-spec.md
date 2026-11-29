# Spesifikasi MVP — Dashboard Manajemen TK

Tanggal: 13 September 2026  
Status: disetujui untuk perencanaan

## 1. Tujuan

Membangun aplikasi web responsif untuk operasional internal beberapa sekolah TK. Aplikasi membantu guru, kepala sekolah, bendahara, dan petugas sarpras mengelola pekerjaan harian tanpa akun orang tua dan tanpa pembayaran digital.

Fokus MVP adalah kemudahan penggunaan di layar ponsel melalui browser, dengan pengalaman desktop yang lebih lengkap untuk pengelolaan data dan laporan.

## 2. Batasan tahap MVP

Termasuk:

- Login, pemulihan akses, dan hak akses berbasis peran serta izin.
- Multi-sekolah dengan Superuser sebagai pengelola pusat.
- Dashboard peran.
- Data guru, murid, dan kelas.
- RPH dan dokumen kegiatan.
- SPP dan kas yang dicatat manual, termasuk kuitansi PDF.
- Inventaris dan sarana-prasarana dengan kode barang biasa.
- Audit log untuk tindakan penting.

Belum termasuk:

- Portal atau aplikasi untuk orang tua.
- Payment gateway, QRIS, dan pembayaran otomatis.
- Aplikasi native Android/iOS.
- QR/barcode inventaris.
- Data kesehatan atau alergi murid.
- Persetujuan wajib untuk RPH.
- Penentuan provider hosting/VPS.

## 3. Tampilan dan pengalaman pengguna

- Dasar antarmuka putih dengan aksen biru gradasi untuk tombol utama, status, dan panel penting.
- Bentuk komponen tegas: sudut kecil (sekitar 4–8px), bukan kartu oval.
- Mobile-first melalui browser responsif: navigasi diringkas untuk layar kecil; desktop memakai sidebar dan tabel lebih lengkap.
- Bahasa antarmuka Indonesia, dengan label sederhana dan tindakan yang jelas.

## 4. Struktur akses

Semua data operasional memiliki `school_id`; pengguna sekolah hanya dapat mengakses data sekolahnya sendiri.

| Peran | Tanggung jawab |
|---|---|
| Superuser | Membuat sekolah, membuat/menetapkan kepala sekolah, melihat status sekolah, melihat audit pusat, melihat dan mereset password kepala sekolah. |
| Kepala Sekolah | Mengelola data sekolah sendiri; membuat akun guru; mereset password guru; mengatur izin guru per modul; mengelola operasional sesuai izin. |
| Guru | Mengakses hanya modul dan lingkup data yang diberikan kepala sekolah, terutama RPH serta kelas yang ditugaskan. |

Izin tiap modul menggunakan tiga tingkat: `Tidak ada akses`, `Lihat`, dan `Kelola`.

Kepala sekolah dapat mengubah izin guru dari preset awal **Guru**, namun tidak dapat memberi peran Superuser, mengakses sekolah lain, atau menghapus audit log. Preset **Bendahara** dan **Petugas Sarpras** adalah kombinasi izin untuk pengguna sekolah, bukan peran global tambahan. Keuangan nonaktif bagi Guru secara bawaan, tetapi kepala sekolah dapat memberi izin bila diperlukan.

Reset password kepala sekolah hanya dapat dilakukan Superuser. Reset password guru dapat dilakukan kepala sekolah dan harus tercatat pada audit log.

## 5. Modul MVP

### Dashboard

- Superuser: jumlah sekolah aktif, kepala sekolah, total guru, aktivitas audit terbaru, dan aksi tambah sekolah.
- Kepala sekolah: ringkasan murid, guru, RPH, SPP, inventaris yang memerlukan perhatian, dan tindakan cepat.
- Guru: RPH hari ini, jumlah murid kelas sendiri, tugas berikutnya, serta dokumen kelas.

### Data sekolah, guru, murid, dan kelas

- Data sekolah dasar.
- Data guru: profil, akun, status, penugasan kelas, dan izin modul.
- Data murid: nomor induk, nama, tanggal lahir/usia, kelas, status aktif, dan kontak darurat wali.
- Data kelas: tahun ajaran, wali kelas, daftar murid, serta hubungan ke RPH.
- Tidak menyimpan catatan kesehatan/alergi pada MVP.

### RPH dan dokumen kegiatan

- Guru dapat membuat RPH dari formulir ringkas, menyalin template, atau mengunggah DOC/DOCX/PDF.
- Formulir minimal: tanggal, kelas, tema, tujuan, alur kegiatan, dan lampiran.
- Status: `Draf` dan `Selesai`. Guru dapat menandai selesai tanpa persetujuan kepala sekolah.
- Kepala sekolah dapat melihat arsip RPH dan statusnya sesuai izin, tanpa menjadi penghambat penyelesaian.
- Lampiran kegiatan mendukung foto dan dokumen yang diizinkan.

### SPP dan keuangan manual

- Tagihan SPP per murid dan periode.
- Pencatatan pembayaran manual: tanggal, nominal, metode catatan (mis. tunai/transfer), petugas, dan keterangan.
- Catatan kas masuk/pengeluaran beserta kategori dan bukti opsional.
- Kuitansi PDF dapat dibuat dan dicetak/diunduh setelah pembayaran dicatat.
- Transaksi tidak dihapus permanen; koreksi dibuat melalui penyesuaian/void yang menyimpan alasan dan audit trail.

### Inventaris dan sarana-prasarana

- Kode inventaris unik, nama, kategori, lokasi, jumlah, tanggal perolehan, kondisi, dan catatan.
- Status kondisi: baik, perlu perawatan, rusak.
- Riwayat perubahan kondisi serta catatan perawatan.
- Foto barang opsional dan tunduk pada kebijakan ukuran/kuota file.
- Tanpa QR/barcode pada MVP.

## 6. Dokumen dan penyimpanan

- Dokumen utama disimpan satu kali sebagai sumber arsip; tidak membuat salinan preview permanen.
- Foto dioptimalkan di browser sebelum diunggah (dimensi dan kualitas diperkecil secara proporsional).
- DOCX tidak dikompres ulang secara membabi buta karena formatnya telah memakai kompresi dan dapat rusak bila diubah.
- Preview dokumen dibuat saat diperlukan dan bersifat sementara.
- Batas awal unggahan RPH: 10 MB per dokumen. Nilai ini dapat dikonfigurasi Superuser.
- Setiap sekolah mempunyai kuota penyimpanan (usulan awal 1 GB), indikator penggunaan, dan peringatan pada 80% kuota.
- File disimpan di layanan/volume objek yang terpisah dari database dan aplikasi. Kebijakan backup dihitung sebagai kebutuhan penyimpanan tambahan.

## 7. Model data inti

- `schools`
- `users`
- `school_memberships` (pengguna, sekolah, peran)
- `module_permissions` (membership, modul, tingkat izin)
- `academic_years`, `classes`, `class_teachers`
- `students`, `student_class_enrollments`
- `rph_entries`, `rph_attachments`
- `student_bills`, `payments`, `cash_transactions`, `receipt_records`
- `inventory_items`, `inventory_maintenance_logs`
- `files` (metadata, pemilik, lokasi, ukuran, tipe)
- `audit_logs`

## 8. Aturan keamanan dan validasi

- Login aman dengan password yang di-hash; token/sesi tidak menyimpan password.
- Pemeriksaan `school_id`, peran, izin modul, serta penugasan kelas terjadi di server pada setiap aksi sensitif.
- Audit log untuk: login penting, reset password, pembuatan akun, perubahan peran/izin, perubahan transaksi keuangan, dan penghapusan/arsip dokumen.
- Tipe dan ukuran file divalidasi sebelum unggah; file gagal tidak menghasilkan data RPH setengah jadi.
- Kegagalan unggah memberi pesan jelas serta opsi mencoba kembali; transaksi keuangan mencegah penyimpanan ganda akibat klik ulang.

## 9. Teknologi yang disarankan

- Frontend dan server web: Next.js + TypeScript.
- Antarmuka: Tailwind CSS dan komponen yang aksesibel.
- Database relasional: PostgreSQL.
- ORM/migrasi: Prisma.
- Dokumen: antarmuka object storage yang dapat diarahkan ke penyimpanan lokal VPS atau layanan objek di kemudian hari.
- Laporan/kuitansi: generator PDF di sisi server.

Provider hosting dan object storage sengaja belum diputuskan agar pilihan VPS tidak mengubah arsitektur aplikasi.

## 10. Urutan implementasi MVP

1. Fondasi: proyek web, autentikasi, Superuser, sekolah, membership, dan izin modul.
2. Dashboard peran, data guru, data kelas, dan data murid.
3. RPH, template, unggah dokumen, kuota file, dan audit log dasar.
4. SPP manual, kas, transaksi yang dapat diaudit, dan kuitansi PDF.
5. Inventaris/sarpras serta riwayat perawatan.
6. Laporan dasar, pengujian akses antar-sekolah, pengujian responsif, dan pengujian alur utama.

## 11. Kriteria penerimaan utama

- Superuser dapat membuat dua sekolah dan data keduanya tidak saling terlihat.
- Superuser dapat membuat kepala sekolah serta mereset passwordnya.
- Kepala sekolah dapat membuat guru, memberi izin modul, dan mereset password guru.
- Guru hanya melihat sekolah serta kelas yang ditugaskan kepadanya.
- Guru dapat menyelesaikan RPH tanpa persetujuan kepala sekolah.
- Pembayaran SPP manual menghasilkan kuitansi PDF dan memiliki jejak audit.
- Unggah dokumen mengikuti batas ukuran, kuota sekolah, dan tidak menyimpan preview permanen.
- Tampilan tetap mudah digunakan pada ponsel dan desktop.
