# Re-layout Mobile — Dashboard Pusdalops VULKAS

**Aplikasi:** **VULKAS** · Dashboard Pusdalops (`/operator`) · **Versi:** 1.0 (12 Des 2026)
**Untuk:** refactoring layout UI di layar HP (desainer dan coding agent).

Dokumen ini **hanya** mengatur penempatan dan perilaku tampilan di HP. Alur, isi layar, teks baku, dan aturan bisnis tetap mengikuti dokumen berikut:

- `pic-dispatch-alur-aplikasi.md` dan `pic-dispatch-technical-spec.md` (layar S-xx)
- `radar-evakuasi-alur-aplikasi.md` dan `radar-evakuasi-technical-spec.md` (layar R-xx)
- `design_system_magma_geohazard_google_stitch.md` (warna, tipografi, komponen)

Kalau dokumen ini bertentangan dengan dokumen di atas soal isi atau aturan, dokumen di atas yang berlaku.

---

## 1. Tujuan

Petugas BNPB/BPBD di lapangan harus bisa membaca kondisi terpenting dari HP **dalam hitungan detik**: dengan satu tangan, di bawah terik matahari, dan dengan sinyal yang lemah.

**Uji 3 detik.** Saat dashboard dibuka (tab Radar, sheet di posisi terendah), petugas langsung tahu tanpa scroll atau mengetuk apa pun:

1. Gunung apa yang dipantau dan status resmi MAGMA-nya
2. Apakah Simulasi Latihan (drill) sedang berjalan
3. Berapa warga yang **Butuh Bantuan aktif**
4. Apakah data masih terkini

---

## 2. Batasan

1. **Tidak ada fitur yang dihapus.** Semua fitur desktop tetap bisa dijangkau di HP. Buktinya ada di Bagian 9.
2. **Hanya layout dan presentasi.** Tidak mengubah endpoint API, model data, aturan bisnis (R-xx, C-xx), jadwal polling, maupun kunci privasi radar (tetap dilakukan di server).
3. **Breakpoint:** layout mobile berlaku untuk lebar layar **< 768 px**. Layout desktop (≥ 768 px) tidak berubah.
4. **Kepatuhan tetap berlaku:** atribusi di setiap layar, disclaimer PIC di layar yang menampilkan PIC, label Simulasi Latihan, prioritas penanganan hanya sebagai label internal, dan daftar kata yang tidak boleh dipakai.
5. **Teks rekomendasi resmi tampil utuh** di layar Detail. Teks ini tidak boleh dipotong atau dilipat (collapse).
6. **Peta utama 2D.** Tampilan 3D hanya ada di tab 3D.
7. **Di luar lingkup:** Portal Warga (layar W-xx, P-xx), fitur baru, dan peta sebaran semua rekomendasi.

Viewport acuan pengujian: **360 × 740** (Android umum) dan **390 × 844** (iPhone).

---

## 3. Kerangka Layar Mobile

### 3.1 Lapisan tampilan (urutan dari atas ke bawah layar)

| No | Lapisan | Keterangan |
|---|---|---|
| 1 | Pita Simulasi Latihan | Hanya saat drill aktif. Paling atas, di bawah safe-area |
| 2 | Top bar mengambang | Isi berbeda per tab (3.3) |
| 3 | Pill peringatan gunung kritis | Hanya saat ada Level IV / VEN baru |
| 4 | Peta 2D layar penuh | Kontrol peta (ⓘ legenda, ◎ pusatkan ke kawah) dan chip atribusi menempel di atas tepi sheet |
| 5 | Bottom sheet | Isi berbeda per tab |
| 6 | Menubar mengambang | `Radar` · `Disposisi` · `3D` |

Di atas semua lapisan: **halaman penuh** (Detail Rekomendasi, Ubah Penugasan, Status Sistem, dst.) dan **sheet kecil** (Filter, konfirmasi, Bagikan).

### 3.2 Wireframe — Radar, sheet di posisi terendah

```
(Pita Simulasi Latihan — hanya saat drill aktif, di atas top bar)
(G. Semeru · Level IV ▾)                         (● Live)  (👤)
⚠ PERINGATAN: G. Semeru Level IV (Awas) · 5 butuh bantuan     ›
- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
PETA 2D: radius larangan, sektor bahaya, titik warga         (ⓘ)
                                                             (◎)
(Sumber: MAGMA Indonesia, PVMBG · 13.56 WIB ⓘ)        (© OSM)
━━━━━━━━━━━━━━━━━━━━━━━━━━━ ═══ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
G. Semeru · Level IV (Awas) sejak 12 Des 2026   [3D] [Drill ★] ⟳
   48          14              9            5
   Total       Dalam radius    Rentan       Butuh bantuan
          ( Radar 5 )    ( Disposisi 3 )    ( 3D )
```

### 3.3 Elemen global (tampil di semua tab)

**G-1 Pita Simulasi Latihan**
- Teks baku: *"SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA. Status resmi MAGMA untuk G. {Nama} saat ini adalah {Status Resmi}."* ditambah sisa waktu (`sisa 08.42`).
- Tidak bisa ditutup. Tetap tampil di halaman penuh.
- Admin: ketuk pita untuk membuka **Hentikan Simulasi Sekarang** (dengan konfirmasi).
- Kalau teks terlalu panjang untuk satu baris, boleh 2 baris. Jangan dipotong.

**G-2 Top bar**

| Tab | Kiri | Kanan |
|---|---|---|
| Radar | Pemilih gunung (`G. Semeru · Level IV ▾`) | Chip status data · Avatar |
| Disposisi | Judul `Disposisi PIC` | Chip status data · Avatar |
| 3D | Pemilih gunung (sama dengan Radar) | Chip status data · Avatar |

- Pemilih gunung membuka daftar 69 gunung (layar penuh atau sheet tinggi) dengan kotak cari. Urutan: gunung dengan drill aktif `[DRILL]`, lalu Level IV → Level I.
- Gunung terpilih dipakai bersama oleh tab Radar dan 3D.

**G-3 Pill peringatan gunung kritis**
- Hanya **satu** pill yang tampil. Kalau ada lebih dari satu gunung kritis, tampilkan penanda `+n`, lalu ketuk untuk melihat daftarnya.
- Ketuk pill: pilih gunung itu di Radar dan arahkan peta ke gunung tersebut (pengganti tombol **Fokus ke Gunung Ini**).
- Kalau satu-satunya pemicu adalah drill di gunung yang sama dengan pita simulasi, pill tidak ditampilkan supaya informasi tidak muncul dua kali.

**G-4 Chip status data** (pengganti indikator sinkronisasi MAGMA dan Live SSE)

| Kondisi | Tampilan |
|---|---|
| SSE tersambung dan tidak ada sumber yang tertinggal | `● Live` |
| Ada `stale_sources` | `⚠ Data tidak terkini` |
| SSE terputus | `○ Terputus` (data terakhir tetap tampil) |

Ketuk chip untuk membuka **Status Sistem (S-10)**.

**G-5 Chip atribusi**
- Versi ringkas: `Sumber: MAGMA Indonesia, PVMBG · {waktu} ⓘ`. Posisinya selalu menempel di atas tepi sheet, ikut bergerak saat sheet ditarik (seperti legenda di Portal Warga), supaya atribusi terlihat di semua posisi sheet.
- Ketuk ⓘ untuk teks lengkap: footer atribusi baku dan, di tab Disposisi, disclaimer PIC.
- Footer atribusi lengkap juga tetap ada di akhir isi setiap sheet dan halaman penuh.

**G-6 Menubar**
- Tiga tab: **Radar** · **Disposisi** · **3D**.
- Badge berupa **angka**, bukan hanya titik warna:
  - Radar: jumlah *Butuh Bantuan aktif* (`need_help_active`) di gunung terpilih, dari data radar yang sudah dimuat.
  - Disposisi: jumlah *Perlu ditinjau ulang* + *Perlu disetujui*, dari `counts.by_queue`.
- Tertutup oleh halaman penuh. Saat mode pilih banyak di Disposisi aktif, menubar diganti bar aksi (MD-4).

**G-7 Menu Avatar** — lihat Bagian 7.

### 3.4 Perilaku bottom sheet

1. Pakai komponen sheet yang sama dengan Portal Warga (handle, tiga posisi snap): **Rendah 34% · Tengah 56% · Tinggi 82%** `dvh`.
2. Isi sheet hanya bisa di-scroll di posisi Tinggi (sama dengan Portal Warga). Akibatnya, di posisi Tengah setiap daftar menampilkan **3 baris teratas** ditambah tombol **Lihat semua (n)** yang menaikkan sheet ke posisi Tinggi.
3. **Isi di posisi Rendah harus muat** di area (tinggi sheet − tinggi menubar). Menubar mengambang di atas sheet.
4. **Padding bawah isi sheet** = tinggi menubar + `env(safe-area-inset-bottom)` + 16 px. Ini memperbaiki masalah di Portal Warga saat ini: kartu paling bawah tertutup menubar.
5. Posisi sheet diingat per tab saat petugas berpindah tab.
6. Saat sheet bergerak, peta memakai padding bawah setinggi sheet. Titik atau lokasi yang sedang dipilih tidak boleh tertutup sheet.

---

## 4. Tab Radar

Tab default saat dashboard dibuka. Tidak memakai tab segmen. Sub-modul muncul bertahap mengikuti posisi sheet:

| Posisi sheet | Isi yang terlihat |
|---|---|
| Rendah (34%) | MR-1 Ringkasan Kawasan |
| Tengah (56%) | MR-1 + chip status + 3 baris teratas MR-2 |
| Tinggi (82%) | Daftar MR-2 penuh, bisa di-scroll |

### MR-1 Ringkasan Kawasan
- **Baris 1:** nama gunung, badge status resmi + tanggal "sejak", badge `DRILL` kalau aktif. Di kanan ada tombol ringkas **[3D]** (ke tab 3D), **[Drill ★]** (admin saja), dan **⟳** (segarkan).
- **Baris 2:** empat angka besar: **Total** (≤ 30 km, 24 jam) · **Dalam radius larangan** · **Rentan** · **Butuh bantuan aktif**. Angka *Butuh bantuan aktif* paling menonjol.
- Teks kecil di bawah angka: lokasi gunung (kab/kota, provinsi).

### MR-2 Daftar Prioritas Penjangkauan
- **Chip status** (satu baris, bisa digeser ke samping) dengan angka:
  `Semua` · `Butuh Bantuan (n)` · `Bergerak (n)` · `Belum Merespons (n)` · `Aman / Keluar Radius (n)`.
  Angka pada chip ini menggantikan chip ringkasan yang di desktop menempel di atas peta.
- **Tombol `Filter (n aktif)`** membuka sheet Filter: Kategori (dengan titik warna dan angka), Status, Zona, Kesegaran GPS.
- **Format baris** (dua baris, tinggi ≥ 64 px):
  - Baris 1: titik warna kategori · `#A4F2` · label kategori ………… jarak (`3,8 km`)
  - Baris 2: ikon + status singkat (`Butuh bantuan · diam`, `Bergerak menjauh 650 m`, `Keluar radius`, `Belum merespons`, `Aman`) ………… umur sinyal (`4 mnt lalu`)
  - Sinyal lama (> 15 menit): baris diredupkan **dan** diberi ikon ⚠ serta teks `sinyal lama`. Jangan hanya mengandalkan opacity.
- **Urutan tampilan** (diurutkan di klien, tanpa mengubah API):
  1. Butuh bantuan aktif (`need_help_active`)
  2. Butuh bantuan sinyal lama (`need_help_stale`)
  3. Belum merespons, di dalam radius/sektor larangan
  4. Belum merespons, di luar radius
  5. Bergerak / mengungsi
  6. Aman / keluar radius

  Di dalam kelompok yang sama: kelompok rentan dulu, lalu yang paling dekat ke kawah.
- Ketuk baris atau pin di peta untuk membuka MR-3.
- Rekomendasi resmi gunung ini (opsional): satu baris pintasan di akhir daftar, *"Rekomendasi G. {Nama}: {status penugasan} ›"*, yang membuka Detail Rekomendasi (MD-2).

**Mode Privasi** (Level I–II tanpa VEN 24 jam dan tanpa drill):
- MR-2 diganti kartu privasi dengan teks baku.
- Chip status dan Filter disembunyikan.
- Di MR-1 hanya **Total** dan **Rentan** yang berisi angka. Dua angka lainnya tampil `—` dengan keterangan `terkunci`.

### MR-3 Detail Titik Warga (di dalam sheet)
- Isi sheet berganti, sheet pindah ke posisi Tengah, dan peta mengarah ke titik itu dengan pin yang disorot.
- **Header:** ← kembali · `Warga #A4F2` · badge kategori.
- **Isi** (urutan sesuai R-02):
  1. Status keselamatan dan evaluasi gerak otomatis (teks baku R-02)
  2. Jarak dan arah dari kawah, posisi terhadap radius larangan, KRB, kerentanan gerakan tanah
  3. Koordinat dan tombol **Salin Koordinat** (lebar penuh, ≥ 48 px)
  4. Umur sinyal GPS dan akurasi

### MR-4 Simulasi Drill ★ (R-03)
- Dibuka dari tombol **[Drill ★]** di MR-1, sebagai sheet konfirmasi.
- Gunung sasaran sudah terisi gunung terpilih dan masih bisa diganti. Durasi: chip `5` · `10` (default) · `15` menit. Kotak centang konfirmasi dengan teks baku. Tombol **Mulai Simulasi Level IV** dan **Batal**.
- Saat drill berjalan: **Hentikan Simulasi Sekarang** dibuka dari pita simulasi (G-1).

### MR-5 Legenda
Tombol ⓘ di peta membuka popover legenda: warna kategori (Umum, Lansia, Disabilitas, Ibu Hamil) dan penanda kondisi (denyut, panah gerak, redup, centang).

---

## 5. Tab Disposisi

- Saat tab dibuka, sheet langsung di posisi **Tinggi**.
- Di atas isi sheet ada **tab segmen** yang menempel: **Antrean · Beban Kerja · Instansi**.
- Peta tetap menjadi latar. Kembali dari Detail Rekomendasi, peta boleh mengarah ke lokasi rekomendasi itu dengan **satu pin** saja (opsional, bukan peta sebaran).
- Sheet hanya berisi **daftar ringkas**. **Detail dan formulir** dibuka di halaman penuh.

### MD-1 Antrean (S-02)
- **Banner:** hanya satu banner dengan prioritas tertinggi (urutan Bagian 6 alur PIC), ditambah penanda `+n`. Ketuk penanda untuk melihat banner lainnya.
- **Chip antrean** dengan angka: `Ditinjau ulang (n)` · `Perlu disetujui (n)` · `Disetujui (n)` · `Semua`.
- **Baris alat:** 🔍 Cari (melebar menjadi kotak cari) · `Filter (n aktif)` · ikon **Bagikan** (MD-5).
  - Sheet Filter berisi: Kategori (dengan angka per kategori), Prioritas penanganan, Instansi PIC utama, sakelar **Tampilkan arsip**.
- **Kartu ringkas** (4 baris, tinggi ≥ 72 px):
  1. Label prioritas (`Prioritas Kritis`) · judul dan lokasi (1 baris, elipsis)
  2. Status resmi (tidak dipotong, boleh 2 baris)
  3. Status penugasan · PIC utama `+n pendukung`
  4. Kategori · waktu terbit · SLA

  Cuplikan teks rekomendasi tidak ditampilkan di kartu. Teksnya ada utuh di Detail.
- Label prioritas penanganan memakai gaya **netral** (misalnya outline) dan selalu memuat kata "Prioritas". Gayanya tidak boleh mirip badge status bahaya.
- Ketuk kartu untuk membuka MD-2. Tekan lama untuk masuk mode pilih banyak (MD-4).
- Pembaruan otomatis 60 detik tetap berlaku. Kartu yang sedang dipilih tidak boleh hilang atau berpindah posisi.
- Akhir sheet: footer atribusi dan disclaimer PIC.

### MD-2 Detail Rekomendasi (S-03) — halaman penuh
- **App bar:** ← kembali · judul singkat · menu ⋯ (**Minta usulan ulang**, **Salin ringkasan WhatsApp**).
- **Penanda lompat** yang menempel di bawah app bar: `Data Resmi` · `Penugasan`. Ketuk untuk scroll ke bagian itu.
- **Banner kondisi** (kalau berlaku): Perlu ditinjau ulang, PIC melebihi kapasitas, arsip.
- **Bagian A — Data resmi** (urutan sesuai S-03). Teks rekomendasi ditampilkan **utuh**, per poin bernomor.
- **Bagian B — Penugasan** (urutan sesuai S-03). Tindak lanjut per poin: chip instansi di atas teks poin. Poin tanpa instansi: `Belum ada instansi`. **Alasan usulan** dan **Riwayat** boleh dilipat (accordion, default tertutup) karena bukan teks resmi.
- *Perlu ditinjau ulang:* tombol **Bandingkan dengan versi disetujui** untuk menampilkan teks versi lama.
- **Bar aksi menempel di bawah:** **Setujui** (utama) · **Ubah**. Bar ini tidak tampil untuk rekomendasi arsip.
- Akhir halaman: footer atribusi dan disclaimer PIC.

### MD-3 Ubah Penugasan (S-05) — halaman penuh
- Urutan field sesuai S-05.
  - **PIC utama:** pemilih layar penuh dengan beban (`Basarnas (12/20)`).
  - **Pendukung:** daftar centang, maksimal 3.
  - **Prioritas:** 4 chip. **SLA:** chip pilihan + kolom `Lainnya`.
  - **Tindak lanjut per poin:** satu kartu per poin. Teks poin hanya bisa dibaca, lalu ada pemilih instansi di bawahnya.
  - **Tindak lanjut tambahan** (maksimal 5) dan **Catatan**.
- **Bar bawah menempel:** Batal · **Simpan dan Setujui**. Bar tetap terlihat di atas keyboard.
- Pesan konflik dan gagal jaringan tampil sebagai banner di atas form. Isian tidak boleh hilang.

### MD-4 Mode pilih banyak
- Tekan lama kartu untuk masuk mode pilih. Kotak centang muncul di setiap kartu, dan header menampilkan `{n} dipilih` · Batal.
- Menubar diganti bar aksi: **Setujui ({n})** (aktif hanya untuk kartu *Perlu disetujui*) · **Minta usulan ulang ({n})**.
- Konfirmasi tetap memakai teks S-02. Batas 30 item untuk usulan ulang tetap berlaku (S-04).

### MD-5 Bagikan (S-09) — sheet tinggi
- Cakupan: **Sesuai filter saat ini** (default) atau **Hanya yang dipilih**.
- Status: **Hanya yang disetujui** (default) atau **Semua, termasuk usulan**.
- Pratinjau ringkasan WhatsApp (bisa di-scroll).
- Tombol utama: **Salin ringkasan WhatsApp**. Tombol sekunder: **Unduh CSV** · **Unduh JSON**.

### MD-6 Minta Usulan Ulang (S-04) — sheet kecil
Isi dan aturan sama dengan S-04: jumlah item, pilihan *Lewati yang sudah disetujui* / *Sertakan juga*, info cara usulan dibuat, tombol **Minta Usulan**.

### MD-7 Beban Kerja (S-06) — segmen
- Kartu per instansi: nama · mandat singkat (1 baris) · angka besar `12 / 20` dengan bar kapasitas · jumlah tugas Kritis/Tinggi · penanda melebihi kapasitas (ikon + teks).
- Urutan: yang melebihi kapasitas dulu, lalu rasio beban tertinggi.
- Ketuk kartu untuk membuka Antrean yang tersaring ke instansi itu.

### MD-8 Instansi (S-07, S-08) — segmen
- Daftar instansi: nama, mandat, status aktif. Ketuk untuk melihat detail.
- ★ Admin: tombol **+ Tambah instansi**, form Tambah/Ubah dibuka di halaman penuh (S-08), sakelar Aktif/Nonaktif dengan konfirmasi.

---

## 6. Tab 3D

- Menampilkan `/3d?code={code}&embed=1` layar penuh untuk gunung yang sama dengan pemilih gunung.
- Tidak ada bottom sheet. Lapisan global (pita, top bar, pill, chip atribusi, menubar) tetap tampil.
- Tampilan 3D **hanya dimuat saat tab dibuka** dan dilepas saat pindah tab, supaya hemat memori dan baterai.

---

## 7. Menu Avatar dan Layar Akun

Tombol avatar di kanan top bar membuka sheet berisi:

1. Header: `VULKAS · Pusdalops`, nama operator, peran
2. **Status Sistem** (S-10) — halaman penuh
3. **★ Kelola Operator** (S-11) — halaman penuh, hanya admin
4. **Portal Warga**
5. **Keluar**

Item ★ tidak tampil untuk operator non-admin.

**S-01 Masuk:** halaman penuh satu kolom, input dan tombol **Masuk** lebar penuh dengan tinggi ≥ 48 px.

---

## 8. Aturan Baca Cepat (berlaku di semua tab)

1. **Angka dulu, label kemudian.** Angka statistik minimal 28 px.
2. **Status = warna + ikon + teks.** Tidak ada status yang hanya dibedakan lewat warna.
3. **Ukuran teks minimum:** teks isi 14 px, info pendukung 12 px. Tidak ada informasi penting di bawah 12 px.
4. **Target sentuh** minimal 48 × 48 px, jarak antartombol minimal 8 px.
5. **Kontras tinggi** supaya terbaca di bawah matahari: teks utama memenuhi WCAG AA (4,5:1). Hindari abu-abu muda untuk informasi penting.
6. **Format waktu:** waktu resmi ditulis absolut (`11 Des 2026, 09.30 WIB`), umur sinyal ditulis relatif (`4 mnt lalu`).
7. **Elipsis** hanya untuk judul dan lokasi, tidak untuk status resmi.
8. **Paling mendesak di atas** di setiap daftar.
9. **Maksimal satu pill peringatan** dan satu pita simulasi tampil bersamaan.
10. **Saat memuat**, tampilkan data terakhir. Skeleton hanya dipakai kalau belum ada data sama sekali.

---

## 9. Pemetaan Fitur Desktop → Mobile

Semua fitur desktop tetap ada. Tabel ini menunjukkan lokasi barunya.

### Header terpadu

| Fitur desktop | Lokasi di mobile |
|---|---|
| Brand `VULKAS · Pusdalops` | Header Menu Avatar |
| Tab Radar Evakuasi · Disposisi · Pantauan 3D | Menubar |
| Tombol ★ Simulasi Drill | Tombol **[Drill ★]** di MR-1 + pita simulasi |
| Indikator sinkronisasi MAGMA | Chip status data (G-4) |
| Nama operator | Menu Avatar |
| Portal Warga | Menu Avatar |
| Keluar | Menu Avatar |

### Radar Evakuasi

| Fitur desktop | Lokasi di mobile |
|---|---|
| Banner peringatan gunung kritis + **Fokus ke Gunung Ini** | Pill peringatan (G-3) |
| Banner Mode Simulasi + sisa waktu + **Hentikan Simulasi** | Pita Simulasi Latihan (G-1) |
| Pemilih gunung (69 gunung, tag `[DRILL]`) | Top bar Radar dan 3D |
| Badge status resmi, tanggal "sejak", badge DRILL LEVEL IV | MR-1 baris 1 |
| Indikator Live SSE dan tombol segarkan | Chip status data (G-4) + tombol ⟳ di MR-1 |
| **Buka Kontur 3D** | Tombol **[3D]** di MR-1 dan tab 3D |
| Kartu statistik kawasan | MR-1 baris 2 |
| Lokasi gunung dan jumlah di dalam radius | MR-1 (teks kecil dan angka "Dalam radius") |
| Chip peta "Masih di dalam radius (diam)" dan "Bergerak keluar radius" | Angka pada chip status MR-2 |
| Filter kategori, status, zona, kesegaran GPS | Chip status MR-2 + sheet Filter |
| Peta, pin warga, radius larangan, sektor bahaya | Peta 2D layar penuh |
| Kartu Mode Privasi | Pengganti MR-2 |
| Legenda peta | Tombol ⓘ (MR-5) |
| Daftar Prioritas Penjangkauan | MR-2 |
| Kartu Detail Titik Warga (R-02) + **Salin Koordinat** | MR-3 |
| Modal Simulasi Drill (R-03) | MR-4 |
| Footer atribusi | Chip atribusi (G-5) + akhir sheet |

### Disposisi Rekomendasi & PIC

| Fitur desktop | Lokasi di mobile |
|---|---|
| S-01 Masuk | Halaman penuh satu kolom |
| S-02 Banner (5 jenis) | Satu banner + penanda `+n` di MD-1 |
| S-02 Ringkasan antrean | Chip antrean dengan angka (MD-1) |
| S-02 Jumlah per kategori | Angka per kategori di sheet Filter |
| S-02 Filter, cari, **Tampilkan arsip** | Ikon cari + sheet Filter |
| S-02 Kartu rekomendasi (7 info) | Kartu 4 baris. Cuplikan teks pindah ke MD-2 |
| S-02 Centang + **Setujui yang dipilih** / **Minta usulan ulang** | MD-4 mode pilih banyak |
| S-03 Detail Rekomendasi | MD-2 halaman penuh |
| S-03 **Salin ringkasan** | Menu ⋯ di MD-2 |
| S-04 Minta Usulan Ulang | MD-6 sheet kecil |
| S-05 Ubah Penugasan | MD-3 halaman penuh |
| S-06 Beban Kerja Instansi | MD-7 segmen Beban Kerja |
| S-07 Daftar Instansi | MD-8 segmen Instansi |
| S-08 Tambah / Ubah Instansi ★ | Halaman penuh dari MD-8 |
| S-09 Ekspor & Bagikan | MD-5 sheet Bagikan |
| S-10 Status Sistem | Chip status data atau Menu Avatar → halaman penuh |
| S-11 Kelola Operator ★ | Menu Avatar → halaman penuh |
| Footer atribusi + disclaimer PIC | Akhir sheet dan halaman + chip atribusi (G-5) |

### Pantauan 3D

| Fitur desktop | Lokasi di mobile |
|---|---|
| Tab Pantauan 3D | Tab 3D (Bagian 6) |

---

## 10. Kondisi Khusus

| Kondisi | Perilaku di mobile |
|---|---|
| Memuat | Tampilkan data terakhir. Skeleton hanya kalau belum ada data |
| Gagal jaringan | Chip `○ Terputus`, data terakhir tetap tampil. Aksi tulis menampilkan pesan dan tombol coba lagi. Isian tidak hilang, dan status tidak tampil "tersimpan" sebelum server mengonfirmasi |
| Data tidak terkini | Chip `⚠ Data tidak terkini` + banner prioritas 1 di Antrean |
| Sesi habis | Ke S-01, lalu kembali ke tab, posisi sheet, dan layar terakhir setelah masuk |
| Operator membuka layar ★ | Pesan *"Hanya admin yang bisa membuka halaman ini."* |
| Aksi berisiko | Konfirmasi tetap muncul, dalam bentuk sheet kecil |

---

## 11. Kriteria Penerimaan

- **AC-M-01** Uji 3 detik (Bagian 1) terpenuhi di viewport 360 × 740.
- **AC-M-02** Setiap baris di Bagian 9 bisa dijangkau di HP dalam maksimal 3 ketukan dari tab terkait.
- **AC-M-03** Atribusi terlihat di setiap tab dan setiap posisi sheet. Disclaimer PIC terlihat di layar Disposisi.
- **AC-M-04** Pita Simulasi Latihan tampil di semua tab dan halaman penuh selama drill aktif.
- **AC-M-05** Tidak ada isi yang tertutup menubar di posisi sheet mana pun.
- **AC-M-06** Semua target sentuh minimal 48 × 48 px.
- **AC-M-07** Layout ≥ 768 px sama persis dengan sebelum refactor.
- **AC-M-08** Request API untuk aksi yang sama tidak berubah antara mobile dan desktop.
- **AC-M-09** Titik warga atau lokasi yang dipilih tidak tertutup sheet.
- **AC-M-10** Mode Privasi tidak menampilkan pin maupun daftar individu.
- **AC-M-11** Teks rekomendasi resmi di MD-2 tampil utuh tanpa dipotong atau dilipat.
- **AC-M-12** Item ★ tidak tampil untuk operator non-admin.
- **AC-M-13** Tampilan 3D hanya dimuat saat tab 3D dibuka.
- **AC-M-14** Tidak ada status yang hanya dibedakan lewat warna.

---

## 12. Urutan Pengerjaan

1. **Kerangka:** breakpoint, lapisan global (G-1 sampai G-7), menubar, sheet beserta perbaikan padding bawah.
2. **Tab Radar:** MR-1 sampai MR-5, termasuk Mode Privasi.
3. **Tab Disposisi inti:** MD-1 Antrean dan MD-2 Detail.
4. **Tab Disposisi lanjutan:** MD-3 sampai MD-8.
5. **Tab 3D, Menu Avatar,** S-01, S-10, S-11.
6. **Uji** seluruh kriteria di Bagian 11.
