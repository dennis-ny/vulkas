# Re-layout Desktop — Dashboard Pusdalops VULKAS

**Aplikasi:** **VULKAS** · Dashboard Pusdalops (`/operator`) · **Versi:** 1.0 (12 Des 2026)
**Untuk:** refactoring layout UI di layar laptop dan desktop (desainer dan coding agent).

Dokumen ini **hanya** mengatur penempatan dan perilaku tampilan di layar ≥ 768 px. Alur, isi layar, teks baku, dan aturan bisnis tetap mengikuti:

- `pic-dispatch-alur-aplikasi.md` dan `pic-dispatch-technical-spec.md` (layar S-xx)
- `radar-evakuasi-alur-aplikasi.md` dan `radar-evakuasi-technical-spec.md` (layar R-xx)
- `design_system_magma_geohazard_google_stitch.md` (warna, tipografi, komponen)
- `relayout-mobile-dashboard-pusdalops.md` (aturan dan komponen yang dipakai bersama)

Kalau dokumen ini bertentangan dengan dokumen alur atau spesifikasi teknis soal isi atau aturan, dokumen alur dan spesifikasi teknis yang berlaku.

> **Urutan tahap.** Dokumen ini dikerjakan **setelah** refactor mobile selesai. Kriteria AC-M-07 di dokumen mobile ("layout ≥ 768 px tidak berubah") hanya berlaku selama tahap mobile.

---

## 1. Tujuan

Operator di posko atau ruang Pusdalops memantau dalam waktu lama dari laptop atau layar besar. Layout desktop harus:

1. **Memuat semua informasi penting dalam satu layar** tanpa scroll halaman.
2. **Menjadikan peta sebagai pusat** layar Radar.
3. **Mempercepat persetujuan PIC**: daftar dan detail terlihat berdampingan, tanpa pindah halaman.
4. **Konsisten dengan versi mobile**: aturan banner, format baris, urutan daftar, dan gaya status sama.

**Uji sekali pandang.** Di laptop 1366 × 768 (area browser sekitar 1366 × 657), layar Radar menampilkan sekaligus tanpa scroll halaman:

1. Gunung terpilih dan status resmi MAGMA-nya
2. Pita simulasi (kalau drill aktif) dan peringatan gunung kritis
3. Empat angka statistik kawasan
4. Peta dengan tinggi minimal 400 px
5. Minimal 5 baris teratas Daftar Prioritas Penjangkauan
6. Atribusi MAGMA

---

## 2. Batasan

1. **Tidak ada fitur yang dihapus.** Bukti di Bagian 8.
2. **Hanya layout dan presentasi.** Tidak mengubah endpoint API, model data, aturan bisnis (R-xx, C-xx), jadwal polling, maupun kunci privasi radar di server.
3. **Layout mobile (< 768 px) tidak diatur di sini.** Lihat dokumen mobile.
4. **Kepatuhan tetap berlaku:** atribusi di setiap layar, disclaimer PIC, label Simulasi Latihan, prioritas penanganan hanya label internal, daftar kata yang tidak boleh dipakai.
5. **Teks rekomendasi resmi tampil utuh** di detail rekomendasi.
6. **Peta utama 2D.** Tampilan 3D hanya di tab 3D.
7. **Semua aksi bisa dijalankan dengan keyboard** (aturan aksesibilitas alur PIC Bagian 8).
8. **Di luar lingkup:** Portal Warga, fitur baru, peta sebaran semua rekomendasi.

### Breakpoint

| Nama | Lebar | Viewport acuan pengujian |
|---|---|---|
| Tablet | 768–1279 px | 1024 × 768 |
| Desktop | 1280–1599 px | 1366 × 768, 1280 × 720 |
| Layar lebar | ≥ 1600 px | 1920 × 1080 |

---

## 3. Kerangka Umum (semua tab)

### 3.1 Prinsip kerangka

1. **Lebar penuh.** Konten memenuhi lebar layar. Tidak ada container dengan lebar maksimum dan margin kosong di kiri-kanan.
2. **Tanpa scroll halaman** di tab Radar, Disposisi (Antrean), dan 3D. Tinggi area isi = `100dvh` − header − pita − banner − bilah atribusi. Yang di-scroll hanya panel di dalamnya.
3. **Bilah atribusi tetap** di bagian bawah layar, selalu terlihat.

### 3.2 Header (tinggi 56 px)

| Kiri | Kanan |
|---|---|
| Brand `VULKAS · Pusdalops` · tab **Radar Evakuasi** · **Disposisi Rekomendasi & PIC** · **Pantauan 3D** | Tombol **★ Simulasi Drill** (admin) · **chip status data** · **menu pengguna** (`Nama · Peran ▾`) |

- **Tombol ★ Simulasi Drill:** saat drill aktif, tombol menampilkan `Drill aktif · sisa 08.42`. Ketuk untuk membuka modal R-03 (mulai atau hentikan).
- **Chip status data:** sama dengan G-4 di dokumen mobile (`● Live` · `⚠ Data tidak terkini` · `○ Terputus`). Chip ini menggantikan indikator `Live SSE` di kartu pemilih gunung dan `LIVE API` di footer. Klik untuk membuka Status Sistem (S-10) sebagai drawer kanan.
- **Menu pengguna:** Status Sistem · ★ Kelola Operator · Portal Warga · Keluar. **Portal Warga** dan **Keluar** yang sekarang berdiri sendiri di header pindah ke menu ini.

### 3.3 Pita simulasi dan banner peringatan

- **Pita Simulasi Latihan** (tinggi 36 px): tampil di semua tab selama drill aktif, dengan teks baku dan sisa waktu. Admin bisa klik **Hentikan Drill**.
- **Banner peringatan gunung kritis** (tinggi 40 px, satu baris): hanya untuk **Level IV atau VEN baru yang nyata**. Kalau lebih dari satu, tampilkan satu dengan penanda `+n`.
- **Kalau pemicunya hanya drill**, banner merah **tidak ditampilkan**. Cukup pita simulasi. Ini memperbaiki kondisi sekarang: banner merah "PERINGATAN AKTIF" untuk gunung Level I (Normal) bisa terbaca seperti bahaya nyata.
- Maksimal **satu pita dan satu banner** tampil bersamaan.

### 3.4 Bilah atribusi (tinggi 32 px, tetap di bawah)

- Isi: *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."*
- Di tab Disposisi, ditambah disclaimer PIC baku: *"Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."* Boleh menjadi 2 baris.
- Teks harus **persis sama** dengan teks baku (Bagian 7 alur PIC). Lihat temuan T-01.

---

## 4. Tab Radar Evakuasi

### 4.1 Wireframe (desktop)

```
HEADER  VULKAS · Pusdalops | Radar · Disposisi · 3D | [Drill] [Live] [Admin v]
PITA    SIMULASI LATIHAN ... (hanya saat drill aktif)
BANNER  Level IV / VEN nyata, 1 baris, +n (tidak tampil kalau hanya drill)
------------------------------------------------------------------------------
KIRI (lebar fleksibel)                              | KANAN (400-440 px)
[G. Semeru · Level IV v] sejak 12 Des 2026  [3D] ⟳  | Daftar Prioritas (12)
 48 Total | 14 Dalam radius | 9 Rentan | 5 Butuh    | [chip status + angka]
----------------------------------------------------| [chip kategori]
                                                    | [Zona & kesegaran v]
PETA 2D (mengisi seluruh sisa tinggi)               | ● #A4F2 Lansia   3,8 km
                                                    |   Butuh bantuan · 4 mnt
                                                    | ● #9KD1 Umum     4,1 km
[Legenda v]                            [◎] [+] [-]  |   (scroll di dalam panel)
------------------------------------------------------------------------------
ATRIBUSI  Sumber: MAGMA Indonesia, PVMBG · Diperbarui ... · Aplikasi ini bukan ...
```

### 4.2 Bilah Kawasan (atas kolom kiri, tinggi ±120 px)

Menggantikan kartu pemilih gunung dan tiga kartu statistik besar.

- **Baris 1:** pemilih gunung (dropdown dengan kotak cari, urutan: drill aktif `[DRILL]`, lalu Level IV → I) · badge status resmi + tanggal "sejak" · badge `DRILL LEVEL IV` kalau aktif · lokasi gunung (teks kecil) · tombol **Buka Kontur 3D** · ⟳ segarkan.
- **Baris 2:** **empat** angka ringkas dalam satu baris: **Total** (≤ 30 km, 24 jam) · **Dalam radius larangan** · **Rentan** · **Butuh bantuan aktif**.
  - Tinggi kartu 64–72 px. Angka 28–32 px di kiri, label di sebelahnya.
  - Kartu *Butuh bantuan aktif* paling menonjol.
  - Saat ini hanya ada 3 kartu. Angka *Dalam radius larangan* yang sekarang berupa chip di atas peta dipindah ke sini, sesuai R-01 (4 kartu).

### 4.3 Peta (kolom kiri, sisa tinggi)

- Peta mengisi seluruh sisa tinggi kolom kiri. Minimal 400 px di 1366 × 768 saat pita dan banner sama-sama tampil.
- **Tidak ada chip ringkasan di atas peta.** Chip "Masih di dalam radius (diam)" dan "Bergerak keluar radius" dipindah menjadi angka pada chip status di panel kanan.
- **Legenda** di kiri bawah, bisa dilipat (default terbuka di layar lebar, terlipat di desktop dan tablet).
- **Kontrol peta** di kanan bawah: ◎ pusatkan ke kawah, zoom.
- Atribusi OpenStreetMap tetap di pojok peta.
- **Mode Privasi:** peta tetap menampilkan kawah, radius, dan sektor, tanpa pin warga.

### 4.4 Panel kanan: Daftar Prioritas dan Detail Titik

Lebar 400 px (desktop) atau 440 px (layar lebar). Isi panel di-scroll sendiri.

**Daftar Prioritas Penjangkauan** (isi default panel):
- Header: `Daftar Prioritas Penjangkauan ({n})`.
- **Chip status** dengan angka (boleh 2 baris): `Semua` · `Butuh Bantuan (n)` · `Bergerak (n)` · `Belum Merespons (n)` · `Aman / Keluar Radius (n)`.
- **Chip kategori** dengan titik warna dan angka: `Semua` · `Lansia` · `Disabilitas` · `Ibu Hamil` · `Umum`.
- Tombol **Zona & kesegaran ▾** membuka popover: Zona (Semua · Hanya di dalam radius/sektor) dan Kesegaran GPS (Semua · Live · Sinyal lama).
- **Format baris dan urutan daftar sama dengan mobile** (MR-2 dokumen mobile): dua baris, kelompok paling mendesak di atas, rentan dulu, lalu yang paling dekat ke kawah.
- **Hover** baris: pin terkait di peta disorot. **Klik** baris atau pin: buka Detail Titik.
- Pintasan rekomendasi gunung ini (opsional, sama dengan mobile) di akhir daftar.

**Detail Titik Warga** (R-02):
- Menggantikan isi panel, dengan tombol ← kembali (juga lewat tombol `Esc`).
- Peta mengarah ke titik itu dan menyorot pin-nya.
- Isi dan urutan sesuai R-02, dengan tombol **Salin Koordinat**.
- Saat ini Detail Titik ada di atas dan daftar di bawahnya, sehingga daftar yang panjang memaksa scroll. Dengan pola ini, daftar selalu mendapat seluruh tinggi panel.

**Mode Privasi:** panel berisi kartu privasi dengan teks baku. Di Bilah Kawasan hanya **Total** dan **Rentan** yang berisi angka, dua lainnya `—` dengan keterangan `terkunci`.

### 4.5 Keyboard

- `↑` / `↓` memindahkan pilihan di daftar, `Enter` membuka detail, `Esc` kembali ke daftar.
- Urutan fokus: header → Bilah Kawasan → panel kanan → peta.

### 4.6 Tablet (768–1279 px)

- **1024–1279 px:** panel kanan 340 px. Angka di Bilah Kawasan tetap satu baris dengan label yang lebih pendek.
- **768–1023 px:** Bilah Kawasan menjadi dua baris (pemilih gunung, lalu 4 angka). Panel kanan menjadi laci yang menutupi peta dari kanan (360 px), dibuka lewat tombol `Daftar Prioritas ({n})` di peta. Laci terbuka secara default dan bisa ditutup.

---

## 5. Tab Disposisi Rekomendasi & PIC

> Tampilan desktop Disposisi yang sekarang belum ditinjau dari screenshot. Bagian ini menetapkan target berdasarkan dokumen alur. Bandingkan dengan implementasi sekarang sebelum mulai.

### 5.1 Sub-navigasi (tinggi 44 px, di bawah header)

`Antrean` · `Beban Kerja` · `Instansi` …………… tombol **Bagikan / Ekspor** (S-09)

Status Sistem (S-10) dan Kelola Operator (S-11) dibuka dari header (chip status dan menu pengguna), sama dengan mobile.

Banner S-02 tampil di bawah sub-navigasi: satu banner prioritas tertinggi dengan penanda `+n`.

### 5.2 Antrean: tiga kolom (master-detail)

```
SUBNAV  Antrean · Beban Kerja · Instansi                      [Bagikan / Ekspor]
BANNER  1 banner prioritas tertinggi + "+n"
------------------------------------------------------------------------------
FILTER (240 px)   | DAFTAR (440 px)              | DETAIL (sisa lebar)
Antrean           | [Cari ...]       [pilih]     | [A. Data Resmi] [B. Penugasan]
 Ditinjau ulang 2 | ┌ Prioritas Kritis · Erupsi  | Judul, status resmi, terbit
 Perlu disetujui 5| │ Level III (Siaga) sejak ...| Teks rekomendasi utuh
 Disetujui 12     | │ Usulan AI · PVMBG +3       | Tindak lanjut per poin
Kategori (angka)  | └ VAR · 09.30 WIB · Segera   | Alasan, riwayat (dilipat)
Prioritas         | ┌ ...                        |
Instansi PIC      |                              | [Setujui] [Ubah] [...]
Tampilkan arsip   |                              |
------------------------------------------------------------------------------
ATRIBUSI  Sumber ... · Disclaimer PIC
```

**Kolom Filter (240 px):**
- Antrean dengan angka (bisa diklik): Ditinjau ulang · Perlu disetujui · Disetujui · Semua.
- Kategori dengan angka per kategori, Prioritas penanganan, Instansi PIC utama, sakelar **Tampilkan arsip**, tombol **Hapus filter**.

**Kolom Daftar (440 px):**
- Kotak cari di atas.
- **Format kartu sama dengan mobile** (MD-1): 4 baris, label prioritas bergaya netral. Cuplikan teks rekomendasi tidak perlu ada di kartu karena teks utuhnya terlihat di kolom Detail.
- Kartu yang sedang dibuka diberi sorotan.
- **Pilih banyak:** kotak centang muncul saat hover dan tetap terlihat setelah satu kartu dicentang. Di atas daftar muncul bilah `{n} dipilih · Setujui yang dipilih · Minta usulan ulang · Batal`, dengan konfirmasi sesuai S-02.
- Pembaruan otomatis 60 detik tidak boleh mengubah posisi scroll, pilihan, maupun kartu yang sedang dibuka.

**Kolom Detail (sisa lebar):**
- Isi S-03 tampil di sini tanpa pindah halaman. Kondisi kosong: *"Pilih rekomendasi untuk melihat detail."*
- **Desktop (< 1600 px):** Bagian A dan B bertumpuk, dengan penanda lompat `A. Data Resmi` · `B. Penugasan` yang menempel di atas.
- **Layar lebar (≥ 1600 px):** Bagian A dan B **berdampingan** dua kolom, supaya teks resmi dan pembagian per poin bisa dibandingkan tanpa scroll.
- Alasan usulan dan riwayat boleh dilipat (default tertutup). Teks rekomendasi resmi tidak boleh dilipat.
- **Bilah aksi menempel di bawah kolom:** **Setujui** · **Ubah** · ⋯ (Minta usulan ulang, Salin ringkasan WhatsApp). Tidak tampil untuk arsip.
- Tidak ada tombol keyboard satu huruf untuk **Setujui**, supaya tidak tersetujui tanpa sengaja.

**Ubah Penugasan (S-05):**
- Form menggantikan isi kolom Detail (mode ubah). Daftar di kolom tengah tetap terlihat.
- Bilah **Batal** · **Simpan dan Setujui** menempel di bawah kolom.
- Kalau operator mengklik kartu lain saat ada perubahan yang belum disimpan, tampilkan konfirmasi sebelum pindah.

**Minta Usulan Ulang (S-04):** modal kecil.

**Keyboard:** `↑` / `↓` memindahkan pilihan di daftar, `Enter` membuka detail, `Esc` menutup mode ubah atau modal.

### 5.3 Beban Kerja (S-06)

- Grid kartu responsif (`minmax(280px, 1fr)`).
- Isi kartu sama dengan mobile (MD-7). Urutan: melebihi kapasitas dulu, lalu rasio beban tertinggi.
- Klik kartu untuk membuka Antrean yang tersaring ke instansi itu.

### 5.4 Instansi (S-07, S-08)

- Tabel: Nama · Mandat · Bidang · Wilayah · Kapasitas · Kata kunci (ringkas `+n`) · Status.
- ★ Admin: tombol **+ Tambah instansi** di kanan atas. Klik baris atau tombol tambah untuk membuka form S-08 sebagai drawer kanan (560 px). Sakelar Aktif/Nonaktif dengan konfirmasi.

### 5.5 Bagikan / Ekspor (S-09)

Drawer kanan (480 px): cakupan, status yang disertakan, pratinjau ringkasan WhatsApp, tombol **Salin ringkasan WhatsApp** (utama), **Unduh CSV**, **Unduh JSON**.

### 5.6 Tablet (768–1279 px)

- **1024–1279 px:** kolom Filter disembunyikan dan diganti tombol **Filter** (popover). Tersisa dua kolom: Daftar (380 px) dan Detail.
- **768–1023 px:** Daftar memenuhi lebar. Detail dan Ubah Penugasan dibuka sebagai halaman penuh, sama dengan MD-2 dan MD-3 di dokumen mobile.

---

## 6. Tab Pantauan 3D

- Tampilan `/3d?code={code}&embed=1` memenuhi seluruh area di bawah header (lebar penuh).
- Pemilih gunung tampil sebagai bilah kecil mengambang di kiri atas dan dipakai bersama dengan tab Radar.
- Kartu kecil status resmi gunung tetap terlihat.
- Tampilan 3D dimuat saat tab dibuka dan dilepas saat pindah tab.

---

## 7. Layar Lain

| Layar | Tampilan desktop |
|---|---|
| S-01 Masuk | Kartu di tengah layar (lebar 400 px) |
| S-10 Status Sistem | Drawer kanan (480 px) dari chip status data atau menu pengguna |
| S-11 Kelola Operator ★ | Halaman penuh berisi tabel operator. Form tambah dan ubah di drawer kanan |
| R-03 Simulasi Drill ★ | Modal di tengah layar dari tombol header |

---

## 8. Pemetaan Sebelum → Sesudah

Semua fitur tetap ada. Tabel ini mencatat yang berubah posisi atau bentuk.

### Header dan elemen umum

| Sekarang | Sesudah |
|---|---|
| Konten dibatasi di tengah, margin kosong kiri-kanan | Lebar penuh |
| Tombol **Portal Warga** dan **Keluar** berdiri sendiri di header | Menu pengguna |
| Indikator `Live SSE` di kartu pemilih gunung dan `LIVE API` di footer | Satu chip status data di header |
| Banner merah "PERINGATAN AKTIF" saat hanya ada drill | Tidak tampil. Cukup pita simulasi |
| Footer di bawah halaman (perlu scroll) | Bilah atribusi tetap di bawah layar |

### Radar Evakuasi

| Sekarang | Sesudah |
|---|---|
| Kartu pemilih gunung (kotak sendiri) | Bilah Kawasan baris 1 |
| Tiga kartu statistik besar | Empat angka ringkas di Bilah Kawasan baris 2 |
| Chip di atas peta ("Masih di dalam radius", "Bergerak keluar radius") | Angka pada chip status di panel kanan |
| Kartu filter terpisah selebar layar | Bagian atas panel kanan |
| Peta sekitar separuh tinggi layar | Peta mengisi sisa tinggi kolom kiri |
| Detail Titik di atas, Daftar Prioritas di bawah | Panel kanan berisi daftar penuh; Detail Titik menggantikan daftar |
| Legenda selalu terbuka di peta | Legenda bisa dilipat |

### Disposisi

| Sekarang (menurut dokumen alur) | Sesudah |
|---|---|
| Daftar dan detail di layar berbeda (S-02 → S-03) | Tiga kolom: Filter · Daftar · Detail |
| Ubah Penugasan di layar sendiri (S-05) | Mode ubah di kolom Detail |
| Sub-menu modul PIC (Beban Kerja, Ekspor, Status, Instansi, Operator) | Sub-navigasi (Antrean, Beban Kerja, Instansi) + tombol Bagikan / Ekspor; Status dan Operator di header |
| Ekspor & Bagikan di layar sendiri (S-09) | Drawer kanan |
| Daftar Instansi (S-07), Tambah / Ubah (S-08) | Tabel + drawer kanan |

---

## 9. Aturan Tampilan

Aturan baca cepat di Bagian 8 dokumen mobile juga berlaku di desktop. Tambahan khusus desktop:

1. **Tanpa scroll halaman** di Radar, Antrean, dan 3D. Scroll hanya di dalam panel.
2. **Panel kanan dan kolom punya lebar tetap**, peta dan kolom Detail mengisi sisanya.
3. **Hover hanya penambah informasi.** Semua informasi yang muncul saat hover juga harus bisa diakses dengan klik dan keyboard.
4. **Drawer kanan** untuk form dan pengaturan (S-08, S-09, S-10, form S-11). **Modal** hanya untuk konfirmasi dan R-03.
5. **Komponen yang sama dengan mobile**: chip status data, kartu angka, baris daftar warga, kartu rekomendasi, label prioritas, banner. Jangan membuat versi desktop yang terpisah.

---

## 10. Temuan di Luar Layout (dikerjakan terpisah)

Temuan ini terlihat di screenshot tetapi bukan soal layout.

| ID | Temuan | Perbaikan |
|---|---|---|
| T-01 | Teks footer berbeda dari teks baku. Sekarang: *"Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG. Usulan pembagian PIC bersifat dukungan koordinasi operasional dan bukan keputusan resmi PVMBG."* | Pakai teks baku persis (Bagian 7 alur PIC): footer atribusi dan *"Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."* Terkait syarat lomba C-09 |
| T-02 | Warga #8ZXK tercatat **36,2 km** dari puncak G. Kelud, tetapi ikut dihitung di *Total Warga Terdeteksi (≤ 30 km)* dan masuk Daftar Prioritas saat drill | Periksa pengisian `nearest_volcano_code` dan query hitungan (`distance_km <= MONITOR_RADIUS_KM`), termasuk perangkat yang ikut menerima alarm drill |

---

## 11. Kriteria Penerimaan

- **AC-D-01** Uji sekali pandang (Bagian 1) terpenuhi di 1366 × 768 dengan pita simulasi dan banner sama-sama tampil.
- **AC-D-02** Tidak ada scroll halaman di Radar, Antrean, dan 3D pada ≥ 1280 × 720.
- **AC-D-03** Konten memenuhi lebar layar pada ≥ 1280 px.
- **AC-D-04** Saat pemicunya hanya drill, banner merah tidak tampil.
- **AC-D-05** Bilah Kawasan menampilkan 4 angka (2 angka + `—` di Mode Privasi).
- **AC-D-06** Bilah atribusi selalu terlihat. Teksnya persis sama dengan teks baku.
- **AC-D-07** Di Antrean, operator bisa membuka detail, menyetujui, dan mengubah penugasan tanpa meninggalkan daftar. Posisi scroll dan pilihan tidak berubah.
- **AC-D-08** Semua aksi bisa dijalankan dengan keyboard. `Esc` menutup detail titik, mode ubah, dan modal.
- **AC-D-09** Semua baris di Bagian 8 masih bisa dijangkau.
- **AC-D-10** Request API untuk aksi yang sama tidak berubah.
- **AC-D-11** Layout < 768 px tetap mengikuti dokumen mobile.
- **AC-D-12** Item ★ tidak tampil untuk operator non-admin.

---

## 12. Urutan Pengerjaan

1. **Komponen bersama** dengan versi mobile: chip status data, kartu angka, baris daftar warga, kartu rekomendasi, aturan banner, bilah atribusi.
2. **Kerangka desktop:** lebar penuh, header baru, menu pengguna, bilah atribusi tetap, tanpa scroll halaman.
3. **Tab Radar:** Bilah Kawasan, peta, panel kanan, Mode Privasi, keyboard.
4. **Tab Disposisi:** sub-navigasi, Antrean tiga kolom, mode ubah, pilih banyak.
5. **Beban Kerja, Instansi, Bagikan / Ekspor, Status Sistem, Kelola Operator, 3D.**
6. **Tablet** (768–1279 px).
7. **Uji** seluruh kriteria di Bagian 11.
