# Prompt Google Stitch — Simulasi Gunung Api 3D (**VULKAS**)

Kumpulan prompt untuk membuat desain layar modul **Simulasi Gunung Api 3D** di Google Stitch. Isinya mengikuti spesifikasi modul 3D serta diselaraskan dengan **Varian Dark Midnight Navy untuk Kanvas WebGL** dari [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md) dan [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md).

Modul ini adalah **satu halaman interaktif (`/3d`)** yang dapat dibuka secara penuh (*standalone*) maupun di-embed (`?embed=1`) di dalam tab **Peta 3D** Portal Warga dan **Pantauan 3D** Dashboard Operator Pusdalops. Karena itu "layar" di file ini (kode **L-xx**) adalah keadaan halaman yang sama: tab yang berbeda, inspektor terbuka, mode replay, modal, embed, dan layar kecil.

---

## Cara Pakai

1. **Design System Terpadu (Varian Dark Midnight Navy 3D).** Salin isi **Lampiran A** di bawah (yang sudah disinkronkan ke [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md)) ke **DESIGN.md** di proyek Stitch sebelum membuat layar pertama.
2. Pilih mode **Web** (desktop, lebar 1440 px). Hanya L-09 yang memakai mode **Mobile**.
3. **Satu prompt untuk satu layar.** Jangan menggabungkan beberapa layar dalam satu prompt.
4. Mulai dengan **Prompt 00 (konteks) + L-01**. Layar lain adalah turunan L-01, jadi minta Stitch mempertahankan header, peta, kontrol, timeline, dan footer yang sama.
5. Untuk revisi, ubah **satu atau dua hal per prompt** (pakai prompt varian di Bagian 4), atau pakai fitur anotasi Stitch. Permintaan besar sekaligus cenderung membuat Stitch membangun ulang seluruh layout.
6. Instruksi prompt ditulis dalam bahasa Inggris supaya lebih konsisten diikuti, sedangkan **semua teks tampilan berbahasa Indonesia** dan harus dipakai persis sesuai tanda kutip. Teks ini sama dengan teks di prototipe.
7. Kalau hasilnya keluar dalam bahasa Inggris, kirim: `Switch all UI text to Indonesian. Keep the exact Indonesian copy from my previous prompt.`
8. Stitch tidak bisa merender peta 3D sungguhan. Peta di desain adalah **ilustrasi** lereng gunung dari sudut miring. Di prototipe, peta ini adalah MapLibre dengan terrain asli.
9. Data di prompt diambil dari **snapshot lokal** prototipe (Semeru, laporan 5 Des 2026). Data CCTV, helicorder, cuaca, dan info kawasan adalah **contoh untuk desain**, bukan data resmi.

### Urutan yang disarankan

| Urutan | Layar | Area di dokumen alur | Prioritas |
|---|---|---|---|
| 1 | L-01 Halaman Utama (tab Info) | A-01, A-02, A-03, A-04, A-06, A-12 | Inti |
| 2 | L-02 Inspektor Titik | A-05 | Inti |
| 3 | L-03 Replay Riwayat | A-04, F-10 | Inti (demo) |
| 4 | L-06 Tab Cuaca Puncak | A-09 | Inti |
| 5 | L-04 Tab CCTV / Thermal | A-07 | Pelengkap |
| 6 | L-05 Tab Seismik | A-08 | Pelengkap |
| 7 | L-07 Modal Gambar | A-10 | Pelengkap |
| 8 | L-08 Mode Embed | A-13 | Pelengkap |
| 9 | L-09 Layar Kecil | A-13 | Pelengkap |

### Data contoh (dipakai konsisten di semua layar)

| Item | Nilai |
|---|---|
| Gunung | Semeru (SMR) · Malang, Lumajang, Probolinggo, Pasuruan, Jawa Timur · 3.676 m dpl · -8.108, 112.920 |
| Status | Level III (Siaga) sejak 2026-07-15 |
| Daftar gunung | Level III (Siaga) · 4 · Level II (Waspada) · 22 · Level I (Normal) · 43 (total 69, tidak ada Level IV) |
| Zona | Lingkaran 5 km · sektor tenggara 13 km · sektor tenggara 17 km |
| Label peta | "Semeru", "Radius 5 km", "TG 13 km", "TG 17 km" |
| Ancaman | Awan Panas · Guguran Lava · Potensi Lahar · Lontaran Batu Pijar |
| VAR terbaru | Laporan 6 jam · periode 2026-12-05 06:00–12:00 WIB |
| VONA terakhir | 2026-12-05 12:39 WIB · ORANGE · "Eruption at 0539 UTC (1239 local). Ash-cloud is not observed." |
| Kejadian replay | VEN 2026-07-14 20:15 WIB · kolom abu ±1.000 m di atas puncak (±4.676 m dpl) ke arah timur laut, timur |
| Titik inspektor | -8.18000, 112.98000 · 10,37 km arah tenggara dari kawah |
| Waktu pembaruan | 11 Des 2026, 10.42 |

---

## 1. Prompt 00 — Konteks Proyek

Tempel di awal proyek, bersamaan dengan prompt L-01. Kalau di tengah jalan Stitch mulai melenceng, tempel ulang di awal prompt layar berikutnya.

```text
PROJECT CONTEXT
App: "VULKAS — Simulasi Gunung Api 3D", a single-page web module (standalone /3d and embeddable inside Citizen Portal & Pusdalops Dashboard) that visualizes official data on Indonesia's 69 active volcanoes from MAGMA Indonesia (PVMBG) on a 3D terrain map.
Users: residents near volcanoes, hikers, Pusdalops disaster officers, and hackathon judges.
The whole module is ONE page. The user picks one volcano, and every area of the page shows that volcano: the 3D map, the timeline, the side panel, and the point inspector.

LAYOUT (keep identical on every screen)
- Top bar (full width).
- Main area: a large 3D map on the left (flexible width) and a side panel on the right (390 px wide).
- Floating over the map: a map control panel at the top-left (232 px wide) and a timeline panel at the bottom-center (max 860 px wide).
- Map navigation buttons (zoom +/−, compass) and a small "ⓘ" attribution button at the top-right of the map.
- A thin attribution footer bar (full width) that is ALWAYS visible.

MAP ILLUSTRATION
Show the map as a tilted (about 60°) 3D satellite view of a cone-shaped volcano with a sky gradient and haze at the horizon. Map tiles only exist in a square box around the volcano; outside it the background is a plain dark color, like a diorama.

RULES FOR EVERY SCREEN
- Follow the existing DESIGN.md for all visual styling. Do not introduce new colors, fonts, shapes, or visual styles.
- All UI text must be in Indonesian. Use the exact copy I put in quotes.
- Volcano level badges always use four fixed level colors: Level I green, Level II yellow, Level III orange, Level IV red.
- The official recommendation text is always shown complete and unchanged. Zones drawn on the map are labeled as visualization only.
- Every data block ends with a small source line, for example: "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42".
- The footer on every screen contains: "Sumber: MAGMA Indonesia, PVMBG" · "Mode LIVE API" · "Diperbarui: 11 Des 2026, 10.42" · and on the right, in orange: "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG".
- Do not use any government logo (no PVMBG, Badan Geologi, or ESDM logo). The app logo is a simple flat orange triangle (a mountain).
- No login, no account, no admin, no upload.
```

---

## 2. Prompt Layar Inti

### L-01 — Halaman Utama (tab Info)

```text
Create the main screen of "Gunung Api 3D" with the volcano "Semeru" selected and the "Info" tab open in the side panel.

1. Top bar, left to right:
   - App logo and name "Gunung Api 3D" with subtitle "Visualisasi data MAGMA Indonesia"
   - Search field with placeholder "Cari nama, kode, atau provinsi…"
   - Volcano dropdown showing "Semeru (SMR) — Jawa Timur"
   - Orange level badge "Level III (Siaga)" followed by small text "sejak 2026-07-15"
   - Small green pill badge "LIVE API"
   - Small button "Panel"

2. Map (large, left), illustrated as described in the project context, with:
   - a label at the crater "Semeru" with a small white triangle pointing down to the summit
   - a translucent red circle around the summit, label "Radius 5 km" at its north edge
   - two translucent orange wedge-shaped sectors pointing south-east from the summit, labels "TG 13 km" and "TG 17 km"
   - labels are small rounded boxes that always face the viewer

3. Map control panel (floating top-left, semi-transparent dark), top to bottom:
   - "Basemap" dropdown: "Citra Sentinel-2 (EOX)"
   - "Skala tinggi 3D 1.5x" with a slider
   - Two buttons side by side: "⟳ Putar 360°" and "Reset Kamera"
   - Small hint text on separate short phrases: "Seret: putar & miringkan" · "Klik kanan + seret: geser" · "Scroll: zoom"
   - Button "📍 Lokasi GPS Saya"
   - Collapsed section "Overlay WMS MAGMA"
   - Legend with three small color squares: red "Radius larangan", orange "Sektor bahaya", grey-brown "Abu"

4. Timeline panel (floating bottom-center, semi-transparent dark):
   - Segmented toggle: "Terkini (Live)" (selected) | "Replay Riwayat Asli"
   - Line 1: "VAR terbaru: Laporan 6 jam · periode 2026-12-05 06:00–12:00 WIB"
   - Line 2: "VONA terakhir 2026-12-05 12:39 WIB (6 hari lalu): kolom abu tidak teramati."

5. Side panel (right, 390 px). Tabs: "Info" (selected), "CCTV / Thermal", "Seismik", "Cuaca Puncak". Info tab content, top to bottom:
   - Title "Semeru" with small code "SMR"
   - "Malang, Lumajang, Probolinggo, Pasuruan, Jawa Timur · 3.676 m dpl · -8.108, 112.920"
   - Orange badge "Level III (Siaga)" and text "berlaku sejak 2026-07-15"
   - Source line "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42 · status & tanggal berlaku resmi"
   - Section "Ancaman terdeteksi di rekomendasi" with chips: "Awan Panas", "Guguran Lava", "Potensi Lahar", "Lontaran Batu Pijar"
   - Section "Zona yang divisualisasikan", a list with a color square on each row and a small collapsible "kutipan" link:
     - orange "Sektor tenggara hingga 17 km"
     - orange "Sektor tenggara hingga 13 km"
     - red "Radius 5 km dari pusat aktivitas (larangan utama)"
   - Note: "Ekstraksi otomatis (heuristik) hanya untuk visualisasi. Acuan resmi adalah teks rekomendasi original di bawah."
   - Section "Rekomendasi (teks original MAGMA)", subtitle "Dari laporan VAR Laporan 6 jam · periode 2026-12-05 06:00–12:00 WIB", then a quote block (keep line breaks):
     "Rekomendasi
     1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi). Di luar jarak tersebut, masyarakat tidak melakukan aktivitas pada jarak 500 meter dari tepi sungai (sempadan sungai) di sepanjang Besuk Kobokan karena berpotensi terlanda perluasan awan panas hingga jarak 17 km dari puncak dan aliran lahar.
     2. Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Api Semeru karena rawan terhadap bahaya lontaran batu (pijar).
     3. Mewaspadai potensi awan panas, guguran lava, dan lahar di sepanjang aliran sungai/lembah yang berhulu di puncak Gunung Api Semeru, terutama sepanjang Besuk Kobokan, Besuk Bang, Besuk Kembar, dan Besuk Sat serta potensi lahar pada sungai-sungai kecil yang merupakan anak sungai dari Besuk Kobokan."
   - Section "Laporan aktivitas (VAR) terbaru":
     - "Visual: Gunung api tertutup Kabut 0-II. Asap kawah tidak teramati."
     - "Klimatologi: Cuaca cerah hingga berawan, angin lemah ke arah selatan dan barat daya. Suhu udara sekitar 22.0-28.0°C."
     - "Kegempaan:" as a list: "2 kali gempa Hembusan dengan amplitudo 3.0-9.0 mm dan lama gempa 42.0-46.0 detik." and "22 kali gempa Letusan/Erupsi dengan amplitudo 11.0-25.0 mm, dan lama gempa 94.0-147.0 detik."
     - Buttons "Foto Visual" and "Lihat di MAGMA ↗"
   - Section "VONA terakhir": orange chip "ORANGE", "2026-12-05 12:39 WIB · 6 hari lalu", then "Eruption at 0539 UTC (1239 local). Ash-cloud is not observed."
   - The side panel scrolls; it is fine if the lower sections are cut off.

6. Footer attribution (from project rules).

Follow DESIGN.md for all styling.
```

### L-02 — Inspektor Titik

```text
Using the same screen as "Halaman Utama", show the state after the user clicked a point on the volcano slope. Keep the top bar, map, controls, timeline, tabs, and footer unchanged.

1. On the map: a blue teardrop pin south-east of the summit, and a dashed white line from the crater to the pin.
2. At the top of the side panel, above the tabs, a card "Titik terpilih di lereng" with a "✕" close button:
   - "-8.18000, 112.98000"
   - "10,37 km dari pusat kawah Semeru (arah tenggara dari kawah)" (the distance in bold)
   - Green verdict row with a left accent bar: "Di luar radius larangan utama 5 km (selisih 5,37 km)"
   - Two orange rows with a left accent bar:
     "Berada di sektor tenggara ≤ 17 km yang disebut rekomendasi"
     "Berada di sektor tenggara ≤ 13 km yang disebut rekomendasi"
   - Small note: "Perbandingan otomatis terhadap zona hasil ekstraksi teks rekomendasi. Rujuk teks original dan arahan PVMBG/BPBD setempat."
   - Key-value list:
     "Wilayah" — "Kab. Lumajang, Jawa Timur"
     "KRB Gunung Api" — "Semeru · KRB II — berpotensi terlanda awan panas, aliran lava, lahar"
     "Kerentanan gerakan tanah" — "Menengah — dapat terjadi gerakan tanah jika curah hujan tinggi"
     "KRB gempa bumi" — "Di luar zona terpetakan"
     "Tsunami" — "Di luar zona rawan tsunami terpetakan"
   - Source line: "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42 · Geohazard Location Awareness"
3. Below the card, the "Info" tab content continues as before.

Follow DESIGN.md for all styling.
```

### L-03 — Replay Riwayat

```text
Using the same screen as "Halaman Utama", switch the timeline to "Replay Riwayat Asli". Keep the top bar, side panel, and footer unchanged.

1. On the map: add a 3D ash column rising above the summit, made of 7 stacked cylinder segments, dark grey at the bottom and lighter at the top, bending towards the north-east as it rises. On the ground, a translucent brown wedge with a dashed outline points north-east and east from the summit ("ash corridor").
2. In the map control panel, below the legend, show an ash chip with three lines:
   "Replay · VEN 2026-07-14 20:15 WIB"
   "Kolom abu ±1.000 m di atas puncak (±4.676 m dpl) ke timur laut, timur"
   "Koridor = indikasi arah, bukan prakiraan sebaran."
3. Timeline panel, now taller:
   - Segmented toggle: "Terkini (Live)" | "Replay Riwayat Asli" (selected)
   - Row: "Dari" [date field, empty] "s/d" [date field, empty], button "Muat", small text "Kosongkan tanggal untuk riwayat terbaru (UTC)."
   - Player row: "◀", "▶", "▶▶", a slider, and position "12 / 27"
   - Counts: "VAR 1 · VEN 10 · VONA 16" and a source line "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42"
   - Event banner:
     - Header: red type badge "VEN", "2026-07-14 20:15 WIB", "2026-07-14 13:15 UTC", "status saat itu: Level III (Siaga)"
     - Ash line: "Kolom abu ±1.000 m di atas puncak (±4.676 m dpl) ke arah timur laut, timur · sumber: deskripsi visual VEN"
     - Description: "Telah terjadi erupsi G. Semeru, Jawa Timur pada hari Selasa, 14 Juli 2026, pukul 20:15 WIB dengan tinggi kolom abu teramati ± 1000 m di atas puncak (± 4676.0 m di atas permukaan laut)…"
     - "Instrumental: Erupsi ini terekam di seismograf dengan amplitudo maksimum 23.0 mm dan durasi 135.0 detik."
     - Buttons: "Lihat Foto Letusan" and "Lihat di MAGMA ↗"

Type badge colors: VAR blue, VEN red, VONA yellow.
Follow DESIGN.md for all styling.
```

### L-06 — Tab Cuaca Puncak

```text
Using the same screen as "Halaman Utama", open the side panel tab "Cuaca Puncak". Keep everything outside the side panel unchanged.

Content:
1. A 2×2 grid of stat boxes:
   - "Suhu puncak" — big value "4,8 °C" — small text "dikoreksi ke 3.676 m dpl · RH 92%"
   - "Curah hujan" — big value "0,6 mm/jam" — small text "total 12 jam 7,4 mm"
   - "Angin permukaan (10 m)" — big value "18 km/j" — small text "142° (dari tenggara) · hembusan 31 km/j"
   - "Angin ±3 km (700 hPa)" — big value "27 km/j" — small text "105° (dari timur) · → bertiup ke barat · tinggi 3.140 m"
2. Section "Curah hujan 12 jam ke depan": a simple bar chart with 12 hourly bars (hour labels under the bars), each bar shows mm on hover.
3. Orange warning box: "Rekomendasi resmi menyebut potensi lahar. Hujan di sekitar puncak relevan untuk kesiapsiagaan lahar hujan di alur sungai berhulu di puncak — ikuti rekomendasi PVMBG dan arahan BPBD."
4. Small note: "Arah angin meteorologis = arah asal angin. Angin 700 hPa memberi konteks arah sebaran abu, bukan prakiraan sebaran resmi."
5. Source line: "Sumber cuaca: Open-Meteo.com (CC BY 4.0) · model, bukan observasi · diperbarui 11 Des 2026, 10.42 · Semeru"

Follow DESIGN.md for all styling.
```

---

## 3. Prompt Layar Pelengkap

### L-04 — Tab CCTV / Thermal

```text
Using the same screen as "Halaman Utama", open the side panel tab "CCTV / Thermal". Keep everything outside the side panel unchanged.

Content:
1. Header row: "3 dari 3 kamera" and a small button "⟳ Refresh".
2. A grid of camera cards (2 columns). Each card: a camera frame image of a volcano (landscape), station name, a sensor chip, and the frame time with its age.
   - "Pos Gunung Sawur" · blue chip "CCTV" · "11 Des 2026, 10.31 · 11 menit lalu"
   - "Puncak Jonggring" · pink chip "THERMAL" · "11 Des 2026, 10.35 · 7 menit lalu"
   - "Pos Sumberwuluh" · blue chip "CCTV" · "11 Des 2026, 07.02 · 3 jam lalu" (this time text in orange because the frame is old)
3. Note: "URL frame bersifat immutable; tombol Refresh memanggil ulang API (cache server 60 detik). Waktu frame yang lama berarti kamera sedang bermasalah."
4. Source line: "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42"

Follow DESIGN.md for all styling.
```

### L-05 — Tab Seismik

```text
Using the same screen as "Halaman Utama", open the side panel tab "Seismik". Keep everything outside the side panel unchanged.

Content:
1. Header: "2 dari 2 stasiun seismik"
2. A vertical list of station cards. Each card: a full-width helicorder image (white background with many thin horizontal seismogram lines), the SCNL code, a detail line, and a button "Full Size".
   - "SMR_EHZ_VG_00" · "Stasiun SMR · kanal EHZ · jaringan VG"
   - "LEK_EHZ_VG_00" · "Stasiun LEK · kanal EHZ · jaringan VG"
3. Note: "Gambar "No helicorder data" berarti stasiun tidak mengirim data terbaru."
4. Source line: "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42"

Follow DESIGN.md for all styling.
```

### L-07 — Modal Gambar

```text
Using the same screen as "Tab Seismik", show a centered modal dialog over the whole page with a dimmed backdrop.

Modal content:
1. Header: title "Helicorder SMR_EHZ_VG_00" and a "✕" close button.
2. A large helicorder image on a white background.
3. Caption: "Stasiun SMR · kanal EHZ · jaringan VG"
4. Link: "Buka gambar asli ↗"
5. Fixed bottom line: "Sumber: MAGMA Indonesia, PVMBG · Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG"

Follow DESIGN.md for all styling.
```

### L-08 — Mode Embed

```text
Create a variant of "Halaman Utama" for embed mode, as if the page is shown inside another portal (about 1100 × 650 px).

Changes from "Halaman Utama":
- The side panel is hidden; the map fills the full width. The "Panel" button in the top bar can open it again.
- The app subtitle "Visualisasi data MAGMA Indonesia" is hidden and the top bar is more compact.
- The map control panel is narrower (200 px).
- Keep the timeline and the footer attribution exactly as before.

Follow DESIGN.md for all styling.
```

### L-09 — Layar Kecil

```text
Create the mobile version (narrow screen) of "Halaman Utama". Use Mobile mode.

Layout changes:
- One column. The top bar wraps onto two lines if needed (logo + name, then search and dropdown, then badges).
- The map takes about 72% of the screen height, with the map control panel (190 px) floating at the top-left and the timeline floating at the bottom of the map.
- The side panel (tabs "Info", "CCTV / Thermal", "Seismik", "Cuaca Puncak" and the Info content) comes below the map and scrolls with the page.
- The footer attribution stays at the very bottom.

Keep all text identical to "Halaman Utama".
Follow DESIGN.md for all styling.
```

---

## 4. Prompt Varian (revisi satu hal per prompt)

Gunakan setelah layar dasarnya jadi. Kirim satu per satu.

**L-01 Halaman Utama: mode data**
```text
On "Halaman Utama", change the top bar badge to an orange pill "SNAPSHOT LOKAL". Change the footer mode text to "Mode SNAPSHOT LOKAL — data contoh, bukan kondisi terkini (Kredensial MAGMA belum diisi di .env)" and "Diperbarui: lihat tanggal laporan". In every source line, replace "diperbarui 11 Des 2026, 10.42" with "SNAPSHOT LOKAL (bukan data terkini)" in orange. Keep everything else unchanged.
```
```text
On "Halaman Utama", change the top bar badge to an orange pill "LIVE API · cache lama", the footer mode text to "Mode LIVE API — ⚠ cache kedaluwarsa", and add " · ⚠ cache kedaluwarsa" in orange to the source lines. Keep everything else unchanged.
```

**L-01 Halaman Utama: header**
```text
On "Halaman Utama", show the volcano dropdown opened. Options are grouped with group headers "Level III (Siaga) · 4", "Level II (Waspada) · 22", "Level I (Normal) · 43". Under "Level III (Siaga) · 4": "Anak Krakatau (KRA) — Lampung", "Lewotobi Laki-laki (LWK) — Nusa Tenggara Timur", "Merapi (MER) — Daerah Istimewa Yogyakarta dan Jawa Tengah", "Semeru (SMR) — Jawa Timur" (selected). Under "Level II (Waspada) · 22", show the first items: "Awu (AWU) — Sulawesi Utara", "Banda Api (BAN) — Maluku", "Bromo (BRO) — Jawa Timur". Keep everything else unchanged.
```
```text
On "Halaman Utama", type "xyz" in the search field and show the dropdown with one disabled option "Tidak ada yang cocok". Keep everything else unchanged.
```
```text
On "Halaman Utama", show the loading state: a small spinner next to the badges in the top bar. Keep all existing data visible. Keep everything else unchanged.
```
```text
On "Halaman Utama", hide the side panel (button "Panel" toggled off) so the map fills the full width. Keep everything else unchanged.
```

**L-01 Halaman Utama: kontrol peta**
```text
On "Halaman Utama", show the "⟳ Putar 360°" button in its active (pressed) state and rotate the map view slightly. Keep everything else unchanged.
```
```text
On "Halaman Utama", change the basemap dropdown to "Topografi (OpenTopoMap)" and render the map as a topographic map with contour lines instead of satellite imagery. Keep everything else unchanged.
```
```text
On "Halaman Utama", expand the section "Overlay WMS MAGMA" in the map control panel: a checked checkbox "Tampilkan", a text field with "stakeholder_pvmbg:Jabar_Zonasi" and a button "Terapkan", small note "Layer contoh mencakup Jawa Barat. Nama layer lain diberikan PVMBG lewat kanal resmi.", and an orange warning line "12 tile WMS gagal dimuat (layer mungkin tidak mencakup area ini atau layanan tidak terjangkau)." Keep everything else unchanged.
```
```text
On "Halaman Utama", in the expanded "Overlay WMS MAGMA" section, set the layer field to "Jabar_Zonasi", uncheck "Tampilkan", and show the orange warning "Format layer: workspace:layer_name". Keep everything else unchanged.
```

**L-01 Halaman Utama: timeline mode Terkini**
```text
On "Halaman Utama", change timeline line 2 to "VONA terakhir 2026-12-10 07:12 WIB (1 hari lalu) · kode warna" followed by an orange chip "ORANGE". Draw the 3D ash column above the summit bending to the south-west, and show the ash chip in the map control panel: "VONA terakhir · VONA 2026-12-10 07:12 WIB", "Kolom abu ±800 m di atas puncak (±4.476 m dpl) ke barat daya", "Koridor = indikasi arah, bukan prakiraan sebaran." Keep everything else unchanged.
```
```text
On "Halaman Utama", change timeline line 2 to "Tidak ada VONA untuk gunung ini." Keep everything else unchanged.
```

**L-02 Inspektor Titik**
```text
On "Inspektor Titik", move the pin closer to the summit. Change the card to: "-8.13000, 112.94000", "3,24 km dari pusat kawah Semeru (arah tenggara dari kawah)", a red verdict row "DI DALAM radius larangan utama 5 km", and keep both orange sector rows. Keep everything else unchanged.
```
```text
On "Inspektor Titik", make the pin purple and change the card title to "📍 Lokasi GPS". Keep everything else unchanged.
```
```text
On "Inspektor Titik", replace the key-value list with an orange message: "Layanan Geohazard Location Awareness MAGMA tidak dapat dihubungi; info zona untuk titik ini tidak tersedia". Keep the distance, verdict, and sector rows. Keep everything else unchanged.
```
```text
On "Inspektor Titik", replace the key-value list with a muted loading text "Memuat info kawasan rawan bencana…". Keep everything else unchanged.
```

**L-03 Replay Riwayat**
```text
On "Replay Riwayat", show the VONA event instead: yellow type badge "VONA", "2026-12-05 12:39 WIB", "2026-12-05 05:39 UTC", an orange chip "ORANGE", and "status saat itu: Level III (Siaga)". Ash line: "Tidak ada data tinggi kolom abu pada kejadian ini." Description: "Eruption at 0539 UTC (1239 local). Ash-cloud is not observed." Remove the ash column, the ash corridor, and the ash chip. Set the position to "27 / 27". Keep everything else unchanged.
```
```text
On "Replay Riwayat", set the date fields to "2020-01-01" and "2020-01-31" and show the empty result: banner text "0 kejadian pada rentang ini. Kosongkan tanggal untuk memuat riwayat terbaru.", position "0 / 0", all player buttons disabled, and no ash column or ash chip. Keep everything else unchanged.
```
```text
On "Replay Riwayat", show the playing state: the "▶" button becomes "⏸". Keep everything else unchanged.
```

**Tab lain (status kosong dan error)**
```text
On "Tab CCTV / Thermal", replace the camera grid with the muted text "Tidak ada kamera untuk gunung ini pada sumber data saat ini." Keep everything else unchanged.
```
```text
On "Tab Seismik", replace the station list with the text "Gagal memuat: Terlalu banyak permintaan, coba lagi sebentar" and a button "Coba lagi". Keep everything else unchanged.
```
```text
On "Tab CCTV / Thermal", show a toast in the bottom-right corner with a blue left border: "Tunggu beberapa detik sebelum refresh lagi." Keep everything else unchanged.
```
```text
On "Halaman Utama", show a toast in the bottom-right corner with a red left border: "Izin lokasi ditolak." Keep everything else unchanged.
```

---

## 5. Checklist Setelah Generate

- [ ] Semua teks berbahasa Indonesia dan sesuai copy di prompt
- [ ] Footer atribusi ada di **setiap** layar: sumber, mode, waktu pembaruan, dan disclaimer "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG"
- [ ] Setiap blok data (identitas, rekomendasi, VAR, VONA, inspektor, tab) punya baris sumber
- [ ] Badge mode (LIVE API, SNAPSHOT LOKAL, atau LIVE API · cache lama) terlihat di header
- [ ] Warna level tetap: I hijau, II kuning, III oranye, IV merah
- [ ] Teks rekomendasi tampil utuh, dan zona diberi catatan "hanya untuk visualisasi"
- [ ] Chip abu selalu memuat "Koridor = indikasi arah, bukan prakiraan sebaran."
- [ ] Tidak ada logo PVMBG, Badan Geologi, atau ESDM
- [ ] Tidak ada login, akun, admin, atau tombol upload
- [ ] Panel kontrol peta, timeline, dan header punya posisi yang sama di semua layar desktop
- [ ] Style mengikuti DESIGN.md, tanpa warna atau font baru dari Stitch

---

## Lampiran A — DESIGN.md Varian Dark Midnight Navy 3D (Sinkron `design_system_magma_geohazard_google_stitch.md`)

Salin ke DESIGN.md untuk proyek Stitch modul 3D. Varian ini menjaga kesatuan identitas visual **VULKAS** (`#0F0B2C` Midnight Navy, `#303CEC` Electric Blue, `#FED41E` Vibrant Yellow, `#F65A4B` Danger Red, `Plus Jakarta Sans`) dalam nuansa gelap ber-kontras tinggi agar terrain satelit 3D dan kolom abu terlihat jelas **tanpa `backdrop-filter: blur`**.

```markdown
# Design System — VULKAS (Modul Simulasi Gunung Api 3D)

## Theme
Dark Midnight Navy theme tailored for 3D WebGL terrain contrast. Panels floating over the WebGL map use solid semi-transparent Midnight Navy backgrounds (NO blur / backdrop-filter, to keep GPU FPS smooth).

## Colors
- Canvas Background: #0B0820
- Primary Panel (topbar, side panel, footer): #0F0B2C (Deep Midnight Navy)
- Secondary Panel (cards, inputs, tabs): #18133D
- Floating Overlay (map controls, timeline): rgba(15, 11, 44, 0.92)
- Border / Divider: #2A2456
- Primary Text: #FFFFFF
- Muted Text: #B6B3CC
- Primary Brand Highlight: #303CEC (Electric Blue — active states, links, CCTV chip)
- Secondary Accent CTA: #FED41E (Vibrant Yellow — primary active toggle/highlight, text #0F0B2C)
- Semantic Status & Official Volcano Level Badges (solid pill):
  - Level I (Normal) / OK: #3C8558 (white text)
  - Level II (Waspada): #FED41E (text #0F0B2C)
  - Level III (Siaga): #F2994A (text #0F0B2C)
  - Level IV (Awas) / Danger: #F65A4B (white text)
- Event type badges: VAR #303CEC (white text) · VEN #F65A4B (white text) · VONA #FED41E (text #0F0B2C)
- VONA aviation color chips: GREEN #3C8558 · YELLOW #FED41E · ORANGE #F2994A · RED #F65A4B · unknown #6E6B85
- Map zones: exclusion circle #F65A4B (fill 20% opacity) · hazard sector #F2994A (fill 24%) · ash corridor #5b5049 (fill 38%, dashed outline #3b332e)
- Map pins: clicked point #303CEC · GPS #FED41E
- Map labels: crater rgba(15,11,44,0.88) · radius rgba(246,90,75,0.92) · sector rgba(242,153,74,0.94), bold text
- Map empty background outside the crop box: #120E30; sky #7fa3c9 fading to horizon haze #d9e3ec

## Typography
- Font: "Plus Jakarta Sans", "Inter", system-ui, sans-serif
- Base size 14 px (Medium 500), line height 1.45. Headings Bold 700 / ExtraBold 800. Small/muted text 12 px.

## Shapes & spacing
- Corner radius 16 px for floating panels and cards, 9999 px (pill) for buttons, toggles, chips, and level/mode badges.
- Map control panel 232 px wide at top-left (10 px from edges). Timeline max 860 px wide, centered, 28 px above the footer.
- Side panel 390 px wide. Desktop breakpoint 900 px.

## Components
- Buttons: dark secondary (#18133D with #2A2456 border, pill), ghost variant transparent, pressed/selected state uses #FED41E fill (#0F0B2C bold text) or #303CEC fill (white bold text).
- Segmented pill toggle for timeline modes.
- Hazard chips: pill, background rgba(242,153,74,0.18), border #F2994A, text #FED41E.
- Sensor chips on camera cards: CCTV #303CEC, THERMAL/IRCAM #F65A4B.
- Note boxes: #18133D background, muted 12 px text; warning notes have #FED41E text and a 3 px #FED41E left border.
- Source line: small muted text under every data block; #FED41E when data is stale or from the local snapshot.
- Verdict rows in the inspector: 3 px left accent bar (#F65A4B inside, #3C8558 outside, #F2994A sector, #6E6B85 neutral).
- Toast: bottom-right, #18133D panel, 3 px left border (#303CEC info, #F65A4B error).
```
