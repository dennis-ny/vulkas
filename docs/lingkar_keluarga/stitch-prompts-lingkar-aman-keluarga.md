# Prompt Google Stitch — Lingkar Aman Keluarga

Kumpulan prompt untuk membuat layar fitur **Lingkar Aman Keluarga** di Google Stitch. Alurnya mengikuti `lingkar-aman-keluarga-alur-aplikasi.md` (kode layar S-xx sama).

---

## Cara Pakai

1. **Design System Terpadu.** Masukkan isi [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md) ke **DESIGN.md** di proyek Stitch sebelum membuat layar pertama. Semua prompt di bawah mengikuti DESIGN.md yang sama dengan modul Portal Warga lainnya.
2. Pilih mode **Mobile / App**.
3. **Satu prompt untuk satu layar.** Jangan menggabungkan beberapa layar dalam satu prompt.
4. Mulai dengan **Prompt 00 (konteks) + S-07**, lalu lanjutkan sesuai urutan di bawah. Layar utama dibuat lebih dulu supaya pola komponennya terbentuk dan bisa dipakai ulang di layar lain.
5. Untuk revisi, ubah **satu atau dua hal per prompt** (gunakan prompt varian di Bagian 4), atau pakai fitur anotasi Stitch. Permintaan besar sekaligus cenderung membuat Stitch membangun ulang seluruh layout.
6. Instruksi prompt ditulis dalam bahasa Inggris supaya lebih konsisten diikuti, sedangkan **semua teks tampilan berbahasa Indonesia** dan harus dipakai persis sesuai tanda kutip.
7. Kalau hasilnya keluar dalam bahasa Inggris, kirim: `Switch all UI text to Indonesian. Keep the exact Indonesian copy from my previous prompt.`
8. Semua data di prompt adalah **data contoh untuk desain**, bukan data resmi.

### Urutan yang disarankan

| Urutan | Layar | Prioritas |
|---|---|---|
| 1 | S-07 Peta Lingkar | Inti |
| 2 | S-08 Detail Anggota | Inti |
| 3 | S-18 Laporan Kondisi Darurat | Inti (demo) |
| 4 | S-01 Beranda Awal | Inti |
| 5 | S-04 Gabung Lingkar | Inti |
| 6 | S-05 Menunggu Persetujuan | Inti |
| 7 | S-14 Permintaan Bergabung | Inti |
| 8 | S-09 Check-in | Inti |
| 9 | S-10 Lapor Kondisi | Inti |
| 10 | S-02, S-03, S-06 | Onboarding |
| 11 | S-11, S-12, S-13, S-15, S-16, S-17, S-19, S-20 | Pelengkap |

### Data contoh (dipakai konsisten di semua layar)

| Item | Nilai |
|---|---|
| Lingkar | Keluarga Suryo · kode `K7Q-2XM` |
| Gunung | G. Semeru · Level III (Siaga) sejak 15 Jul 2026 · rekomendasi VAR 4 Des 2026 |
| Ayah ★ | GPS · 6,8 km, di luar radius larangan 5 km · KRB II · Longsor Rendah · 5 menit lalu · *Sedang Mengungsi — dilaporkan Ayah, 10.40* |
| Ibu ★ | Check-in di Rumah · 9,1 km, di luar radius 5 km · KRB I · Longsor Rendah · 20 menit lalu · *Aman — dilaporkan Ibu, 10.35* |
| Mbak Rina | GPS · 4,2 km, di dalam radius larangan 5 km · KRB III · Longsor Tinggi · arah tenggara · 12 menit lalu · *Belum melapor* |
| Kakek | Bersama Mbak Rina · *Aman — dilaporkan Mbak Rina, 10.38* |
| Adik | Lokasi tidak dibagikan |
| Titik tetap | Rumah (9,1 km), Ladang (4,3 km, di dalam radius 5 km), Sekolah (11,5 km) |

---

## 1. Prompt 00 — Konteks Proyek

Tempel di awal proyek, bersamaan dengan prompt S-07. Kalau di tengah jalan Stitch mulai melenceng, tempel ulang di awal prompt layar berikutnya.

```text
PROJECT CONTEXT
App: "VULKAS", an integrated mobile web app (PWA) for communities living on volcano slopes in Indonesia.
Portal Warga has a 4-tab floating pill bottom navigation bar: "Risiko Saya", "Lingkar Keluarga" (active in this module), "Peta 3D", and "Rekomendasi".
Feature: "Lingkar Aman Keluarga" (Family Safety Circle). Family members join a private circle using a 6-character family code and a nickname — no account, no login, no password. Members share their location and see each member's distance to the volcano summit and official hazard information from MAGMA Indonesia (PVMBG).
Users: villagers, farmers, and elderly people with low tech literacy. Use short sentences, clear labels with text (not icon-only), one main action per screen, and tap-to-choose instead of typing wherever possible.

RULES FOR EVERY SCREEN
- Follow the existing DESIGN.md for all visual styling. Do not introduce new colors, fonts, shapes, or visual styles.
- All UI text must be in Indonesian. Use the exact copy I put in quotes.
- Never use words like "account", "login", "session", or "token" in the UI.
- The system never labels a person as "Aman" or "Bahaya" by itself. The word "Aman" only appears as a safety status reported by a person, always shown with the reporter's name and time.
- Every screen that shows volcano status or hazard data must include this footer:
  "Sumber: MAGMA Indonesia, PVMBG · Diperbarui 10.42 · Aplikasi ini bukan kanal peringatan resmi PVMBG."
- Do not use any government logo.
```

---

## 2. Prompt Layar Inti

### S-07 — Peta Lingkar (layar utama)

```text
Create the main screen "Peta Lingkar" for the family circle "Keluarga Suryo".

Content in priority order:
1. Banner area at the top with one banner: "Aktivitas G. Semeru meningkat. Laporkan kondisi Anda." and a button "Lapor Kondisi".
2. Map area showing a volcano slope with:
   - a summit marker labeled "G. Semeru"
   - a circle around the summit for the 5 km exclusion radius, labeled "Radius larangan 5 km"
   - member pins labeled "Ayah", "Ibu", "Mbak Rina"
   - place pins labeled "Rumah", "Ladang", "Sekolah"
   - small map credit "© OpenStreetMap contributors"
3. Volcano summary: "G. Semeru · Level III (Siaga) sejak 15 Jul 2026 · Rekomendasi 4 Des 2026"
4. Member list. Each item shows: nickname (★ if manager), status line, reported safety status, and location age.
   - "Ayah ★" | "6,8 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB II • Kerentanan Longsor: Rendah" | "Sedang Mengungsi — dilaporkan Ayah, 10.40" | "5 menit lalu"
   - "Mbak Rina" | "4,2 km dari puncak G. Semeru, di dalam radius larangan 5 km • KRB III • Kerentanan Longsor: Tinggi" | second line: "⚠ Berada di arah tenggara ≤ 13 km dari puncak — periksa rekomendasi resmi (Besuk Kobokan)." | "Belum melapor" | "12 menit lalu"
   - "Ibu ★" | "Check-in di Rumah • 9,1 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB I • Kerentanan Longsor: Rendah" | "Aman — dilaporkan Ibu, 10.35" | "20 menit lalu"
   - "Kakek" | "Bersama Mbak Rina" | "Aman — dilaporkan Mbak Rina, 10.38"
   - "Adik" | "Lokasi tidak dibagikan"
5. Two primary actions: "Check-in" and "Lapor Kondisi".
6. Secondary navigation: "Titik Tetap", "Bagikan", "Pengaturan", and "Permintaan" with a badge "1".
7. Footer attribution (from project rules).

Follow DESIGN.md for all styling.
```

### S-08 — Detail Anggota

```text
Create the screen "Detail Anggota" for member "Mbak Rina". Use the same design system as "Peta Lingkar".

Content in priority order:
1. Header: "Mbak Rina" · "Anggota" · "Terakhir aktif 12 menit lalu"
2. Location source: "Lokasi GPS · 10.30"
3. Safety status: "Belum melapor"
4. Section "Profil Risiko Titik":
   - "Wilayah: Kab. Lumajang, Jawa Timur"
   - "Gunung terkait: G. Semeru · Level III (Siaga) sejak 15 Jul 2026"
   - "Jarak dari puncak: 4,2 km · arah tenggara"
   - "Radius larangan resmi: 5 km — di dalam radius"
   - Warning row: "⚠ Berada di arah tenggara ≤ 13 km dari puncak — periksa rekomendasi resmi (Besuk Kobokan)."
   - "Kawasan Rawan Bencana: KRB III — sering terlanda awan panas, aliran lava, lontaran batu pijar"
   - "Kerentanan Gerakan Tanah: Tinggi"
   - "Rawan Gempa: Kawasan Rawan Bencana Gempabumi Rendah"
5. Data source line: "Rekomendasi VAR 4 Des 2026 · Data bahaya diperbarui 10.30"
6. Actions:
   - "Lihat Rekomendasi Resmi"
   - "Tandai bersama saya"
   - "Laporkan kondisi Mbak Rina"
   - Manager-only actions, separated from the rest: "Jadikan pengelola", "Keluarkan dari lingkar"
7. Footer attribution.

Technical terms (KRB, awan panas, lahar) should look tappable, because tapping opens a glossary definition.
Follow DESIGN.md for all styling.
```

### S-18 — Laporan Kondisi Darurat

```text
Create the screen "Laporan Kondisi Darurat". It opens automatically when the app is opened during an emergency and the user has not reported yet. Use the same design system as previous screens.

Content in priority order:
1. Alert message: "Aktivitas G. Semeru meningkat"
2. Source line: "Informasi Letusan · 05 Des 2026, 12.39 WIB"
3. Question: "Bagaimana kondisi Anda?"
4. Three large choices, one tap sends immediately:
   - "Aman"
   - "Sedang Mengungsi"
   - "Butuh Bantuan"
5. Helper text: "Lokasi Anda ikut terkirim ke keluarga."
6. Secondary actions: "Lihat Rekomendasi Resmi" and "Nanti"
7. Footer attribution.

This screen must be very simple for elderly users: one question, three choices.
Follow DESIGN.md for all styling.
```

### S-01 — Beranda Awal

```text
Create the welcome screen "Beranda Awal" for users whose device is not yet connected to a family circle. Use the same design system as previous screens.

Content:
1. App name: "VULKAS"
2. Feature title: "Lingkar Aman Keluarga"
3. Short description: "Pantau keselamatan keluarga berdasarkan data resmi gunung api."
4. Three actions:
   - Primary: "Buat Lingkar Keluarga"
   - Primary: "Gabung dengan Kode"
   - Secondary: "Cek Risiko Suatu Tempat"
5. Small note: "Tanpa daftar akun. Cukup kode keluarga dan nama panggilan."

Follow DESIGN.md for all styling.
```

### S-04 — Gabung Lingkar

```text
Create the form screen "Gabung Lingkar". Use the same design system as previous screens.

Fields in order:
1. "Kode keluarga" — text input, prefilled with "K7Q-2XM", helper text "Kode dari pengelola lingkar atau tautan undangan."
2. "Nama panggilan Anda" — tap-to-choose chips: "Ayah", "Ibu", "Kakek", "Nenek", "Anak", "Lainnya". Show "Ayah" selected.
3. Two radio options:
   - "Saya anggota baru"
   - "Saya sudah pernah bergabung, ganti HP" (selected)
4. Consent checkbox: "Lokasi saya hanya terlihat oleh anggota lingkar ini. Jejak perjalanan dihapus dalam 24 jam; saat gunung di dekat saya meningkat aktivitasnya, data disimpan lebih lama demi keselamatan."
5. Primary button: "Kirim Permintaan"

Follow DESIGN.md for all styling.
```

### S-05 — Menunggu Persetujuan

```text
Create the screen "Menunggu Persetujuan". Use the same design system as previous screens.

Content in priority order:
1. Title: "Menunggu persetujuan pengelola…"
2. Circle name: "Keluarga Suryo"
3. Very prominent verification number "47" with instruction: "Sebutkan angka 47 ke pengelola lingkar."
4. Info: "Permintaan berlaku 24 jam. Halaman ini akan berubah otomatis setelah disetujui."
5. Primary button: "Kabari pengelola lewat WhatsApp"
6. Secondary button: "Batalkan permintaan"

Follow DESIGN.md for all styling.
```

### S-14 — Permintaan Bergabung (pengelola)

```text
Create the screen "Permintaan Bergabung", visible only to circle managers. Use the same design system as previous screens.

Content:
1. Helper text at the top: "Pastikan kode di HP mereka sama sebelum menyetujui."
2. Request card 1 (device change):
   - "Ayah minta pindah ke HP baru"
   - "Kode di HP-nya: 47 · Android · Chrome · 09.52"
   - "HP lama Ayah akan dikeluarkan."
   - Warning line: "⚠ HP lama Ayah masih aktif 5 menit lalu."
   - Buttons: "Tolak" and "Setujui"
3. Request card 2 (new member):
   - "Mbak Rina ingin bergabung"
   - "Kode di HP-nya: 82 · Android · Samsung Internet · 09.55"
   - Buttons: "Tolak" and "Setujui"

Each card needs only one decision: approve or reject.
Follow DESIGN.md for all styling.
```

### S-09 — Check-in

```text
Create the screen "Check-in". Use the same design system as previous screens.

Content:
1. Title: "Check-in posisi"
2. Option 1: "Kirim lokasi saya sekarang" with helper "Memakai GPS HP"
3. Section "Saya di…" with tappable places:
   - "Rumah — 9,1 km dari puncak"
   - "Ladang — 4,3 km dari puncak"
   - "Sekolah — 11,5 km dari puncak"
4. Link: "Tambah tempat baru"
5. Footer attribution.

Follow DESIGN.md for all styling.
```

### S-10 — Lapor Kondisi

```text
Create the screen "Lapor Kondisi". Use the same design system as previous screens.

Content:
1. Title: "Lapor kondisi"
2. Selector "Untuk siapa?" with default "Saya sendiri", and options "Ayah", "Ibu", "Kakek", "Adik"
3. Three large choices, one tap sends immediately:
   - "Aman"
   - "Sedang Mengungsi"
   - "Butuh Bantuan"
4. Helper text: "Laporan akan terlihat oleh seluruh anggota lingkar beserta nama pelapor dan waktunya."

No free-text field on this screen.
Follow DESIGN.md for all styling.
```

---

## 3. Prompt Layar Pelengkap

### S-02 — Buat Lingkar

```text
Create the form screen "Buat Lingkar". Use the same design system as previous screens.

Fields:
1. "Nama lingkar" — text input, placeholder "Contoh: Keluarga Suryo"
2. "Nama panggilan Anda" — chips: "Ayah", "Ibu", "Kakek", "Nenek", "Anak", "Lainnya"
3. Consent checkbox: "Lokasi saya hanya terlihat oleh anggota lingkar ini. Jejak perjalanan dihapus dalam 24 jam; saat gunung di dekat saya meningkat aktivitasnya, data disimpan lebih lama demi keselamatan."
4. Primary button: "Buat Lingkar"
5. Note: "Anda akan menjadi Pengelola Lingkar."

Follow DESIGN.md for all styling.
```

### S-03 — Undang Keluarga

```text
Create the screen "Undang Keluarga". Use the same design system as previous screens.

Content:
1. Title: "Lingkar Keluarga Suryo siap digunakan"
2. Label "Kode keluarga" with a prominent code "K7Q-2XM"
3. Warning text: "Bagikan kode atau tautan ini hanya kepada anggota keluarga."
4. Primary button: "Undang lewat WhatsApp"
5. Secondary button: "Salin tautan"
6. Text button: "Lanjut ke peta"

Follow DESIGN.md for all styling.
```

### S-06 — Izin Lokasi

```text
Create the screen "Izin Lokasi", shown before the browser asks for location permission. Use the same design system as previous screens.

Content:
1. Title: "Bagikan lokasi ke keluarga"
2. Explanation: "Lokasi Anda dipakai untuk menghitung jarak ke gunung api dan zona bahaya, dan hanya terlihat oleh keluarga di lingkar ini. Lokasi dikirim saat aplikasi dibuka."
3. Primary button: "Izinkan Lokasi"
4. Secondary button: "Nanti saja"
5. Small note: "Tanpa izin lokasi, Anda tetap bisa check-in dengan memilih tempat seperti Rumah atau Ladang."

Follow DESIGN.md for all styling.
```

### S-11 — Tandai Bersama Saya

```text
Create the screen "Tandai Bersama Saya". Use the same design system as previous screens.

Content:
1. Title: "Siapa yang sedang bersama Anda?"
2. Checkbox list: "Kakek" (checked), "Adik", "Ibu"
3. Helper text: "Posisi anggota yang dicentang akan mengikuti lokasi Anda sampai mereka mengirim lokasi sendiri."
4. Primary button: "Simpan"

Follow DESIGN.md for all styling.
```

### S-12 — Titik Tetap

```text
Create the screen "Titik Tetap". Use the same design system as previous screens.

Content:
1. Title: "Tempat penting keluarga"
2. List of places, each with label and short status line:
   - "Rumah" — "9,1 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB I"
   - "Ladang" — "4,3 km dari puncak G. Semeru, di dalam radius larangan 5 km • KRB III"
   - "Sekolah" — "11,5 km dari puncak G. Semeru, di luar radius larangan 5 km • Di luar KRB terpetakan"
3. Primary button: "Tambah tempat"
4. Note: "Maksimal 10 tempat per lingkar."
5. Footer attribution.

Follow DESIGN.md for all styling.
```

### S-13 — Tambah / Ubah Titik

```text
Create the screen "Tambah Tempat". Use the same design system as previous screens.

Content:
1. "Nama tempat" — chips: "Rumah", "Ladang", "Sekolah", "Kebun", "Lainnya". Show "Ladang" selected.
2. "Posisi" — two options: "Pakai lokasi saya sekarang" and "Pilih di peta". Show a small map with one pin placed.
3. Preview card "Profil risiko tempat ini":
   - "4,3 km dari puncak G. Semeru · arah tenggara"
   - "Di dalam radius larangan 5 km"
   - "KRB III · Kerentanan Longsor: Tinggi"
4. Primary button: "Simpan"
5. Footer attribution.

Follow DESIGN.md for all styling.
```

### S-15 — Pengaturan Lingkar

```text
Create the screen "Pengaturan Lingkar" as seen by a manager. Use the same design system as previous screens.

Content:
1. Circle name: "Keluarga Suryo"
2. Section "Anggota": "Ayah ★ Pengelola · aktif 5 menit lalu", "Ibu ★ Pengelola · aktif 20 menit lalu", "Mbak Rina · aktif 12 menit lalu", "Kakek · aktif 3 hari lalu", "Adik · aktif 1 jam lalu"
3. Section "Kelola" (manager only): "Undang Keluarga", "Permintaan Bergabung (1)", "Tambah Pengelola", "Ganti Kode Keluarga"
4. Section "Privasi": "Jejak perjalanan dihapus dalam 24 jam. Lokasi terakhir disimpan selama Anda menjadi anggota. Saat gunung di dekat Anda meningkat aktivitasnya, data disimpan lebih lama demi keselamatan."
5. Destructive actions, clearly separated at the bottom: "Keluar dari lingkar" and "Bubarkan Lingkar"

Follow DESIGN.md for all styling.
```

### S-16 — Bagikan Ringkasan

```text
Create the screen "Bagikan Ringkasan". Use the same design system as previous screens.

Content:
1. Title: "Bagikan kondisi keluarga"
2. Read-only text preview block:
   "Lingkar Aman — Keluarga Suryo (per 11 Des 2026, 10.55 WIB)
   • Ayah — 6,8 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB II • Kerentanan Longsor: Rendah (lokasi 5 menit lalu) — Sedang Mengungsi
   • Ibu — Check-in di Rumah — Aman (dilaporkan 10.35)
   • Mbak Rina — 4,2 km dari puncak, di dalam radius larangan 5 km — Belum melapor
   Sumber: MAGMA Indonesia, PVMBG — G. Semeru Level III (Siaga) sejak 15 Jul 2026; rekomendasi VAR 4 Des 2026.
   Aplikasi ini bukan kanal peringatan resmi PVMBG."
3. Note: "Ringkasan tidak memuat koordinat lokasi."
4. Primary button: "Kirim ke WhatsApp"
5. Secondary button: "Salin teks"

Follow DESIGN.md for all styling.
```

### S-17 — Rekomendasi Resmi

```text
Create the screen "Rekomendasi Resmi". Use the same design system as previous screens.

Content:
1. Title: "Rekomendasi PVMBG — G. Semeru"
2. Source line: "Laporan Aktivitas (VAR) · 4 Des 2026 · Level III (Siaga)"
3. Full official text block, unchanged:
   "1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi).
   2. Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Api Semeru karena rawan terhadap bahaya lontaran batu (pijar).
   3. Mewaspadai potensi awan panas, guguran lava, dan lahar di sepanjang aliran sungai/lembah yang berhulu di puncak Gunung Api Semeru."
   Terms "awan panas", "guguran lava", and "lahar" look tappable (glossary).
4. Link: "Buka di MAGMA Indonesia"
5. Footer attribution.

Follow DESIGN.md for all styling.
```

### S-19 — Cek Titik (Simulasi)

```text
Create the screen "Cek Risiko Suatu Tempat". Use the same design system as previous screens.

Content:
1. Instruction at the top: "Ketuk peta untuk melihat profil risiko tempat tersebut."
2. Full map area with one tapped pin.
3. Result card:
   - "Kab. Lumajang, Jawa Timur"
   - "7,5 km dari puncak G. Semeru · arah selatan"
   - "Di luar radius larangan 5 km"
   - "KRB II · Kerentanan Longsor: Menengah"
   - "Rawan Gempa: Kawasan Rawan Bencana Gempabumi Rendah"
   - Button: "Lihat Rekomendasi Resmi"
4. Note: "Pengecekan ini tidak disimpan dan tidak terlihat oleh siapa pun."
5. Footer attribution.

Follow DESIGN.md for all styling.
```

### S-20 — Perangkat Tidak Terhubung

```text
Create the screen "Perangkat Tidak Terhubung". Use the same design system as previous screens.

Content:
1. Title: "Perangkat ini sudah tidak terhubung ke lingkar keluarga"
2. Explanation: "Ini bisa terjadi karena Anda pindah ke HP lain, dikeluarkan oleh pengelola, atau lingkar sudah dibubarkan. Data lingkar di perangkat ini sudah dihapus."
3. Primary button: "Gabung lagi"
4. Secondary button: "Ke beranda"

Follow DESIGN.md for all styling.
```

---

## 4. Prompt Varian (revisi satu hal per prompt)

Gunakan setelah layar dasarnya jadi. Kirim satu per satu.

**S-07 Peta Lingkar**
```text
On "Peta Lingkar", replace the banner with: "Mode offline — data per 10.40". Keep everything else unchanged.
```
```text
On "Peta Lingkar", replace the banner with: "Lokasi tidak dibagikan. Anda tetap bisa check-in dengan memilih tempat." and a button "Check-in". Keep everything else unchanged.
```
```text
On "Peta Lingkar", replace the banner with: "Ada 1 permintaan bergabung." and a button "Lihat". Keep everything else unchanged.
```
```text
On "Peta Lingkar", replace the banner with: "Tambahkan satu pengelola lagi agar lingkar tetap bisa dikelola jika HP Anda hilang." and a button "Tambah Pengelola". Keep everything else unchanged.
```
```text
Create a variant of "Peta Lingkar" with no emergency: remove the banner and remove the line "Belum melapor" from the member "Mbak Rina". Keep everything else unchanged.
```
```text
Create an empty-state variant of "Peta Lingkar" where only "Ayah ★" is in the circle. Add a prompt card: "Belum ada anggota lain." with button "Undang Keluarga". Keep everything else unchanged.
```

**S-04 Gabung Lingkar (error)**
```text
On "Gabung Lingkar", show an inline error under the nickname field: "Nama 'Ayah' sudah ada di lingkar ini. Kalau Anda ganti HP, pilih 'Saya sudah pernah bergabung'." and set the radio to "Saya anggota baru". Keep everything else unchanged.
```
```text
On "Gabung Lingkar", show an inline error under the code field: "Kode keluarga tidak ditemukan. Periksa lagi atau minta tautan undangan." Keep everything else unchanged.
```

**S-05 Menunggu Persetujuan (hasil)**
```text
Create a variant of "Menunggu Persetujuan" for a rejected request: title "Permintaan Anda ditolak pengelola." and one button "Kembali ke beranda". Remove the verification number.
```

**S-09 Check-in (tanpa GPS / offline)**
```text
On "Check-in", disable the option "Kirim lokasi saya sekarang" and show helper text "Izin lokasi belum diberikan". Keep the places list active.
```
```text
On "Check-in", add a confirmation message at the top: "Check-in disimpan dan akan dikirim saat sinyal kembali." Keep everything else unchanged.
```

**S-14 Permintaan Bergabung (kosong)**
```text
Create an empty-state variant of "Permintaan Bergabung" with the text "Belum ada permintaan." Remove both cards.
```

**S-15 Pengaturan (pengelola terakhir)**
```text
On "Pengaturan Lingkar", show a dialog after tapping "Keluar dari lingkar": "Tunjuk pengelola lain dulu sebelum keluar." with buttons "Tambah Pengelola" and "Batal".
```

---

## 5. Checklist Setelah Generate

- [ ] Semua teks berbahasa Indonesia dan sesuai copy di prompt
- [ ] Footer atribusi ada di setiap layar yang menampilkan status gunung atau risiko (S-07, S-08, S-09, S-12, S-13, S-17, S-18, S-19)
- [ ] Tidak ada kata "Aman" atau "Bahaya" sebagai label sistem. "Aman" hanya muncul bersama pelapor dan waktunya
- [ ] Setiap lokasi menampilkan umurnya ("5 menit lalu", "2 hari lalu")
- [ ] Tidak ada istilah akun, login, atau password
- [ ] Tidak ada logo PVMBG, Badan Geologi, atau ESDM
- [ ] Layar S-04 tidak menampilkan daftar nama anggota lingkar
- [ ] Style mengikuti DESIGN.md tim, tanpa warna atau font baru dari Stitch
