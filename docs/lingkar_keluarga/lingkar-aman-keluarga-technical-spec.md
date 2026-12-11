# Spesifikasi Teknis — Fitur Lingkar Aman Keluarga

**Aplikasi:** **VULKAS** (Web + PWA Terpadu) · **Kompetisi:** MAGMA API Hackathon 2026
**Versi dokumen:** 1.1 (Sinkron Ekosistem, 11 Des 2026) · **Pembaca:** coding agent dan tim pengembang

> **Catatan Sinkronisasi Ekosistem (`brief_ekosistem_aplikasi.md`):**
> - Modul ini adalah salah satu dari 4 pilar fitur inti **VULKAS** dan tampil sebagai tab **Lingkar Keluarga** di Portal Warga (`/`).
> - **Shared MAGMA Service:** Autentikasi token MAGMA (`magma_auth`), tabel `volcanoes`, `volcano_recommendations`, dan `geohazard_cache` dibagi bersama (*shared*) dengan modul **Radar Evakuasi**, **Disposisi Rekomendasi & PIC**, dan **Simulasi 3D** agar aplikasi hanya pernah login ke MAGMA maksimal 1x/jam di satu titik terpusat.
> - **Pemisahan Privasi Keluarga vs Radar Evakuasi:** Kategori kerentanan pribadi & pemetaan titik warga di Dashboard Pusdalops dikelola lewat sesi perangkat anonim (`citizen_devices` pada [radar-evakuasi-technical-spec.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/radar-evakuasi-technical-spec.md)). Nama lingkar, relasi anggota keluarga, dan titik tetap keluarga **tidak pernah** diekspos ke Dashboard Operator pada fitur inti (perluasan perwakilan anggota keluarga tanpa HP dicatat terpisah di [fitur_tambahan.md](file:///home/dns/Projects/magma/docs/fitur_tambahan.md)).
> - **Tech Stack Terkunci:** Stack default prototipe di bawah telah disatukan ke stack monorepo **[tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md)** (**Astro 5 Static + React/shadcn + MapLibre GL + Bun/Hono + Prisma + Neon PostgreSQL + Container Podman/Docker**). Gunakan dokumen tersebut sebagai acuan teknologi & infrastruktur, sementara skema logis, aturan validasi, dan kontrak fitur di dokumen ini tetap berlaku penuh.

---

## 0. Aturan untuk Agent

1. Dokumen ini adalah sumber kebenaran untuk fitur Lingkar Aman Keluarga. Kalau ada yang ambigu atau bertentangan, **tanyakan dulu** dan jangan menebak.
2. Bagian **C-xx (Batasan Wajib)** tidak boleh dilanggar dengan alasan apa pun. Pelanggarannya bisa membuat tim didiskualifikasi.
3. **Jangan mengarang endpoint MAGMA.** Gunakan hanya endpoint di Bagian 9. Bentuk respons ada di Postman collection `MAGMA - OPEN API v2 (Public)`. Gunakan contoh respons di collection itu sebagai fixture tes.
4. Identifier kode (tabel, kolom, enum, endpoint) memakai bahasa Inggris. Semua teks yang tampil ke pengguna memakai **bahasa Indonesia yang sederhana**.
5. Stack di bawah adalah **default**. Kalau tim memakai stack lain, prinsip, alur, dan batasannya tetap berlaku.
6. Setiap selesai satu bagian, jalankan tes terkait (Bagian 16). Jangan menandai selesai kalau tes gagal.

### Stack default

| Lapisan | Pilihan |
|---|---|
| Frontend | PWA (Service Worker, IndexedDB), peta Leaflet + ubin OpenStreetMap |
| Backend | Node.js LTS + Express |
| Database | PostgreSQL |
| Penjadwal | `node-cron` di proses backend |
| Deploy | Frontend dan API dalam **satu origin** (`https://app.domain.id` + `/api/*` lewat reverse proxy). Wajib, karena cookie sesi bersifat first-party. |

Semua komponen runtime wajib open source (C-12). Daftar lisensi dibuat otomatis dengan `npx license-checker --summary`, lalu diverifikasi manual.

---

## 1. Ringkasan Fitur

Anggota keluarga membuat atau bergabung ke **lingkar** privat memakai **kode 6 karakter** dan **nama panggilan**, tanpa registrasi akun. Setiap anggota membagikan lokasi saat aplikasi terbuka atau melakukan check-in manual. Backend menghitung **profil risiko** titik tersebut dari data resmi MAGMA: jarak ke puncak gunung, radius larangan dari teks rekomendasi, level KRB, kerentanan gerakan tanah, dan kelas rawan gempa. Hasilnya ditampilkan sebagai **status baku** (tanpa teks bebas) di peta bersama.

Prinsip utama:
- **Tanpa akun.** Identitas berupa token sesi per perangkat (cookie HttpOnly). Akses dijaga oleh **Pengelola Lingkar** (admin), yaitu anggota keluarga sendiri.
- **Privasi.** Jejak pergerakan dihapus setelah 24 jam. Lokasi terakhir disimpan selama orangnya masih menjadi anggota. Saat gunung meningkat aktivitasnya, penghapusan dibekukan (Mode Darurat).
- **Akurat dan jujur.** Data hanya diekstrak dari sumber resmi, tidak diprakirakan, dan selalu disertai waktu data serta atribusi.

---

## 2. Batasan Wajib (Aturan Lomba)

| ID | Batasan | Implikasi implementasi |
|---|---|---|
| C-01 | Secret Key dan token MAGMA dilarang ada di kode sumber, repo, atau kode klien | Simpan di env var dan tabel server. Sediakan `.env.example` tanpa nilai rahasia. Periksa riwayat git. |
| C-02 | Semua request ke MAGMA wajib dari backend | Frontend **tidak pernah** memanggil domain MAGMA, termasuk endpoint publik. Semua lewat `/api/*`. |
| C-03 | Login MAGMA maksimal **1 kali per jam** per kredensial | Token disimpan di DB dan dipakai ulang (Bagian 9.1). Jangan login per request. |
| C-04 | Wajib ada cache. Polling ke MAGMA tidak boleh berinterval < 3 detik | Semua data MAGMA melalui tabel cache dan cron (Bagian 10). Jalur baca (`GET /api/circle/state`) tidak boleh memanggil MAGMA. |
| C-05 | Kuota v2: 60 request/menit dan 5.000/hari per App ID | Anggaran panggilan di Bagian 10.2. Tangani `429` dengan menghormati header `Retry-After`. Jangan retry dalam loop. |
| C-06 | HTTPS untuk demo daring | Geolocation API juga hanya berjalan di secure context. |
| C-07 | Validasi seluruh masukan pengguna | Lihat Bagian 12. |
| C-08 | Tidak boleh ada fungsi administrasi tanpa autentikasi | Endpoint pengelola wajib memeriksa sesi dan `role = 'admin'` di lingkar yang sama. |
| C-09 | Setiap tampilan info bencana wajib mencantumkan: sumber "MAGMA Indonesia, PVMBG", waktu terbit atau pembaruan, dan keterangan bahwa aplikasi bukan kanal peringatan resmi PVMBG | Respons API membawa blok `sources`. UI menampilkan footer atribusi di setiap layar yang memuat status atau risiko. |
| C-10 | Status atau level gunung wajib sesuai sumber resmi. Dilarang mengubah, menafsirkan ulang, atau memprakirakan | Level hanya dari `ga_status` (`/api/v2/volcano/list`). Sistem **tidak boleh** memberi vonis "aman" atau "bahaya" hasil hitungan (lihat R-STATUS). |
| C-11 | Data cache wajib disertai waktu pembaruan dan tidak boleh tampil sebagai data terkini bila kedaluwarsa | Setiap objek data membawa `fetched_at` atau `published_at`. UI memberi label data lama (Bagian 11.5). |
| C-12 | Komponen runtime wajib open source. Layanan proprietary (peta, notifikasi, LLM) perlu alternatif open source yang bisa diintegrasikan atau persetujuan tertulis panitia | Peta: Leaflet + OSM. LLM opsional lewat adapter dengan opsi open source (Bagian 8.4). Web Push opsional. |
| C-13 | Lampirkan hasil `npm audit` dan daftar komponen (nama, versi, sumber, lisensi). Cantumkan asisten AI yang dipakai | Lihat checklist Bagian 17. |
| C-14 | Dilarang mengakses endpoint MAGMA di luar dokumentasi atau melakukan scanning, fuzzing, maupun brute force | Hanya endpoint di Bagian 9. |

---

## 3. Arsitektur

```
┌──────────── PWA (browser) ─────────────┐        ┌──────────── Backend (Express) ────────────┐
│ UI peta Leaflet + OSM                  │  HTTPS │ /api/*  (cookie __Host-session)            │
│ Geolocation (hanya saat app terbuka)   │ ─────► │ Auth & sesi · Lingkar · Lokasi · Pengelola │
│ IndexedDB: snapshot, outbox offline    │ ◄───── │ Risk Engine (baca cache saja)              │
│ Service Worker: cache aset, sync       │  same  │ Cron: refresh MAGMA, deteksi darurat,      │
└────────────────────────────────────────┘ origin │       retensi data                         │
                                                  └───────┬───────────────────────┬────────────┘
                                                          │                       │ (server-side only)
                                                     PostgreSQL            API MAGMA (PVMBG)
```

- **Jalur tulis** (kirim lokasi): validasi, simpan, lalu pastikan cache geohazard untuk kotak grid titik itu tersedia (ambil dari MAGMA kalau belum ada).
- **Jalur baca** (state lingkar): hanya membaca DB dan cache. **Tidak ada panggilan MAGMA.**
- **Cron:** satu-satunya komponen yang memperbarui data gunung, VAR, VEN, dan VONA.

---

## 4. Istilah

| Istilah | Arti |
|---|---|
| Lingkar (`circle`) | Grup privat satu keluarga, maksimal 10 anggota |
| Anggota (`member`) | Identitas tetap di lingkar (nama panggilan unik per lingkar) |
| Pengelola (`role = 'admin'`) | Anggota dengan wewenang menyetujui, mengeluarkan, mengganti kode, menambah pengelola, dan membubarkan. Di UI disebut **"Pengelola Lingkar"** dengan lencana ★ |
| Sesi (`session`) | Token per perangkat. Satu anggota bisa punya beberapa sesi |
| Permintaan (`join_request`) | Pengajuan anggota baru (`new`) atau pindah HP (`device_change`) |
| Lokasi terakhir | Satu baris per anggota, ditimpa setiap ada kiriman baru |
| Riwayat lokasi | Baris per kiriman, dihapus setelah 24 jam (kecuali Mode Darurat) |
| Titik tetap (`fixed_pin`) | Lokasi permanen milik lingkar: Rumah, Ladang, Sekolah |
| Mode Darurat | Status lingkar saat gunung di dekatnya meningkat aktivitasnya. Penghapusan riwayat dibekukan dan ada ajakan check-in |
| Status keselamatan | Laporan diri atau anggota lain: `safe` (Aman), `evacuating` (Sedang Mengungsi), `need_help` (Butuh Bantuan) |
| Profil risiko | Hasil Risk Engine untuk satu titik (Bagian 8) |

---

## 5. Model Data (PostgreSQL)

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ===== Lingkar & anggota =====
CREATE TABLE circles (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                   char(6) NOT NULL UNIQUE,          -- alfabet: A-Z tanpa I,O + 2-9
  name                   text NOT NULL,
  emergency_until        timestamptz,                      -- NULL / lewat = tidak darurat
  emergency_volcano_code text,
  emergency_reason       text,                             -- mis. 'VEN Semeru 05 Des 2026 12:39 WIB'
  created_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE members (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  circle_id     uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  nickname      text NOT NULL,
  nickname_norm text NOT NULL,                             -- lihat R-NAME
  role          text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (circle_id, nickname_norm)
);

CREATE TABLE join_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  circle_id         uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  nickname          text NOT NULL,
  nickname_norm     text NOT NULL,
  type              text NOT NULL CHECK (type IN ('new','device_change')),
  target_member_id  uuid REFERENCES members(id) ON DELETE CASCADE,
  verification_code char(2) NOT NULL,                      -- '10'..'99'
  device_label      text,                                  -- mis. 'Android · Chrome'
  status            text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','approved','rejected','expired')),
  decided_by        uuid REFERENCES members(id) ON DELETE SET NULL,
  decided_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  CHECK ((type = 'device_change') = (target_member_id IS NOT NULL))
);
CREATE UNIQUE INDEX uq_pending_device_change ON join_requests (target_member_id)
  WHERE status = 'pending' AND type = 'device_change';
CREATE UNIQUE INDEX uq_pending_new_name ON join_requests (circle_id, nickname_norm)
  WHERE status = 'pending' AND type = 'new';

CREATE TABLE sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash      bytea NOT NULL UNIQUE,                   -- sha256(token), token asli tidak disimpan
  member_id       uuid REFERENCES members(id) ON DELETE CASCADE,
  join_request_id uuid REFERENCES join_requests(id) ON DELETE CASCADE,
  device_label    text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  revoked_at      timestamptz,
  CHECK (member_id IS NOT NULL OR join_request_id IS NOT NULL)
);
CREATE INDEX ix_sessions_member ON sessions (member_id) WHERE revoked_at IS NULL;

-- ===== Lokasi =====
CREATE TABLE fixed_pins (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  circle_id  uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  label      text NOT NULL,
  lat        double precision NOT NULL,
  lng        double precision NOT NULL,
  created_by uuid REFERENCES members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE last_locations (                              -- 1 baris per anggota, UPSERT
  member_id      uuid PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  source         text NOT NULL CHECK (source IN ('gps','pin','with_member')),
  lat            double precision,                         -- NULL bila source = 'with_member'
  lng            double precision,
  accuracy_m     real,
  pin_id         uuid REFERENCES fixed_pins(id) ON DELETE SET NULL,
  with_member_id uuid REFERENCES members(id) ON DELETE SET NULL,
  reported_by    uuid REFERENCES members(id) ON DELETE SET NULL,
  recorded_at    timestamptz NOT NULL                      -- waktu posisi diambil (bisa dari outbox offline)
);

CREATE TABLE location_history (
  id          bigserial PRIMARY KEY,
  circle_id   uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  member_id   uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  source      text NOT NULL,
  lat         double precision,
  lng         double precision,
  accuracy_m  real,
  recorded_at timestamptz NOT NULL
);
CREATE INDEX ix_history_recorded ON location_history (recorded_at);

CREATE TABLE safety_statuses (                             -- 1 baris per anggota, UPSERT
  member_id   uuid PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  status      text NOT NULL CHECK (status IN ('safe','evacuating','need_help')),
  reported_by uuid REFERENCES members(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ===== Cache MAGMA (diisi backend/cron saja) =====
CREATE TABLE magma_auth (
  id            smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  token         text,                                      -- jangan pernah di-log
  expired_at    timestamptz,
  last_login_at timestamptz
);

CREATE TABLE volcanoes (
  code           text PRIMARY KEY,                         -- ga_code
  name           text NOT NULL,                            -- ga_nama_gapi
  name_norm      text NOT NULL,                            -- untuk mencocokkan namobj geohazard
  lat            double precision NOT NULL,                -- ga_lat_gapi
  lng            double precision NOT NULL,                -- ga_lon_gapi
  elevation_m    real,
  status_level   smallint NOT NULL,                        -- ga_status 1..4
  status_since   date,                                     -- since.date
  status_tz      text,                                     -- since.timezone
  smithsonian_id integer,
  fetched_at     timestamptz NOT NULL
);

CREATE TABLE volcano_recommendations (
  volcano_code      text NOT NULL REFERENCES volcanoes(code),
  source            text NOT NULL CHECK (source IN ('VAR','VEN')),
  source_ref        text NOT NULL,                         -- VAR: noticenumber · VEN: id
  published_at      timestamptz NOT NULL,
  recommendation    text NOT NULL,                         -- teks asli, apa adanya
  extracted         jsonb,                                 -- skema Bagian 8.4
  extraction_status text NOT NULL DEFAULT 'pending'
                    CHECK (extraction_status IN ('pending','ok','regex_only','failed')),
  fetched_at        timestamptz NOT NULL,
  PRIMARY KEY (volcano_code, source)
);

CREATE TABLE geohazard_cache (
  grid_key   text PRIMARY KEY,                             -- lihat R-GRID
  payload    jsonb NOT NULL,                               -- field data dari my-location
  fetched_at timestamptz NOT NULL
);

CREATE TABLE magma_events_seen (                           -- dedupe VEN/VONA untuk Mode Darurat
  source  text NOT NULL CHECK (source IN ('VEN','VONA')),
  ref     text NOT NULL,                                   -- VEN id / VONA uuid
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, ref)
);
```

---

## 6. Autentikasi & Sesi

### 6.1 Token & cookie
- Token: 32 byte acak (`crypto.randomBytes(32)`), di-encode base64url. Yang disimpan di DB hanya `sha256(token)`.
- Cookie: `__Host-session=<token>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=15552000` (180 hari).
- **Sliding:** kalau `last_seen_at` sesi lebih dari 1 hari, set ulang cookie dengan Max-Age penuh.
- Token **tidak pernah** dikirim di body respons, tidak disimpan di localStorage atau IndexedDB, dan tidak di-log.

### 6.2 Middleware `resolveSession`
1. Baca cookie, hitung sha256, lalu cari `sessions` dengan `revoked_at IS NULL`.
2. Kalau `member_id` terisi, sesi berstatus **aktif**: muat member dan circle, lalu perbarui `sessions.last_seen_at` dan `members.last_seen_at` (throttle maksimal 1 kali per menit).
3. Kalau hanya `join_request_id` yang terisi, sesi berstatus **menunggu**: hanya boleh mengakses `GET /api/me` dan `POST /api/me/clear`.
4. Kalau tidak ditemukan, perlakukan sebagai anonim.

### 6.3 CSRF
Semua request non-GET wajib membawa header `Origin` yang sama persis dengan `APP_ORIGIN`. Kalau tidak, kembalikan `403`.

### 6.4 Matriks otorisasi

| Endpoint | Anonim | Menunggu | Anggota | Pengelola |
|---|---|---|---|---|
| `POST /api/circles`, `POST /api/circles/join` | ✔ | ✔ (sesi lama dicabut) | ✔ (lihat 7.2) | ✔ |
| `GET /api/me`, `POST /api/me/clear` | ✔ | ✔ | ✔ | ✔ |
| `GET /api/risk` (mode simulasi) | ✔ | ✔ | ✔ | ✔ |
| `GET /api/circle/state`, lokasi, check-in, status, titik tetap, share, keluar | ✘ | ✘ | ✔ | ✔ |
| `join-requests/*`, `members/:id/remove`, `members/:id/promote`, `rotate-code`, `invite`, `DELETE /api/circle` | ✘ | ✘ | ✘ | ✔ |

Setiap endpoint anggota dan pengelola memastikan objek yang disentuh (member, pin, request) berada di **circle milik sesi**. Kalau tidak, kembalikan `404` (bukan `403`, supaya keberadaan objek tidak bocor).

---

## 7. Alur Fitur

### 7.1 Buat lingkar (UC-01)
`POST /api/circles` dengan body `{ circle_name, nickname, consent: true }`
1. Validasi (Bagian 12). `consent` wajib `true`.
2. Buat kode unik (R-CODE). Kalau terjadi tabrakan, ulangi maksimal 5 kali.
3. Dalam satu transaksi: buat `circles`, `members (role='admin')`, dan `sessions`.
4. Set cookie. Kembalikan `{ circle: {id, name, code}, member: {id, nickname, role} }`.

### 7.2 Ajukan bergabung, anggota baru (UC-02)
`POST /api/circles/join` dengan body `{ code, nickname, type: 'new', consent: true }`
1. Normalisasi kode (huruf besar, buang `-` dan spasi). Validasi format. Terapkan rate limit (Bagian 13).
2. Kode tidak ditemukan: `404 { error: 'CODE_NOT_FOUND', message: 'Kode keluarga tidak ditemukan.' }`.
3. `nickname_norm` sudah dipakai anggota: `409 NAME_TAKEN` dengan pesan *"Nama 'Ayah' sudah ada di lingkar ini. Kalau Anda ganti HP, pilih 'Saya sudah pernah bergabung'."*
4. Lingkar sudah 10 anggota: `409 CIRCLE_FULL`. Sudah ada 5 permintaan menunggu: `429 TOO_MANY_PENDING`.
5. Buat `join_requests` (`expires_at = now() + 24 jam`, kode verifikasi acak `10..99`, `device_label` dari User-Agent sesuai R-DEVICE).
6. Kalau perangkat masih punya sesi lain, cabut dulu. Buat sesi baru dengan `join_request_id`, lalu set cookie.
7. Kembalikan `{ state: 'pending', request: { type, nickname, verification_code, circle_name, expires_at } }`.

### 7.3 Ajukan pindah HP (UC-18)
Sama dengan 7.2, tetapi `type: 'device_change'`:
- Cari member dengan `(circle_id, nickname_norm)`. Kalau tidak ada: `404 NAME_NOT_FOUND` dengan pesan *"Nama 'Bapak' tidak ada di lingkar ini. Coba nama lain, atau gabung sebagai anggota baru."*
- Isi `target_member_id`. Kalau sudah ada permintaan pindah yang menunggu untuk member itu: `409 REQUEST_ALREADY_PENDING` dengan pesan *"Permintaan untuk Ayah sudah dikirim, tunggu persetujuan pengelola."*
- Calon **tidak pernah** menerima daftar nama anggota.

### 7.4 Layar menunggu
- Frontend memanggil `GET /api/me` setiap 10 detik selama layar terlihat.
- Tampilkan kode verifikasi besar: *"Sebutkan angka **47** ke pengelola lingkar."*
- Tombol **"Kabari pengelola lewat WhatsApp"** membuka `https://wa.me/?text=<urlencoded>` dengan teks:
  *"Saya sudah minta bergabung di Lingkar Aman, kode saya 47. Tolong disetujui."*
- Status `rejected` atau `expired`: tampilkan pesan, lalu `POST /api/me/clear` menghapus sesi dan cookie.

### 7.5 Persetujuan pengelola (UC-11)
Data permintaan ikut di `GET /api/circle/state` dalam `pending_requests` (hanya untuk pengelola):
```json
{ "id": "…", "type": "device_change", "nickname": "Ayah", "verification_code": "47",
  "device_label": "Android · Chrome", "created_at": "…",
  "old_device_active_recently": true, "old_device_last_seen_at": "2026-12-11T09:50:00+07:00" }
```
`old_device_active_recently = true` kalau ada sesi aktif milik target dengan `last_seen_at` kurang dari 1 jam lalu.

**Teks kartu di UI:**
- `new`: *"Mbak Rina ingin bergabung · Kode di HP-nya: 47"* dengan tombol **[Tolak] [Setujui]**
- `device_change`: *"Ayah minta pindah ke HP baru · Kode di HP-nya: 47 · HP lama Ayah akan dikeluarkan."* dengan tombol **[Tolak] [Setujui]**
- Kalau `old_device_active_recently`: tambahkan *"⚠ HP lama Ayah masih aktif 5 menit lalu."*

`POST /api/join-requests/:id/approve` dijalankan dalam satu transaksi:
```
SELECT … FROM join_requests WHERE id=$1 AND circle_id=$adminCircle
  AND status='pending' AND expires_at > now() FOR UPDATE;      -- tidak ada → 404
IF type='device_change' AND target_member_id = $adminMemberId → 409 CANNOT_APPROVE_SELF
IF type='new':
   cek jumlah anggota < 10 dan nickname_norm belum dipakai   -- gagal → 409
   INSERT members (role='member') → new_id
   UPDATE sessions SET member_id=new_id, join_request_id=NULL WHERE join_request_id=$1
IF type='device_change':
   UPDATE sessions SET revoked_at=now() WHERE member_id=target AND revoked_at IS NULL
   UPDATE sessions SET member_id=target, join_request_id=NULL WHERE join_request_id=$1
UPDATE join_requests SET status='approved', decided_by=$admin, decided_at=now()
COMMIT
```
`POST /api/join-requests/:id/reject` mengubah status menjadi `rejected` dan mengisi `decided_by` serta `decided_at`.

### 7.6 Undang keluarga (UC-19)
`GET /api/circle/invite` (pengelola) mengembalikan `{ url: "<APP_ORIGIN>/j/K7Q2XM", code_display: "K7Q-2XM", wa_url }`.
Rute frontend `/j/:code` membuka form bergabung dengan kode terisi otomatis. Kode lingkar hanya terlihat oleh pengelola.

### 7.7 Kirim lokasi (UC-03)
`POST /api/location` dengan body `{ lat, lng, accuracy_m, recorded_at }`
1. Validasi. `recorded_at` harus ≤ now + 2 menit (toleransi jam HP) dan ≥ now − 24 jam.
2. **UPSERT** `last_locations` hanya kalau `recorded_at` lebih baru dari nilai tersimpan (kiriman outbox lama tidak boleh menimpa yang baru). Isi `source='gps'`, kosongkan `pin_id` dan `with_member_id`, isi `reported_by` dengan diri sendiri.
3. Masukkan ke `location_history` **hanya kalau** berpindah ≥ 50 m dari baris riwayat terakhir anggota itu, atau sudah ≥ 5 menit sejak baris terakhir.
4. Pastikan cache geohazard untuk grid titik ini tersedia (Bagian 8.2). Kalau belum ada, ambil secara sinkron dengan timeout 5 detik. Kalau gagal, tetap simpan lokasi, dan risk engine menampilkan *"data bahaya belum tersedia"*.
5. Kembalikan `204`.

### 7.8 Check-in manual (UC-04) & "Bersama Saya" (UC-06)
`POST /api/checkin` dengan body:
- `{ type: 'gps', lat, lng, accuracy_m, recorded_at }`: sama dengan 7.7.
- `{ type: 'pin', pin_id }`: `source='pin'`, lat dan lng disalin dari pin. Dipakai juga saat izin GPS ditolak (*"Saya di Ladang"*).
- `{ type: 'with_member', member_id, with_member_id }`: anggota pelapor menandai anggota lain (`member_id`) sedang bersamanya. Nilai `with_member_id` harus sama dengan pelapor. Simpan ke `last_locations` milik `member_id` dengan `source='with_member'`, lat dan lng `NULL`, `reported_by = pelapor`. Saat dibaca, posisinya mengikuti lokasi terakhir pelapor. Kiriman GPS dari anggota itu sendiri yang lebih baru selalu menimpanya.

### 7.9 Status keselamatan (UC-05)
`POST /api/safety-status` dengan body `{ member_id, status }`. `member_id` boleh diri sendiri atau anggota lain di lingkar yang sama. UPSERT `safety_statuses` dengan `reported_by` diisi pelapor. Label UI: **Aman · Sedang Mengungsi · Butuh Bantuan**. Selalu tampilkan pelapor dan waktunya: *"Aman — dilaporkan Ibu, 10.40"*.

### 7.10 Titik tetap (UC-08)
`GET/POST /api/pins`, `PATCH/DELETE /api/pins/:id`. Semua anggota boleh mengelola. Label 1–30 karakter, maksimal 10 pin per lingkar. Pastikan cache geohazard tersedia saat pin dibuat atau dipindah.

### 7.11 Pengelolaan lingkar
- `POST /api/members/:id/promote` (UC-20): set `role='admin'`.
- `POST /api/members/:id/remove` (UC-12): hapus member. Cascade menghapus sesi, lokasi, riwayat, dan status.
- `DELETE /api/me/membership` (UC-10): keluar dari lingkar.
- **R-LAST-ADMIN:** pengelola terakhir tidak boleh keluar atau dikeluarkan selama masih ada anggota lain (`409 LAST_ADMIN`, *"Tunjuk pengelola lain dulu."*). Kalau ia anggota terakhir, keluar sama dengan membubarkan lingkar.
- `POST /api/circle/rotate-code` (UC-13): buat kode baru. Permintaan yang masih menunggu tetap berlaku.
- `DELETE /api/circle` (UC-14): hapus circle (cascade).
- UI menampilkan ajakan *"Tambahkan satu pengelola lagi agar lingkar tetap bisa dikelola jika HP Anda hilang."* selama lingkar baru punya 1 pengelola dan ≥ 2 anggota.

### 7.12 Bagikan ringkasan ke WhatsApp (UC-09)
`GET /api/circle/share-text` mengembalikan teks terstruktur **tanpa koordinat mentah**:
```
Lingkar Aman — Keluarga Suryo (per 11 Des 2026, 10.55 WIB)
• Ayah — 6,8 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB II • Kerentanan Longsor: Rendah (lokasi 5 menit lalu)
• Ibu — Aman (dilaporkan 10.40)
Sumber: MAGMA Indonesia, PVMBG — G. Semeru Level III (Siaga) sejak 15 Jul 2026; rekomendasi VAR 4 Des 2026.
Aplikasi ini bukan kanal peringatan resmi PVMBG.
```

---

## 8. Risk Engine

Fungsi murni `buildRiskProfile(lat, lng, caches) → RiskProfile` yang hanya membaca cache. Dipakai bersama oleh lingkar keluarga, titik tetap, dan mode simulasi (`GET /api/risk`).

### 8.1 Langkah
1. **Geohazard:** ambil `geohazard_cache[gridKey(lat,lng)]`. Kalau tidak ada di jalur baca, tandai `hazard_unavailable`.
2. **Gunung terkait:**
   - Kalau `payload.volcano` tidak null, cocokkan `normalize(payload.volcano.namobj)` dengan `volcanoes.name_norm` (`match = 'krb'`).
   - Kalau tidak cocok atau null, pilih gunung dengan jarak Haversine terkecil dari `volcanoes` (`match = 'nearest'`).
3. **Jarak & arah:** Haversine (R = 6371,0088 km) dari puncak (`volcanoes.lat/lng`) ke titik, dan bearing dari puncak ke titik, dipetakan ke 8 sektor (R-SECTOR).
4. **Rekomendasi aktif:** dari `volcano_recommendations` gunung itu, ambil baris dengan `published_at` terbaru (VAR atau VEN).
5. **Evaluasi zona** dari `extracted.zones` (Bagian 8.4):
   - **Zona radius utama:** zona dengan `reference` ∈ {`puncak`, `kawah`, `pusat_erupsi`}, `sectors = null`, dan `along = null`. Kalau lebih dari satu, ambil radius terbesar sebagai `primary_radius_km`. `inside_primary = distance_km <= primary_radius_km`.
   - **Zona sektor:** zona dengan `sectors` terisi, dengan atau tanpa `along`. Hasilkan `sector_warning` **hanya** kalau `distance_km <= radius_km` dan sektor titik ada di `sectors`. Kalimatnya: *"Berada di arah tenggara ≤ 13 km dari puncak — periksa rekomendasi resmi (Besuk Kobokan)."* Jangan pernah menyatakan "di dalam zona".
   - Zona dengan `reference = 'lainnya'` (misalnya "pulau baru") ditandai `not_mappable`. Tampilkan sebagai teks rekomendasi resmi saja.
   - Kalau `extraction_status = 'failed'` atau tidak ada zona utama, set `exclusion.unreadable = true` dan tampilkan *"Radius larangan: lihat rekomendasi resmi"* beserta tombol **Lihat Laporan Asli**.
6. **Level gunung:** `volcanoes.status_level`, dipetakan ke label resmi: `1 → "Level I (Normal)"`, `2 → "Level II (Waspada)"`, `3 → "Level III (Siaga)"`, `4 → "Level IV (Awas)"`. Sertakan `status_since`.
7. **Bahaya lain** dari payload geohazard:
   - `volcano.indga` menjadi KRB level 1–3.
   - `ground_movement.unsur` menjadi kerentanan longsor.
   - `earthquake.kelas`.
   - `tsunami`.
   - `volcano_advisory`: tampilkan `remark` apa adanya, termasuk disclaimernya. **Jangan pernah** disajikan sebagai level KRB.

### 8.2 Aturan

- **R-GRID:** `gridKey = round(lat/0.002)*0.002 + ',' + round(lng/0.002)*0.002`, dengan 3 desimal. Satu kotak berukuran ±220 m. TTL cache 24 jam. Entri kedaluwarsa diambil ulang di jalur tulis berikutnya.
- **R-SECTOR:** bearing 0° = utara. Sektor 45° masing-masing dengan pusat: utara 0°, timur laut 45°, timur 90°, tenggara 135°, selatan 180°, barat daya 225°, barat 270°, barat laut 315° (±22,5°).
- **R-STATUS (wajib, terkait C-10):** sistem **tidak boleh** menulis vonis hasil hitungan seperti "Aman", "Bahaya", "Zona merah", atau "Harus mengungsi". Kata "Aman" hanya boleh muncul sebagai **status keselamatan yang dilaporkan manusia**. Yang boleh ditulis sistem hanyalah fakta terukur: jarak, di dalam atau di luar radius yang **tertulis** di rekomendasi, level KRB, kelas kerentanan, dan level resmi gunung.

### 8.3 Status baku (template)
```
{nickname} — {distance} km dari puncak G. {volcano}, {di dalam|di luar} radius larangan {r} km • KRB {I|II|III} • Kerentanan Longsor: {Tinggi|Menengah|Rendah|…}
```
Variasi:
- Tanpa zona utama: `… dari puncak G. {volcano} • Radius larangan: lihat rekomendasi resmi • …`
- `payload.volcano` null: `• Di luar KRB terpetakan`
- `ground_movement` null: `• Kerentanan Longsor: tidak terpetakan`
- `source='pin'`: `{nickname} — check-in di {label} • …`
- `source='with_member'`: `{nickname} — bersama {nama pelapor} • …` (risiko dihitung dari lokasi pelapor)
- Lokasi lebih dari 15 menit: tambahkan `(lokasi {relatif} lalu)`, misalnya `(lokasi 2 hari lalu)`
- Ada `sector_warning`: baris kedua diawali `⚠`
- Angka memakai format Indonesia: `6,8 km` (1 desimal, koma).

### 8.4 Ekstraksi teks rekomendasi
Dijalankan oleh cron (Bagian 10) setiap kali ada rekomendasi baru (`source_ref` berubah). Hasilnya disimpan ke `volcano_recommendations.extracted`.

**Skema keluaran:**
```json
{
  "zones": [
    { "radius_km": 5, "reference": "puncak", "reference_text": "kawah/puncak",
      "sectors": null, "along": null,
      "quote": "radius 5 Km dari kawah/puncak Gunung Api Semeru" },
    { "radius_km": 13, "reference": "pusat_erupsi", "reference_text": "puncak (pusat erupsi)",
      "sectors": ["tenggara"], "along": "Besuk Kobokan",
      "quote": "sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi)" }
  ],
  "checklist": [
    "Tidak beraktivitas dalam radius 5 km dari kawah/puncak",
    "Tidak beraktivitas di sektor tenggara sepanjang Besuk Kobokan sejauh 13 km dari puncak"
  ]
}
```
`reference` ∈ {`puncak`, `kawah`, `pusat_erupsi`, `lainnya`}. Satuan meter dikonversi ke km (`500 meter` menjadi `0.5`).

**Pipeline:**
1. **Adapter** `extractRecommendation(text) → Extraction | null` dengan provider dari env `LLM_PROVIDER` ∈ {`none`, `ollama`, …}. Default `none`. Provider LLM proprietary **hanya boleh diaktifkan setelah ada persetujuan tertulis panitia** (C-12). Jalankan dengan temperature 0 dan keluaran JSON sesuai skema. Prompt melarang menyimpulkan, memprakirakan, atau menambah tindakan yang tidak tertulis.
2. **Regex fallback** (selalu tersedia), untuk pola seperti:
   - `/radius\s+(\d+(?:[.,]\d+)?)\s*(km|kilometer|m|meter)\s+dari\s+(?:kawah\/puncak|puncak|kawah|pusat erupsi)/i`
   - `/sektor\s+(utara|timur laut|timur|tenggara|selatan|barat daya|barat|barat laut)/i`
3. **Validator (wajib, untuk keluaran LLM maupun regex):**
   - Normalisasi teks: rapatkan spasi, samakan huruf kecil hanya untuk perbandingan.
   - Setiap `quote` harus muncul di teks asli.
   - Angka `radius_km` (atau bentuk meternya) harus muncul di dalam `quote`.
   - Zona yang gagal validasi dibuang.
   - `extraction_status`: `ok` (LLM lolos), `regex_only` (LLM tidak aktif atau gagal, regex lolos), atau `failed` (tidak ada zona valid).
4. Teks asli selalu disimpan dan selalu bisa dibuka lewat **Lihat Laporan Asli**.

---

## 9. Integrasi API MAGMA

Base URL dari env `MAGMA_BASE_URL` (nilai variabel `{{url}}` dari panitia).

### 9.1 Login & token
- `POST {base}/api/login/stakeholder?app_id=…&secret_key=…` mengembalikan `{ token, type: "Bearer", days_remaining, expired_at }`.
- Simpan ke `magma_auth`. Saat proses start, gunakan token dari DB kalau `expired_at > now()`.
- **Login hanya kalau** (token tidak ada **atau** menerima `401`) **dan** `last_login_at` lebih dari 1 jam lalu. Kalau belum 1 jam, hentikan job, catat di log, lalu coba lagi pada jadwal berikutnya.
- Semua `/api/v2/**` memakai header `Authorization: Bearer <token>`.

### 9.2 Endpoint yang dipakai

| Endpoint | Auth | Dipakai untuk | Field penting |
|---|---|---|---|
| `GET /api/public/geohazard/my-location?lat&lng` | Tidak | Cache geohazard per grid | `data.provinsi`, `data.kab_kota`, `data.volcano{namobj,indga,remark}`, `data.volcano_advisory{remark}`, `data.ground_movement{unsur,keterangan}`, `data.earthquake{kelas,namobj}`, `data.tsunami`. Rentang: lat −11,5..6,5 dan lng 94,5..141,5. Batas 60 req/detik per IP. |
| `GET /api/v2/volcano/list` | Ya | Tabel `volcanoes`, level resmi, deteksi kenaikan level | Array: `ga_code`, `ga_nama_gapi`, `ga_lat_gapi`, `ga_lon_gapi`, `ga_elev_gapi`, `ga_status`, `since.date`, `since.timezone`, `smithsonian_id` |
| `GET /api/v2/volcano/var` | Ya | VAR terbaru **semua gunung dalam 1 panggilan** | Array: `gunung_api.code`, `laporan_terakhir.noticenumber`, `laporan_terakhir.tanggal`, `laporan_terakhir.rekomendasi`, `share.url` |
| `GET /api/v2/volcano/ven?page=1` | Ya | Deteksi letusan baru dan rekomendasi VEN | `id`, `code_ga`, `iso_datetime`, `tingkat_aktivitas`, `rekomendasi` |
| `GET /api/v2/volcano/vona?page=1` | Ya | Deteksi VONA baru | `uuid`, `code_id`, `issued_utc`, `cu_code` |

Untuk struktur pembungkus respons (array polos atau `{success, data}`), periksa contoh di collection, lalu tulis parser dan tesnya berdasarkan fixture tersebut.

### 9.3 Penanganan error
- `429`: baca `Retry-After`, tunda job, jangan retry dalam loop.
- `5xx` atau timeout (10 detik): biarkan cache lama tetap dipakai dengan `fetched_at` aslinya. UI akan menandainya sebagai data lama.
- Jangan pernah mengosongkan cache karena request gagal.

---

## 10. Cron Jobs

### 10.1 Daftar job

| Job | Jadwal | Aksi |
|---|---|---|
| J1 `refreshVolcanoes` | Setiap 15 menit | `volcano/list`, upsert `volcanoes`. Kalau `ga_status` **naik** dibanding nilai tersimpan, picu Mode Darurat (10.3). |
| J2 `refreshVAR` | Setiap jam | `volcano/var` (1 panggilan). Untuk tiap gunung yang `noticenumber`-nya berubah: upsert `volcano_recommendations (source='VAR')`, lalu jalankan ekstraksi. |
| J3 `pollVEN` | Setiap 10 menit | `ven?page=1`. Untuk tiap `id` yang belum ada di `magma_events_seen`: catat, upsert rekomendasi `source='VEN'` dan ekstraksi, lalu picu Mode Darurat. |
| J4 `pollVONA` | Setiap 10 menit | `vona?page=1`. Untuk `uuid` baru dengan `cu_code` ∈ {`ORANGE`, `RED`}: catat, lalu picu Mode Darurat. |
| J5 `purgeHistory` | Setiap jam | `DELETE FROM location_history h USING circles c WHERE h.circle_id=c.id AND h.recorded_at < now() - interval '24 hours' AND (c.emergency_until IS NULL OR c.emergency_until < now())` |
| J6 `expireJoinRequests` | Setiap 15 menit | Ubah `pending` yang lewat `expires_at` menjadi `expired`. Hapus sesi milik permintaan non-pending yang lebih dari 24 jam. |
| J7 `purgeInactiveMembers` | Setiap hari 03.00 WIB | Hapus member dengan `last_seen_at < now() - 30 hari`. Hapus circle yang tidak punya anggota. Kalau yang terhapus pengelola terakhir dan masih ada anggota, promosikan anggota dengan `last_seen_at` terbaru. |
| J8 `purgeGeohazardCache` | Setiap hari | Hapus entri `fetched_at` yang lebih dari 7 hari. |

Saat start, jalankan J1 dan J2 sekali kalau tabelnya kosong. Saat startup, lakukan seeding dengan jeda antarjob minimal beberapa detik.

### 10.2 Anggaran kuota v2 (per hari)
J1: 96 · J2: 24 · J3: 144 · J4: 144 = **±408 panggilan per hari (±8% dari 5.000)**. Puncak per menit tidak lebih dari 4. Sisa kuota disediakan untuk fitur lain (KRB, glosarium, dan seterusnya). `my-location` tidak menggunakan kuota v2.

### 10.3 Pemicu Mode Darurat
Dijalankan dengan input `(volcano_code, reason)`:
1. Cari circle terdampak, yaitu circle yang punya salah satu dari:
   - anggota dengan lokasi terakhir (`recorded_at` dalam 7 hari) berjarak ≤ `EMERGENCY_RADIUS_KM` (default 30) dari puncak, atau
   - titik tetap dalam radius yang sama.

   Untuk `source='with_member'`, gunakan lokasi pelapor.
2. Set `emergency_until = GREATEST(emergency_until, now() + EMERGENCY_DURATION_DAYS)` (default 7 hari), lalu isi `emergency_volcano_code` dan `emergency_reason`.
3. Notifikasi:
   - **Wajib:** banner di aplikasi lewat `GET /api/circle/state`.
   - **Opsional:** Web Push (VAPID). Hanya berjalan di Android/desktop, dan di iOS hanya kalau PWA sudah di-install.

   Teks: *"Aktivitas G. {volcano} meningkat ({reason}). Buka aplikasi dan laporkan kondisi Anda."*

---

## 11. Perilaku Frontend (PWA)

### 11.1 Kebijakan pengiriman lokasi
Lokasi **hanya** bisa diambil saat aplikasi terlihat. Tidak ada pelacakan latar belakang.

| Kondisi | Aksi |
|---|---|
| App dibuka atau kembali terlihat (`visibilitychange → visible`) | `getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 })`, lalu kirim |
| Terlihat dan berpindah | `watchPosition`: kirim kalau pindah ≥ 200 m dari kiriman terakhir **dan** ≥ 30 detik sejak kiriman terakhir |
| Terlihat dan diam | Heartbeat: kirim posisi terkini setiap 5 menit |
| Mode Darurat aktif | Kirim setiap 60 detik, tanpa syarat pindah (minimal 30 detik) |
| App tersembunyi | `clearWatch`, hentikan polling |

### 11.2 Polling state
- Anggota aktif: `GET /api/circle/state` setiap 30 detik selama terlihat.
- Sesi menunggu: `GET /api/me` setiap 10 detik.

### 11.3 Izin lokasi ditolak
Jangan memblokir aplikasi. Tampilkan banner *"Lokasi tidak dibagikan. Anda tetap bisa check-in dengan memilih tempat."* beserta daftar titik tetap (check-in `type: 'pin'`). Di peta, anggota ini tampil sebagai *"Lokasi tidak dibagikan"*.

### 11.4 Offline
- **Snapshot:** simpan respons `GET /api/circle/state` terakhir yang berhasil ke IndexedDB bersama `saved_at`. Saat offline, tampilkan snapshot itu dengan banner *"Mode offline — data per {waktu}"*.
- **Outbox:** di IndexedDB, simpan hanya 1 lokasi terbaru, tetapi **semua** check-in dan status keselamatan, masing-masing dengan `recorded_at` dari klien. Kirim ulang saat event `online`, saat app terlihat, atau saat event `sync` Background Sync (khusus Chromium).
- Panggil `navigator.storage.persist()` setelah pengguna bergabung. Tampilkan ajakan memasang PWA ke layar utama.
- Service Worker menyimpan cache aset aplikasi. **Jangan** menyimpan respons `/api/*` di Cache Storage, karena snapshot dikelola lewat IndexedDB.

### 11.5 Penanda waktu dan atribusi (C-09, C-11)
- Setiap kartu anggota menampilkan umur lokasi. Lebih dari 15 menit diberi label waktu relatif. Lebih dari 24 jam diberi gaya "data lama" (abu-abu).
- Level gunung menampilkan *"sejak {status_since}"*. Rekomendasi menampilkan sumber dan tanggal terbit (`VAR {noticenumber}` atau `Informasi Letusan {waktu}`).
- Footer tetap di layar peta dan kartu status: *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {fetched_at} · Aplikasi ini bukan kanal peringatan resmi PVMBG."*
- Atribusi peta: *"© OpenStreetMap contributors"*.
- Jangan memakai logo PVMBG, Badan Geologi, atau ESDM.

### 11.6 Form bergabung
- Pilihan nama siap pakai: **Ayah · Ibu · Kakek · Nenek · Anak · Lainnya**. Pilihan "Anak" wajib diberi tambahan nama (misalnya "Anak – Rina"). "Lainnya" diisi teks bebas.
- Opsi: **( ) Saya anggota baru · ( ) Saya sudah pernah bergabung, ganti HP**.
- Centang persetujuan: *"Lokasi saya hanya terlihat oleh anggota lingkar ini. Jejak perjalanan dihapus dalam 24 jam; saat gunung di dekat saya meningkat aktivitasnya, data disimpan lebih lama demi keselamatan."*
- Tampilan kode: `K7Q-2XM`. Input menerima huruf kecil, spasi, dan tanda `-`.

---

## 12. Validasi Input

| Field | Aturan |
|---|---|
| `code` | Huruf besar, buang `-` dan spasi, lalu cocokkan `/^[A-HJ-NP-Z2-9]{6}$/` |
| `nickname` | Trim. 1–20 karakter. Boleh `\p{L}`, `\p{N}`, spasi, `.`, `-`, `'`, `–` |
| `circle_name` | Trim, 1–40 karakter, karakter yang sama dengan `nickname` |
| `lat` / `lng` | Angka finite. lat −11,5..6,5, lng 94,5..141,5 |
| `accuracy_m` | 0..5000 |
| `recorded_at` | ISO 8601. ≥ now − 24 jam dan ≤ now + 2 menit |
| `status` | Enum `safe` · `evacuating` · `need_help` |
| `label` pin | Trim, 1–30 karakter |
| Body | JSON maksimal 10 KB. Tolak field yang tidak dikenal |

- **R-NAME** (`nickname_norm`): `NFKC`, huruf kecil, trim, spasi ganda dirapatkan. Contoh: `" AYAH "` menjadi `"ayah"`.
- **R-CODE:** 6 karakter acak dari alfabet 32 karakter (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), memakai `crypto.randomInt`.
- **R-DEVICE:** `device_label` = OS (`Android`/`iOS`/`Windows`/`macOS`/`Linux`) + `·` + browser (`Chrome`/`Safari`/`Firefox`/`Samsung Internet`/`Edge`) dari User-Agent. Kalau tidak dikenali, isi `Perangkat lain`.

---

## 13. Rate Limit (backend)

| Endpoint | Batas |
|---|---|
| `POST /api/circles` | 5 per jam per IP |
| `POST /api/circles/join` | 10 per 15 menit per IP. Maksimal 30 kegagalan kode per jam per IP |
| `POST /api/location`, `POST /api/checkin` | 1 per 20 detik per sesi (`429` diam, klien tidak perlu menampilkan error) |
| `GET /api/circle/state` | 6 per menit per sesi |
| `GET /api/me` | 12 per menit per sesi |
| `GET /api/risk` (simulasi) | 20 per menit per IP |
| Endpoint pengelola | 30 per menit per sesi |

Format error seragam: `{ "error": "CODE", "message": "Pesan bahasa Indonesia untuk pengguna." }`

---

## 14. Retensi & Privasi

| Data | Masa simpan |
|---|---|
| `location_history` | 24 jam. Dibekukan selama `emergency_until > now()` |
| `last_locations` | Sampai anggota keluar atau dikeluarkan, atau tidak aktif 30 hari |
| `fixed_pins` | Sampai dihapus atau lingkar dibubarkan |
| `safety_statuses` | Sama dengan anggota. Selalu ditampilkan dengan waktunya |
| `join_requests` | Pending kedaluwarsa dalam 24 jam. Baris final boleh dihapus setelah 7 hari |
| `sessions` | Dicabut saat pindah HP, dikeluarkan, keluar, atau kedaluwarsa |

Tambahan:
- **Jangan mencatat koordinat, token, atau isi cookie di log server.**
- Data relasi lingkar (`circles`, `members`, `fixed_pins`) bersifat privat antar-anggota lingkar dan **tidak** dibuka di Dashboard Operator. Dashboard Radar Evakuasi Pusdalops hanya membaca titik perangkat anonim (`citizen_devices`) dengan aturan kunci privasi Level I–II sesuai [radar-evakuasi-technical-spec.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/radar-evakuasi-technical-spec.md).
- Ringkasan WhatsApp tidak memuat koordinat mentah.

---

## 15. Variabel Lingkungan (`.env.example`)

```dotenv
APP_ORIGIN=https://app.example.id
DATABASE_URL=postgres://user:pass@localhost:5432/geosafety
MAGMA_BASE_URL=            # nilai {{url}} dari panitia
MAGMA_APP_ID=
MAGMA_SECRET_KEY=
SESSION_MAX_AGE_DAYS=180
HISTORY_RETENTION_HOURS=24
JOIN_REQUEST_TTL_HOURS=24
INACTIVE_MEMBER_DAYS=30
EMERGENCY_RADIUS_KM=30
EMERGENCY_DURATION_DAYS=7
MAX_MEMBERS_PER_CIRCLE=10
LLM_PROVIDER=none          # none | ollama | (proprietary hanya dengan izin tertulis panitia)
LLM_BASE_URL=
LLM_MODEL=
LLM_API_KEY=
VAPID_PUBLIC_KEY=          # opsional (Web Push)
VAPID_PRIVATE_KEY=
```

---

## 16. Kriteria Penerimaan (Tes)

**Unit**
- AC-01 `haversine` dan `bearing → sector` benar untuk minimal 5 pasangan titik uji, termasuk batas sektor.
- AC-02 `normalizeNickname` dan generator kode memenuhi R-NAME dan R-CODE.
- AC-03 Validator ekstraksi membuang zona yang `quote`-nya tidak ada di teks atau angkanya tidak ada di `quote`. Uji dengan teks rekomendasi Semeru (VEN) dan Anak Krakatau (VAR) dari fixture collection.
- AC-04 `buildStatusLine` menghasilkan semua variasi di 8.3 dan tidak pernah memuat kata "aman" atau "bahaya" hasil sistem.

**Integrasi**
- AC-05 Buat lingkar: pembuat menjadi `admin`, cookie memiliki atribut `HttpOnly; Secure; SameSite=Lax`, dan respons tidak memuat token.
- AC-06 Bergabung dengan nama yang sudah dipakai menghasilkan `409 NAME_TAKEN`. Pindah HP dengan nama yang tidak ada menghasilkan `404 NAME_NOT_FOUND`.
- AC-07 Sesi menunggu yang memanggil `GET /api/circle/state` menghasilkan `401`/`403`.
- AC-08 Anggota biasa yang memanggil endpoint pengelola menghasilkan `403`. Pengelola lingkar lain menghasilkan `404`.
- AC-09 Persetujuan `device_change`: sesi lama tercabut, sesi baru terhubung ke `member_id` lama, dan lokasi terakhir serta titik tetap tetap ada.
- AC-10 Pengelola tidak bisa menyetujui `device_change` yang menargetkan dirinya sendiri.
- AC-11 Pengelola terakhir tidak bisa keluar selama masih ada anggota lain.
- AC-12 Lokasi dari outbox dengan `recorded_at` lebih lama tidak menimpa `last_locations` yang lebih baru.
- AC-13 J5 menghapus riwayat lebih dari 24 jam, tetapi **tidak** untuk circle yang sedang Mode Darurat, dan tidak pernah menyentuh `last_locations`.
- AC-14 Kenaikan `ga_status` atau VEN baru memicu Mode Darurat hanya pada circle dalam radius, dan banner muncul di state.
- AC-15 `GET /api/circle/state` tidak melakukan request keluar ke MAGMA (uji dengan mock HTTP yang gagal kalau dipanggil).
- AC-16 Klien MAGMA tidak login lebih dari 1 kali per jam walaupun menerima `401` berulang.
- AC-17 Request non-GET dengan `Origin` asing menghasilkan `403`.
- AC-18 Setiap respons yang memuat risiko membawa blok `sources` (atribusi, waktu data, disclaimer).

**Manual**
- AC-19 Frontend tidak memanggil domain MAGMA (periksa tab Network).
- AC-20 Mode offline menampilkan snapshot dengan waktu data dan mengirim outbox saat online kembali.

---

## 17. Checklist Pengumpulan (terkait fitur ini)

- [ ] `.env.example` tersedia. Tidak ada rahasia di kode maupun riwayat git (`git log -p | grep -i secret` dan periksa manual)
- [ ] Hasil `npm audit` dilampirkan di dokumentasi
- [ ] Daftar komponen (nama, versi, sumber, lisensi), misalnya dari `npx license-checker`
- [ ] Asisten AI yang dipakai dan kegunaannya dicantumkan
- [ ] Penjelasan pemanfaatan API MAGMA (Bagian 9) di dokumentasi
- [ ] Demo memakai HTTPS
- [ ] Kalau memakai LLM atau layanan proprietary lain: lampirkan persetujuan tertulis panitia, atau tunjukkan alternatif open source lewat adapter

---

## 18. Di Luar Lingkup (Rencana Pengembangan)

- Pelacakan lokasi di latar belakang saat aplikasi tertutup penuh (butuh aplikasi native)
- Perwakilan anggota rentan tanpa HP dari Lingkar Keluarga ke peta Radar Evakuasi Pusdalops (lihat [fitur_tambahan.md](file:///home/dns/Projects/magma/docs/fitur_tambahan.md))
- Transfer sesi via QR dan kode pemulihan pribadi
- Login opsional untuk sinkronisasi antarperangkat
- Rekomendasi jalur evakuasi
- Antarmuka bahasa daerah
