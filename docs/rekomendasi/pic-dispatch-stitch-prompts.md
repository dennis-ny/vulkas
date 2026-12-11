# Prompt Google Stitch — Disposisi Rekomendasi & PIC (**VULKAS**)

Kumpulan prompt untuk membuat desain layar modul **Disposisi Rekomendasi & Pembagian PIC** di Google Stitch. Isinya mengikuti [pic-dispatch-alur-aplikasi.md](file:///home/dns/Projects/magma/docs/rekomendasi/pic-dispatch-alur-aplikasi.md) dan mengacu penuh pada Design System terpadu [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md).

Modul ini memiliki dua sisi: **tab Disposisi Rekomendasi & PIC di Dashboard Pusdalops Terpadu (`/operator`, wajib login)** dan **tab Rekomendasi di Portal Warga (`/`, tanpa login)**.

---

## Cara Pakai

1. **Design System Terpadu.** Masukkan isi [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md) (atau ringkasan **Lampiran A** di bawah yang sudah diselaraskan) ke **DESIGN.md** di proyek Stitch sebelum membuat layar pertama.
2. Pilih mode **Web** (desktop, lebar 1440 px). Hanya P-01m yang memakai mode **Mobile**.
3. **Satu prompt untuk satu layar.** Jangan menggabungkan beberapa layar dalam satu prompt.
4. Mulai dengan **Prompt 00 (konteks) + S-02**. Layar operator lain adalah turunan S-02, jadi minta Stitch mempertahankan header, navigasi, dan footer yang sama. Layar publik dimulai dari P-01.
5. Untuk revisi, ubah **satu atau dua hal per prompt** (pakai prompt varian di Bagian 4), atau pakai fitur anotasi Stitch. Permintaan besar sekaligus cenderung membuat Stitch membangun ulang seluruh layout.
6. Instruksi prompt ditulis dalam bahasa Inggris supaya lebih konsisten diikuti, sedangkan **semua teks tampilan berbahasa Indonesia** dan harus dipakai persis sesuai tanda kutip. Teks ini sama dengan teks baku di dokumen alur.
7. Kalau hasilnya keluar dalam bahasa Inggris, kirim: `Switch all UI text to Indonesian. Keep the exact Indonesian copy from my previous prompt.`
8. Data rekomendasi di prompt diambil dari **contoh respons** di `MAGMA - OPEN API v2.json` (laporan 4–5 Des 2026). Status penugasan, nama operator, beban kerja, dan angka antrean adalah **contoh untuk desain**, bukan data resmi.

### Urutan yang disarankan

| Urutan | Layar | Bagian di dokumen alur | Prioritas |
|---|---|---|---|
| 1 | S-02 Dasbor Rekomendasi | S-02, Bagian 6 | Inti |
| 2 | S-03 Detail Rekomendasi & Penugasan | S-03 | Inti |
| 3 | S-05 Ubah Penugasan | S-05 | Inti |
| 4 | P-01 Halaman Publik | P-01 | Inti |
| 5 | S-01 Masuk | S-01 | Inti |
| 6 | S-06 Beban Kerja Instansi | S-06 | Pelengkap |
| 7 | S-04 Minta Usulan Ulang | S-04 | Pelengkap |
| 8 | S-09 Ekspor & Bagikan | S-09 | Pelengkap |
| 9 | S-07 Daftar Instansi PIC | S-07 | Pelengkap |
| 10 | S-08 Tambah / Ubah Instansi | S-08 | Pelengkap |
| 11 | S-10 Status Sistem | S-10 | Pelengkap |
| 12 | S-11 Kelola Operator | S-11 | Pelengkap |
| 13 | P-02 Detail Publik | P-02 | Pelengkap |
| 14 | P-01m Halaman Publik (layar kecil) | P-01 | Pelengkap |

### Data contoh (dipakai konsisten di semua layar)

| Item | Nilai |
|---|---|
| Operator yang masuk | "Budi" · Admin |
| Operator lain | "Sari" · Operator · "Rahmat" · Operator (nonaktif) |
| Waktu pembaruan | 11 Des 2026, 10.42 WIB |
| Antrean | Perlu ditinjau ulang 1 · Perlu disetujui 8 · Disetujui 63 (total 72 aktif) |
| Kategori aktif | Gunung Api (VAR) 69 · Letusan (VEN) 2 · Gerakan Tanah 1 · Gempa Bumi 0 |
| Pembuat usulan | AI (Ollama, gemma3) · pemakaian hari ini 37 dari 200 permintaan |
| Beban kerja (tugas aktif / kapasitas) | PVMBG / Badan Geologi 23/25 · BNPB / BPBD 17/25 · Polri (Kepolisian) 11/25 · Basarnas 8/20 · Kementerian PUPR / Pemda (Disperkimtan) 5/20 · BMKG 3/20 · TNI 3/20 · Kemenkes / Dinas Kesehatan 2/20 · Kemenhub / AirNav Indonesia 0/15 |

**Rekomendasi contoh** (urutan sesuai urutan default dasbor):

| # | Judul | Kategori | Status resmi | Terbit | Prioritas | Status penugasan | PIC utama |
|---|---|---|---|---|---|---|---|
| R1 | G. Merapi (MER) | Gunung Api (VAR) | Level III (Siaga) sejak 2026-07-15 | 5 Des 2026 · periode 06.00–12.00 WIB | Tinggi | Perlu ditinjau ulang | BNPB / BPBD + 2 pendukung |
| R2 | G. Semeru (SMR) | Gunung Api (VAR) | Level III (Siaga) sejak 2026-07-15 | 5 Des 2026 · periode 06.00–12.00 WIB | Tinggi | Usulan AI (gemma3) | PVMBG / Badan Geologi + 3 pendukung |
| R3 | Erupsi G. Semeru | Letusan (VEN) | Level III (Siaga) · Letusan 5 Des 2026, 12.39 WIB | 5 Des 2026, 12.39 WIB | Tinggi | Usulan AI (gemma3) | Basarnas + 3 pendukung |
| R4 | G. Bromo (BRO) | Gunung Api (VAR) | Level II (Waspada) sejak 2026-07-14 | 4 Des 2026 · laporan 24 jam | Sedang | Usulan AI (gemma3) | Polri (Kepolisian) + 2 pendukung |
| R5 | Laporan Pemeriksaan Lahan Relokasi di Kecamatan Batahan, Kabupaten Mandailing Natal | Gerakan Tanah | Tanggapan Gerakan Tanah · Kab. Mandailing Natal, Sumatera Utara | 25 Nov 2026, 12.21 WIB | Tinggi | Disetujui — Sari, 09.12 | Kementerian PUPR / Pemda (Disperkimtan) + 2 pendukung |
| R6 (arsip) | Analisis Geologi Kejadian Gempa Bumi di 169 km Barat Laut Tanimbar | Gempa Bumi | M 5,5 · kedalaman 130 km · Tidak berpotensi tsunami | 2 Nov 2026, 07.53 WIB | Tinggi | Disetujui — Budi, 2 Nov 2026 | BMKG + 2 pendukung |

**Teks rekomendasi G. Semeru (R2)** dipakai utuh di S-03, S-05, dan P-02:
```
1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi). Di luar jarak tersebut, masyarakat tidak melakukan aktivitas pada jarak 500 meter dari tepi sungai (sempadan sungai) di sepanjang Besuk Kobokan karena berpotensi terlanda perluasan awan panas hingga jarak 17 km dari puncak dan aliran lahar.
2. Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Api Semeru karena rawan terhadap bahaya lontaran batu (pijar).
3. Mewaspadai potensi awan panas, guguran lava, dan lahar di sepanjang aliran sungai/lembah yang berhulu di puncak Gunung Api Semeru, terutama sepanjang Besuk Kobokan, Besuk Bang, Besuk Kembar, dan Besuk Sat serta potensi lahar pada sungai-sungai kecil yang merupakan anak sungai dari Besuk Kobokan.
```

**Usulan penugasan G. Semeru (R2):** PIC utama PVMBG / Badan Geologi · pendukung BNPB / BPBD, Polri (Kepolisian), Basarnas · poin 1 → BNPB / BPBD · poin 2 → Polri (Kepolisian) · poin 3 → PVMBG / Badan Geologi · SLA Cepat (< 4 jam) · diusulkan 09.40.

---

## 1. Prompt 00 — Konteks Proyek

Tempel di awal proyek, bersamaan dengan prompt S-02. Kalau di tengah jalan Stitch mulai melenceng, tempel ulang di awal prompt layar berikutnya.

```text
PROJECT CONTEXT
App: "VULKAS", an integrated geological disaster resilience platform powered by official MAGMA Indonesia (PVMBG) data. This module ("Disposisi Rekomendasi & PIC") reads official geological hazard recommendations: volcano activity reports (VAR), eruption notices (VEN), earthquake analyses, and landslide reports. For each recommendation the system proposes which government agency is the main person-in-charge (PIC) and which agencies support each point. A human operator reviews, edits, and approves each proposal inside the unified Pusdalops Dashboard. Citizens see only approved assignments in the Citizen Portal.
Users: Pusdalops operators and admins (logged in), and the general public (no login).

OPERATOR LAYOUT (keep identical on every operator screen, unified with Radar Evakuasi)
- Top bar (full width, #0F0B2C Midnight Navy): flat geometric mountain mark in #FED41E + app name "VULKAS" with subtitle "Pusdalops Terpadu"; primary portal pill tabs "Radar Evakuasi", "Disposisi Rekomendasi & PIC" (active, #FED41E fill with #0F0B2C bold text), "Pantauan 3D"; secondary sub-nav links for this module ("Antrean Rekomendasi", "Beban Kerja", "Instansi", "Status Sistem", "Operator"); on the right button "★ Simulasi Drill" (#303CEC), user "Budi · Admin", and button "Keluar".
- Content area centered, max 1400 px wide on #F6F6FA canvas.
- Footer (full width, ALWAYS visible) with two lines:
  "Sumber: MAGMA Indonesia, PVMBG · Diperbarui 11 Des 2026, 10.42 WIB · Aplikasi ini bukan kanal peringatan resmi PVMBG."
  "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."

PUBLIC LAYOUT (Citizen Portal — Rekomendasi tab)
- Simple header: small #FED41E badge "Info Publik", ExtraBold #0F0B2C title "Rekomendasi Kebencanaan & Penanggung Jawab", and on the right a small link "Ke Dasbor Operator →". On mobile (P-01m), show the 4-tab floating pill bottom navigation ("Risiko Saya", "Lingkar Keluarga", "Peta 3D", "Rekomendasi" active).
- Same footer as the operator layout.

RULES FOR EVERY SCREEN
- Follow DESIGN.md strictly (Modern Editorial Utility: #0F0B2C Midnight Navy, #303CEC Electric Blue, #FED41E Vibrant Yellow, #F65A4B Danger Red, #3C8558 Safe Green, Plus Jakarta Sans).
- All UI text must be in Indonesian. Use the exact copy I put in quotes.
- Official volcano level badges always use four fixed level colors: Level I #3C8558 (green), Level II #FED41E (yellow), Level III #F2994A (orange), Level IV #F65A4B (red). Only official status uses these badges.
- "Prioritas" (Kritis, Tinggi, Sedang, Rendah) is an internal work-order label, NOT a hazard level. Always show it as a small outlined tag with the word "Prioritas" in front, styled differently from the level badges. Never show it on public screens.
- Assignment status is always written as text, never color only: "Usulan AI (gemma3)", "Usulan aturan lokal", "Disetujui — {name}, {time}", "Perlu ditinjau ulang", "Usulan sedang disiapkan…".
- The official recommendation text is always shown complete and unchanged, as numbered points.
- Every data block ends with a small source line, for example: "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42 WIB".
- Do not use any government or agency logo (no PVMBG, Badan Geologi, ESDM, Polri, Basarnas, BNPB, TNI, BMKG logos).
- No API key fields, no upload, no chat.
```

---

## 2. Prompt Layar Inti

### S-02 — Dasbor Rekomendasi

```text
Create the operator dashboard of "MAGMA PIC Dispatch" (operator layout from the project context), with the "Rekomendasi" navigation link active.

1. Banner (full width, warning style) at the top of the content:
   "1 penugasan perlu ditinjau ulang karena rekomendasi resmi berubah." with a small button "Lihat".

2. Queue summary: a row of 4 clickable stat cards:
   - "Perlu ditinjau ulang" — big number "1"
   - "Perlu disetujui" — big number "8"
   - "Disetujui" — big number "63"
   - "Per kategori" — four small lines: "Gunung Api (VAR) 69", "Letusan (VEN) 2", "Gerakan Tanah 1", "Gempa Bumi 0"

3. Filter bar: dropdown "Antrean: Semua", dropdown "Kategori: Semua", dropdown "Prioritas: Semua", dropdown "PIC utama: Semua", a search field with placeholder "Cari gunung api, lokasi, atau isi rekomendasi…", and a toggle "Tampilkan arsip" (off).

4. Selection bar: text "0 dipilih", buttons "Minta usulan ulang" and "Setujui yang dipilih" (both disabled), and on the right a button "Ekspor & Bagikan".

5. List of recommendation cards, one per row. Each card has a checkbox on the left. Card content, top to bottom:
   - Title and location
   - Official status badge and text
   - Small grey line: category · publish time
   - Tag "Prioritas …" and text "SLA: …"
   - Assignment status text
   - PIC line, for example "PIC utama: PVMBG / Badan Geologi + 3 pendukung"
   - Two-line snippet of the recommendation text, ending with "…"
   Cards:
   a) "G. Merapi (MER)" · orange badge "Level III (Siaga)" "sejak 2026-07-15" · "Gunung Api (VAR) · 5 Des 2026 · periode 06.00–12.00 WIB" · "Prioritas Tinggi" "SLA: Cepat (< 4 jam)" · status "Perlu ditinjau ulang" · "PIC utama: BNPB / BPBD + 2 pendukung" · snippet "1. Potensi bahaya saat ini berupa guguran lava dan awanpanas pada sektor selatan-barat daya meliputi Sungai Boyong sejauh maksimal 5 km, Sungai Bedog, Krasak, Bebeng sejauh maksimal 7 km…"
   b) "G. Semeru (SMR)" · orange badge "Level III (Siaga)" "sejak 2026-07-15" · "Gunung Api (VAR) · 5 Des 2026 · periode 06.00–12.00 WIB" · "Prioritas Tinggi" "SLA: Cepat (< 4 jam)" · status "Usulan AI (gemma3)" · "PIC utama: PVMBG / Badan Geologi + 3 pendukung" · snippet "1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi)…"
   c) "Erupsi G. Semeru" · orange badge "Level III (Siaga)" "Letusan 5 Des 2026, 12.39 WIB" · "Letusan (VEN) · 5 Des 2026, 12.39 WIB" · "Prioritas Tinggi" "SLA: Cepat (< 4 jam)" · status "Usulan AI (gemma3)" · "PIC utama: Basarnas + 3 pendukung" · same Semeru snippet
   d) "G. Bromo (BRO)" · yellow badge "Level II (Waspada)" "sejak 2026-07-14" · "Gunung Api (VAR) · 4 Des 2026 · laporan 24 jam" · "Prioritas Sedang" "SLA: Terjadwal (< 24 jam)" · status "Usulan AI (gemma3)" · "PIC utama: Polri (Kepolisian) + 2 pendukung" · snippet "1. Masyarakat di sekitar G. Bromo dan pengunjung/wisatawan/ pendaki tidak memasuki kawasan dalam radius 1 km dari kawah aktif G. Bromo…"
   e) "Laporan Pemeriksaan Lahan Relokasi di Kecamatan Batahan, Kabupaten Mandailing Natal" · neutral text "Tanggapan Gerakan Tanah · Kab. Mandailing Natal, Sumatera Utara" (no level badge) · "Gerakan Tanah · 25 Nov 2026, 12.21 WIB" · "Prioritas Tinggi" "SLA: Cepat (< 4 jam)" · status "Disetujui — Sari, 09.12" · "PIC utama: Kementerian PUPR / Pemda (Disperkimtan) + 2 pendukung" · snippet "Berdasarkan hasil penelaahan terhadap kondisi morfologi, geologi, hidrologi, tata guna lahan, dan zona kerentanan gerakan tanah pada calon lahan relokasi/hunian tetap di Desa Batahan III…"
   The list continues below the fold; it is fine if the last card is cut off.

6. Footer (from the project context).

Follow DESIGN.md for all styling.
```

### S-03 — Detail Rekomendasi & Penugasan

```text
Using the same operator layout as "Dasbor Rekomendasi", show the detail page of "G. Semeru (SMR)". Keep the top bar and footer unchanged.

1. A back link "← Kembali ke daftar".
2. Two columns.

LEFT COLUMN (about 55%) — card "Data resmi":
   - Title "G. Semeru (SMR)", small text "Gunung Api (VAR)"
   - "Malang, Lumajang, Probolinggo, Pasuruan, Jawa Timur"
   - Orange badge "Level III (Siaga)" and text "berlaku sejak 2026-07-15"
   - "Terbit 5 Des 2026 · periode 06.00–12.00 WIB · Pos Pengamatan PVMBG"
   - Section "Rekomendasi (teks asli)": the three numbered points of the Semeru recommendation, complete, with line breaks between points:
     "1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi). Di luar jarak tersebut, masyarakat tidak melakukan aktivitas pada jarak 500 meter dari tepi sungai (sempadan sungai) di sepanjang Besuk Kobokan karena berpotensi terlanda perluasan awan panas hingga jarak 17 km dari puncak dan aliran lahar."
     "2. Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Api Semeru karena rawan terhadap bahaya lontaran batu (pijar)."
     "3. Mewaspadai potensi awan panas, guguran lava, dan lahar di sepanjang aliran sungai/lembah yang berhulu di puncak Gunung Api Semeru, terutama sepanjang Besuk Kobokan, Besuk Bang, Besuk Kembar, dan Besuk Sat serta potensi lahar pada sungai-sungai kecil yang merupakan anak sungai dari Besuk Kobokan."
   - Link "Lihat di MAGMA Indonesia ↗"
   - Source line "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42 WIB"

RIGHT COLUMN (about 45%) — card "Penugasan":
   - Status row: "Perlu disetujui" and "Usulan AI (gemma3) · diusulkan 09.40"
   - Tag "Prioritas Tinggi" with small grey text "(internal)" and "SLA: Cepat (< 4 jam)"
   - "PIC utama": "PVMBG / Badan Geologi", under it the mandate "Pemantauan Aktivitas Geologi, Kajian Teknis & Zona Kerentanan" and a small load text "Beban: 23 / 25 tugas aktif"
   - "Instansi pendukung": three chips "BNPB / BPBD", "Polri (Kepolisian)", "Basarnas"
   - Section "Tindak lanjut per poin rekomendasi": three rows, each with the point number, an agency chip, and the first line of the point text:
     "1" [BNPB / BPBD] "Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan…"
     "2" [Polri (Kepolisian)] "Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Api Semeru…"
     "3" [PVMBG / Badan Geologi] "Mewaspadai potensi awan panas, guguran lava, dan lahar…"
   - Section "Alasan usulan" (muted text): "Level III dengan larangan radius dan sektor membutuhkan pemantauan teknis PVMBG, sterilisasi radius oleh Polri, dan koordinasi warga oleh BPBD."
   - Section "Riwayat" (small muted text): "Diusulkan AI 09.40"
   - Action buttons at the bottom of the card: primary "Setujui", secondary "Ubah", secondary "Minta usulan ulang", ghost "Salin ringkasan"
   - Small note under the buttons: "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."

3. Footer (from the project context).

Follow DESIGN.md for all styling.
```

### S-05 — Ubah Penugasan

```text
Using the same screen as "Detail Rekomendasi & Penugasan" for "G. Semeru (SMR)", replace the right column card "Penugasan" with an edit form titled "Ubah Penugasan". Keep the left column "Data resmi", the top bar, and the footer unchanged.

Form fields, top to bottom:
1. "PIC utama": dropdown showing "PVMBG / Badan Geologi (23/25)"
2. "Instansi pendukung (maks. 3)": checkbox chips for all agencies, with "BNPB / BPBD", "Polri (Kepolisian)", "Basarnas" checked; "PVMBG / Badan Geologi" disabled because it is the main PIC. Other chips: "TNI", "BMKG", "Kemenkes / Dinas Kesehatan", "Kementerian PUPR / Pemda (Disperkimtan)", "Kemenhub / AirNav Indonesia"
3. "Prioritas penanganan": segmented control "Kritis" | "Tinggi" (selected) | "Sedang" | "Rendah"
4. "Target SLA": dropdown "Cepat (< 4 jam)"
5. "Tindak lanjut per poin": three rows. Each row shows the point number and the first line of the point text (read-only, grey), and a dropdown on the right:
   "1" "Tidak melakukan aktivitas apapun di sektor tenggara…" — dropdown "BNPB / BPBD"
   "2" "Tidak beraktivitas dalam radius 5 Km dari kawah/puncak…" — dropdown "Polri (Kepolisian)"
   "3" "Mewaspadai potensi awan panas, guguran lava, dan lahar…" — dropdown "PVMBG / Badan Geologi"
   Small note: "Teks poin rekomendasi tidak bisa diubah."
6. "Tindak lanjut tambahan (opsional)": one row with dropdown "Kemenkes / Dinas Kesehatan" and a text field "Siapkan masker di posko pengungsian terdekat.", a small "✕" remove button, and a link "+ Tambah tindak lanjut" with counter "1 / 5"
7. "Catatan (opsional)": text area "Dikoordinasikan dengan BPBD Lumajang." with counter "37 / 500"
8. Buttons at the bottom: primary "Simpan dan Setujui", secondary "Batal"

Follow DESIGN.md for all styling.
```

### P-01 — Halaman Publik

```text
Create the public page of "MAGMA PIC Dispatch" (public layout from the project context).

1. Under the header title, a one-line description: "Rekomendasi resmi kebencanaan geologi dan instansi penanggung jawab tindak lanjutnya."
2. Filter row: a large search field with placeholder "Cari lokasi, gunung, atau isi rekomendasi…" and a segmented control "Semua" (selected) | "Gunung Api" | "Gempa Bumi" | "Gerakan Tanah".
3. Small text: "Menampilkan 72 rekomendasi."
4. A grid of cards, 3 columns. Each card, top to bottom: title and location; official status; publish time; a three-line snippet of the recommendation and a link "Baca selengkapnya"; then, separated by a thin divider, the responsible agencies box.
   a) "G. Merapi (MER)" · orange badge "Level III (Siaga)" "sejak 2026-07-15" · "Terbit 5 Des 2026 · periode 06.00–12.00 WIB" · snippet "1. Potensi bahaya saat ini berupa guguran lava dan awanpanas pada sektor selatan-barat daya meliputi Sungai Boyong sejauh maksimal 5 km…" · box: "Penanggung jawab: BNPB / BPBD", "Pendukung: Basarnas, TNI", and a muted note "Rekomendasi resmi baru diperbarui. Penanggung jawab sedang ditinjau ulang."
   b) "G. Semeru (SMR)" · orange badge "Level III (Siaga)" "sejak 2026-07-15" · "Terbit 5 Des 2026 · periode 06.00–12.00 WIB" · snippet "1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi)…" · box: muted text "Penanggung jawab sedang ditetapkan."
   c) "Erupsi G. Semeru" · orange badge "Level III (Siaga)" "Letusan 5 Des 2026, 12.39 WIB" · same Semeru snippet · box: "Penanggung jawab sedang ditetapkan."
   d) "G. Bromo (BRO)" · yellow badge "Level II (Waspada)" "sejak 2026-07-14" · "Terbit 4 Des 2026 · laporan 24 jam" · snippet "1. Masyarakat di sekitar G. Bromo dan pengunjung/wisatawan/ pendaki tidak memasuki kawasan dalam radius 1 km dari kawah aktif G. Bromo…" · box: "Penanggung jawab sedang ditetapkan."
   e) "Laporan Pemeriksaan Lahan Relokasi di Kecamatan Batahan, Kabupaten Mandailing Natal" · "Tanggapan Gerakan Tanah · Kab. Mandailing Natal, Sumatera Utara" · "Terbit 25 Nov 2026, 12.21 WIB" · snippet "Berdasarkan hasil penelaahan terhadap kondisi morfologi, geologi, hidrologi, tata guna lahan, dan zona kerentanan gerakan tanah pada calon lahan relokasi/hunian tetap…" · box: "Penanggung jawab: Kementerian PUPR / Pemda (Disperkimtan)", "Pendukung: BNPB / BPBD, PVMBG / Badan Geologi"
   Do NOT show any "Prioritas" tag, SLA, operator name, or AI label on this page.
5. A disclaimer box above the footer: "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."
6. Footer (from the project context).

Follow DESIGN.md for all styling.
```

### S-01 — Masuk

```text
Create the login page of "MAGMA PIC Dispatch". Use only the app logo and name at the top (no navigation, no user name), and keep the footer from the project context.

Centered card, about 400 px wide:
1. Title "Masuk Dasbor Operator"
2. Short text: "Khusus petugas Pusdalops yang sudah punya akun."
3. Field "Nama pengguna" (empty)
4. Field "Kata sandi" (empty, password type) with a small "Lihat" toggle
5. Primary button "Masuk" (full width)
6. Link under the card: "Lihat halaman publik →"

No sign-up link, no "forgot password" link, no social login.
Follow DESIGN.md for all styling.
```

---

## 3. Prompt Layar Pelengkap

### S-06 — Beban Kerja Instansi

```text
Using the same operator layout as "Dasbor Rekomendasi", show the "Beban Kerja" page with that navigation link active. Keep the top bar and footer unchanged.

1. Title "Beban Kerja Instansi" and a short text: "Tugas aktif dihitung dari rekomendasi yang tidak diarsip, baik usulan maupun yang sudah disetujui."
2. A grid of agency cards (3 columns). Each card: agency name, mandate in small muted text, a horizontal progress bar with "{n} / {max} tugas aktif", and a small line "Prioritas Kritis/Tinggi: {n}". The whole card is clickable.
   - "PVMBG / Badan Geologi" · "Pemantauan Aktivitas Geologi, Kajian Teknis & Zona Kerentanan" · "23 / 25" · "Prioritas Kritis/Tinggi: 2"
   - "BNPB / BPBD" · "Koordinasi Penanggulangan Bencana, Rambu Evakuasi & Logistik" · "17 / 25" · "Prioritas Kritis/Tinggi: 1"
   - "Polri (Kepolisian)" · "Pengamanan Zona Bahaya, Penyekatan & Anti-Hoaks" · "11 / 25" · "Prioritas Kritis/Tinggi: 0"
   - "Basarnas" · "Pencarian, Pertolongan & Evakuasi Darurat (SAR)" · "8 / 20" · "Prioritas Kritis/Tinggi: 1"
   - "Kementerian PUPR / Pemda (Disperkimtan)" · "Audit Struktur Bangunan Tahan Gempa, Drainase & Lahan Relokasi" · "5 / 20" · "Prioritas Kritis/Tinggi: 1"
   - "BMKG" · "Pemantauan Gempa Bumi, Gempa Susulan & Peringatan Dini Tsunami" · "3 / 20" · "Prioritas Kritis/Tinggi: 0"
   - "TNI" · "Perbantuan Evakuasi, Pembukaan Akses & Dapur/Logistik Lapangan" · "3 / 20" · "Prioritas Kritis/Tinggi: 0"
   - "Kemenkes / Dinas Kesehatan" · "Distribusi Masker, Pencegahan ISPA & Pelayanan Medis" · "2 / 20" · "Prioritas Kritis/Tinggi: 0"
   - "Kemenhub / AirNav Indonesia" · "Keselamatan Transportasi & Mitigasi Abu Vulkanik Penerbangan" · "0 / 15" · "Prioritas Kritis/Tinggi: 0"

Follow DESIGN.md for all styling.
```

### S-04 — Minta Usulan Ulang

```text
Using the same screen as "Dasbor Rekomendasi", with 12 cards checked (selection bar shows "12 dipilih"), show a centered modal dialog over the page with a dimmed backdrop.

Modal content:
1. Title "Minta Usulan Ulang" and a "✕" close button.
2. Text: "12 rekomendasi dipilih."
3. Warning box: "3 item sudah disetujui. Usulan ulang akan mengubah statusnya menjadi 'Perlu disetujui'."
4. Radio group:
   (•) "Lewati yang sudah disetujui"
   ( ) "Sertakan juga"
5. Info line: "Usulan dibuat dengan: AI (Ollama, gemma3). Kalau AI gagal, sistem memakai aturan lokal."
6. Buttons: primary "Minta Usulan", secondary "Batal".

Follow DESIGN.md for all styling.
```

### S-09 — Ekspor & Bagikan

```text
Using the same screen as "Dasbor Rekomendasi", show a centered modal dialog titled "Ekspor & Bagikan" over the page with a dimmed backdrop.

Modal content:
1. "Cakupan": radio "Sesuai filter dasbor saat ini" (selected) / "Hanya yang dicentang"
2. "Status yang disertakan": radio "Hanya yang disetujui" / "Semua, termasuk usulan" (selected)
3. "Pratinjau ringkasan WhatsApp": a read-only monospace box (keep line breaks):
   "*Pembagian PIC — MAGMA PIC Dispatch* (per 11 Des 2026, 10.55 WIB)
   1. [Tinggi] G. Merapi (MER) · Level III (Siaga)
      • PIC utama: BNPB / BPBD
      • Pendukung: Basarnas, TNI · SLA: Cepat (< 4 jam)
      • Perlu ditinjau ulang
   2. [Tinggi] G. Semeru (SMR) · Level III (Siaga)
      • PIC utama: PVMBG / Badan Geologi (usulan, belum disetujui)
      • Pendukung: BNPB / BPBD, Polri (Kepolisian), Basarnas · SLA: Cepat (< 4 jam)
   Sumber: MAGMA Indonesia, PVMBG · Diperbarui 11 Des 2026, 10.42 WIB.
   Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut. Aplikasi ini bukan kanal peringatan resmi PVMBG."
4. Buttons: primary "Salin ringkasan WhatsApp", secondary "Unduh CSV", secondary "Unduh JSON", ghost "Tutup".

Follow DESIGN.md for all styling.
```

### S-07 — Daftar Instansi PIC

```text
Using the same operator layout as "Dasbor Rekomendasi", show the "Instansi" page with that navigation link active. Keep the top bar and footer unchanged.

1. Title "Daftar Instansi PIC" and on the right a primary button "+ Tambah instansi".
2. A table with columns: "Instansi", "Mandat", "Wilayah kerja", "Kapasitas", "Kata kunci", "Aktif".
   Rows (the "Kata kunci" column shows the first 3 keywords as small chips plus "+n"):
   - "Polri (Kepolisian)" · "Pengamanan Zona Bahaya, Penyekatan & Anti-Hoaks" · "Nasional (Polda / Polres Setempat)" · "25" · "radius bahaya", "tidak mendekati", "tidak beraktivitas", "+6" · switch on
   - "Basarnas" · "Pencarian, Pertolongan & Evakuasi Darurat (SAR)" · "Nasional (Kantor SAR Wilayah)" · "20" · "VEN", "evakuasi", "pencarian", "+7" · switch on
   - "BNPB / BPBD" · "Koordinasi Penanggulangan Bencana, Rambu Evakuasi & Logistik" · "Nasional (BPBD Provinsi / Kab-Kota)" · "25" · "bpbd", "pemerintah daerah", "jalur evakuasi", "+5" · switch on
   - "TNI" · "Perbantuan Evakuasi, Pembukaan Akses & Dapur/Logistik Lapangan" · "Nasional (Kodim / Koramil)" · "20" · "bantuan evakuasi", "akses jalan", "jembatan darurat", "+4" · switch on
   - "PVMBG / Badan Geologi" · "Pemantauan Aktivitas Geologi, Kajian Teknis & Zona Kerentanan" · "Nasional (Pos PGA & Tim Tanggap Darurat)" · "25" · "VAR", "VEN", "pos pengamatan", "+5" · switch on
   - "BMKG" · "Pemantauan Gempa Bumi, Gempa Susulan & Peringatan Dini Tsunami" · "Nasional" · "20" · "GEMPA_BUMI", "gempa susulan", "tsunami", "+4" · switch on
   - "Kemenkes / Dinas Kesehatan" · "Distribusi Masker, Pencegahan ISPA & Pelayanan Medis" · "Nasional (Dinkes / Puskesmas)" · "20" · "masker", "ispa", "pernapasan", "+4" · switch on
   - "Kementerian PUPR / Pemda (Disperkimtan)" · "Audit Struktur Bangunan Tahan Gempa, Drainase & Lahan Relokasi" · "Nasional (Balai PUPR & Dinas Terkait)" · "20" · "GERAKAN_TANAH", "bangunan tahan gempa", "pemeriksaan mandiri", "+6" · switch on
   - "Kemenhub / AirNav Indonesia" · "Keselamatan Transportasi & Mitigasi Abu Vulkanik Penerbangan" · "Nasional (Otoritas Bandara / Pelabuhan)" · "15" · "penerbangan", "abu vulkanik", "vona", "+3" · switch on
3. Small note under the table: "Instansi tidak bisa dihapus, hanya dinonaktifkan, supaya riwayat penugasan tetap utuh."

Follow DESIGN.md for all styling.
```

### S-08 — Tambah / Ubah Instansi

```text
Using the same screen as "Daftar Instansi PIC", show a centered modal dialog titled "Ubah Instansi" over the page with a dimmed backdrop.

Form fields:
1. "Nama instansi": "Basarnas" (counter "8 / 60")
2. "Mandat / peran utama": "Pencarian, Pertolongan & Evakuasi Darurat (SAR)"
3. "Bidang": "Operasi SAR & Penyelamatan"
4. "Wilayah kerja": "Nasional (Kantor SAR Wilayah)"
5. "Kata kunci mandat": a chip input with removable chips "VEN", "evakuasi", "pencarian", "penyelamatan", "awan panas", "lahar", "lontaran batu", "tertimbun", "tsunami", "longsoran", an empty input at the end, and a counter "10 / 20". Small hint: "Dipakai untuk mencocokkan poin rekomendasi dengan instansi."
6. "Kapasitas maksimal tugas aktif": number field "20"
7. Buttons: primary "Simpan", secondary "Batal".

Follow DESIGN.md for all styling.
```

### S-10 — Status Sistem

```text
Using the same operator layout as "Dasbor Rekomendasi", show the "Status Sistem" page with that navigation link active. Keep the top bar and footer unchanged.

1. Title "Status Sistem".
2. Card "Sumber data MAGMA": a table with columns "Sumber", "Berhasil terakhir", "Status":
   - "Status gunung api" · "11 Des 2026, 10.30 WIB" · "Normal"
   - "Laporan aktivitas (VAR)" · "11 Des 2026, 10.00 WIB" · "Normal"
   - "Informasi letusan (VEN)" · "11 Des 2026, 10.40 WIB" · "Normal"
   - "Gerakan tanah" · "11 Des 2026, 10.15 WIB" · "Normal"
   - "Gempa bumi" · "11 Des 2026, 10.40 WIB" · "Normal"
3. Card "Pembuat usulan":
   - "AI (Ollama, gemma3)"
   - "Pemakaian AI hari ini: 37 dari 200 permintaan" with a small progress bar
   - "Antrean usulan: 0 rekomendasi menunggu"
4. Small note: "Kredensial dan kunci API diatur di server dan tidak pernah ditampilkan di aplikasi."

This page has no buttons or input fields.
Follow DESIGN.md for all styling.
```

### S-11 — Kelola Operator

```text
Using the same operator layout as "Dasbor Rekomendasi", show the "Operator" page with that navigation link active. Keep the top bar and footer unchanged.

1. Title "Kelola Operator" and on the right a primary button "+ Tambah operator".
2. A table with columns "Nama", "Nama pengguna", "Peran", "Status", "Terakhir aktif", and a last column with a "⋯" action menu:
   - "Budi" · "budi" · "Admin" · "Aktif" · "baru saja" · small muted text "(Anda)" instead of the menu
   - "Sari" · "sari" · "Operator" · "Aktif" · "1 jam lalu" · "⋯"
   - "Rahmat" · "rahmat" · "Operator" · "Nonaktif" (muted row) · "18 hari lalu" · "⋯"
3. Show the "⋯" menu of "Sari" opened, with items "Jadikan Admin", "Atur ulang kata sandi", and "Nonaktifkan" (danger text).

Follow DESIGN.md for all styling.
```

### P-02 — Detail Publik

```text
Using the same public layout as "Halaman Publik", show the detail page of "G. Merapi (MER)". Keep the header and footer unchanged.

1. A back link "← Kembali".
2. Title "G. Merapi (MER)", text "Daerah Istimewa Yogyakarta dan Jawa Tengah".
3. Orange badge "Level III (Siaga)" and text "berlaku sejak 2026-07-15".
4. "Terbit 5 Des 2026 · periode 06.00–12.00 WIB · Pos Pengamatan PVMBG"
5. Section "Rekomendasi resmi" with the first point complete and the second point cut off:
   "1. Potensi bahaya saat ini berupa guguran lava dan awanpanas pada sektor selatan-barat daya meliputi Sungai Boyong sejauh maksimal 5 km, Sungai Bedog, Krasak, Bebeng sejauh maksimal 7 km. Pada sektor tenggara meliputi Sungai Woro sejauh maksimal 3 km dan Sungai Gendol 5 km. Sedangkan lontaran material vulkanik bila terjadi letusan eksplosif dapat menjangkau radius 3 km dari puncak."
   "2. Data pemantauan menunjukkan suplai magma masih berlangsung yang dapat memicu terjadinya awanpanas guguran di dal…"
6. Link "Lihat di MAGMA Indonesia ↗" and source line "Sumber: MAGMA Indonesia, PVMBG · diperbarui 11 Des 2026, 10.42 WIB".
7. Card "Penanggung jawab tindak lanjut":
   - Notice line: "Rekomendasi resmi baru diperbarui. Penanggung jawab sedang ditinjau ulang."
   - "Penanggung jawab utama: BNPB / BPBD — Koordinasi Penanggulangan Bencana, Rambu Evakuasi & Logistik"
   - "Pendukung: Basarnas, TNI"
   - "Ditetapkan 4 Des 2026"
8. Disclaimer box: "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."

Follow DESIGN.md for all styling.
```

### P-01m — Halaman Publik (layar kecil)

```text
Create the mobile version (narrow screen) of "Halaman Publik". Use Mobile mode.

Layout changes:
- The header stacks: badge "Tampilan Publik", then the title, then the link "Ke Dasbor Operator →".
- The search field is full width; the category segmented control scrolls horizontally under it.
- Cards are in one column.
- The disclaimer box and the footer stay at the very bottom.

Keep all text identical to "Halaman Publik".
Follow DESIGN.md for all styling.
```

---

## 4. Prompt Varian (revisi satu hal per prompt)

Gunakan setelah layar dasarnya jadi. Kirim satu per satu.

**S-02 Dasbor: banner**
```text
On "Dasbor Rekomendasi", replace the banner with a red-tone banner: "Data Informasi letusan (VEN) belum diperbarui sejak 11 Des 2026, 08.10 WIB. Informasi bisa sudah tidak terkini." with a button "Status Sistem". In the footer, change "Diperbarui 11 Des 2026, 10.42 WIB" to "Diperbarui 11 Des 2026, 08.10 WIB · ⚠ sebagian data tidak terkini". Keep everything else unchanged.
```
```text
On "Dasbor Rekomendasi", show two stacked banners: first the existing "1 penugasan perlu ditinjau ulang…" banner, then "Basarnas menangani 21 dari 20 tugas aktif." with a button "Beban Kerja". Keep everything else unchanged.
```
```text
On "Dasbor Rekomendasi", replace the banner with a neutral info banner: "Usulan AI tidak tersedia (kuota harian habis). Usulan dibuat dengan aturan lokal." and change the status of cards b, c, and d to "Usulan aturan lokal". Keep everything else unchanged.
```

**S-02 Dasbor: daftar**
```text
On "Dasbor Rekomendasi", check cards b, c, and d. The selection bar shows "3 dipilih" and both buttons "Minta usulan ulang" and "Setujui yang dipilih" are enabled. Highlight the checked cards. Keep everything else unchanged.
```
```text
On "Dasbor Rekomendasi", with cards b, c, and d checked, show a small confirmation dialog: title "Setujui 3 usulan?", text "Anda akan menyetujui 3 usulan tanpa membuka detailnya. Lanjutkan?", buttons "Setujui" and "Batal". Keep everything else unchanged.
```
```text
On "Dasbor Rekomendasi", change the status of cards b and c to "Usulan sedang disiapkan…" with a small spinner, and hide their PIC line. Add a neutral banner "Usulan ulang diminta untuk 2 rekomendasi. Biasanya selesai dalam 1–2 menit." Keep everything else unchanged.
```
```text
On "Dasbor Rekomendasi", type "xyz" in the search field and replace the list with the text "Tidak ada rekomendasi yang cocok dengan filter ini." and a button "Hapus filter". Keep everything else unchanged.
```
```text
On "Dasbor Rekomendasi", turn on "Tampilkan arsip" and set "Kategori: Gempa Bumi". Show one card: "Analisis Geologi Kejadian Gempa Bumi di 169 km Barat Laut Tanimbar" · "M 5,5 · kedalaman 130 km · Tidak berpotensi tsunami" · "Gempa Bumi · 2 Nov 2026, 07.53 WIB" · grey tag "Arsip" · status "Disetujui — Budi, 2 Nov 2026" · "PIC utama: BMKG + 2 pendukung" · snippet "1. Masyarakat diimbau untuk tetap tenang, mengikuti arahan serta informasi dari petugas BPBD setempat, dan tetap waspada dengan kejadian gempa bumi susulan…". The card has no checkbox. Keep everything else unchanged.
```
```text
On "Dasbor Rekomendasi", show the operator view: the top bar user is "Sari · Operator", and the navigation link "Operator" is removed. Keep everything else unchanged.
```

**S-03 Detail**
```text
On "Detail Rekomendasi & Penugasan", show "G. Merapi (MER)" in the "Perlu ditinjau ulang" state. At the top of the right card, add a warning box: "Rekomendasi resmi berubah pada 5 Des 2026, 06.00 WIB. Periksa apakah penugasan masih sesuai." with a link "Lihat teks saat disetujui (4 Des 2026)". Status row: "Perlu ditinjau ulang" and "Disetujui sebelumnya — Budi, 4 Des 2026". PIC utama "BNPB / BPBD", pendukung "Basarnas", "TNI". Buttons: "Setujui", "Ubah", "Minta usulan ulang", "Salin ringkasan". Keep everything else unchanged.
```
```text
On "Detail Rekomendasi & Penugasan", change the PIC utama load text to an orange warning "⚠ PVMBG / Badan Geologi sudah menangani 26 dari 25 tugas aktif." Keep everything else unchanged.
```
```text
On "Detail Rekomendasi & Penugasan", show the approved state: status row "Disetujui — Budi, 10.03" and "Diubah operator"; Riwayat "Diusulkan AI 09.40 · Diubah Budi 10.02 · Disetujui Budi 10.03"; add a fourth action row under "Tindak lanjut per poin rekomendasi": "+" [Kemenkes / Dinas Kesehatan] "Siapkan masker di posko pengungsian terdekat. (ditambahkan Budi)". Remove the "Setujui" button. Keep everything else unchanged.
```
```text
On "Detail Rekomendasi & Penugasan", show the archived "Analisis Geologi Kejadian Gempa Bumi di 169 km Barat Laut Tanimbar": grey tag "Arsip" next to the title, status "M 5,5 · kedalaman 130 km · Tidak berpotensi tsunami", and remove all action buttons except "Salin ringkasan". Add a muted note "Rekomendasi ini sudah diarsip dan hanya bisa dibaca." Keep everything else unchanged.
```
```text
On "Detail Rekomendasi & Penugasan", show a toast in the bottom-right corner: "Ringkasan disalin." Keep everything else unchanged.
```

**S-05 Ubah Penugasan**
```text
On "Ubah Penugasan", show a red error box above the buttons: "Penugasan ini baru saja diubah oleh Sari pada 10.41. Muat ulang untuk melihat perubahan." with a button "Muat ulang". Keep all form values. Keep everything else unchanged.
```
```text
On "Ubah Penugasan", show a red error box above the buttons: "Gagal menyimpan. Periksa koneksi lalu coba lagi." and put the primary button "Simpan dan Setujui" back to its normal (enabled) state. Keep all form values. Keep everything else unchanged.
```
```text
On "Ubah Penugasan", show the saving state: the primary button shows a spinner and the text "Menyimpan…", and all fields are disabled. Keep everything else unchanged.
```
```text
On "Ubah Penugasan", check a fourth chip "TNI" in "Instansi pendukung" and show the inline error under the chips: "Pilih maksimal 3 instansi pendukung." Keep everything else unchanged.
```

**S-01 Masuk**
```text
On "Masuk", fill "Nama pengguna" with "budi", and show an inline error above the button: "Nama pengguna atau kata sandi salah." Keep everything else unchanged.
```
```text
On "Masuk", disable the "Masuk" button and show the error: "Terlalu banyak percobaan. Coba lagi dalam 15 menit." Keep everything else unchanged.
```

**S-07 Instansi dan S-11 Operator**
```text
On "Daftar Instansi PIC", show the operator view: the top bar user is "Sari · Operator", the navigation link "Operator" is removed, the button "+ Tambah instansi" is hidden, and the "Aktif" column shows text "Aktif" instead of switches. Keep everything else unchanged.
```
```text
On "Daftar Instansi PIC", show a confirmation dialog after turning off "Basarnas": title "Nonaktifkan Basarnas?", text "Basarnas masih menangani 8 tugas aktif. Instansi nonaktif tidak dipakai di usulan baru, tetapi penugasan yang ada tidak berubah.", buttons "Nonaktifkan" (danger) and "Batal". Keep everything else unchanged.
```
```text
On "Kelola Operator", show a toast in the bottom-right corner with a red left border: "Minimal harus ada 1 admin aktif." Keep everything else unchanged.
```

**P-01 Halaman Publik**
```text
On "Halaman Publik", select the category "Gempa Bumi" and replace the grid with the muted text "Belum ada rekomendasi aktif untuk kategori ini." Change the count text to "Menampilkan 0 rekomendasi." Keep everything else unchanged.
```
```text
On "Halaman Publik", add a warning line under the count text: "Data per 11 Des 2026, 08.10 WIB. Sebagian data belum diperbarui." Keep everything else unchanged.
```
```text
On "Halaman Publik", show the loading state: the count text becomes "Memuat data rekomendasi…" and the cards show grey skeleton blocks. Keep everything else unchanged.
```

---

## 5. Checklist Setelah Generate

- [ ] Semua teks berbahasa Indonesia dan sesuai copy di prompt
- [ ] Footer atribusi ada di **setiap** layar: sumber, waktu pembaruan, disclaimer PVMBG, dan disclaimer PIC
- [ ] Setiap blok data rekomendasi punya baris sumber
- [ ] Warna level tetap: I hijau, II kuning, III oranye, IV merah, dan hanya dipakai untuk status resmi
- [ ] "Prioritas" selalu tampil sebagai tag berawalan kata "Prioritas", dengan gaya yang berbeda dari badge level
- [ ] Tidak ada prioritas, SLA, alasan usulan, label AI, atau nama operator di layar publik (P-01, P-02, P-01m)
- [ ] Status penugasan selalu berupa teks, tidak hanya warna
- [ ] Teks rekomendasi tampil utuh sebagai poin bernomor, dan teks poin tidak bisa diubah di S-05
- [ ] Tidak ada logo pemerintah atau instansi (PVMBG, Badan Geologi, ESDM, Polri, Basarnas, BNPB, TNI, BMKG)
- [ ] Tidak ada kolom kunci API, upload, daftar akun mandiri, atau "lupa kata sandi"
- [ ] Header, navigasi, dan footer punya posisi yang sama di semua layar operator
- [ ] Style mengikuti DESIGN.md, tanpa warna atau font baru dari Stitch

---

## Lampiran A — Ringkasan DESIGN.md Terpadu (Sinkron `design_system_magma_geohazard_google_stitch.md`)

Gunakan panduan ini (selaras penuh dengan [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md)) agar desain Dashboard Pusdalops Terpadu dan Portal Warga memiliki identitas visual yang seragam.

```markdown
# Design System — VULKAS (Disposisi Rekomendasi & PIC)

## Theme & Aesthetic
Modern Editorial Utility — high-contrast Midnight Navy (#0F0B2C) header & ink on a clean #F6F6FA light canvas with #FFFFFF rounded cards, Electric Blue (#303CEC) highlights, and Vibrant Yellow (#FED41E) accents.

## Colors
- Page background: #F6F6FA
- Surface (cards, panels, modals): #FFFFFF
- Surface tint / inactive: #D8DBFD (soft blue tint) and #F6F6FA
- Primary Ink / Dark Bar: #0F0B2C · Muted text: #6E6B85
- Primary Brand: #303CEC (hero highlight cards, active toggles, secondary special CTA)
- Secondary Accent: #FED41E (active top-nav pill in dark header, highlight badges, primary accent CTA)
- Semantic Status & Official Volcano Level Badges (solid pill):
  - Level I (Normal) / Safe: #3C8558 (white text)
  - Level II (Waspada): #FED41E (text #0F0B2C)
  - Level III (Siaga): #F2994A (text #0F0B2C)
  - Level IV (Awas) / Danger: #F65A4B (white text)

## Typography
- Font: "Plus Jakarta Sans", "Inter", sans-serif
- ExtraBold (800) for display titles & stat numbers, Bold (700) for card titles/buttons/badges, Medium (500) for body (14 px) & captions (12 px).

## Shapes & Spacing
- Pill radius (9999 px) for buttons, tabs, and badges; 20–24 px radius for main cards & modals; 16 px radius for list item cards.
- Content max width 1400 px with 20 px side padding.

## Components
- Buttons: Primary Dark (#0F0B2C fill, white bold text, pill), Primary Accent (#FED41E fill, #0F0B2C bold text, pill), Secondary Outline (#FFFFFF fill, 1.5 px border #0F0B2C, pill).
- Priority tag (internal operator screens only): 8 px radius (NOT pill, to distinguish from official level badges), #FFFFFF fill, 1.5 px border #D8DBFD, text #0F0B2C, always prefixed with "Prioritas " + colored dot (Kritis #F65A4B, Tinggi #F2994A, Sedang #FED41E, Rendah #3C8558).
- Assignment status chip: text always visible ("Usulan AI", "Usulan aturan lokal", "Disetujui — {operator}, {jam}", "Perlu ditinjau ulang", "Usulan sedang disiapkan…").
```
