# RPH TK MVP Design

## Tujuan

Menyediakan Rencana Pembelajaran untuk TK yang ringan dipakai guru dari ponsel maupun desktop. Modul membantu guru menyusun, menjalankan, dan merefleksikan kegiatan bermain tanpa menjadikan RPH sebagai proses persetujuan kepala sekolah atau sekadar gudang Word.

## Ruang Lingkup Rilis

Rilis pertama membangun alur `DRAF -> SIAP -> SELESAI -> ARSIP` untuk rencana per kelompok, tanggal, dan sesi. Guru dapat membuat RPH dari nol, menggunakan template, atau menduplikasi rencana yang sudah ada. Kepala sekolah mengatur template dan dapat melihat seluruh RPH pada sekolahnya; tidak ada approval. PDF dihasilkan dari data terstruktur; DOCX/PDF upload, bukti foto anak, observasi individu, dan laporan semester berada di luar rilis ini.

## Dasar Produk dan Kurikulum

Artefak di aplikasi disebut **Rencana Pembelajaran**. Sekolah memilih label keluaran `RPH`, `RPPH`, atau `Modul Ajar`; tidak ada format nasional yang dikunci. Validasi publik hanya mewajibkan tiga bagian: tujuan pembelajaran, langkah pembelajaran, dan asesmen. Default kurikulum ialah Kurikulum Merdeka / Fase Fondasi. Sekolah menyusun pustaka tujuan sendiri di bawah tiga elemen CP: Nilai Agama dan Budi Pekerti, Jati Diri, serta Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni.

## Peran dan Isolasi Sekolah

Semua data RPH dimiliki satu sekolah.

- `SUPERUSER`: tidak melihat isi rencana antar sekolah melalui modul ini; tetap dapat melihat metrik ringkas yang telah tersedia pada dashboard.
- `PRINCIPAL`: dapat membuat dan mengarsipkan template sekolah, melihat semua RPH sekolah aktif, dan mengekspor PDF. Principal tidak dapat menandai RPH guru sebagai selesai atau mengubah isi RPH guru.
- `TEACHER` dengan izin `RPH: MANAGE`: membuat, mengubah, menduplikasi, menyelesaikan, mengarsipkan, serta mencetak RPH miliknya. Teacher dengan `RPH: VIEW` hanya melihat RPH miliknya. Teacher tanpa akses RPH dialihkan dari rute RPH.

Kontrol akses selalu memakai active-school context yang sudah ada. Tidak ada halaman publik, tautan berbagi publik, atau data RPH lintas sekolah.

## Model Data

Tambahkan model berikut di Prisma.

- `LearningGroup`: kelompok belajar milik sekolah. Kolom: `id`, `schoolId`, `name`, `ageBand`, timestamps. Sebuah sekolah dapat membuat Kelompok A/B atau nama lokalnya.
- `LearningObjective`: pustaka tujuan sekolah. Kolom: `id`, `schoolId`, `element`, `code`, `title`, `description`, `active`, timestamps. `element` adalah enum tiga elemen Fase Fondasi.
- `RphTemplate`: reusable template milik sekolah, dibuat principal. Kolom: `id`, `schoolId`, `name`, `planLabel`, `theme`, `subtheme`, `opening`, `mainActivities`, `closing`, `materials`, `assessmentFocus`, `assessmentTechniques`, timestamps.
- `RphPlan`: rencana utama. Kolom: `id`, `schoolId`, `learningGroupId`, `creatorMembershipId`, `templateId?`, `date`, `session`, `planLabel`, `theme`, `subtheme`, `durationMinutes`, `opening`, `mainActivities`, `closing`, `materials`, `assessmentFocus`, `assessmentTechniques`, `status`, `reflectionSuccess?`, `reflectionResponse?`, `reflectionFollowUp?`, timestamps.
- `RphPlanObjective`: many-to-many rencana ke tujuan. Kolom: `planId`, `objectiveId`; kombinasi unik.

`session` berupa teks singkat dan default `Pagi`; kombinasinya dengan `schoolId`, `learningGroupId`, dan `date` unik agar guru tidak membuat dua RPH yang sama. `planLabel` memilih `RPH`, `RPPH`, atau `MODUL_AJAR`; `status` memilih `DRAFT`, `READY`, `DONE`, atau `ARCHIVED`.

## Layar dan Alur

### Beranda RPH

Halaman `/rph` menampilkan judul, tombol “Buat RPH”, filter kelompok/status/periode, ringkasan status, dan daftar rencana terbaru. Di ponsel, setiap RPH adalah kartu padat dengan tanggal, kelompok, tema, status, dan aksi utama. Di desktop, daftar menjadi tabel dengan filter tetap mudah dijangkau.

### Membuat dan Mengubah RPH

Halaman `/rph/new` dan `/rph/[id]` memakai lima langkah ringkas yang auto-save saat guru pindah langkah:

1. Identitas: kelompok, tanggal, sesi, label dokumen, tema/subtema, durasi.
2. Tujuan: pilih satu atau lebih tujuan dari pustaka sekolah.
3. Kegiatan: pembuka, inti/pos bermain, penutup, media dan bahan.
4. Asesmen: fokus yang diamati dan teknik (observasi, catatan anekdot, hasil karya, unjuk kerja).
5. Tinjau: validasi tiga elemen wajib, lalu simpan draf atau tandai siap.

Saat status `READY`, guru dapat menandai selesai dan mengisi tiga pertanyaan refleksi: yang berjalan baik, respons anak, dan tindak lanjut. RPH `DONE` tidak dapat disetujui/ditolak pihak lain tetapi masih dapat dilihat dan diekspor oleh kepala sekolah. Semua perubahan sensitif menghasilkan audit log.

### Template dan Pustaka Tujuan

Principal mengelola `/rph/settings`: kelompok belajar, tujuan pembelajaran, dan template. Template mengisi kegiatan/asesmen awal tetapi tidak menggantikan identitas, tanggal, atau tujuan pada RPH. RPH dapat diduplikasi dari rencana sebelumnya; duplikasi mengatur tanggal menjadi hari ini dan status menjadi `DRAFT`.

## Pengalaman Pengguna

Desain mengikuti sistem yang sudah ada: latar putih, aksen biru gradasi, sudut sedikit rounded (bukan oval), dan responsif mobile-first. Form menggunakan label Bahasa Indonesia yang sederhana. Kartu status tidak memakai warna sebagai satu-satunya pembeda. Konten utama dapat digunakan nyaman pada layar 360 px; desktop memberikan panel daftar dan editor yang lebih lebar.

## PDF dan Penyimpanan

Rilis ini tidak menyimpan lampiran. Tombol “Cetak / Simpan PDF” menyiapkan tampilan cetak dari data terstruktur pada rute detail sehingga file hanya dibuat ketika pengguna membutuhkannya. Hal ini menjaga kebutuhan penyimpanan VPS sangat kecil. Lampiran dengan kuota, kompresi, dan deduplikasi direncanakan sebagai rilis terpisah.

## Penanganan Kesalahan

- Validasi server menolak RPH siap/selesai yang tidak memiliki tujuan, langkah kegiatan inti, atau asesmen.
- Validasi menolak grup, tujuan, template, atau RPH dari sekolah lain tanpa membocorkan keberadaannya.
- Duplikasi konflik tanggal/sesi mengarahkan guru untuk memilih sesi lain atau mengubah RPH yang sudah ada.
- Menandai selesai tanpa refleksi mengizinkan tindakan, namun menampilkan pengingat bahwa refleksi perlu dilengkapi.

## Pengujian Keberterimaan

1. Principal dapat membuat kelompok, tujuan, dan template hanya pada sekolah aktifnya.
2. Teacher dengan `RPH: MANAGE` dapat membuat RPH, memilih tujuan, menyimpannya, menduplikasi, lalu menandainya selesai dengan refleksi.
3. Teacher tidak dapat memakai data sekolah lain maupun mengakses pengaturan template.
4. Teacher dengan `RPH: VIEW` tidak menerima aksi mutasi dan akses `NONE` ditolak.
5. RPH `READY` dan `DONE` harus memuat tujuan, kegiatan, dan asesmen; `DRAFT` boleh belum lengkap.
6. Tampilan daftar, editor, dan cetak berfungsi di ponsel serta desktop.
7. Audit log dibuat untuk pembuatan, pembaruan status, dan perubahan pengaturan RPH.

## Di Luar Rilis Ini

Observasi per anak, portofolio/foto, laporan perkembangan semester, integrasi kalender Kota/Kabupaten Bekasi, unggah Word/PDF, dan AI pembuat RPH tidak dibangun dalam MVP. Rilis berikutnya dapat menambahkan konfigurasi lokalitas Kota/Kabupaten Bekasi setelah sekolah memberikan kalender dan SOP yang berlaku.
