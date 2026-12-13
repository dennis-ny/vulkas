# Dokumentasi kode VULKAS

Panduan untuk menelusuri perilaku aplikasi di `dev`. Ada 49 topik dalam 10 bagian. Bagian 01–09 membahas implementasi dan cara memeriksanya. Bagian 10 mencatat rancangan awal dan perkembangan implementasi. Skenario uji adalah panduan reproduksi, bukan laporan hasil pengujian.

## Mulai dari kebutuhan

| Kebutuhan | Buka panduan |
|---|---|
| Menyiapkan proyek | [Instalasi](01-fondasi/instalasi.md) dan [alur aplikasi](01-fondasi/arsitektur.md) |
| Menelusuri permintaan | [Indeks endpoint](02-core/api-magma.md) dan [kamus model](01-fondasi/database.md) |
| Map tampil tetapi antrean kosong | [Sumber Map 3D](07-map-3d/sumber-data.md) dan [sumber PIC](06-rekomendasi-pic/sumber-data.md) |
| Memahami asal usulan dan beban | [AI dan aturan lokal](06-rekomendasi-pic/ai-dan-fallback.md) dan [kapasitas](06-rekomendasi-pic/kapasitas-dan-sla.md) |
| Menyesuaikan tampilan dan parameter | [Panduan perubahan manual](09-maintenance/modifikasi-manual.md) |
| Menyelidiki masalah | [Diagnosis](09-maintenance/troubleshooting.md) dan [pengujian](09-maintenance/testing.md) |

## Cara membaca

Setiap halaman fitur menjelaskan alur, keputusan kode, lokasi implementasi dan skenario pemeriksaan. Klik simbol untuk melihat parameter, tipe keluaran dan pemanggil di sumber. Gunakan nama simbol untuk mencari ulang jika posisi baris berubah. Lokasi berkas dihitung dari root repositori. Semua jalur pendek dalam satu pembahasan menggunakan prefix API yang disebut di halaman tersebut.

Untuk data kebencanaan, pertahankan atribusi **Sumber: MAGMA Indonesia, PVMBG**, waktu pembaruan dan pemberitahuan **Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG**. Jangan menyalin data pribadi atau nilai konfigurasi rahasia ke contoh.

## Daftar isi

### 01 · Fondasi aplikasi

- [Arsitektur dan aliran data](01-fondasi/arsitektur.md)
- [Peta monorepo](01-fondasi/struktur-folder.md)
- [Menjalankan lingkungan lokal](01-fondasi/instalasi.md)
- [Model dan relasi Prisma](01-fondasi/database.md)
- [Komponen dan tampilan](01-fondasi/design-system.md)

### 02 · Layanan bersama

- [Klien MAGMA dan sumber cadangan](02-core/api-magma.md)
- [Sinkronisasi dan retensi](02-core/background-worker.md)
- [Sesi dan perlindungan endpoint](02-core/autentikasi.md)
- [Klien AI dan validasi keluaran](02-core/integrasi-ai.md)
- [Pembaruan melalui SSE](02-core/realtime-sse.md)
- [Notifikasi web dan perangkat](02-core/push-notification.md)

### 03 · Risiko Saya

- [Persetujuan dan profil awal](03-risiko-saya/onboarding.md)
- [Lokasi, kerentanan dan penghapusan data](03-risiko-saya/lokasi-dan-profil.md)
- [Peta, radius dan informasi sumber](03-risiko-saya/peta-risiko.md)
- [Alarm dan laporan warga](03-risiko-saya/alarm-darurat.md)

### 04 · Lingkar Keluarga

- [Membuat lingkar dan mengelola undangan](04-lingkar-keluarga/manajemen-lingkar.md)
- [Permintaan bergabung dan wewenang pengelola](04-lingkar-keluarga/manajemen-anggota.md)
- [Peta anggota, titik tetap dan penyimpanan offline](04-lingkar-keluarga/pelacakan-lokasi.md)
- [Check-in dan laporan kondisi](04-lingkar-keluarga/check-in.md)

### 05 · Radar Evakuasi

- [Pemilihan gunung, filter dan detail warga](05-radar-evakuasi/radar-operator.md)
- [Kunci privasi radar](05-radar-evakuasi/akses-koordinat.md)
- [Latihan evakuasi dan penghentian](05-radar-evakuasi/simulasi-evakuasi.md)

### 06 · Rekomendasi dan PIC

- [Dari MAGMA ke antrean PIC](06-rekomendasi-pic/sumber-data.md)
- [Pemilihan PIC dan pemilik tiap poin](06-rekomendasi-pic/mesin-penugasan.md)
- [Usulan AI, aturan lokal dan permintaan ulang](06-rekomendasi-pic/ai-dan-fallback.md)
- [Daftar, filter dan ekspor](06-rekomendasi-pic/antrean-pic.md)
- [Detail dan penyuntingan penugasan](06-rekomendasi-pic/detail-penugasan.md)
- [Konfirmasi, konflik versi dan peninjauan ulang](06-rekomendasi-pic/persetujuan.md)
- [Portal instansi dan tindak lanjut](06-rekomendasi-pic/portal-instansi.md)
- [Beban aktif dan target waktu tindak lanjut](06-rekomendasi-pic/kapasitas-dan-sla.md)
- [Daftar instansi dan kapasitas](06-rekomendasi-pic/manajemen-instansi.md)
- [Riwayat tindakan dan jejak audit](06-rekomendasi-pic/riwayat-aktivitas.md)

### 07 · Map Gunung Api 3D

- [Daftar, detail dan mode data 3D](07-map-3d/sumber-data.md)
- [Siklus peta, kamera dan pemilihan gunung](07-map-3d/rendering-peta.md)
- [Terrain, DEM dan cache tile](07-map-3d/terrain-dan-elevasi.md)
- [Pembentukan butiran asap](07-map-3d/visualisasi-asap.md)
- [Koridor arah abu](07-map-3d/visualisasi-abu.md)
- [Riwayat, visual dan observatorium](07-map-3d/timeline.md)
- [Mode hemat GPU dan animasi](07-map-3d/optimasi-gpu.md)

### 08 · Administrasi sistem

- [Sesi dan pengelolaan akun](08-administrasi/manajemen-operator.md)
- [Matriks otorisasi](08-administrasi/hak-akses.md)
- [Kesehatan API dan antrean](08-administrasi/monitoring-sistem.md)

### 09 · Pemeliharaan

- [Diagnosis berdasarkan gejala](09-maintenance/troubleshooting.md)
- [Pengujian dan pemeriksaan regresi](09-maintenance/testing.md)
- [Panduan menemukan pengaturan](09-maintenance/modifikasi-manual.md)
- [Build, gateway dan verifikasi rilis](09-maintenance/deployment.md)

### 10 · Roadmap pengembangan

- [Akun khusus instansi](10-roadmap/akun-instansi.md)
- [Konfirmasi penerimaan oleh instansi](10-roadmap/konfirmasi-pic.md)
- [Progres, penyelesaian dan dampak pada kuota](10-roadmap/monitoring-progres.md)

## Pemeliharaan panduan

Saat mengubah perilaku, perbarui halaman modul, contoh input dan skenario regresi dalam perubahan yang sama. Cocokkan [kontrak API](../unified_api_contract.md), [skema](../unified_database_schema.md), [desain](../design_system_magma_geohazard_google_stitch.md) serta [daftar pekerjaan](../../TASK.md). Jika ada perbedaan, catat perilaku aktual dan ajukan keputusan desain secara terpisah.
