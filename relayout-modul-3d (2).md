# Re-layout — Modul Peta 3D Gunung Api

**Aplikasi:** **VULKAS** · Modul Gunung Api 3D (`/3d`, dipakai sebagai `embed=1` di tab **Peta 3D** Portal Warga) · **Versi:** 1.2 (13 Des 2026)
**Untuk:** refactoring tata letak UI modul 3D (desainer dan coding agent).

Rujukan:
- `SPEC_TEKNIS_GUNUNG_API_3D.md` (struktur DOM Bagian 15.1, CSS Bagian 15.2, batasan C-xx)
- `ALUR_APLIKASI_GUNUNG_API_3D.md` (isi layar A-04 sampai A-09)
- `relayout-mobile-lingkar-keluarga.md` (pola Portal Warga)

> Modul ini **tidak lagi dipakai di Dashboard Pusdalops** (keputusan tim, 13 Des 2026). Dokumen ini berlaku untuk tab Peta 3D Portal Warga dan mode mandiri `/3d`.

**Perubahan dari versi 1.1:** kotak cari, tab Seismik, dan teks hackathon di footer disembunyikan. Pengaturan teknis dipindah ke bagian **⚙ Lanjutan**. Tombol ⚙ dan Reset menjadi ikon saja. Ditambah aturan kesederhanaan (2.1) dan aturan jarak footer ke menubar (Bagian 7).

---

## 0. Batas Perubahan (wajib dibaca dulu)

Re-layout ini **hanya** menyentuh tata letak. Logika aplikasi dan aset 3D **dikunci**.

| Boleh diubah | Tidak boleh diubah |
|---|---|
| `public/index.html`: posisi elemen di dalam DOM, elemen pembungkus baru (`div`, `details`/`summary`), elemen teks statis baru, teks label, atribut `aria-label` dan `title` | Backend: `server.js` dan seluruh `src/` |
| `public/style.css`: tata letak, ukuran, posisi, warna komponen UI | Semua JS di `public/js/` (`app.js`, `api.js`, `ui.js`, `geo.js`, `map3d.js`, `timeline.js`, `panel.js`) |
| | Aset dan tampilan 3D: DEM, basemap, gaya layer zona, kolom abu, ikon label dan pin, sky, opsi kamera, crop tile |
| | `favicon.svg`, `package.json`, tes di `test/` |

Aturan pelaksanaan:
1. **Semua ID dan atribut** di Bagian 15.1 spesifikasi tetap ada, masing-masing tepat satu kali, dengan nama yang sama. Elemen **boleh dipindah** ke posisi lain di DOM.
2. **"Disembunyikan" berarti `display: none` lewat CSS.** Elemen tetap ada di HTML, karena JS masih mencari ID-nya. Menghapus elemen ber-ID bisa membuat halaman error.
3. **Tidak menambah file baru** di `public/` (whitelist file statis dibangun saat start, G-11) dan **tidak menambah JS** apa pun, termasuk `<script>` inline (CSP `script-src 'self'` juga akan menolaknya).
4. Buka-tutup panel memakai elemen HTML bawaan `<details>`/`<summary>` atau tombol yang **sudah ada** (`#panel-toggle`).
5. **Tanpa `backdrop-filter`, blur, atau animasi terus-menerus** di atas peta (C-16). Panel di atas peta memakai latar solid semi-transparan seperti token `--overlay`.
6. `npm test` tetap **37/37 lulus**. Verifikasi manual Bagian 17 spesifikasi (orbit, geser, luncuran, klik pin) tetap berlaku.
7. Kalau sebuah langkah di dokumen ini ternyata **tidak bisa** dikerjakan tanpa mengubah JS, **lewati langkah itu dan catat**. Jangan mengubah JS.

---

## 1. Tujuan

Tampilan yang **bersih dan sederhana untuk warga**: peta dulu, setiap informasi hanya ada di satu tempat, dan detail baru muncul kalau diminta.

**Uji sekali pandang.** Saat modul dibuka, tanpa mengetuk apa pun, pengguna langsung melihat:
1. Gunung terpilih dan **level resminya**
2. Zona di peta beserta **legendanya** dan **keterangan sumber zona**
3. **Mode data** (LIVE API / SNAPSHOT LOKAL), waktu pembaruan, dan disclaimer
4. Tombol **Lokasi Saya**

---

## 2. Kerangka Layar

### 2.1 Aturan kesederhanaan

1. **Hanya tiga kelompok di atas peta:**
   - top bar (pemilih gunung, level resmi, tombol Detail)
   - tombol kanan bawah (⚙, ↺, Lokasi Saya)
   - kiri bawah (timeline dan legenda)

   Kontrol bawaan peta (ⓘ atribusi, zoom, kompas) tetap di kanan atas.
2. **Semua panel tertutup saat awal:** ⚙ Pengaturan Peta, ⚙ Lanjutan, Timeline, dan Detail (Detail tertutup di mode embed; lihat T-04).
3. **Satu warna aksen.** Kuning hanya untuk **Lokasi Saya**. Tombol lain bulat, gelap, dan **tanpa teks** (ukuran minimal 44 × 44 px).
4. **Atribusi peta dilipat** menjadi ikon ⓘ.
5. **Footer rapat ke menubar** Portal Warga, tanpa pita kosong (Bagian 7).
6. **Teks wajib tidak disingkat.** Label level resmi (*"Level III (Siaga)"*) dan disclaimer tetap utuh, walaupun di HP menjadi dua baris.

### 2.2 Desktop

```
(G. Semeru (SMR) — Jawa Timur ▾)            (Level III (Siaga)) (Detail)
                                                      (ⓘ)(+)(−)(🧭)
PETA 3D LAYAR PENUH (zona, label Radius/TG, kolom abu, pin inspektor)

[Kartu inspektor: hanya saat lereng diklik]
(▸ Timeline · Terkini / Replay)                 (⚙)(↺)(📍 Lokasi Saya)
(● Radius larangan ● Sektor bahaya ● Abu) · Zona dibaca otomatis dari teks resmi PVMBG · Lihat teks resmi ›
Sumber: MAGMA Indonesia, PVMBG · Diperbarui … · SNAPSHOT LOKAL · Aplikasi ini bukan kanal …
        ( Risiko Saya ) ( Lingkar Keluarga ) ( Peta 3D ) ( Rekomendasi )
```

- **Detail:** drawer di kanan (360 px), di atas peta. Peta tidak menyempit.
- **⚙:** popover kecil di atas tombolnya.
- **Legenda dan sumber zona:** satu baris.

### 2.3 HP (≤ 900 px, mengikuti breakpoint CSS yang sudah ada)

```
(G. Semeru ▾) (Level III (Siaga))            (Detail)
                                     (ⓘ)(+)(−)(🧭)
PETA 3D LAYAR PENUH

[Kartu inspektor: hanya saat lereng diketuk]
(▸ Timeline)                  (⚙)(↺)(📍 Lokasi Saya)
(● Radius ● Sektor ● Abu)
Zona dibaca dari teks resmi PVMBG ›
Sumber: MAGMA Indonesia, PVMBG · 13.56 · SNAPSHOT LOKAL
Aplikasi ini bukan kanal peringatan resmi PVMBG.
( Risiko ) ( Keluarga ) ( Peta 3D ) ( Rekomendasi )
```

- **Detail dan ⚙:** panel buka-tutup dari bawah (2.5).
- **Top bar:** dropdown gunung mengambil sisa lebar (nama boleh terpotong dengan elipsis). Badge level **tidak disingkat**. Kalau tidak muat, badge level turun ke baris kedua.
- **Legenda dan footer:** boleh beberapa baris, tetapi teks tidak disingkat.

### 2.4 Wadah baru di HTML

Tambahkan dua wadah di dalam `section.map-wrap`, lalu pindahkan elemen yang sudah ada ke dalamnya:

| Wadah baru | Posisi | Isi (urutan dari atas) |
|---|---|---|
| `div.map-stack` | Kiri bawah peta, kolom fleksibel ke atas | `section#inspector` · `details.timeline-wrap` (berisi `section#timeline`) · `div.map-legend-row` (berisi `p.legend`, `p#ash-chip`, `p.zone-source`) |
| `div.map-fab` | Kanan bawah peta | `details.map-settings` (berisi `div.map-controls`) · `#btn-reset` · `#btn-gps` |

Karena elemen di `div.map-stack` disusun dalam satu kolom, kartu inspektor, timeline, dan legenda tidak saling menimpa.

### 2.5 Panel bawah di HP

Modul 3D memakai pola yang **mirip** dengan tab Risiko dan Lingkar, tetapi **tidak sama persis**:

| | Tab Risiko dan Lingkar | Modul 3D (tab Peta 3D) |
|---|---|---|
| Menubar Portal Warga | Mengambang di bawah | **Sama.** Tampilan 3D diberi ruang bawah setinggi menubar (Bagian 7) |
| Panel dari bawah | Bottom sheet yang bisa ditarik, 3 posisi (34% · 56% · 82%) | Panel **buka-tutup**, 2 keadaan: tertutup atau terbuka |
| Cara membuka | Tarik atau ketuk handle | Tombol **Detail** di top bar, atau tombol ⚙ |
| Cara menutup | Tarik ke bawah | Ketuk tombol yang sama sekali lagi |
| Peran isi panel | Informasi utama tab | Informasi pelengkap: info gunung, CCTV, cuaca, pengaturan peta |

**Alasan berbeda:** modul 3D adalah aplikasi terpisah tanpa framework, sehingga komponen sheet Portal Warga tidak bisa dipakai di dalamnya. Gerakan tarik juga membutuhkan JS baru, yang dilarang di Bagian 0.

**Wireframe HP saat panel Detail terbuka:**

```
(G. Semeru ▾) (Level III (Siaga))                  (Detail ✕)
PETA 3D (bagian atas tetap terlihat dan bisa disentuh)
╭───────────────────────────────────────────────────────────────╮
 [Info] [CCTV / Thermal] [Cuaca Puncak]
 Lokasi · Elevasi puncak · Berlaku sejak · Koordinat
 Sumber: MAGMA Indonesia, PVMBG · diperbarui …
 (isi di-scroll di dalam panel, tinggi maksimal 60 dvh)
╰───────────────────────────────────────────────────────────────╯
Sumber: MAGMA Indonesia, PVMBG · {waktu} · SNAPSHOT LOKAL
Aplikasi ini bukan kanal peringatan resmi PVMBG.
( Risiko ) ( Keluarga ) ( Peta 3D ) ( Rekomendasi )   ← menubar Portal Warga
```

**Aturan panel bawah:**
1. **Tanpa handle tarik** (garis kecil di atas panel). Panel tidak bisa ditarik, jadi handle akan menyesatkan.
2. **Bentuk sama dengan sheet Portal Warga:** sudut atas membulat 28 px dan bayangan yang sama. Warna mengikuti design system. Tanpa `backdrop-filter` (C-16).
3. **Tinggi:** panel Detail maksimal 60 `dvh`, panel Pengaturan Peta setinggi isinya dengan maksimal 70 `dvh`. Isi di-scroll di dalam panel.
4. **Footer atribusi tetap terlihat.** Panel berada tepat di atas footer (C-09), bukan menutupinya.
5. **Top bar tetap terlihat** di atas panel Detail. Saat panel terbuka, tombol Detail menampilkan tanda ✕ lewat CSS (`#panel-toggle[aria-expanded="true"]::after`), supaya jelas cara menutupnya.
6. **Pengaturan Peta:** saat terbuka, seluruh `details.map-settings` (termasuk `summary`) dipindah ke bawah layar dengan `position: fixed`. Dengan begitu `summary` menjadi kepala panel *"⚙ Pengaturan Peta ✕"* yang bisa diketuk untuk menutup. Tanpa aturan ini, panel akan menutupi tombol ⚙ sehingga tidak bisa ditutup.
7. **Kalau Detail dan Pengaturan Peta terbuka bersamaan,** panel Pengaturan Peta tampil di atas. Menutup satu panel otomatis saat panel lain dibuka butuh JS, jadi tidak dilakukan.
8. Area peta di atas panel **tetap bisa disentuh** (putar, geser, klik lereng).

---

## 3. Fitur yang Disembunyikan

| Fitur | Elemen | Cara | Alasan |
|---|---|---|---|
| Kotak cari gunung | `#volcano-search` beserta `label` miliknya | CSS `display: none` | Dropdown gunung sudah cukup. Warga biasanya hanya membuka satu gunung di dekatnya |
| Tab Seismik | `#t-seismik` dan `#tab-seismik` | CSS `display: none` | Grafik helicorder terlalu teknis untuk warga |
| Teks *"VULKAS · MAGMA API Hackathon 2026"* di footer | Elemen teks di `footer.attribution` | Hapus dari HTML **kalau** elemen itu tidak punya ID yang dipakai JS. Kalau ragu, sembunyikan dengan CSS | Tidak dibutuhkan warga |
| Teks label tombol ⚙ dan Reset | `summary` panel ⚙ dan `#btn-reset` | Teks disembunyikan secara visual. Nama tombol tetap lewat `aria-label` dan `title` (4.3) | Tombol menjadi ikon bulat |
| Blok Rekomendasi Resmi PVMBG di tab Info | Lihat 4.9 | CSS `display: none` | Bagian 5 |
| Badge level dan nama gunung di kartu Info | Lihat 4.9 | CSS `display: none` | Sudah tampil di top bar |

**Tidak disembunyikan** (tetap ada): timeline Terkini / Replay, semua pengaturan teknis (dipindah ke ⚙ Lanjutan), basemap, tab Info, tab CCTV / Thermal, tab Cuaca Puncak, inspektor titik, tombol Reset kamera, dan semua teks atribusi.

---

## 4. Rincian Perubahan per Elemen

### 4.1 Top bar (`header.topbar`)

| Elemen | Perubahan | Cara |
|---|---|---|
| `.brand` | Mode embed: disembunyikan seluruhnya (Portal Warga sudah punya header). Mode mandiri: hanya ikon dan judul | CSS `body.embed .brand { display: none }` |
| `#volcano-search` | **Disembunyikan** (Bagian 3) | CSS |
| `#volcano-select` | Satu-satunya pemilih gunung. Mengambil sisa lebar top bar | CSS |
| `#status-badge` | **Satu-satunya** tempat level resmi. Teks tidak disingkat | — |
| `span.spinner` | Tetap | — |
| `#mode-badge` | **Dipindah ke footer** (4.6) | Pindah posisi di DOM |
| `#panel-toggle` | Teks label *"Detail"*. Saat terbuka menampilkan ✕ lewat CSS. ID, `aria-controls`, dan `aria-expanded` tetap | Ubah teks di HTML + CSS `::after` |

### 4.2 Pengaturan peta (`div.map-controls`)

Bungkus `div.map-controls` dengan `<details class="map-settings">` dan `<summary>`. Di dalamnya, tambahkan satu `<details class="map-advanced">` dengan `<summary>⚙ Lanjutan</summary>`. Kedua `details` tertutup secara default.

```
⚙ Pengaturan Peta
   Basemap                 [OpenStreetMap ▾]
   Mode Hemat GPU          [ ]
   ▸ ⚙ Lanjutan
        Skala tinggi 3D    ──●──── 1.5x
        [Putar 360°]
        ▸ Overlay WMS MAGMA
        Petunjuk kontrol (seret, klik kanan, scroll)
```

| Bagian | Isi (elemen yang dipindah) |
|---|---|
| **Langsung terlihat** saat ⚙ dibuka | `#basemap` beserta labelnya · pengaturan Mode Hemat GPU (kalau ada di implementasi) |
| **⚙ Lanjutan** | `#exaggeration` beserta label dan `#exaggeration-value` · `#btn-spin` · `details.ctl.wms` (berisi `#wms-toggle`, `#wms-layer`, `#wms-apply`, `#wms-note`) · `small.hint` |
| **Dipindah ke luar panel** | `#btn-reset` dan `#btn-gps` (ke `div.map-fab`) · `p.legend` dan `p#ash-chip` (ke `div.map-legend-row`) |

- Label bagian lanjutan memakai **"Lanjutan"**, bukan "Advanced". Spesifikasi 3D mewajibkan semua teks untuk pengguna memakai bahasa Indonesia.
- **Desktop:** isi panel muncul sebagai popover di atas tombol ⚙ (lebar ±260 px, tinggi maksimal 70 `vh` dengan scroll sendiri, supaya tetap muat saat Lanjutan dibuka).
- **HP:** tampil sebagai panel bawah sesuai 2.5 (seluruh `details` dipindah ke bawah layar, dan `summary` menjadi kepala panel).

### 4.3 Tombol mengambang (`div.map-fab`)

| Tombol | Bentuk (desktop dan HP) | Nama untuk aksesibilitas |
|---|---|---|
| ⚙ Pengaturan Peta (`summary` dari `details.map-settings`) | Bulat, gelap, **ikon saja** | `aria-label` dan `title`: *"Pengaturan Peta"* |
| `#btn-reset` ↺ | Bulat, gelap, **ikon saja** | `aria-label` dan `title`: *"Reset Kamera"* |
| `#btn-gps` 📍 | Pil **kuning dengan teks** *"Lokasi Saya"* | Teks tombol |

- Cara membuat ikon saja: tambahkan `aria-label` dan `title` di HTML, lalu sembunyikan teksnya secara visual dengan CSS. Ikon SVG yang sudah ada tetap dipakai. Jangan mengandalkan pembungkus `span` kalau teks tombol diubah oleh JS.
- Target sentuh minimal **44 × 44 px**.

### 4.4 Legenda dan sumber zona (`div.map-legend-row`)

- `p.legend` dan `p#ash-chip` **selalu terlihat** di bawah peta, karena keduanya dibutuhkan untuk membaca warna dan kolom abu.
- Tambahkan elemen teks statis baru `p.zone-source`:
  > *"Zona di peta dibaca otomatis dari teks rekomendasi resmi PVMBG · **Lihat teks resmi ›**"*
  - Tautan menuju tab **Rekomendasi** Portal Warga (rute mengikuti implementasi Portal Warga), dengan `target="_top"` supaya terbuka di halaman induk saat modul tampil sebagai embed.
  - Teks ini statis. Jangan ditambah tanggal atau angka yang membutuhkan JS.

### 4.5 Timeline (`section#timeline`)

- **Tetap ada.** Bungkus dengan `<details class="timeline-wrap">` dan `<summary>Timeline · Terkini / Replay</summary>` (di HP cukup *"Timeline"*). Tertutup secara default.
- Saat dibuka: lebar maksimal 520 px (desktop) atau selebar layar (HP), tinggi maksimal 40 `dvh` dengan scroll sendiri.
- Isi dan perilaku timeline tidak berubah. Kolom abu di peta dan `#ash-chip` tetap terlihat walaupun timeline tertutup.
- Catatan: saat dibuka dengan `?mode=replay`, panel timeline tetap tertutup sampai pengguna mengetuknya (membukanya otomatis butuh JS).

### 4.6 Footer (`footer.attribution`)

- Isi: `Sumber: MAGMA Indonesia, PVMBG` · `Diperbarui {#attr-time}` · `#mode-badge` · disclaimer.
- `#mode-badge` dipindah ke sini dari top bar. `#attr-mode` disembunyikan dengan CSS supaya mode data tidak tampil dua kali. Elemen `#attr-mode` tetap ada di DOM.
- Teks hackathon dihapus atau disembunyikan (Bagian 3).
- Desktop satu baris. HP boleh beberapa baris. Teks disclaimer **tidak disingkat dan tidak diubah** (lihat T-01).
- Padding atas dan bawah footer dibuat rapat (±8 px).

### 4.7 Kartu inspektor (`section#inspector`)

- **Dipindah dari panel samping ke `div.map-stack`**, supaya hasil klik lereng tetap terlihat walaupun panel Detail tertutup. Ini penting karena di mode embed panel Detail tertutup secara default.
- Lebar maksimal 360 px (desktop) atau selebar layar (HP), tinggi maksimal 45 `dvh` dengan scroll sendiri.
- **Wajib diuji:** tombol tutup `[data-close="inspector"]` masih berfungsi setelah dipindah. Kalau tidak berfungsi (misalnya pendengar kliknya hanya dipasang di panel samping), **kembalikan `#inspector` ke posisi semula** dan catat sebagai temuan. Jangan mengubah JS.

### 4.8 Panel Detail (`aside#side-panel`)

- **Desktop:** drawer di atas peta (posisi absolut di kanan, lebar 360 px). Peta tetap selebar layar dan tidak menyempit saat panel dibuka.
- **HP:** panel bawah sesuai 2.5 (dua keadaan, tanpa handle tarik, footer atribusi tetap terlihat).
- Buka dan tutup tetap memakai `#panel-toggle` dan kelas `body.panel-collapsed` yang sudah ada.
- Tab yang terlihat: **Info · CCTV / Thermal · Cuaca Puncak**. Tab **Seismik disembunyikan** (Bagian 3).
- **Wajib diuji:** navigasi panah kiri/kanan di tab tidak berhenti di tab Seismik yang tersembunyi. Kalau berhenti di sana (panel kosong), **tampilkan kembali tab Seismik** dan catat sebagai temuan. Jangan mengubah JS.
- Status awal tidak berubah: tertutup di mode embed, terbuka di mode mandiri (lihat T-04).

### 4.9 Isi tab Info

| Bagian yang dirender `renderInfo` | Perubahan |
|---|---|
| Badge level di kartu gunung | Disembunyikan (sudah ada di top bar) |
| Nama gunung di kartu | Disembunyikan (sudah ada di pemilih gunung) |
| Lokasi, elevasi puncak, berlaku sejak, koordinat | **Tetap** |
| Blok **Rekomendasi Resmi PVMBG**: judul, tag ancaman, daftar zona, teks original | **Disembunyikan** (Bagian 5) |
| Baris sumber (`p.source-line`) | **Tetap** |

- Semua disembunyikan dengan CSS (`display: none`) memakai selector yang sesuai markup `renderInfo`. Cek markup A-06 atau DOM aktual.
- Kalau blok rekomendasi **tidak punya pembungkus atau class sendiri**, sehingga tidak bisa disembunyikan tanpa ikut menyembunyikan bagian lain, **hentikan langkah ini dan tanyakan**. Jangan mengubah `panel.js`.

### 4.10 Atribusi peta MapLibre

- Kontrol atribusi tetap di posisi dan konfigurasi bawaannya (`compact: true`, kanan atas).
- **Saat awal dibuka, atribusi harus terlipat menjadi ikon ⓘ.** Pada implementasi sekarang atribusi masih terbuka penuh, jadi bagian ini wajib dikerjakan.
- Dengan CSS, teks atribusi panjang disembunyikan sampai tombol ⓘ ditekan atau difokuskan (misalnya memakai `:hover` dan `:focus-within` pada `.maplibregl-ctrl-attrib`).
- Atribusi basemap dan terrain **wajib tetap bisa dibaca** lewat ⓘ, karena lisensinya (CC BY, ODbL) mewajibkannya.

---

## 5. Penghapusan Rekomendasi dari Modul 3D

**Keputusan:** blok *Rekomendasi Resmi PVMBG* tidak ditampilkan di modul 3D.

**Pengganti:** baris sumber zona `p.zone-source` (4.4), yang selalu terlihat dan menautkan ke teks resmi di tab Rekomendasi Portal Warga.

**Alasan pengganti wajib ada:** lingkaran dan sektor di peta adalah hasil ekstraksi otomatis dari teks rekomendasi. Pengguna harus tetap tahu dasar zona itu dan bisa membaca teks aslinya, supaya zona tidak terlihat seperti pernyataan sistem.

Data rekomendasi dari backend **tidak diubah**. Data itu tetap dipakai untuk menggambar zona.

---

## 6. Perubahan Dokumen yang Wajib Dicatat

| Dokumen | Bagian | Perubahan |
|---|---|---|
| `SPEC_TEKNIS_GUNUNG_API_3D.md` | Bagian 20 | *"Teks rekomendasi original tampil utuh di tab Info"* diganti *"Teks rekomendasi resmi bisa dibuka dari tautan sumber zona"* |
| `SPEC_TEKNIS_GUNUNG_API_3D.md` | Bagian 20 | *"CCTV, Seismik, dan Cuaca termuat"* diganti *"CCTV dan Cuaca termuat. Tab Seismik disembunyikan di tampilan warga"* |
| `README.md` | Tabel fitur utama | Panel samping menjadi Info, CCTV, dan Cuaca. Kotak cari tidak lagi tampil |
| `README.md` | Status dan keterbatasan | Teks rekomendasi tampil di tab Rekomendasi Portal Warga, bukan di modul 3D |

---

## 7. Integrasi di Portal Warga

Modul ini tampil dengan `?code={code}&embed=1` di tab **Peta 3D** Portal Warga.

Aturan untuk Portal Warga:
1. **Ruang bawah tampilan 3D = tinggi menubar + `env(safe-area-inset-bottom)` + ±8 px.** Tidak ada ruang tambahan, supaya footer modul 3D menempel rapat di atas menubar tanpa pita kosong.
2. Selama tab Peta 3D terbuka, **chip atribusi milik Portal Warga disembunyikan**, karena modul 3D sudah menampilkan atribusinya sendiri. Ini menghindari atribusi tampil dua kali.
3. Banner Portal Warga dan layar alarm darurat (W-03) **tetap bisa muncul** di atas tampilan 3D.

---

## 8. Pemetaan Sebelum → Sesudah

| Sekarang | Sesudah |
|---|---|
| Panel kontrol kiri selalu terbuka | ⚙ Pengaturan Peta (tertutup secara default) |
| Basemap, skala tinggi, putar 360°, WMS, petunjuk dalam satu panel | Basemap dan Mode Hemat GPU di ⚙; skala tinggi, putar 360°, WMS, dan petunjuk di **⚙ Lanjutan** |
| Tombol Reset dan Lokasi GPS di dalam panel kontrol | Tombol mengambang: ↺ (ikon) dan 📍 Lokasi Saya (teks, kuning) |
| Tombol ⚙ dan Reset dengan teks | Ikon bulat dengan `aria-label` |
| Legenda di dalam panel kontrol | Bilah legenda di bawah peta |
| Kotak timeline besar di atas peta | Pil *Timeline ▸*, dibuka saat diketuk |
| Kotak cari dan dropdown | Dropdown saja (kotak cari disembunyikan) |
| Badge level di header dan di kartu Info | Hanya di header |
| Badge mode di header dan di footer | Hanya di footer |
| Nama gunung di dropdown dan di kartu Info | Hanya di dropdown |
| Tombol *"Panel"* | Tombol *"Detail"* (✕ saat terbuka) |
| Panel samping menyempitkan peta | Drawer di atas peta (desktop), panel bawah (HP) |
| Tab Info · CCTV · Seismik · Cuaca | Tab Info · CCTV · Cuaca (Seismik disembunyikan) |
| Kartu inspektor di dalam panel samping | Mengambang di atas peta |
| Blok Rekomendasi Resmi PVMBG di tab Info | Baris sumber zona + tautan ke teks resmi |
| Atribusi peta panjang selalu terbuka | Terlipat di ikon ⓘ |
| Teks *"VULKAS · MAGMA API Hackathon 2026"* di footer | Dihapus atau disembunyikan |
| Pita kosong antara footer dan menubar Portal Warga | Footer rapat ke menubar |
| Brand di mode embed | Disembunyikan |

---

## 9. Temuan di Luar Layout (tidak dikerjakan di sini)

| ID | Temuan | Catatan |
|---|---|---|
| T-01 | Disclaimer modul 3D berbunyi *"Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG"*, berbeda dari teks baku modul lain (*"bukan kanal"*) | Teks ini ada di `src/data.js` dan diuji. Putuskan satu teks untuk seluruh ekosistem |
| T-02 | Inspektor titik menampilkan **"vonis"** dengan warna merah, oranye, dan hijau (A-05) | Cek kata-katanya. Kalau berupa "Aman"/"Bahaya", bertentangan dengan prinsip ekosistem bahwa sistem tidak memberi vonis |
| T-03 | Tanggal tampil dalam format ISO (`2026-07-15`, `2026-12-05`) | Modul lain memakai format Indonesia (`15 Jul 2026`). Perlu perubahan JS |
| T-04 | Panel Detail terbuka secara default di mode mandiri | Membuatnya tertutup butuh JS. Di mode embed sudah tertutup |
| T-05 | Footer menampilkan *"Diperbarui Menunggu sinkronisasi"* | Teks berasal dari JS. Periksa apakah ini kondisi yang benar saat mode snapshot |

---

## 10. Kriteria Penerimaan

- **AC-3D-01** `git diff` hanya menunjukkan perubahan di `public/index.html` dan `public/style.css`.
- **AC-3D-02** `npm test` menghasilkan **37/37 lulus**.
- **AC-3D-03** Semua ID di Bagian 15.1 spesifikasi tetap ada, masing-masing tepat satu kali, termasuk elemen yang disembunyikan.
- **AC-3D-04** Uji sekali pandang (Bagian 1) terpenuhi di 1366 × 768 dan 360 × 740.
- **AC-3D-05** Di atas peta hanya ada tiga kelompok (2.1), ditambah kontrol bawaan peta di kanan atas.
- **AC-3D-06** Saat awal dibuka, ⚙ Pengaturan Peta, ⚙ Lanjutan, dan Timeline tertutup. Di mode embed, Detail juga tertutup.
- **AC-3D-07** Panel ⚙ langsung menampilkan Basemap (dan Mode Hemat GPU kalau ada). Skala tinggi, Putar 360°, Overlay WMS, dan petunjuk kontrol ada di ⚙ Lanjutan. Semuanya berfungsi sama seperti sebelumnya.
- **AC-3D-08** Tombol ⚙ dan Reset tampil sebagai ikon bulat dengan `aria-label` dan `title`. Lokasi Saya tampil dengan teks dan menjadi satu-satunya tombol kuning.
- **AC-3D-09** Kotak cari, tab Seismik, dan teks hackathon tidak tampil. Konsol browser tidak menunjukkan error baru.
- **AC-3D-10** Navigasi panah di tab panel Detail tidak berhenti di tab Seismik yang tersembunyi (atau dicatat sesuai 4.8).
- **AC-3D-11** Legenda, `#ash-chip`, dan baris sumber zona selalu terlihat. Tautan *Lihat teks resmi* membuka tab Rekomendasi.
- **AC-3D-12** Mode data, waktu pembaruan, dan disclaimer selalu terlihat (C-09, C-11). Label level resmi dan disclaimer tidak disingkat.
- **AC-3D-13** Level resmi, mode data, dan nama gunung masing-masing hanya tampil di satu tempat.
- **AC-3D-14** Kartu inspektor terlihat saat lereng diklik walaupun panel Detail tertutup, dan tombol tutupnya berfungsi (atau dicatat sesuai 4.7).
- **AC-3D-15** Panel Detail desktop tidak menyempitkan peta. Di HP, panel Detail dan Pengaturan Peta bisa dibuka dan ditutup dengan satu ketukan, tanpa handle tarik, dan footer tetap terlihat saat panel terbuka.
- **AC-3D-16** Atribusi peta terlipat menjadi ⓘ saat awal dibuka, dan teks lengkapnya bisa dibaca lewat ⓘ.
- **AC-3D-17** Tidak ada `backdrop-filter`, blur, atau animasi terus-menerus yang ditambahkan. Verifikasi manual Bagian 17 spesifikasi (orbit, geser, luncuran, klik pin) tetap lulus.
- **AC-3D-18** Di tab Peta 3D Portal Warga, menubar tidak menutupi footer, legenda, atau panel, dan tidak ada pita kosong antara footer dan menubar.
- **AC-3D-19** Target sentuh di HP minimal 44 × 44 px.
- **AC-3D-20** Semua kontrol bisa dipakai dengan keyboard (`summary` bisa difokuskan, tab panel bisa dipindah dengan panah).

---

## 11. Urutan Pengerjaan

1. **HTML:**
   - Tambah wadah `div.map-stack` dan `div.map-fab`, lalu pindahkan elemen sesuai 2.4.
   - Tambah `details.map-settings` dan `details.map-advanced` di dalamnya, lalu pindahkan elemen sesuai 4.2.
   - Tambah `details.timeline-wrap` dan `p.zone-source`.
   - Pindahkan `#mode-badge` ke footer. Ganti teks tombol menjadi *"Detail"*. Tambah `aria-label` dan `title` untuk ⚙ dan Reset.
   - Hapus atau tandai teks hackathon di footer.
2. **Uji fungsi dasar** sebelum menyentuh CSS: pilih gunung, basemap, Mode Hemat GPU, skala, putar, reset, GPS, WMS, timeline, tab panel, klik lereng, tutup inspektor.
3. **CSS penyembunyian** (Bagian 3 dan 4.9), lalu uji ulang navigasi tab dan konsol browser.
4. **CSS desktop:** top bar, drawer Detail, tombol ikon, popover ⚙, wadah bawah, footer, atribusi peta terlipat.
5. **CSS HP** (≤ 900 px): panel bawah sesuai 2.5, susunan top bar, ukuran sentuh.
6. **Portal Warga:** ruang bawah dan chip atribusi sesuai Bagian 7, lalu cek di tab Peta 3D.
7. **Uji** seluruh kriteria di Bagian 10, lalu perbarui dokumen sesuai Bagian 6.
