# Prompt Google Stitch — Radar Evakuasi & Peringatan Darurat Level IV

Kumpulan prompt untuk membuat desain layar modul **Radar Evakuasi & Peringatan Darurat Level IV** di Google Stitch. Alur dan kode layar (`W-xx` untuk Portal Warga Mobile, `R-xx` untuk Dashboard Operator Desktop) mengikuti [radar-evakuasi-alur-aplikasi.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md) dan mengacu penuh pada [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md).

---

## Cara Pakai

1. Masukkan isi [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md) sebagai **DESIGN.md** di proyek Stitch.
2. Untuk layar **`W-01` s/d `W-04`**, pilih mode **Mobile / App**. Untuk layar **`R-01` s/d `R-03`**, pilih mode **Web (Desktop 1440 px)**.
3. Satu prompt untuk satu layar. Semua teks tampilan wajib berbahasa Indonesia persis seperti di dalam tanda kutip.

---

## 1. Prompt 00 — Konteks Proyek

```text
PROJECT CONTEXT
App: "VULKAS", an integrated geological disaster resilience web & PWA platform powered by official MAGMA Indonesia (PVMBG) data.
It has two connected sides:
1. Citizen Mobile PWA (no login, no account): detects which volcano area the user is in, lets them pick a personal vulnerability category (Umum, Lansia, Disabilitas, Ibu Hamil), and triggers a full-screen emergency alarm with one-tap status + live GPS when the volcano reaches Level IV (Awas) or during an official Evacuation Drill.
2. Pusdalops Operator Desktop Dashboard (login required): unites "Radar Evakuasi" (live map of citizen pins colored by vulnerability category, with automatic movement/zone-exit detection so stale "Butuh Bantuan" pins are flagged), "Disposisi Rekomendasi & PIC", and "Pantauan 3D".

DESIGN SYSTEM & MANDATORY RULES
- Follow DESIGN.md strictly: Modern Editorial Utility style, Plus Jakarta Sans font, Deep Midnight Navy (#0F0B2C), Electric Blue (#303CEC), Vibrant Yellow (#FED41E), Danger Red (#F65A4B), Safe Green (#3C8558), Canvas (#F6F6FA), White (#FFFFFF), pill buttons (9999px), large rounded cards (24px).
- Official volcano level badges: Level I #3C8558 (green), Level II #FED41E (yellow), Level III #F2994A (orange), Level IV #F65A4B (red).
- Citizen vulnerability pin colors on the operator map: Umum = #303CEC (blue), Lansia = #F65A4B (red), Disabilitas = #F2994A (orange), Ibu Hamil = #8B5CF6 (purple).
- Never use government or agency logos (no PVMBG, Badan Geologi, or ESDM logos).
- Never show system-invented verdicts like "Zona Aman". Only show measurable facts (distance, official exclusion radius, KRB).
- Every screen must display the mandatory attribution footer:
  "Sumber: MAGMA Indonesia, PVMBG · Diperbarui 11 Des 2026, 10.42 WIB · Aplikasi ini bukan kanal peringatan resmi PVMBG."
```

---

## 2. Prompt Layar Sisi Warga (Mode Mobile)

### W-01 — Orientasi Awal: Izin Lokasi & Kategori Kerentanan

```text
Create a mobile onboarding screen "Deteksi Risiko Gunung Api di Sekitar Anda" following DESIGN.md. No login, no email, no password fields.

Content top to bottom on a #F6F6FA background:
1. Top badge in #FED41E with #0F0B2C bold text: "Tanpa Daftar Akun"
2. ExtraBold #0F0B2C heading: "Deteksi Risiko Gunung Api di Sekitar Anda"
3. Short helper text (#6E6B85): "Ketahui jarak posisi Anda dari puncak gunung api dan terima peringatan darurat layar penuh saat aktivitas meningkat."
4. White rounded card (24px radius) titled "Kategori Saya (Opsional)":
   - Four large tap-to-choose pill chips in a 2x2 grid:
     - "Umum" (unselected, white with border)
     - "Lansia" (selected, #0F0B2C fill with white text and a small red dot indicator)
     - "Disabilitas" (unselected)
     - "Ibu Hamil" (unselected)
   - Caption: "Membantu petugas mengenali prioritas penyelamatan bila terjadi evakuasi darurat."
5. Consent checkbox card (checked):
   "Lokasi perangkat saya disimpan secara anonim untuk menghitung jarak ke gunung api. Demi keselamatan darurat, titik lokasi dan kategori kerentanan saya hanya ditampilkan ke petugas Pusdalops saat gunung berstatus Siaga (Level III), Awas (Level IV), terjadi letusan, atau selama simulasi latihan evakuasi."
6. Primary full-width pill button (#0F0B2C fill, white bold text, 52px height): "Aktifkan Lokasi & Mulai"
7. Secondary text button: "Masuk Tanpa Lokasi"
8. Mandatory attribution footer at the bottom.
```

### W-02 — Peta Risiko Saya (Tab Utama Warga)

```text
Create the main mobile map screen "Risiko Saya" following DESIGN.md (Map-First floating layout).

1. Full-bleed minimal light interactive map of Mount Semeru's slope:
   - Summit marker with floating white pill "G. Semeru • Level III (Siaga)"
   - Translucent #F65A4B circle labeled "Radius larangan 5 km" and an orange south-east sector wedge labeled "Sektor TG 13 km"
   - User GPS dot (blue pulse) placed outside the 5 km circle
   - Small map credit "© OpenStreetMap contributors"
2. Floating top bar:
   - Left pill badge (#FFFFFF with shadow): "Kategori: Lansia" with a small red dot (tappable to edit)
   - Right pill badge (#3C8558 soft tint): "GPS Aktif • baru saja"
3. Floating white preview card (24px radius) above the bottom dock:
   - Header row: orange badge "Level III (Siaga)" and "sejak 15 Jul 2026"
   - Title: "G. Semeru — Kab. Lumajang, Jawa Timur"
   - Highlighted factual block (#F6F6FA rounded box):
     "6,2 km arah tenggara dari puncak • Di luar radius larangan utama 5 km"
     Warning line: "⚠ Berada di arah tenggara ≤ 13 km dari puncak — periksa rekomendasi resmi (Besuk Kobokan)."
   - Mini pill tags: "KRB II", "Longsor: Rendah", "Rekomendasi VAR 5 Des 2026"
4. Floating white pill Bottom Navigation Bar (4 tabs):
   - "Risiko Saya" (active, #0F0B2C bold)
   - "Lingkar Keluarga"
   - "Peta 3D"
   - "Rekomendasi"
5. Thin mandatory attribution strip at the very bottom:
   "Sumber: MAGMA Indonesia, PVMBG · Diperbarui 10.42 WIB · Aplikasi ini bukan kanal peringatan resmi PVMBG."
```

### W-03 — Alarm Darurat Layar Penuh (*Full-Screen Emergency Takeover*)

```text
Create a high-contrast mobile full-screen emergency alarm screen "Peringatan Darurat Level IV" following DESIGN.md. Designed to be immediately readable by elderly villagers during an emergency.

1. Very top full-width high-contrast yellow-and-navy warning ribbon (#FED41E background, #0F0B2C ExtraBold text):
   "SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA (Status resmi G. Semeru tetap Level III Siaga)"
2. Deep Midnight Navy (#0F0B2C) background for the rest of the screen, with a top-right small white outline pill button "Bisukan Sirene".
3. Prominent #F65A4B red hero alert card (24px radius):
   - Pulsing badge: "PERINGATAN DARURAT • LEVEL IV (AWAS)"
   - Big white ExtraBold title: "G. Semeru — Jauhi Zona Bahaya"
   - Factual position line: "Posisi Anda: 4,1 km dari puncak (di dalam radius larangan 5 km) • Kategori: Lansia"
4. Large clear white question text: "Bagaimana kondisi Anda sekarang?"
   Subtext: "Ketuk satu pilihan untuk mematikan sirene & mengirim lokasi GPS langsung ke petugas."
5. Three extra-large stacked pill buttons (60px height each, bold 16px text):
   - Button 1 (#F65A4B red fill, white text): "BUTUH BANTUAN EVAKUASI"
   - Button 2 (#FED41E yellow fill, #0F0B2C text): "SEDANG MENGUNGSI MANDIRI"
   - Button 3 (#3C8558 green fill, white text): "SUDAH DI TEMPAT AMAN"
6. Mandatory attribution footer in muted light text at the bottom.
```

### W-04 — Bottom Sheet Konfirmasi Ulang Otomatis (Keluar Radius Larangan)

```text
Using the mobile "Risiko Saya" map screen as the background, show a clean Bottom Sheet Modal (28px top corners, #FFFFFF surface over 85% #0F0B2C backdrop) following DESIGN.md.

Bottom sheet content:
1. Drag handle at top, badge in #3C8558 soft tint: "Pembaruan Posisi GPS Otomatis"
2. H1 ExtraBold #0F0B2C title: "Anda Terdeteksi di Luar Radius Larangan"
3. Body text: "Sebelumnya Anda menekan 'Butuh Bantuan Evakuasi'. GPS mendeteksi posisi Anda sekarang berjarak 5,6 km dari puncak G. Semeru (di luar radius larangan utama 5 km)."
4. Question: "Apakah kondisi Anda saat ini sudah aman?"
5. Three stacked pill buttons:
   - Primary (#3C8558 green fill, white text): "Ya, Sudah di Tempat Aman"
   - Secondary (#FED41E yellow fill, #0F0B2C text): "Sedang Mengungsi Mandiri"
   - Outline (#FFFFFF fill, #F65A4B border & text): "Masih Butuh Bantuan di Sini"
6. Mandatory attribution line at the bottom of the sheet.
```

---

## 3. Prompt Layar Dashboard Operator (Mode Web Desktop 1440 px)

### R-01 — Dashboard Pusdalops Terpadu: Tab Radar Evakuasi

```text
Create a desktop web screen (1440 px wide) for the unified Pusdalops Operator Dashboard of "VULKAS" with the "Radar Evakuasi" tab active, following DESIGN.md (Modern Editorial Utility: #0F0B2C navy, #303CEC electric blue, #FED41E vibrant yellow, #F65A4B danger red, #F6F6FA light canvas, Plus Jakarta Sans).

1. Top Navigation Bar (#0F0B2C dark navy, full width):
   - Left: flat geometric mountain icon in #FED41E + bold white title "VULKAS" and subtitle "Pusdalops Terpadu"
   - Center pill tabs: "Radar Evakuasi" (active, #FED41E fill, #0F0B2C bold text), "Disposisi Rekomendasi & PIC" (with badge "8"), "Pantauan 3D"
   - Right: button "★ Simulasi Drill" (#303CEC fill), live sync pill "LIVE API MAGMA", user "Budi · Admin", outline button "Keluar".

2. Dual Alert Banners below the header:
   - Yellow-and-navy drill ribbon (#FED41E fill, #0F0B2C bold text):
     "MODE SIMULASI LATIHAN LEVEL IV AKTIF DI G. SEMERU (Sisa 08:42) — Status resmi MAGMA saat ini tetap Level III (Siaga)." with a dark pill button "Hentikan Simulasi".

3. Control & Metric Strip (4 color-blocked / clean stat cards in a row, 20px radius):
   - Volcano selector card (#FFFFFF): dropdown "G. Semeru (SMR) — Jawa Timur", official badge "Level III (Siaga) sejak 2026-07-15" + tag "[DRILL LEVEL IV]", and button "Buka Kontur 3D ↗".
   - Stat Card 1 (#303CEC electric blue, white text): big number "48" — "Perangkat Warga Terdeteksi (≤ 30 km)"
   - Stat Card 2 (#0F0B2C navy, white text): big number "19" — "Kelompok Rentan (Lansia, Disabilitas, Ibu Hamil)"
   - Stat Card 3 (#F65A4B red, white text): big number "5" — "Butuh Bantuan Aktif (Diam di Zona Bahaya)"

4. Filter Bar above the map (#FFFFFF rounded bar):
   - Kategori chips: "Semua (48)" (active #0F0B2C), "Lansia (9)" (red dot #F65A4B), "Disabilitas (4)" (orange dot #F2994A), "Ibu Hamil (6)" (purple dot #8B5CF6), "Umum (29)" (blue dot #303CEC)
   - Status dropdown: "Status: Semua"
   - Toggle chip: "Hanya Di Dalam Radius Larangan (14)"
   - Kesegaran toggle: "Live < 15 mnt" | "Sinyal Lama"

5. Main Interactive Radar Map (large, 70% width on left) + Detail/Feed Side Panel (30% width on right):
   - Map shows Mount Semeru summit, translucent red 5 km exclusion circle ("Radius larangan 5 km"), orange 13 km & 17 km south-east sector wedges, and citizen dots colored by vulnerability:
     - Red pulsing dots (#F65A4B) for Lansia needing help inside the 5 km circle
     - Orange (#F2994A), Purple (#8B5CF6), and Blue (#303CEC) dots
     - Two dots with small outward movement arrows showing citizens automatically detected moving away
     - Three faded dashed-outline dots showing stale GPS signals (> 15 min)
     - Compact map legend in bottom-left explaining the 4 vulnerability colors and 3 signal states (Butuh Bantuan Diam, Bergerak Menjauh, Sinyal Lama > 15 mnt).
   - Right Side Panel shows the selected citizen pin card "Detail Titik Warga #A4F2":
     - Red badge "Lansia" + pulsing status badge "Butuh Bantuan Evakuasi (Aktif & Diam)"
     - Mobility line: "Dilaporkan 4 menit lalu • Posisi tetap (berpindah 12 m)"
     - Distance & zone: "3,8 km arah tenggara dari puncak • Di dalam radius larangan utama 5 km"
     - Geohazard info: "KRB III • Kerentanan Gerakan Tanah: Tinggi • Kab. Lumajang"
     - Coordinates "-8.13420, 112.94110" with button "Salin Koordinat" and GPS freshness "Akurasi ±18 m • sinyal 45 detik lalu"
     - Below it, a compact list "Daftar Prioritas Penjangkauan" showing another row:
       "Warga #C91B • Ibu Hamil" — "Butuh Bantuan → ⚠ Bergerak menjauh 650 m (kemungkinan sedang mengungsi)"
       "Warga #E204 • Disabilitas" — "✔ Otomatis: sudah keluar radius larangan 5 km via GPS"

6. Full-width mandatory footer at the bottom:
   "Sumber: MAGMA Indonesia, PVMBG · Diperbarui 11 Des 2026, 10.42 WIB · Aplikasi ini bukan kanal peringatan resmi PVMBG."
```

### R-02 — Varian Mode Privasi Terkunci (Gunung Level I / II Tanpa Darurat)

```text
Using the same desktop "Radar Evakuasi" layout, switch the selected volcano to "G. Bromo (BRO) — Jawa Timur" with yellow official badge "Level II (Waspada) sejak 2026-07-14". Remove the yellow drill ribbon.

On the map:
- Do NOT show any individual citizen dots.
- Show only the Bromo crater marker, the 1 km exclusion circle, and a centered floating white privacy card (24px radius, #0F0B2C border):
  - Lock icon in #303CEC circle
  - Bold title: "Mode Privasi Lokasi Aktif"
  - Text: "G. Bromo saat ini berstatus Level II (Waspada). Tercatat 34 perangkat warga aktif dalam 24 jam terakhir. Demi pelindungan data pribadi, titik koordinat presisi warga hanya dibuka saat gunung berstatus Level III (Siaga), Level IV (Awas), terjadi letusan baru, atau selama Simulasi Latihan."
Keep the top navigation bar and mandatory attribution footer unchanged.
```

### R-03 — Modal Kontrol Simulasi Latihan (Drill Level IV) ★

```text
Using the desktop "Radar Evakuasi" screen as the dimmed backdrop, show a centered modal dialog (480 px wide, 24px radius, #FFFFFF surface) titled "Mulai Simulasi Latihan Evakuasi (Level IV)".

Modal content:
1. Header badge in #FED41E: "Khusus Admin Pusdalops" + title "Simulasi Latihan Alarm Level IV" + close button "✕".
2. Dropdown "Gunung Api Sasaran Latihan": "G. Semeru (SMR) — 48 perangkat terdeteksi"
3. Segmented pill selector "Durasi Simulasi Otomatis": "5 Menit" | "10 Menit" (selected, #0F0B2C) | "15 Menit"
4. Highlighted notice box (#F6F6FA):
   "• Mengirim alarm layar penuh & sirene berlabel 'SIMULASI LATIHAN' ke perangkat warga dalam radius 30 km dari G. Semeru.
    • Membuka tampilan titik respons warga secara real-time di peta Radar Evakuasi.
    • TIDAK mengubah status resmi gunung api dari MAGMA Indonesia."
5. Consent checkbox (checked): "Saya memahami ini adalah simulasi latihan dan seluruh tampilan akan memuat penanda latihan."
6. Bottom buttons: primary pill button (#0F0B2C) "Mulai Simulasi Level IV" and secondary outline pill button "Batal".
```
