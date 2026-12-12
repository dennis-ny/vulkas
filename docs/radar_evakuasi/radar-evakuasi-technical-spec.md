# Spesifikasi Teknis — Fitur Radar Evakuasi & Peringatan Darurat Level IV

**Aplikasi:** **VULKAS** (Web + PWA Terpadu) · **Kompetisi:** MAGMA API Hackathon 2026  
**Versi dokumen:** 1.0 (11 Des 2026) · **Pembaca:** coding agent dan tim pengembang

Dokumen ini melengkapi [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md) dan mengimplementasikan stack monorepo terkunci pada **[tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md)** (**Astro 5 Static + React/shadcn + MapLibre GL + Bun/Hono + Prisma + Neon PostgreSQL**) bersama modul **Lingkar Aman Keluarga**, **Disposisi Rekomendasi & PIC**, serta **Simulasi Gunung Api 3D**.

---

## 1. Ringkasan Teknis Modul

1. **Sesi Perangkat Anonim Warga:** Setiap warga yang membuka Portal Warga (`/`) dan mencentang persetujuan lokasi memperoleh cookie sesi perangkat (`HttpOnly; Secure; SameSite=Lax`) tanpa registrasi akun. Perangkat menyimpan **kategori kerentanan pribadi** (`general`, `elderly`, `disability`, `pregnant`), **langganan Web Push (VAPID)** opsional, **lokasi terakhir**, dan **respons kondisi darurat**.
2. **Deteksi Kawasan Gunung & Pembukaan Privasi Berjenjang:** Setiap kali lokasi warga masuk, backend mengaitkannya ke gunung api terdekat (`nearest_volcano_code` dalam radius `MONITOR_RADIUS_KM = 30`) beserta jarak Haversine, bearing/sektor, dan cache geohazard grid (`/api/public/geohazard/my-location`). Endpoint operator **hanya mengembalikan koordinat titik warga** apabila gunung tersebut memenuhi syarat pembukaan darurat: `status_level >= 3`, memiliki kejadian `VEN` dalam 24 jam terakhir, atau sedang memiliki sesi `evacuation_drills` aktif. Selain itu, backend hanya mengembalikan hitungan agregat.
3. **Trigger Alarm Layar Penuh Real-Time:** Ketika worker mendeteksi gunung naik ke **Level IV (`ga_status = 4`)** — atau ketika Admin mengaktifkan **Simulasi Latihan (Drill Level IV)** — backend memancarkan event darurat melalui **Server-Sent Events (`GET /api/events/citizen` & `GET /api/events/operator`)** sekaligus mengirim **Web Push Notification (VAPID)** ke perangkat warga yang tercatat di kawasan gunung tersebut (`distance_km <= 40`, atau seluruh perangkat terdaftar bila mode `broadcast_all` diaktifkan saat latihan/demo).
4. **Mesin Evaluasi Anti-Status-Basi (`evaluateEmergencyMobility`):** Secara otomatis mengevaluasi perpindahan warga yang sebelumnya melapor `need_help` setiap kali koordinat GPS baru masuk atau saat sinyal melampaui ambang kedaluwarsa (`15 menit`).

---

## 2. Batasan Wajib (Kepatuhan Peraturan Lomba)

Seluruh batasan **C-01 s/d C-14** pada [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md) berlaku mutlak, ditambah aturan spesifik modul ini:
- **C-RADAR-01 (Autentikasi Operator Wajib):** Endpoint `/api/operator/radar/*` dan `/api/operator/drills/*` **wajib** memeriksa sesi login operator aktif (dan `role = 'admin'` untuk memulai/menghentikan Drill). Permintaan tanpa sesi ditolak `401`.
- **C-RADAR-02 (Kunci Privasi Level I–II):** Backend dilarang mengirimkan array `lat`/`lng` warga untuk gunung berstatus Level I atau Level II yang tidak sedang mengalami VEN baru (24 jam) maupun Drill aktif. Pemangkasan koordinat wajib dilakukan di server, bukan disembunyikan di CSS/JS klien.
- **C-RADAR-03 (Pemisahan Tegas Status Resmi vs Simulasi Drill):** Mengaktifkan Drill **dilarang keras** mengubah kolom `volcanoes.status_level` di database! Drill disimpan di tabel terpisah `evacuation_drills`, dan setiap payload API selalu menyertakan `official_status_level` (dari MAGMA) berdampingan dengan `active_drill` (`{ is_drill: true, expires_at, triggered_by }`).
- **C-RADAR-04 (100% Open Source Push & Audio):** Notifikasi latar belakang menggunakan protokol standar **Web Push (RFC 8030 + VAPID, library `web-push` MIT)** tanpa kunci layanan proprietary. Suara sirene darurat dibangkitkan dengan **Web Audio API (`OscillatorNode`)** bawaan browser.

---

## 3. Model Data Modul Radar Evakuasi

Skema logis berikut diimplementasikan pada **Prisma ORM (`postgresql` — Neon / PostgreSQL)** sesuai [tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md):

```sql
-- 1. Profil perangkat warga anonim (tanpa akun/login, terikat ke sesi perangkat)
CREATE TABLE citizen_devices (
  id                   TEXT PRIMARY KEY,                  -- uuid
  public_tag           TEXT NOT NULL,                     -- kode pendek tampilan operator, mis. 'A4F2' (bukan token!)
  session_token_hash   BLOB NOT NULL UNIQUE,              -- sha256(cookie_token)
  vulnerability        TEXT NOT NULL DEFAULT 'general'
                       CHECK (vulnerability IN ('general','elderly','disability','pregnant')),
  consent_given_at     TEXT NOT NULL,
  push_endpoint        TEXT,                              -- opsional: Web Push subscription JSON fields
  push_p256dh          TEXT,
  push_auth            TEXT,
  nearest_volcano_code TEXT,                              -- ga_code bila jarak <= 40 km, NULL bila di luar kawasan
  lat                  REAL,
  lng                  REAL,
  accuracy_m           REAL,
  distance_km          REAL,                              -- jarak Haversine ke puncak nearest_volcano_code
  bearing_deg          REAL,
  sector_name          TEXT,                              -- 'utara'..'barat laut'
  inside_primary_zone  INTEGER NOT NULL DEFAULT 0,        -- 0/1 terhadap primary_radius_km rekomendasi aktif
  in_sector_warning    INTEGER NOT NULL DEFAULT 0,        -- 0/1 terhadap zona sektor rekomendasi aktif
  grid_key             TEXT,                              -- referensi ke geohazard_cache (~220 m)
  location_updated_at  TEXT,
  last_seen_at         TEXT NOT NULL,
  created_at           TEXT NOT NULL
);
CREATE INDEX ix_citizen_volcano ON citizen_devices (nearest_volcano_code, location_updated_at);

-- 2. Status respons darurat warga (1 baris aktif per perangkat)
CREATE TABLE citizen_emergency_states (
  device_id            TEXT PRIMARY KEY REFERENCES citizen_devices(id) ON DELETE CASCADE,
  volcano_code         TEXT NOT NULL,
  incident_ref         TEXT NOT NULL,                     -- 'LIVE-L4-{code}-{since}' atau 'DRILL-{drill_id}'
  reported_status      TEXT NOT NULL
                       CHECK (reported_status IN ('need_help','evacuating','safe')),
  reported_at          TEXT NOT NULL,
  anchor_lat           REAL,                              -- posisi saat warga menekan 'need_help'
  anchor_lng           REAL,
  anchor_distance_km   REAL,
  mobility_state       TEXT NOT NULL DEFAULT 'stationary'
                       CHECK (mobility_state IN ('stationary','moving_away','auto_exited_zone')),
  displacement_m       REAL NOT NULL DEFAULT 0,           -- jarak pindah dari anchor_lat/lng
  reconfirmed_at       TEXT NOT NULL                      -- diperbarui saat warga konfirmasi ulang W-04
);

-- 3. Sesi Simulasi Latihan (Drill Level IV) oleh Admin Pusdalops
CREATE TABLE evacuation_drills (
  id                   TEXT PRIMARY KEY,                  -- uuid
  volcano_code         TEXT NOT NULL,
  triggered_by         TEXT NOT NULL,                     -- operator_id (role='admin')
  started_at           TEXT NOT NULL,
  expires_at           TEXT NOT NULL,                     -- auto-expire 5..15 menit
  stopped_at           TEXT
);
CREATE INDEX ix_drills_active ON evacuation_drills (volcano_code, expires_at);
```

---

## 4. Algoritma Inti

### 4.1 Pemetaan Warna Kategori Kerentanan (Standar UI & API)
| Nilai `vulnerability` | Label UI | Token Warna Pin |
| :--- | :--- | :--- |
| `general` | Umum | `#303CEC` (Electric Blue) |
| `elderly` | Lansia | `#F65A4B` (Danger Red) |
| `disability` | Disabilitas | `#F2994A` (High-Contrast Orange) |
| `pregnant` | Ibu Hamil | `#8B5CF6` (Vivid Purple) |

### 4.2 Evaluasi Anti-Status-Basi (`evaluateEmergencyMobility`)
Dijalankan secara deterministik di backend setiap kali `POST /api/citizen/location` diterima untuk perangkat yang memiliki baris `citizen_emergency_states` pada `incident_ref` aktif:

1. Jika `reported_status !== 'need_help'`:
   - `mobility_state = 'stationary'`, selesai.
2. Hitung perpindahan dari titik awal pelaporan:
   - `displacement_m = haversineKm([anchor_lng, anchor_lat], [new_lng, new_lat]) * 1000`
   - `radial_gain_m = (new_distance_km - anchor_distance_km) * 1000` (positif berarti menjauh dari kawah).
3. Cek keluar zona larangan resmi gunung tersebut (`primary_radius_km` dan `zones` sektor dari ekstraksi rekomendasi aktif):
   - Apabila `primary_radius_km != null` **dan** `new_distance_km > primary_radius_km` **dan** `in_sector_warning == 0`:
     - Set `mobility_state = 'auto_exited_zone'`.
     - Respons `POST /api/citizen/location` mengembalikan flag `{ prompt_reconfirm: 'exited_zone', distance_km: new_distance_km, primary_radius_km }` agar PWA menampilkan *bottom sheet* W-04 (*"Apakah Anda sudah aman?"*).
4. Apabila belum keluar zona, tetapi `displacement_m >= 300` **dan** `radial_gain_m >= 150`:
   - Set `mobility_state = 'moving_away'`.
5. Selain itu:
   - Set `mobility_state = 'stationary'`.

### 4.3 Klasifikasi Kesegaran Sinyal (*Staleness Decay*) saat Dibaca Dashboard
Saat endpoint `GET /api/operator/radar/:volcanoCode` menyusun daftar titik warga (hanya perangkat dengan `location_updated_at >= now - 24 jam`):
- `age_seconds = now - location_updated_at`
- `freshness = age_seconds <= 900 ? 'live' : 'stale'` (ambang **15 menit = 900 detik**).
- Klasifikasi `effective_bucket` untuk statistik & filter operator:
  1. **`need_help_active` (Butuh Bantuan — Aktif & Diam):** `reported_status == 'need_help'` DAN `mobility_state == 'stationary'` DAN `freshness == 'live'`. *(Prioritas evakuasi tertinggi, diberi efek pulse di peta).*
  2. **`need_help_stale` (Butuh Bantuan — Sinyal Lama):** `reported_status == 'need_help'` DAN `mobility_state == 'stationary'` DAN `freshness == 'stale'`. *(Titik meredup + label belum terkonfirmasi).*
  3. **`moving_or_evacuating` (Bergerak / Mengungsi):** `reported_status == 'evacuating'` ATAU (`reported_status == 'need_help'` DAN `mobility_state == 'moving_away'`).
  4. **`safe_or_exited` (Sudah Aman / Keluar Radius):** `reported_status == 'safe'` ATAU `mobility_state == 'auto_exited_zone'`.
  5. **`unresponsive` (Belum Merespons Alarm):** belum memiliki baris `citizen_emergency_states` untuk `incident_ref` yang sedang aktif.

---

## 5. Kontrak Endpoint API Modul Radar Evakuasi

### 5.1 Endpoint Sisi Warga (`/api/citizen/*`)
- **`POST /api/citizen/profile`**
  - Body: `{ consent: true, vulnerability: 'general'|'elderly'|'disability'|'pregnant' }`
  - Membuat atau memperbarui `citizen_devices` + menyetel cookie sesi `__Host-citizen`.
- **`POST /api/citizen/location`**
  - Body: `{ lat, lng, accuracy_m }` (divalidasi rentang Indonesia: `lat -11.5..6.5`, `lng 94.5..141.5`).
  - Rate limit: maks. 1 kiriman per 15 detik per perangkat.
  - Menghitung gunung terdekat (`<= 40 km`), profil risiko dari cache lokal (mengambil `/my-location` via backend hanya bila `grid_key` belum ada di `geohazard_cache`), menjalankan `evaluateEmergencyMobility`, dan menyiarkan pembaruan ringan ke stream SSE operator bila gunung sedang mode darurat/terbuka.
  - Respons `200`: `{ risk_profile, active_emergency: null | { incident_ref, is_drill, volcano, my_state, prompt_reconfirm }, sources }`.
- **`POST /api/citizen/emergency-response`**
  - Body: `{ incident_ref, status: 'need_help'|'evacuating'|'safe', lat?, lng?, accuracy_m? }`
  - Menyimpan `citizen_emergency_states` (mengisi `anchor_*` bila `status == 'need_help'`) dan langsung memperbarui Dashboard Operator via SSE.
- **`POST /api/citizen/push-subscribe`** & **`DELETE /api/citizen/data`**
  - Menyimpan subscription VAPID atau menghapus seluruh data perangkat warga (pencabutan consent).
- **`GET /api/events/citizen`** (Server-Sent Events)
  - Mengirim event `emergency_alert` secara instan saat gunung kawasan perangkat naik ke Level IV atau saat Admin memulai/menghentikan Drill pada gunung tersebut. Heartbeat setiap 25 detik.

### 5.2 Endpoint Sisi Operator (`/api/operator/*` — Wajib Sesi Login Operator)
- **`GET /api/operator/radar/overview`**
  - Mengembalikan ringkasan seluruh gunung yang memiliki warga terdaftar (`total_devices_24h`), daftar gunung berstatus kritis (`status_level >= 3`, VEN 24 jam, atau `active_drill != null`), dan total alert aktif untuk banner atas Dashboard.
- **`GET /api/operator/radar/:volcanoCode`**
  - Validasi `volcanoCode` (`^[A-Z0-9]{2,6}$`).
  - Mengembalikan metadata resmi gunung, zona ekstraksi rekomendasi (`zones`, `primary_radius_km`), info `active_drill`, dan:
    - **Bila `privacy_locked == true` (Level I/II tanpa VEN 24 jam & tanpa Drill):** `pins: []`, `summary: { total_devices_24h, vulnerable_count_24h }`.
    - **Bila `privacy_locked == false`:** `pins: [{ public_tag, vulnerability, lat, lng, accuracy_m, distance_km, sector_name, inside_primary_zone, in_sector_warning, krb_level, landslide_class, freshness, location_age_sec, emergency: { reported_status, mobility_state, displacement_m, effective_bucket, reported_at } }]` beserta `stats` agregat per bucket & kerentanan.
  - Selalu menyertakan blok `sources` (atribusi MAGMA, `updated_at`, disclaimer).
- **`POST /api/operator/drills`** (Khusus `role = 'admin'`)
  - Body: `{ volcano_code, duration_minutes: 5 | 10 | 15, mode?: "real" | "simulated", simulated_count?: 4..30, broadcast_all?: boolean }`
  - Mendukung 3 mode peserta latihan di modal operator: **Perangkat Sekitar** (`mode: "real"`, radius `≤ 40 km`), **Simulasi Acak** (`mode: "simulated"`, menebar titik warga virtual `SIM-01..SIM-16` di daratan/lereng gunung dengan jangkar daratan pulau untuk gunung pesisir), dan **Semua Perangkat** (`broadcast_all: true`, menyiarkan SSE + Web Push ke seluruh perangkat nyata terdaftar tanpa batas jarak untuk keperluan demo/penjurian).
  - Menutup drill aktif sebelumnya di gunung yang sama (bila ada), membuat baris `evacuation_drills`, mencatat ke `audit_log`, menyiarkan SSE `emergency_alert` (`is_drill: true`), serta mengirim Web Push berlabel `[SIMULASI LATIHAN]`.
- **`POST /api/operator/drills/:id/stop`** (Khusus `role = 'admin'`)
  - Mengisi `stopped_at = now`, membersihkan seluruh perangkat simulasi `SIM-*` pada gunung terkait, mencatat `audit_log`, dan menyiarkan SSE `emergency_cleared` ke warga & operator (yang sekaligus menutup pita kuning, layar alarm, serta notifikasi darurat aktif di perangkat warga).
- **`GET /api/events/operator`** (Server-Sent Events)
  - Menyiarkan `pin_updated`, `drill_changed`, dan `volcano_level_changed` secara *real-time* ke peta Radar Evakuasi tanpa membebani API MAGMA sedikit pun.

---

## 6. Perilaku PWA di Sisi Klien (Sirene, Wake Lock, & Pengiriman Lokasi)

1. **Sirene Web Audio (`startEmergencySiren`):**
   - Menggunakan dua gelombang `OscillatorNode` bergaya *Cell Broadcast / Emergency Alert* (`square 853 Hz` + `triangle 960 Hz` berdenyut ritmis `"tot-tot-tot"` 3x `280 ms` dengan jeda `680 ms` dan `GainNode` terukur) yang otomatis diaktifkan saat `W-03` tampil setelah interaksi halaman, ketukan notifikasi, atau pesan `VULKAS_PUSH_RECEIVED` dari Service Worker.
   - Jika browser menahan *autoplay* audio karena tab belum pernah disentuh, tampilkan tombol mencolok di tengah atas `W-03` dan jalankan `navigator.vibrate([500, 200, 500, 200, 1000])` jika didukung.
   - Berhenti seketika saat warga menekan salah satu dari 3 tombol kondisi atau tombol *Bisukan Suara*.
2. **Screen Wake Lock:**
   - Memanggil `navigator.wakeLock?.request('screen')` selama `W-03` terbuka agar layar ponsel tidak mati di tengah situasi darurat, lalu melepaskannya setelah warga selesai memilih kondisi.
3. **Interval Lokasi Adaptif:**
   - **Kondisi Normal (Level I–III tanpa alarm aktif):** kirim lokasi saat aplikasi dibuka/terlihat, saat berpindah `≥ 200 m` (minimal jeda 30 detik), atau *heartbeat* setiap `5 menit` selama aplikasi terlihat.
   - **Kondisi Darurat Aktif (Level IV / Drill aktif):** gunakan `watchPosition` dan kirim lokasi setiap berpindah `≥ 50 m` (minimal jeda 15 detik) atau *heartbeat* setiap `45 detik` selama aplikasi terlihat. Jika warga berusia sinyal `> 15 menit` pada status `need_help` kembali membuka aplikasi, munculkan kartu konfirmasi `W-04`.

---

## 7. Kriteria Penerimaan (Tes)

- **AC-RADAR-01 (Kunci Privasi Level I–II):** `GET /api/operator/radar/BRO` (saat Bromo Level II, tanpa VEN 24 jam, tanpa Drill) mengembalikan `privacy_locked: true` dan `pins: []` meskipun ada 10 perangkat warga di kawasan Bromo.
- **AC-RADAR-02 (Pembukaan Titik Darurat):** Begitu Admin memulai Drill pada `SMR` (atau gunung berstatus Level III/IV), `GET /api/operator/radar/SMR` mengembalikan `privacy_locked: false` beserta daftar `pins` lengkap dengan `vulnerability` dan `effective_bucket`.
- **AC-RADAR-03 (Isolasi Data Resmi dari Drill):** Selama Drill berjalan di `SMR`, nilai `official_status` gunung di seluruh respons API warga maupun operator **tetap** Level resmi MAGMA (tidak berubah menjadi Level IV palsu), dan `active_drill.is_drill` bernilai `true`.
- **AC-RADAR-04 (Deteksi Bergerak Menjauh):** Warga yang melapor `need_help` pada jarak `3,5 km` lalu mengirim GPS baru sejauh `450 m` ke arah menjauhi kawah (`3,95 km`, masih di dalam radius `5 km`) otomatis memiliki `mobility_state = 'moving_away'` dan masuk bucket `moving_or_evacuating`.
- **AC-RADAR-05 (Deteksi Otomatis Keluar Radius):** Warga `need_help` yang mengirim GPS baru pada jarak `5,4 km` (di luar radius `5 km` dan di luar sektor bahaya) otomatis memiliki `mobility_state = 'auto_exited_zone'` dan menerima `prompt_reconfirm: 'exited_zone'`.
- **AC-RADAR-06 (Staleness Decay 15 Menit):** Titik `need_help` yang `location_updated_at`-nya berusia `16 menit` diklasifikasikan sebagai `freshness: 'stale'` dan `effective_bucket: 'need_help_stale'`.
- **AC-RADAR-07 (Otorisasi Ketat):** Warga anonim atau pengunjung publik yang memanggil `/api/operator/radar/*` menerima `401`. Operator non-admin yang memanggil `POST /api/operator/drills` menerima `403`.
- **AC-RADAR-08 (Zero Direct MAGMA Call):** Seluruh endpoint `/api/citizen/*` dan `/api/operator/radar/*` (kecuali pengisian pertama cache `my-location` via proxy server) membaca 100% dari database/cache lokal tanpa memanggil `/api/v2/**` MAGMA.
