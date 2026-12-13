[Indeks dokumentasi](../README.md) / Rekomendasi dan PIC

# Portal instansi

## Menyiapkan akses

1. Admin membuka daftar instansi dan memastikan instansi tujuan aktif. Menyimpan instansi hanya mendaftarkan organisasi.
2. Buka **Kelola Akun → Tambah akun** dan pilih peran **Instansi**. Pilih organisasi, lalu isi identitas dan kata sandi petugas. Gunakan akun terpisah untuk setiap orang.
3. Petugas masuk melalui `/operator/masuk`. Aplikasi membuka portal berdasarkan peran yang dikembalikan server. Untuk petugas yang pindah organisasi, nonaktifkan akun lama dan buat akun baru agar jejak audit tetap jelas.

## Siklus tugas

Operator menyetujui rekomendasi. Setiap instansi yang menjadi PIC utama, pendukung, pemilik poin atau penerima tindakan tambahan melihat satu tugas per versi. Teks rekomendasi resmi tersedia utuh. Tindakan dan riwayat yang ditampilkan kepada petugas dibatasi ke instansinya.

| Status | Tindakan berikutnya | Beban |
|---|---|---|
| Menunggu konfirmasi | Terima atau kembalikan dengan alasan | 0 |
| Diterima | Catat progres atau selesaikan | 1 |
| Sedang diproses | Perbarui progres atau selesaikan | 1 |
| Dikembalikan | Operator memeriksa alasan di detail PIC dan dapat mengubah penugasan | 0 |
| Selesai | Lihat hasil pada versi tersebut | 0 |

Perubahan penugasan oleh operator menghasilkan versi baru. Seluruh penerima meninjau ulang tugas, termasuk yang sebelumnya sudah selesai. Versi lama tidak menambah beban. Riwayat operator mencatat tindakan dan catatan sesuai retensi audit. Gunakan **Muat ulang** untuk mengambil perubahan terbaru.

## Implementasi

- [Skema Prisma](../../../apps/api/prisma/schema.prisma) menambahkan peran `instansi`. `AgencyAccount` mengaitkan satu operator ke satu instansi. `AgencyTask` memakai kunci gabungan rekomendasi, versi dan instansi. Ketiadaan baris untuk versi aktif berarti menunggu.
- [Akun](../../../apps/api/src/routes/operator/users.ts) memakai `POST /api/operator/users` dengan tambahan `role` bernilai `instansi` dan `agency_id`. Aksi ini khusus admin.
- [Router tugas](../../../apps/api/src/routes/operator/agency.ts) memakai `GET /api/operator/agency-tasks` untuk membaca instansi dan daftar tugasnya. Server memperoleh organisasi dari sesi, tanpa parameter instansi dari browser.
- `POST /api/operator/agency-tasks/:id` menerima `version`, `status` dan `note` maksimal 500 karakter. Status yang diterima adalah `accepted`, `returned`, `in_progress`, dan `completed`. Catatan wajib kecuali saat menerima. Transaksi mengunci penugasan sebelum memeriksa versi dan menulis audit. HTTP 409 berarti muat ulang dan periksa keputusan terakhir.
- [Dashboard](../../../apps/web/src/components/operator/AgencyDashboard.tsx) menampilkan tugas per status. [Detail PIC](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx) memakai `agency_progress` untuk memantau respons masing-masing penerima.

## Aktivasi dan pengujian

[Migrasi](../../../apps/api/prisma/migrations/20261213000100_agency_tasks/migration.sql) diperlukan sebelum membuat akun instansi. Pastikan target database disetujui, periksa migrasi tertunda dengan `docker compose exec api bunx prisma migrate status`, lalu jalankan `docker compose exec api bunx prisma migrate deploy` pada target tersebut. Perbarui Prisma Client di container menggunakan `docker compose exec api bunx prisma generate` dan muat ulang proses API.

[Tes integrasi](../../../apps/api/src/routes/operator/agency.test.ts) hanya berjalan pada database sementara di loopback container API dengan nama dan port yang dicantumkan dalam tes. Gunakan database kosong dengan migrasi terpasang. Pengujian membuat akun dan rekomendasi sintetis, memeriksa sesi, batas akses, tindakan serentak, perubahan kapasitas dan pergantian versi. Buang database uji setelah selesai.

## Peta tugas

Pilih kartu status untuk menyaring daftar dan marker sekaligus. **Lihat detail** membuka koordinat, tindak lanjut lengkap, rekomendasi resmi dan riwayat yang tersedia. Menu nama petugas di kanan atas menyediakan akses ke Portal Warga dan tombol keluar. Di desktop, klik kartu atau **Fokus lokasi** untuk memusatkan peta. Di ponsel gunakan **Peta** dan **Daftar tugas** pada navigasi bawah. Klik marker untuk melihat ringkasan dan **Lihat detail tugas** untuk kembali ke kartu. Jika beberapa tugas berbagi koordinat, klik marker berulang kali untuk berpindah tugas.

- [Router instansi](../../../apps/api/src/routes/operator/agency.ts) menambahkan `point` pada setiap tugas yang berhak dibaca akun. Tidak ada permintaan radar warga.
- [Pemilihan lokasi](../../../apps/api/src/pic/agency-location.ts) memakai pasangan koordinat laporan yang valid. Laporan VAR atau VEN dapat memakai titik katalog dengan kode gunung yang sama. Nilai `null` berarti tugas tetap tersedia di daftar tanpa marker.
- Radius digambar dari `main_radius_km` hasil ekstraksi ketika jenis laporan, referensi dan teks rekomendasi cocok. Baca teks asli untuk rincian sektor dan batasan lain.
- [Komponen peta](../../../apps/web/src/components/operator/AgencyTaskMap.tsx) memakai MapLibre dan tile OpenStreetMap. Warna menunjukkan prioritas internal atau penyelesaian tugas. Tautan Google Maps hanya menampilkan titik laporan nonvulkanik dan tidak menentukan rute evakuasi.
- **Lokasi saya** meminta satu pembacaan GPS atas izin petugas. Jarak garis lurus dihitung di browser. Koordinat GPS tidak disimpan ke database atau dikirim ke API VULKAS. Penyedia tile menerima permintaan area peta yang dilihat. **Hapus lokasi saya** menghapus titik GPS dari tampilan dan memori halaman.
