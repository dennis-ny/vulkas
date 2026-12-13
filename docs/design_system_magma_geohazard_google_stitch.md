# Design System — **VULKAS** (Ekosistem Ketangguhan Geohazard MAGMA)

Dokumen ini adalah panduan *Design System* tunggal untuk seluruh ekosistem **VULKAS** (merujuk pada [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md)), mencakup **Portal Warga (PWA Mobile)**, **Dashboard Operator Pusdalops (Web Desktop)**, serta **Varian Kanvas 3D WebGL**. Gaya visual memadukan **layout peta interaktif *floating*** dengan **komponen *bold*, *high-contrast*, dan *rounded*** untuk pemantauan serta tanggap darurat kebencanaan geologi (Gunung Api, Gempa Bumi, dan Gerakan Tanah).

---

## 1. Visual Direction & Aesthetic

* **Style:** Modern Editorial Utility — bersih, tegas, mudah dipindai dalam kondisi darurat, namun tetap terasa modern dan *approachable*.
* **Contrast:** Kontras tinggi antara *Deep Midnight Navy* (`#0F0B2C`) dengan *Pure White* (`#FFFFFF`) dan aksen warna solid yang kuat (*Electric Blue* `#303CEC` & *Vibrant Yellow* `#FED41E`).
* **Hierarchy:** Menggunakan *color-blocking* (kartu biru penuh atau latar kuning penuh) untuk informasi prioritas, dipadukan dengan kartu putih bersih di atas kanvas *soft off-white*.
* **Map-First Experience:** Halaman utama menggunakan peta layar penuh (*full-bleed*) dengan seluruh kontrol (filter, preview kartu, navigasi bawah) melayang (*floating*) di atas peta.

---

## 2. Color Palette

### A. Brand & UI Colors
| Role | Token Name | Hex | Penggunaan |
| :--- | :--- | :--- | :--- |
| **Primary Brand** | `color-primary` | `#303CEC` | Kartu *hero/highlight*, bar grafik aktif, toggle aktif, tombol aksi sekunder spesial, indikator fokus. |
| **Secondary Accent** | `color-accent` | `#FED41E` | Tombol CTA utama (*highlight*), latar layar ringkasan/rencana, *badge* sorotan, *peak bar* pada grafik, ikon nomor urutan. |
| **Dark / Ink Primary** | `color-ink` | `#0F0B2C` | Teks utama, tombol CTA *dark*, tab aktif, *backdrop* modal/bottom sheet, border tombol *outline*. |
| **Canvas Light** | `color-bg` | `#F6F6FA` | Latar belakang utama halaman non-peta. |
| **Surface White** | `color-surface` | `#FFFFFF` | Kartu konten, *floating bottom sheet*, *floating dock*, chip tidak aktif. |
| **Muted Text** | `color-ink-muted` | `#6E6B85` | Subjudul, timestamp, label sumbu grafik, metadata sekunder. |
| **Soft Tint / Inactive** | `color-tint-blue` | `#D8DBFD` | Bar grafik tidak aktif, latar chip lembut, *track* toggle non-aktif. |

### B. Semantic Status Colors (4 Tingkat Aktivitas Resmi Gunung Api)
| Status Resmi | Token Name | Hex | Teks Kontras | Soft Tint (15%) | Penggunaan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Level IV (Awas) / Darurat** | `status-danger` | `#F65A4B` | `#FFFFFF` | `rgba(246, 90, 75, 0.15)` | Level IV (Awas), layar alarm darurat penuh, zona KRB III, VONA RED, radius larangan utama di peta. |
| **Level III (Siaga)** | `status-alert` | `#F2994A` | `#0F0B2C` | `rgba(242, 153, 74, 0.18)` | Level III (Siaga), VONA ORANGE, poligon sektor bahaya di peta. |
| **Level II (Waspada)** | `status-warning` | `#FED41E` | `#0F0B2C` | `rgba(254, 212, 30, 0.22)` | Level II (Waspada), VONA YELLOW, pita penanda Mode Simulasi Latihan (Drill). |
| **Level I (Normal) / Aman** | `status-safe` | `#3C8558` | `#FFFFFF` | `rgba(60, 133, 88, 0.15)` | Level I (Normal), VONA GREEN, status keselamatan warga *"Aman"* (laporan manusia). |

### C. Citizen Vulnerability Pin Colors (Khusus Peta Radar Evakuasi Operator)
| Kategori Kerentanan | Token Name | Hex | Penanda Visual di Peta Radar |
| :--- | :--- | :--- | :--- |
| **Umum / Sehat** | `pin-general` | `#303CEC` | Titik biru solid dengan ring putih `2px`. |
| **Lansia** | `pin-elderly` | `#F65A4B` | Titik merah solid; ditambah *pulse ring* bila berstatus *Butuh Bantuan (Diam)*. |
| **Disabilitas** | `pin-disability` | `#F2994A` | Titik oranye solid kontras tinggi dengan ring putih `2px`. |
| **Ibu Hamil** | `pin-pregnant` | `#8B5CF6` | Titik ungu terang dengan ring putih `2px`. |

> **Indikator Kesegaran & Pergerakan pada Pin:** Pin dengan sinyal GPS `> 15 menit` (*stale*) dirender dengan `opacity: 0.45` dan garis tepi putus-putus. Pin warga yang terdeteksi otomatis bergerak menjauh (`≥ 300 m`) diberi ikon panah arah keluar.

---

## 3. Typography

* **Font Family:** `Plus Jakarta Sans` (atau fallback `Inter`, `DM Sans`, sans-serif).
* **Karakteristik:** Heading sangat tebal (*ExtraBold* / *Black*) dengan *letter-spacing* rapat agar mirip gaya editorial pada Gambar 2.

| Level | Weight | Size | Line Height | Letter Spacing | Warna Default |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Display / Hero** | 800 (ExtraBold) | `32px` | `1.1` | `-0.03em` | `#0F0B2C` |
| **H1 / Sheet Title** | 800 (ExtraBold) | `24px` | `1.2` | `-0.02em` | `#0F0B2C` |
| **H2 / Card Title** | 700 (Bold) | `18px` | `1.3` | `-0.01em` | `#0F0B2C` |
| **Body Regular** | 500 (Medium) | `14px` | `1.5` | `0` | `#0F0B2C` |
| **Caption / Meta** | 500 (Medium) | `12px` | `1.4` | `0` | `#6E6B85` |
| **Badge / Chip** | 700 (Bold) | `11px` | `1.0` | `0.01em` | Sesuai kontras |

---

## 4. Spacing, Radius & Elevation

* **Base Grid:** `4px` (`8px`, `12px`, `16px`, `20px`, `24px`).
* **Screen Padding:** `16px` – `20px` horizontal.
* **Border Radius:**
  * **Pill (Buttons, Chips, Tabs, Floating Nav):** `9999px`
  * **Bottom Sheet (Top Corners):** `28px`
  * **Large Cards / Hero Cards:** `24px`
  * **List Item Cards / Thumbnails:** `16px`
  * **Small Icon/Number Box:** `10px`
* **Elevation / Shadow:**
  * Komponen di atas halaman normal: *Flat* dengan kontras warna latar (`#FFFFFF` di atas `#F6F6FA`), tanpa shadow berat.
  * Komponen *floating* di atas peta: Soft shadow `0px 8px 24px rgba(15, 11, 44, 0.12)`.

---

## 5. Main Layout Specification — Map Screen (Referensi Gambar 1)

Gunakan struktur ini untuk layar utama (**Explore / Peta Geohazard**):

1. **Full-Bleed Interactive Map:**
   * Latar peta bergaya *light & minimal* (jalan dan label abu-abu lembut agar warna status `#F65A4B`, `#FED41E`, `#3C8558` langsung menonjol).
2. **Floating Top Filter Bar:**
   * Posisi: `16px` di bawah *status bar*, melayang di atas peta.
   * Kiri: Deretan *pill chips* horizontal (*scrollable*) untuk filter domain (`Semua`, `Gunung Api`, `Gempa`, `Longsor`). Chip aktif memakai fill `#0F0B2C` teks `#FFFFFF`; chip non-aktif memakai fill `rgba(255,255,255,0.92)` teks `#0F0B2C`.
   * Kanan: Chip dropdown ringkas (mis. `Level III+`) dan tombol ikon bulat (`40px x 40px`) untuk filter lanjutan / layer WMS.
3. **Map Hazard Zones & Cluster Markers:**
   * **Radial Zone Overlay:** Lingkaran gradien transparan di sekitar titik gunung api / episenter gempa (`#F65A4B` untuk Siaga/Awas, `#FED41E` untuk Waspada, `#3C8558` untuk Normal).
   * **Center Marker:** Lingkaran solid (`36px x 36px`) dengan angka atau ikon di tengah.
   * **Floating Label Pill:** Pil putih kecil (`#FFFFFF`, shadow lembut) melayang tepat di atas atau bawah titik, menampilkan nama gunung / magnitudo (mis. `G. Semeru • Siaga` atau `M 5.5 • 10 km`).
4. **Floating Bottom Preview Card:**
   * Melayang `12px` di atas *Bottom Navigation Bar*, radius `24px`, latar `#FFFFFF`.
   * Kiri: Foto visual CCTV / thumbnail laporan berbentuk kotak rounded (`88px x 88px`, radius `16px`).
   * Kanan:
     * Baris atas: Badge status (mis. dot `#F65A4B` + teks `Siaga`) dan indikator waktu/jarak (mis. `12 menit lalu`).
     * Tengah: Nama lokasi / gunung api (Bold `16px`, `#0F0B2C`) dan kabupaten/provinsi (`12px`, `#6E6B85`).
     * Bawah: 2–3 *mini pill tags* (mis. `3.676 mdpl`, `Erupsi`, `Radius 5 km`) berlatar `#F6F6FA`.
5. **Floating Pill Bottom Navigation Bar (Portal Warga PWA):**
   * Melayang di bawah dengan margin `16px` kiri-kanan, bentuk kapsul (`border-radius: 9999px`), tinggi `64px`, latar `#FFFFFF` dengan shadow lembut.
   * Berisi **4 tab utama Portal Warga**: **`Risiko Saya`**, **`Lingkar Keluarga`**, **`Peta 3D`**, dan **`Rekomendasi`**. Tab aktif berwarna `#0F0B2C` (atau `#303CEC`) dengan ikon *filled/bold*, tab non-aktif berwarna `#6E6B85`.

---

## 6. Component Library (Referensi Gambar 2)

### A. Buttons
* **Primary Dark Button:** Height `52px`, `border-radius: 9999px`, fill `#0F0B2C`, text `#FFFFFF` (Bold `15px`). Digunakan untuk aksi konfirmasi utama (mis. `Cek Lokasi Saya`, `Lihat Detail Laporan`).
* **Primary Accent Button:** Height `52px`, `border-radius: 9999px`, fill `#FED41E`, text `#0F0B2C` (Bold `15px`). Digunakan untuk CTA sorotan utama (mis. `Pantau Sekarang`).
* **Secondary Outline Button:** Height `52px`, `border-radius: 9999px`, fill `#FFFFFF`, border `1.5px solid #0F0B2C`, text `#0F0B2C` (Bold `14px`).
* **Circular Icon Button:** `40px x 40px`, `border-radius: 9999px`, fill `#FFFFFF`, ikon `#0F0B2C` (untuk tombol *Back*, *Close*, *Filter*).

### B. Segmented Control / Tabs
* Kontainer kapsul penuh (`border-radius: 9999px`), latar `#FFFFFF`, padding `4px`.
* Item aktif: fill `#0F0B2C`, text `#FFFFFF` (Bold `13px`).
* Item non-aktif: transparan, text `#6E6B85`.
* Contoh penggunaan: Tab `VAR` | `VEN` | `VONA` pada halaman detail gunung api.

### C. Highlight Hero Card (Blue Color-Block)
* Latar `#303CEC`, `border-radius: 24px`, padding `20px`.
* Di pojok kiri atas: *Pill badge* kecil berlatar `#FED41E`, teks `#0F0B2C` Bold (mis. `Pembaruan Terkini` atau `Level III • Siaga`).
* Judul utama: Teks `#FFFFFF` ExtraBold `22px` (mis. `G. Semeru, 12:39 WIB`).
* Deskripsi singkat: Teks `rgba(255,255,255,0.85)` `13px`.

### D. Metric / Distribution Blocks (Yellow Screen / Dashboard)
* Layar ringkasan atau *section* statistik dapat menggunakan latar `#FED41E` dengan *Display Heading* `#0F0B2C` ExtraBold.
* **3-Column Stat Cards:** Tiga kartu berdampingan (`border-radius: 20px`, padding `16px`) dengan angka persentase/jumlah besar (`24px` ExtraBold) di atas dan label di bawah:
  * Kartu 1 (Siaga/Bahaya): Fill `#F65A4B`, text `#FFFFFF`.
  * Kartu 2 (Info/Waspada): Fill `#303CEC`, text `#FFFFFF`.
  * Kartu 3 (Aman/Normal): Fill `#3C8558` atau `#0F0B2C`, text `#FFFFFF`.

### E. Activity / Seismic Bar Chart
* Grafik batang vertikal dengan ujung membulat penuh (`border-radius: 9999px`).
* Batang normal/aktif: `#303CEC`.
* Batang puncak/anomali tertinggi: `#FED41E` (atau `#F65A4B` jika melewati ambang bahaya).
* Batang latar/rendah: `#D8DBFD`.
* Label waktu di bawah (`00`, `06`, `12`, `18`, `23`) berwarna `#6E6B85`, ukuran `11px`.

### F. List Item Cards
* Kartu putih `#FFFFFF`, `border-radius: 18px`, padding `14px 16px`, jarak antar kartu `10px`.
* Kiri: Kotak kecil `36px x 36px` (`border-radius: 10px`) berisi nomor urutan atau ikon kategori, berlatar `#FED41E` (atau warna status `#F65A4B` / `#3C8558`).
* Tengah: Judul Bold (`15px`, `#0F0B2C`) + subjudul tanggal/lokasi (`12px`, `#6E6B85`).
* Kanan: *Status indicator dots* (deretan titik warna kecil) + ikon panah/chevron.

### G. Bottom Sheet Modal
* Muncul di atas layar dengan *backdrop* `#0F0B2C` (opacity `85%`).
* Permukaan `#FFFFFF`, `border-radius: 28px 28px 0 0`, memiliki *drag handle* kecil (`36px x 4px`, `#E2E0EC`) di tengah atas.
* Header berisi judul `H1` di kiri dan tombol *close* bulat di kanan.
* Di bagian bawah terdapat *Toggle Switch* (aktif `#303CEC`, non-aktif `#E2E0EC`) dan tombol aksi penuh `#0F0B2C`.

### H. Status Badges (Geohazard)
* **Siaga / Awas:** Fill `#F65A4B`, text `#FFFFFF` (atau soft tint `rgba(246,90,75,0.15)` dengan text `#F65A4B`).
* **Waspada:** Fill `#FED41E`, text `#0F0B2C`.
* **Aman / Normal:** Fill `#3C8558`, text `#FFFFFF` (atau soft tint `rgba(60,133,88,0.15)` dengan text `#3C8558`).

---

## 7. Varian Konteks Antar-Portal (Sinkronisasi Ekosistem)

### A. Portal Operator Desktop (`/operator` — Radar Evakuasi & Disposisi PIC)
* **Header Dashboard:** Latar putih `#FFFFFF`, teks `#0F0B2C`, dan aset logo `Vulkas-logo.png` pada desktop dan seluler. Tab aktif berbentuk kapsul berlatar `#FED41E` dengan teks `#0F0B2C` Bold. Tombol aksi `★ Simulasi Drill` memakai `#303CEC` dan beralih ke `#FED41E` saat latihan aktif.
* **Canvas & Surface:** Latar halaman `#F6F6FA`, kartu konten `#FFFFFF` (`border-radius: 20px–24px`), kartu metrik *color-blocked* (`#303CEC`, `#0F0B2C`, `#F65A4B`).
* **Pita Simulasi Latihan (Drill Ribbon):** Latar `#FED41E` penuh dengan teks `#0F0B2C` ExtraBold agar operator dan warga selalu dapat membedakan simulasi latihan dari status resmi MAGMA.

### B. Layar Alarm Darurat Penuh Warga (Level IV / Drill Takeover)
* Menggunakan latar penuh `#0F0B2C` dengan kartu peringatan utama `#F65A4B` dan tiga tombol kapsul raksasa (`height: 60px`): `#F65A4B` (*Butuh Bantuan Evakuasi*), `#FED41E` (*Sedang Mengungsi Mandiri*), dan `#3C8558` (*Sudah di Tempat Aman*).

### C. Varian Dark Midnight Navy — Khusus Kanvas WebGL Simulasi 3D (`/3d`)
* Agar kontur lereng satelit/topografi dan kolom abu 3D tetap kontras tajam tanpa menurunkan performa GPU:
  * Panel samping & header memakai latar gelap turunan Midnight Navy: `#0F0B2C` (utama) dan `#18133D` (kartu sekunder), border `#2A2456`, teks `#FFFFFF` dan `#B6B3CC`.
  * Panel mengambang di atas peta WebGL menggunakan `rgba(15, 11, 44, 0.92)` **tanpa `backdrop-filter: blur(...)`** (demi menjaga FPS WebGL di GPU terintegrasi).
  * Tombol aktif, aksen, dan badge level gunung tetap memakai palet yang sama (`#303CEC`, `#FED41E`, `#3C8558`, `#F2994A`, `#F65A4B`) serta font `Plus Jakarta Sans`.

---

## 8. Prompting Guidelines for Google Stitch

Saat men-generate layar di **Google Stitch**, gunakan instruksi tambahan ini bersama dokumen di atas:
* **Map Screen (Portal Warga):** *"Design a mobile geohazard map screen with a full-bleed light minimal map, floating top status pills, translucent radial hazard zones in `#F65A4B` and `#F2994A` with floating white pill labels, a floating white preview card above the dock, and a 4-tab floating white pill bottom navigation bar (`Risiko Saya`, `Lingkar Keluarga`, `Peta 3D`, `Rekomendasi`)."*
* **Detail / Bottom Sheet Screen:** *"Design a mobile bottom sheet over a `#0F0B2C` backdrop with `28px` top radius, a `#303CEC` hero status card containing a `#FED41E` badge, a rounded bar chart using `#303CEC` and `#FED41E`, clean toggle switches, and a full-width `#0F0B2C` pill CTA button."*
* **Operator Dashboard Screen:** *"Design a bold editorial desktop Pusdalops dashboard with a white top bar, `#0F0B2C` text, a `#FED41E` active pill tab, color-blocked stat cards (`#303CEC`, `#0F0B2C`, `#F65A4B`) on a `#F6F6FA` canvas, clean `#FFFFFF` 24px-rounded panels, and a mandatory MAGMA attribution footer."*
