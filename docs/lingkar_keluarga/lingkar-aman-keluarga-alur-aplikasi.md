# Alur Aplikasi — Fitur Lingkar Aman Keluarga

**Aplikasi:** **VULKAS** — Portal Warga (PWA) · **Versi:** 1.1 (Sinkron Ekosistem, 11 Des 2026)
**Untuk:** perancangan UI/UX. Dokumen ini mengatur **alur, isi layar, aksi, dan kondisi** untuk tab **Lingkar Keluarga** di dalam Portal Warga (`/`), berdampingan dengan tab **Risiko Saya**, **Peta 3D**, dan **Rekomendasi** sesuai [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md). Tata letak, warna, tipografi, dan komponen visual mengikuti [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md).

Rujukan: nomor use case (UC-xx) dari `usecase-lingkar-aman-keluarga.puml`. Detail teknis ada di [lingkar-aman-keluarga-technical-spec.md](file:///home/dns/Projects/magma/docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md).

---

## 1. Prinsip UX

1. **Tanpa akun.** Pengguna hanya mengenal "kode keluarga" dan "nama panggilan". Jangan munculkan istilah akun, login, sesi, atau token.
2. **Bahasa sehari-hari.** Pengguna sasaran adalah warga lereng gunung, petani, dan lansia. Gunakan kalimat pendek dan hindari istilah teknis. Istilah kebencanaan (KRB, awan panas, lahar) boleh tampil, tetapi bisa diketuk untuk melihat penjelasannya (fitur glosarium).
3. **Ketuk, bukan ketik.** Sediakan pilihan siap pakai (nama panggilan, label tempat, status keselamatan). Mengetik hanya untuk kode keluarga, yang bisa terisi otomatis lewat tautan undangan.
4. **Satu keputusan per layar** untuk alur penting (bergabung, persetujuan, status darurat).
5. **Selalu jujur soal umur data.** Setiap lokasi, status gunung, dan rekomendasi menampilkan kapan datanya diperbarui.
6. **Sistem tidak memberi vonis.** Aplikasi hanya menampilkan fakta terukur (jarak, radius resmi, KRB, kerentanan). Kata **"Aman"** hanya muncul sebagai status yang **dilaporkan orang**, selalu bersama nama pelapor dan waktunya.
7. **Atribusi wajib.** Setiap layar yang menampilkan status gunung atau risiko memuat: *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."* Ini syarat lomba.

---

## 2. Peran Pengguna

| Peran | Siapa | Bisa apa |
|---|---|---|
| **Calon anggota** | Orang yang belum terhubung ke lingkar di perangkat ini | Membuat lingkar, mengajukan bergabung, mengajukan pindah HP, mencoba cek titik (simulasi) |
| **Anggota** | Anggota keluarga yang sudah disetujui | Melihat peta lingkar, berbagi lokasi, check-in, melapor status, menandai "bersama saya", mengelola titik tetap, membagikan ringkasan, keluar dari lingkar |
| **Pengelola Lingkar** (★) | Pembuat lingkar dan anggota yang dijadikan pengelola. Tetap anggota keluarga biasa | Semua kemampuan anggota, ditambah menyetujui atau menolak permintaan, mengundang, menambah pengelola, mengeluarkan anggota, mengganti kode, membubarkan lingkar |

---

## 3. Peta Navigasi

```mermaid
flowchart TD
    Start([Buka aplikasi]) --> Cek{Perangkat terhubung\nke lingkar?}

    Cek -- Tidak --> S01[S-01 Beranda Awal]
    Cek -- Menunggu persetujuan --> S05[S-05 Menunggu Persetujuan]
    Cek -- Ya --> Darurat{Mode Darurat\naktif & belum lapor?}
    Cek -- Sesi dicabut --> S20[S-20 Perangkat Tidak Terhubung]

    Darurat -- Ya --> S18[S-18 Laporan Kondisi Darurat]
    Darurat -- Tidak --> S07[S-07 Peta Lingkar]
    S18 --> S07

    S01 --> S02[S-02 Buat Lingkar]
    S01 --> S04[S-04 Gabung Lingkar]
    S01 --> S19[S-19 Cek Titik / Simulasi]
    S02 --> S06[S-06 Izin Lokasi] --> S03[S-03 Undang Keluarga] --> S07
    S04 --> S05
    S05 -- Disetujui --> S06b[S-06 Izin Lokasi] --> S07
    S05 -- Ditolak / kedaluwarsa --> S01
    S20 --> S04

    S07 --> S08[S-08 Detail Anggota]
    S07 --> S09[S-09 Check-in]
    S07 --> S10[S-10 Status Keselamatan]
    S07 --> S12[S-12 Titik Tetap]
    S07 --> S14[S-14 Permintaan Bergabung ★]
    S07 --> S15[S-15 Pengaturan Lingkar]
    S07 --> S16[S-16 Bagikan Ringkasan]
    S08 --> S11[S-11 Tandai Bersama Saya]
    S08 --> S10
    S08 --> S17[S-17 Rekomendasi Resmi]
    S12 --> S13[S-13 Tambah / Ubah Titik]
    S15 --> S03
    S15 --> S14
```

---

## 4. Daftar Layar

Format tiap layar: **Tujuan · Isi · Aksi · Kondisi khusus**. Urutan isi menunjukkan prioritas informasi, bukan tata letak.

### S-01 Beranda Awal
- **Tujuan:** titik masuk untuk perangkat yang belum terhubung ke lingkar.
- **Isi:** penjelasan singkat fitur (1–2 kalimat), misalnya *"Pantau keselamatan keluarga berdasarkan data resmi gunung api."*
- **Aksi:**
  - **Buat Lingkar Keluarga**, menuju S-02
  - **Gabung dengan Kode**, menuju S-04
  - **Cek Risiko Suatu Tempat**, menuju S-19 (tanpa bergabung)
- **Kondisi:** kalau dibuka dari tautan undangan `/j/{kode}`, layar ini dilewati dan langsung ke S-04 dengan kode terisi.

### S-02 Buat Lingkar (UC-01)
- **Isi dan input:**
  - Nama lingkar, misalnya "Keluarga Suryo"
  - Nama panggilan Anda, dengan pilihan: **Ayah · Ibu · Kakek · Nenek · Anak · Lainnya**. "Anak" wajib ditambah nama, misalnya "Anak – Rina". "Lainnya" diisi bebas
  - Centang persetujuan berbagi lokasi (teks di Bagian 7)
- **Aksi:** **Buat Lingkar**. Tombol aktif hanya kalau semua terisi dan persetujuan dicentang.
- **Setelah berhasil:** menuju S-06 (izin lokasi), lalu S-03.
- **Error:** koneksi gagal menampilkan pesan dan tombol coba lagi. Data form tidak hilang.

### S-03 Undang Keluarga (UC-19) ★
- **Isi:**
  - Kode keluarga dalam dua kelompok: **K7Q-2XM**
  - Penjelasan: *"Bagikan kode atau tautan ini hanya kepada anggota keluarga."*
- **Aksi:**
  - **Undang lewat WhatsApp:** membuka WhatsApp dengan pesan berisi tautan undangan
  - **Salin tautan**
  - **Lanjut ke peta**, menuju S-07
- **Catatan:** kode hanya terlihat oleh pengelola. Layar ini juga bisa dibuka dari S-15.

### S-04 Gabung Lingkar (UC-02, UC-18)
- **Input:**
  1. Kode keluarga (terisi otomatis dari tautan). Huruf kecil, spasi, dan tanda "-" diterima
  2. Nama panggilan, dengan pilihan yang sama seperti S-02
  3. Pilihan jenis:
     - ( ) **Saya anggota baru**
     - ( ) **Saya sudah pernah bergabung, ganti HP**
  4. Centang persetujuan berbagi lokasi
- **Aksi:** **Kirim Permintaan**, menuju S-05.
- **Error inline:**

| Kondisi | Pesan |
|---|---|
| Kode tidak ditemukan | *"Kode keluarga tidak ditemukan. Periksa lagi atau minta tautan undangan."* |
| Anggota baru, nama sudah dipakai | *"Nama 'Ayah' sudah ada di lingkar ini. Kalau Anda ganti HP, pilih 'Saya sudah pernah bergabung'."* Pilihan jenis bisa langsung diganti |
| Ganti HP, nama tidak ada | *"Nama 'Bapak' tidak ada di lingkar ini. Coba nama lain, atau gabung sebagai anggota baru."* |
| Permintaan pindah HP untuk nama itu sudah ada | *"Permintaan untuk Ayah sudah dikirim, tunggu persetujuan pengelola."* |
| Lingkar penuh (10 anggota) | *"Lingkar ini sudah penuh."* |
| Terlalu banyak percobaan | *"Terlalu banyak percobaan. Coba lagi beberapa menit lagi."* |

- **Catatan privasi:** calon anggota **tidak pernah** melihat daftar nama anggota lingkar.

### S-05 Menunggu Persetujuan
- **Isi:**
  - Nama lingkar yang dituju
  - Kode verifikasi besar, disertai instruksi: *"Sebutkan angka **47** ke pengelola lingkar."*
  - Status: *"Menunggu persetujuan pengelola…"* (diperbarui otomatis tiap beberapa detik)
  - Batas waktu: *"Permintaan berlaku 24 jam."*
- **Aksi:**
  - **Kabari pengelola lewat WhatsApp:** pesan siap kirim *"Saya sudah minta bergabung di Lingkar Aman, kode saya 47. Tolong disetujui."*
  - **Batalkan permintaan**, kembali ke S-01
- **Perubahan status:**
  - Disetujui: pesan singkat *"Anda sudah bergabung di Keluarga Suryo"*, lalu S-06, lalu S-07
  - Ditolak: *"Permintaan Anda ditolak pengelola."* dengan tombol kembali ke S-01
  - Kedaluwarsa: *"Permintaan sudah kedaluwarsa. Silakan ajukan lagi."* dengan tombol ke S-04

### S-06 Izin Lokasi (layar pengantar)
- **Tujuan:** menjelaskan alasan sebelum browser memunculkan dialog izin. Pengguna yang paham alasannya lebih mungkin mengizinkan.
- **Isi:** *"Lokasi Anda dipakai untuk menghitung jarak ke gunung api dan zona bahaya, dan hanya terlihat oleh keluarga di lingkar ini. Lokasi dikirim saat aplikasi dibuka."*
- **Aksi:**
  - **Izinkan Lokasi:** memunculkan dialog izin browser, lalu lanjut
  - **Nanti saja:** lanjut tanpa GPS (check-in manual lewat titik tetap)
- **Kondisi:** kalau izin sudah pernah diberikan, layar ini dilewati.

### S-07 Peta Lingkar (layar utama)
- **Area banner** di atas peta. Bisa lebih dari satu, urutan prioritas di Bagian 6.
- **Peta berisi:**
  - Pin setiap anggota (nama panggilan dan penanda umur lokasi)
  - Pin titik tetap (Rumah, Ladang, Sekolah)
  - Penanda puncak gunung terkait
  - Lingkaran radius larangan resmi (kalau terbaca dari rekomendasi)
  - Atribusi peta *"© OpenStreetMap contributors"*
- **Daftar anggota** (bisa berupa panel atau daftar), per anggota:
  1. Nama panggilan dan ★ kalau pengelola
  2. **Status baku**, misalnya *"6,8 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB II • Kerentanan Longsor: Rendah"*
  3. Status keselamatan yang dilaporkan, kalau ada: *"Aman — dilaporkan Ibu, 10.40"*
  4. Umur lokasi: *"baru saja"*, *"12 menit lalu"*, *"2 hari lalu"*
  5. Peringatan sektor, kalau ada (diawali ⚠)
- **Ringkasan gunung terkait:** nama gunung, level resmi (misalnya *"Level III (Siaga) sejak 15 Jul 2026"*), dan tanggal rekomendasi.
- **Aksi utama:**
  - **Check-in**, menuju S-09
  - **Lapor Kondisi**, menuju S-10
- **Aksi lain:** Titik Tetap (S-12), Bagikan Ringkasan (S-16), Pengaturan (S-15). Untuk pengelola: Permintaan Bergabung (S-14), dengan penanda jumlah.
- **Footer atribusi** (wajib).
- **Kondisi:**
  - Anggota yang tidak berbagi lokasi tampil sebagai *"Lokasi tidak dibagikan"*.
  - Lokasi lebih dari 24 jam ditampilkan dengan gaya "data lama" sesuai style tim.
  - Kalau hanya ada pembuat lingkar, tampilkan ajakan **Undang Keluarga** (ke S-03).
  - Lokasi terkirim otomatis saat layar ini dibuka, jadi tidak ada aksi yang perlu dilakukan pengguna.

### S-08 Detail Anggota
- **Isi:**
  1. Nama panggilan, peran, dan terakhir aktif
  2. Sumber lokasi: *"Lokasi GPS"*, *"Check-in di Ladang"*, *"Bersama Ibu"*, atau *"Lokasi tidak dibagikan"*, beserta waktunya
  3. Status keselamatan, pelapor, dan waktunya
  4. **Profil risiko titik:**
     - Wilayah (kabupaten/kota, provinsi)
     - Gunung terkait, jarak dari puncak, dan arah (misalnya "tenggara")
     - Radius larangan resmi dan posisi di dalam atau di luar radius. Kalau tidak terbaca: *"Radius larangan: lihat rekomendasi resmi"*
     - Peringatan sektor, misalnya *"⚠ Berada di arah tenggara ≤ 13 km dari puncak — periksa rekomendasi resmi (Besuk Kobokan)."*
     - Level KRB beserta keterangannya
     - Catatan pemodelan, kalau ada (misalnya pemodelan lahar), ditampilkan dengan disclaimer aslinya dan dibedakan dari KRB
     - Kerentanan gerakan tanah
     - Kelas rawan gempa
  5. Waktu data dan atribusi
- **Aksi:**
  - **Lihat Rekomendasi Resmi**, menuju S-17
  - **Tandai bersama saya**, menuju S-11 (dengan anggota ini terpilih)
  - **Laporkan kondisi anggota ini**, menuju S-10 (dengan anggota ini terpilih)
  - ★ Pengelola: **Jadikan pengelola**, **Keluarkan dari lingkar** (dengan konfirmasi)

### S-09 Check-in (UC-04)
- **Pilihan:**
  - **Kirim lokasi saya sekarang** (GPS)
  - **Saya di…** daftar titik tetap: Rumah, Ladang, Sekolah, dan seterusnya
- **Hasil:** konfirmasi singkat *"Check-in terkirim, 10.42"*, lalu kembali ke S-07.
- **Kondisi:**
  - Izin GPS ditolak: pilihan GPS dinonaktifkan dengan keterangan *"Izin lokasi belum diberikan"*, dan pilihan titik tetap tetap tersedia.
  - Belum ada titik tetap: tampilkan ajakan *"Tambahkan tempat seperti Rumah atau Ladang"* (ke S-13).
  - Offline: *"Check-in disimpan dan akan dikirim saat sinyal kembali."*

### S-10 Lapor Kondisi / Status Keselamatan (UC-05)
- **Isi:** untuk siapa laporan ini. Default **Saya sendiri**, bisa diganti ke anggota lain.
- **Pilihan** (satu ketukan langsung terkirim):
  - **Aman**
  - **Sedang Mengungsi**
  - **Butuh Bantuan**
- **Hasil:** *"Status terkirim: Aman, 10.42"*.
- **Catatan:** tidak ada kolom teks bebas.

### S-11 Tandai Bersama Saya (UC-06)
- **Isi:** daftar anggota lain dengan pilihan centang.
- **Aksi:** **Simpan**. Posisi anggota yang dicentang akan mengikuti lokasi Anda sampai mereka mengirim lokasi sendiri.
- **Hasil di peta:** *"Kakek — bersama Rina"*.

### S-12 Titik Tetap (UC-08)
- **Isi:** daftar titik (label dan status baku singkat per titik, misalnya *"Ladang — 4,2 km dari puncak, di dalam radius larangan 5 km"*).
- **Aksi:** tambah (ke S-13), ketuk titik untuk mengubah atau menghapus.
- **Batas:** maksimal 10 titik per lingkar.

### S-13 Tambah / Ubah Titik
- **Input:**
  - Label, dengan pilihan **Rumah · Ladang · Sekolah · Kebun · Lainnya**
  - Posisi: **Pakai lokasi saya sekarang** atau **Pilih di peta** (ketuk peta)
- **Pratinjau:** profil risiko titik muncul sebelum disimpan.
- **Aksi:** **Simpan**, **Hapus** (dengan konfirmasi saat mengubah).

### S-14 Permintaan Bergabung (UC-11) ★
- **Isi:** kartu per permintaan.

**Anggota baru:**
```
Mbak Rina ingin bergabung
Kode di HP-nya: 47 · Android · Chrome · 09.52
[ Tolak ]   [ Setujui ]
```
**Pindah HP:**
```
Ayah minta pindah ke HP baru
Kode di HP-nya: 47 · Android · Chrome · 09.52
HP lama Ayah akan dikeluarkan.
⚠ HP lama Ayah masih aktif 5 menit lalu.     ← hanya bila berlaku
[ Tolak ]   [ Setujui ]
```
- **Petunjuk singkat:** *"Pastikan kode di HP mereka sama sebelum menyetujui."*
- **Kondisi:**
  - Tidak ada permintaan: *"Belum ada permintaan."*
  - Pengelola tidak bisa menyetujui permintaan pindah HP atas namanya sendiri: tombol Setujui dinonaktifkan dengan keterangan *"Minta pengelola lain menyetujui."*

### S-15 Pengaturan Lingkar
- **Isi untuk semua anggota:**
  - Nama lingkar dan daftar anggota (peran ★, terakhir aktif)
  - Info privasi: *"Nama lingkar, daftar anggota keluarga, dan titik tempat keluarga hanya terlihat oleh anggota lingkar ini. Jejak perjalanan dihapus dalam 24 jam (disimpan lebih lama saat gunung meningkat aktivitasnya). Pemetaan keselamatan darurat di Pusdalops hanya memakai titik perangkat anonim sesuai persetujuan lokasi perangkat."*
  - **Keluar dari lingkar** (dengan konfirmasi)
- **Tambahan untuk ★ pengelola:**
  - **Undang Keluarga** (ke S-03)
  - **Permintaan Bergabung** (ke S-14)
  - **Tambah Pengelola:** pilih anggota
  - **Ganti Kode Keluarga** (dengan konfirmasi: *"Kode lama tidak bisa dipakai lagi."*)
  - **Bubarkan Lingkar** (konfirmasi dua langkah: *"Semua data lingkar akan dihapus."*)
- **Kondisi:**
  - Pengelola terakhir menekan Keluar padahal masih ada anggota: *"Tunjuk pengelola lain dulu sebelum keluar."* dengan pintasan ke Tambah Pengelola.

### S-16 Bagikan Ringkasan (UC-09)
- **Isi:** pratinjau teks ringkasan (tanpa koordinat):
```
Lingkar Aman — Keluarga Suryo (per 11 Des 2026, 10.55 WIB)
• Ayah — 6,8 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB II • Kerentanan Longsor: Rendah (lokasi 5 menit lalu)
• Ibu — Aman (dilaporkan 10.40)
Sumber: MAGMA Indonesia, PVMBG — G. Semeru Level III (Siaga) sejak 15 Jul 2026; rekomendasi VAR 4 Des 2026.
Aplikasi ini bukan kanal peringatan resmi PVMBG.
```
- **Aksi:** **Kirim ke WhatsApp**, **Salin teks**.

### S-17 Rekomendasi Resmi
- **Isi:**
  - Teks rekomendasi PVMBG apa adanya, utuh tanpa diubah
  - Sumber (VAR atau Informasi Letusan), nomor atau waktu terbit, dan nama gunung
  - Tautan ke halaman MAGMA Indonesia
  - Atribusi
- **Catatan:** istilah teknis di teks bisa diketuk untuk membuka glosarium (fitur terpisah).

### S-18 Laporan Kondisi Darurat
- **Muncul otomatis** saat aplikasi dibuka ketika Mode Darurat aktif dan pengguna belum melapor sejak mode itu aktif.
- **Isi:**
  - *"Aktivitas G. Semeru meningkat (Informasi Letusan 05 Des 2026, 12.39 WIB)."*
  - *"Bagaimana kondisi Anda?"*
- **Aksi** (satu ketukan): **Aman** · **Sedang Mengungsi** · **Butuh Bantuan**. Lokasi ikut terkirim otomatis.
- **Aksi sekunder:** **Lihat Rekomendasi Resmi** (S-17), **Nanti** (ke S-07; banner darurat tetap tampil).

### S-19 Cek Titik / Simulasi
- **Tujuan:** mengecek profil risiko lokasi mana pun tanpa bergabung ke lingkar. Bisa juga dibuka dari S-07.
- **Interaksi:** ketuk peta, lalu kartu profil risiko muncul (isi sama seperti bagian profil risiko di S-08).
- **Catatan:** tidak ada yang disimpan dan tidak terlihat oleh siapa pun.

### S-20 Perangkat Tidak Terhubung
- **Muncul saat** sesi perangkat dicabut, karena:
  - dikeluarkan pengelola
  - pemiliknya pindah ke HP lain
  - lingkar dibubarkan
  - tidak aktif lebih dari 30 hari
- **Isi:** *"Perangkat ini sudah tidak terhubung ke lingkar keluarga."* Data lingkar yang tersimpan di perangkat dihapus.
- **Aksi:** **Gabung lagi** (ke S-04), **Ke beranda** (ke S-01).

---

## 5. Alur Pengguna

### F-01 Pengelola membuat lingkar dan mengundang keluarga
1. S-01: ketuk **Buat Lingkar Keluarga**.
2. S-02: isi nama lingkar, pilih "Ayah", centang persetujuan, lalu **Buat Lingkar**.
3. S-06: **Izinkan Lokasi**.
4. S-03: **Undang lewat WhatsApp** ke grup keluarga.
5. S-07: peta tampil dengan posisi Ayah dan ajakan menambah pengelola.

### F-02 Anggota baru bergabung lewat tautan undangan
1. Ketuk tautan di WhatsApp, lalu S-04 terbuka dengan kode terisi.
2. Pilih "Ibu", pilih **Saya anggota baru**, centang persetujuan, lalu **Kirim Permintaan**.
3. S-05: angka 47 tampil. Ketuk **Kabari pengelola lewat WhatsApp**.
4. Pengelola menyetujui (F-04), lalu S-05 otomatis berubah.
5. S-06: izin lokasi, lalu S-07.

### F-03 Anggota ganti HP
1. Di HP baru, buka tautan undangan atau ketik kode di S-04.
2. Pilih "Ayah" dan **Saya sudah pernah bergabung, ganti HP**, lalu **Kirim Permintaan**.
3. S-05: angka verifikasi tampil. Kabari pengelola lain, misalnya Ibu.
4. Ibu menyetujui (F-04). Data Ayah (lokasi terakhir, titik tetap, status) langsung muncul di HP baru.
5. Kalau HP lama Ayah ditemukan dan dibuka, yang tampil adalah S-20.

```mermaid
sequenceDiagram
    actor A as Ayah (HP baru)
    participant App as Aplikasi
    actor I as Ibu (Pengelola)
    A->>App: S-04 Kode + "Ayah" + "ganti HP"
    App-->>A: S-05 "Sebutkan angka 47"
    A->>I: WhatsApp / telepon: "angkanya 47"
    App-->>I: S-07 banner "1 permintaan" → S-14
    I->>App: Cocokkan 47 → Setujui
    App-->>A: S-07 data Ayah tampil di HP baru
    App-->>App: Sesi HP lama dicabut (→ S-20 bila dibuka)
```

### F-04 Pengelola menyetujui atau menolak permintaan
1. S-07 menampilkan banner *"Ada 1 permintaan bergabung"*, atau pengelola menerima pesan WhatsApp dari calon.
2. Pengelola membuka S-14 dan membaca kartu permintaan.
3. Kalau ragu, pengelola menghubungi orangnya dan mencocokkan angka verifikasi.
4. **Setujui**: kartu hilang, dan anggota muncul di daftar (atau datanya pindah ke HP baru). **Tolak**: kartu hilang, dan calon melihat pesan ditolak.

### F-05 Penggunaan sehari-hari
1. Warga membuka aplikasi sebelum berangkat ke ladang.
2. Lokasi terkirim otomatis tanpa aksi apa pun, lalu S-07 tampil.
3. Warga melihat status gunung terkait dan status anggota lain.
4. Selama aplikasi terbuka, lokasi diperbarui saat berpindah ±200 m atau setiap 5 menit.
5. Aplikasi ditutup. Keluarga melihat lokasi terakhir beserta umurnya.

### F-06 Check-in manual (termasuk tanpa izin GPS)
1. S-07: ketuk **Check-in**, lalu S-09.
2. Pilih **Kirim lokasi saya sekarang**, atau **Saya di Ladang**.
3. Konfirmasi tampil, lalu kembali ke S-07.
   - Tanpa izin GPS, hanya pilihan titik tetap yang aktif.
   - Saat offline, check-in disimpan dan dikirim nanti.

### F-07 Melihat kondisi anggota
1. S-07: ketuk anggota di daftar atau pin di peta, lalu S-08.
2. Baca profil risiko, status keselamatan, dan umur data.
3. Kalau perlu, buka **Lihat Rekomendasi Resmi** (S-17).

### F-08 Mode Darurat
1. Data resmi menunjukkan aktivitas gunung meningkat (level naik, ada informasi letusan, atau VONA oranye/merah), dan lingkar berada dalam radius terdampak.
2. Semua anggota yang membuka aplikasi langsung melihat S-18.
3. Anggota mengetuk salah satu status. Lokasi ikut terkirim, lalu S-07 tampil.
4. Di S-07, banner darurat tetap tampil selama mode aktif. Daftar anggota menonjolkan status keselamatan dan umur lokasi. Anggota yang belum melapor ditandai *"Belum melapor"*.
5. Anggota bisa melaporkan untuk anggota lain (S-10) atau menandai "bersama saya" (S-11), misalnya untuk kakek yang tidak membawa HP.
6. Anggota yang belum melapor tetap tampil dengan lokasi terakhir dan titik tetapnya. Contoh: *"Ayah — belum melapor · lokasi terakhir 2 hari lalu · Tempat biasa: Ladang (di dalam radius larangan 5 km)"*.
7. Bagikan ringkasan ke posko atau keluarga lewat S-16.

```mermaid
flowchart LR
    A[Data resmi: aktivitas\ngunung meningkat] --> B[Mode Darurat aktif\nuntuk lingkar terdampak]
    B --> C[Anggota membuka aplikasi]
    C --> D[S-18 Laporan Kondisi]
    D -->|Aman / Mengungsi /\nButuh Bantuan| E[S-07 dengan banner darurat]
    E --> F[Lapor untuk anggota lain\nS-10 / S-11]
    E --> G[Bagikan ringkasan\nS-16]
```

### F-09 Offline
1. Sinyal hilang: S-07 tetap menampilkan data terakhir dengan banner *"Mode offline — data per 10.40"*.
2. Check-in dan status keselamatan tetap bisa dilakukan dan disimpan di perangkat.
3. Sinyal kembali: data terkirim otomatis, banner hilang, dan data diperbarui.

### F-10 Kelola titik tetap
1. S-07, lalu S-12, lalu **Tambah**, lalu S-13.
2. Pilih label "Ladang", lalu **Pilih di peta** dan ketuk lokasi ladang.
3. Lihat pratinjau profil risiko, lalu **Simpan**.

### F-11 Kelola lingkar ★
- **Tambah pengelola:** S-15, Tambah Pengelola, pilih "Ibu", konfirmasi.
- **Keluarkan anggota:** S-08 anggota itu, Keluarkan, konfirmasi. Perangkat anggota tersebut akan menampilkan S-20.
- **Ganti kode** (misalnya kode tersebar ke orang luar): S-15, Ganti Kode Keluarga, konfirmasi, lalu bagikan kode atau tautan baru lewat S-03.
- **Bubarkan:** S-15, Bubarkan Lingkar, konfirmasi dua langkah. Semua perangkat anggota akan menampilkan S-20.

---

## 6. Banner di S-07

Kalau lebih dari satu kondisi berlaku, tampilkan sesuai urutan prioritas ini. Desain boleh menampilkan satu banner utama dan menyembunyikan sisanya di balik penanda.

| Prioritas | Kondisi | Teks | Aksi |
|---|---|---|---|
| 1 | Mode Darurat aktif | *"Aktivitas G. Semeru meningkat. Laporkan kondisi Anda."* | Lapor Kondisi (S-10) |
| 2 | Offline | *"Mode offline — data per {waktu}."* | — |
| 3 | Izin lokasi ditolak | *"Lokasi tidak dibagikan. Anda tetap bisa check-in dengan memilih tempat."* | Check-in (S-09) |
| 4 | ★ Ada permintaan bergabung | *"Ada {n} permintaan bergabung."* | Lihat (S-14) |
| 5 | ★ Hanya 1 pengelola dan ≥ 2 anggota | *"Tambahkan satu pengelola lagi agar lingkar tetap bisa dikelola jika HP Anda hilang."* | Tambah Pengelola (S-15) |
| 6 | Aplikasi belum dipasang di layar utama | *"Pasang aplikasi di layar utama agar data tetap tersimpan dan bisa dibuka tanpa sinyal."* | Pasang |

---

## 7. Teks Baku

| Konteks | Teks |
|---|---|
| Persetujuan berbagi lokasi (S-02, S-04) | *"Data keluarga dan tempat penting di lingkar ini hanya terlihat oleh anggota lingkar saya. Jejak perjalanan dihapus dalam 24 jam; saat gunung di dekat saya meningkat aktivitasnya, data disimpan lebih lama demi keselamatan."* |
| Footer atribusi | *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."* |
| Status baku | *"{Nama} — {jarak} km dari puncak G. {Gunung}, {di dalam/di luar} radius larangan {r} km • KRB {I/II/III} • Kerentanan Longsor: {kelas}"* |
| Radius tidak terbaca | *"Radius larangan: lihat rekomendasi resmi"* |
| Di luar KRB | *"Di luar KRB terpetakan"* |
| Longsor tidak terpetakan | *"Kerentanan Longsor: tidak terpetakan"* |
| Peringatan sektor | *"⚠ Berada di arah {sektor} ≤ {r} km dari puncak — periksa rekomendasi resmi ({nama sungai})."* |
| Check-in titik tetap | *"{Nama} — check-in di {Ladang}"* |
| Bersama anggota lain | *"{Nama} — bersama {Nama pelapor}"* |
| Status keselamatan | *"{Aman/Sedang Mengungsi/Butuh Bantuan} — dilaporkan {pelapor}, {jam}"* |
| Belum melapor (Mode Darurat) | *"Belum melapor · lokasi terakhir {waktu}"* |
| Lokasi tidak dibagikan | *"Lokasi tidak dibagikan"* |
| Umur lokasi | *"baru saja"* (< 1 menit) · *"{n} menit lalu"* · *"{n} jam lalu"* · *"{n} hari lalu"* |
| Data bahaya belum tersedia | *"Data bahaya untuk titik ini belum tersedia. Coba lagi nanti."* |

Format angka Indonesia: `6,8 km`, jam `10.42`, tanggal `11 Des 2026`.

**Kata yang tidak boleh dipakai sistem** sebagai hasil hitungan: "Aman", "Bahaya", "Zona merah", "Harus mengungsi". "Aman" hanya boleh muncul sebagai status yang dilaporkan seseorang.

---

## 8. Kondisi Umum di Semua Layar

| Kondisi | Perilaku |
|---|---|
| Memuat | Tampilkan data tersimpan terakhir (kalau ada) sambil memuat. Hindari layar kosong |
| Gagal jaringan | Pesan singkat dan tombol coba lagi. Input pengguna tidak hilang |
| Offline | Banner offline dan data tersimpan dengan waktunya. Aksi lapor tetap bisa dilakukan |
| Data lama | Lokasi > 15 menit diberi label waktu relatif. > 24 jam diberi gaya "data lama". Status gunung selalu disertai "sejak {tanggal}" |
| Sesi dicabut | Langsung ke S-20 dan hapus data lingkar di perangkat |
| Aksi berisiko (keluarkan, ganti kode, keluar, bubarkan) | Selalu ada konfirmasi. Bubarkan memakai konfirmasi dua langkah |
| Lansia atau pengguna baru | Satu aksi utama per layar. Teks instruksi selalu terlihat, bukan hanya ikon |

---

## 9. Pemetaan Layar ke Use Case

| Layar | Use case |
|---|---|
| S-02, S-03 | UC-01, UC-19 |
| S-04, S-05 | UC-02, UC-18 |
| S-06, S-07 | UC-03, UC-07 |
| S-08 | UC-07, UC-12, UC-20 |
| S-09 | UC-04 |
| S-10, S-18 | UC-05, UC-16 (Mode Darurat) |
| S-11 | UC-06 |
| S-12, S-13 | UC-08 |
| S-14 | UC-11 |
| S-15 | UC-10, UC-12, UC-13, UC-14, UC-20 |
| S-16 | UC-09 |
| S-17 | Rekomendasi resmi (atribusi dan verifikasi) |
| S-19 | Mode simulasi (fitur pendukung) |
| S-20 | Akibat UC-10, UC-11 (pindah HP), UC-12, UC-14, UC-22 |
