# Spesifikasi Teknis — Fitur Disposisi Rekomendasi & Pembagian PIC

**Aplikasi:** **VULKAS** (Web + PWA Terpadu) · **Kompetisi:** MAGMA API Hackathon 2026
**Versi dokumen:** 1.1 (Sinkron Ekosistem, 11 Des 2026) · **Pembaca:** coding agent dan tim pengembang

> **Catatan Sinkronisasi Ekosistem (`brief_ekosistem_aplikasi.md`):**
> - **Dashboard Operator Disatukan:** Modul ini berbagi satu sistem autentikasi operator (`operators` & `sessions`) dan satu shell Dashboard Pusdalops (`/operator`) bersama modul **Radar Evakuasi** ([radar-evakuasi-technical-spec.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/radar-evakuasi-technical-spec.md)) dan **Pantauan 3D**.
> - **Halaman Publik di Portal Warga:** Halaman publik rekomendasi terintegrasi sebagai tab **Rekomendasi** di Portal Warga (`/`).
> - **Shared MAGMA Auth & Cache:** Penyimpanan token MAGMA (`magma_auth`) dan jadwal sinkronisasi gunung/VAR/VEN dibagi terpusat bersama seluruh modul ekosistem agar batas login 1x/jam dan kuota harian tetap terjaga dalam satu koordinasi worker.
> - **Tech Stack Terkunci:** Stack prototipe SQLite/Astro SSR pada Bagian 0 di bawah telah disatukan ke stack monorepo **[tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md)** (**Astro 5 Static + React/shadcn + Bun/Hono + Prisma + Neon PostgreSQL + Thin OpenAI-Compatible `fetch` Adapter + Container Podman/Docker**). Seluruh model tabel SQLite di dokumen ini dipetakan ke `schema.prisma` PostgreSQL dengan aturan bisnis (`R-xx` & `C-xx`) yang sama persis.

---

## 0. Aturan untuk Agent

1. Dokumen ini adalah sumber kebenaran untuk fitur Pembagian PIC Otomatis. Kalau ada yang ambigu atau bertentangan, **tanyakan dulu** dan jangan menebak.
2. Bagian **C-xx (Batasan Wajib)** tidak boleh dilanggar dengan alasan apa pun. Pelanggarannya bisa membuat tim didiskualifikasi.
3. **Jangan mengarang endpoint MAGMA.** Gunakan hanya endpoint di Bagian 9. Bentuk respons ada di Postman collection `MAGMA - OPEN API v2.json` di root repo. Gunakan contoh respons di collection itu sebagai fixture tes.
4. Identifier kode (tabel, kolom, enum, endpoint) memakai bahasa Inggris. Semua teks yang tampil ke pengguna memakai **bahasa Indonesia**.
5. Kode saat ini berbeda dari spesifikasi ini di beberapa tempat. Daftar perbedaannya ada di **Bagian 18**. Kerjakan perbaikannya sesuai urutan di bagian itu.
6. Setiap selesai satu bagian, jalankan tes terkait (Bagian 16). Jangan menandai selesai kalau tes gagal.

### Stack

| Lapisan | Pilihan |
|---|---|
| Web (halaman + `/api/*`) | **Astro 5** SSR dengan `@astrojs/node` mode `standalone` (sudah dipakai) |
| Worker (jadwal, panggilan MAGMA, panggilan LLM) | Proses Node terpisah: `src/worker/index.ts`, dibundel dengan `esbuild` ke `dist/worker.mjs` |
| Database | **SQLite** lewat modul bawaan `node:sqlite` (Node 24 LTS). Mode WAL, `busy_timeout = 5000`. Dipakai bersama oleh web dan worker |
| Penjadwal | Loop `setInterval` di worker (Bagian 10). Tidak perlu library cron |
| Hash kata sandi | `crypto.scrypt` bawaan Node |
| Tes | `node:test` bawaan Node |
| Deploy | Web dan worker di satu mesin, satu file database. Web di belakang reverse proxy HTTPS (`https://app.domain.id`) |

Script `package.json` yang diharapkan:
```json
{
  "dev": "astro dev",
  "build": "astro build && esbuild src/worker/index.ts src/worker/create-admin.ts --bundle --platform=node --format=esm --packages=external --outdir=dist/worker",
  "start": "node --env-file-if-exists=.env ./dist/server/entry.mjs",
  "worker": "node --env-file-if-exists=.env ./dist/worker/index.js",
  "create-admin": "node --env-file-if-exists=.env ./dist/worker/create-admin.js",
  "test": "node --test"
}
```

Semua komponen runtime wajib open source (C-12). Daftar lisensi dibuat otomatis dengan `npx license-checker --summary`, lalu diverifikasi manual.

---

## 1. Ringkasan Fitur

Server mengambil rekomendasi resmi PVMBG dari API MAGMA (VAR, VEN, Gerakan Tanah, Gempa Bumi) secara berkala dan menyimpannya di database. Untuk setiap rekomendasi, server membuat **usulan penugasan**: satu **PIC utama**, 0–3 **instansi pendukung**, dan pemetaan setiap **poin rekomendasi** ke instansi yang menanganinya. Usulan dibuat oleh LLM lewat adapter. Kalau LLM tidak aktif atau gagal, usulan dibuat oleh **aturan lokal** berbasis kata kunci mandat instansi.

**Operator** Pusdalops meninjau, mengubah, dan menyetujui usulan di dasbor yang dilindungi login. **Masyarakat** melihat rekomendasi resmi dan penugasan yang sudah disetujui di halaman publik.

Prinsip utama:
- **Manusia yang memutuskan.** Usulan mesin tidak pernah tampil ke publik sebelum disetujui operator, dan tidak pernah menimpa penugasan yang sudah disetujui.
- **Tidak menulis instruksi baru.** LLM hanya memilih instansi dan memetakan poin rekomendasi yang sudah ada. LLM tidak menulis teks tindak lanjut dan tidak menentukan prioritas.
- **Akurat dan jujur.** Status bahaya hanya dari sumber resmi, tidak diprakirakan, dan selalu disertai waktu data serta atribusi.

---

## 2. Batasan Wajib (Aturan Lomba)

| ID | Batasan | Implikasi implementasi |
|---|---|---|
| C-01 | Secret Key dan token MAGMA dilarang ada di kode sumber, repo, atau kode klien | Simpan di env var dan tabel server. Berlaku juga untuk kunci API LLM: **tidak boleh** diinput, disimpan, atau dikirim dari browser. Sediakan `.env.example` tanpa nilai rahasia. |
| C-02 | Semua request ke MAGMA wajib dari backend | Browser **tidak pernah** memanggil domain MAGMA. Hanya worker yang memanggil MAGMA. |
| C-03 | Login MAGMA maksimal **1 kali per jam** per kredensial | Token disimpan di DB dan dipakai ulang (Bagian 9.1). |
| C-04 | Wajib ada cache. Polling ke MAGMA tidak boleh berinterval < 3 detik | Semua data MAGMA melalui tabel `recommendations` dan jadwal worker. Endpoint web, termasuk endpoint publik, **hanya membaca DB**. |
| C-05 | Kuota v2: 60 request/menit dan 5.000/hari per App ID | Anggaran di Bagian 10.2. Tangani `429` dengan menghormati `Retry-After`. Jangan retry dalam loop. |
| C-06 | HTTPS untuk demo daring | Cookie sesi memakai prefix `__Host-` dan atribut `Secure`. |
| C-07 | Validasi seluruh masukan pengguna | Lihat Bagian 12. Keluaran LLM juga diperlakukan sebagai masukan tidak tepercaya (Bagian 8.4). |
| C-08 | Tidak boleh ada fungsi administrasi tanpa autentikasi | Dasbor dan semua endpoint operator wajib login. Endpoint admin wajib `role = 'admin'`. |
| C-09 | Setiap tampilan info bencana wajib mencantumkan: sumber "MAGMA Indonesia, PVMBG", waktu terbit atau pembaruan, dan keterangan bahwa aplikasi bukan kanal peringatan resmi PVMBG | Respons API membawa blok `sources`. UI menampilkan footer atribusi di setiap layar yang memuat rekomendasi, termasuk halaman publik. |
| C-10 | Status atau level gunung wajib sesuai sumber resmi. Dilarang mengubah, menafsirkan ulang, atau memprakirakan | Status resmi disimpan dan ditampilkan apa adanya. **Prioritas penanganan** (R-PRIORITY) adalah label internal operator, bukan tingkat bahaya, dan **tidak boleh** tampil di halaman publik. |
| C-11 | Data cache wajib disertai waktu pembaruan dan tidak boleh tampil sebagai data terkini bila kedaluwarsa | Setiap rekomendasi membawa `published_at` dan `fetched_at`. Setiap sumber membawa status kesegaran (`sync_state`). |
| C-12 | Komponen runtime wajib open source. Layanan proprietary (peta, notifikasi, LLM) perlu alternatif open source yang bisa diintegrasikan atau persetujuan tertulis panitia | LLM lewat adapter (Bagian 8.3). Default `none` (aturan lokal). Opsi open source: `ollama`. Gemini **hanya boleh diaktifkan setelah ada persetujuan tertulis panitia**. |
| C-13 | Lampirkan hasil `npm audit` dan daftar komponen (nama, versi, sumber, lisensi). Cantumkan asisten AI yang dipakai | Lihat checklist Bagian 17. |
| C-14 | Dilarang mengakses endpoint MAGMA di luar dokumentasi atau melakukan scanning, fuzzing, maupun brute force | Hanya endpoint di Bagian 9. |

---

## 3. Arsitektur

```
┌──────── Browser ────────┐        ┌──────────── Web (Astro SSR) ─────────────┐
│ /masyarakat (publik)    │  HTTPS │ Halaman + /api/*                          │
│ /  dasbor operator      │ ─────► │ Auth & sesi · Rekomendasi · Penugasan     │
│ /masuk                  │ ◄───── │ Instansi · Operator · Ekspor              │
└─────────────────────────┘        │ (HANYA membaca/menulis DB, tanpa          │
                                   │  panggilan keluar)                        │
                                   └───────────────┬───────────────────────────┘
                                                   │
                                              SQLite (WAL)
                                                   │
                                   ┌───────────────┴───────────────────────────┐
                                   │ Worker                                    │
                                   │ Sinkronisasi MAGMA · Assignment Engine    │
                                   │ (aturan lokal + adapter LLM) · Retensi    │
                                   └───────┬───────────────────────┬───────────┘
                                           │                       │
                                      API MAGMA (PVMBG)     LLM (ollama / gemini*)
                                                            * dengan izin panitia
```

- **Web** tidak pernah memanggil layanan luar. Permintaan "usulan ulang" dari operator hanya dimasukkan ke antrean (`proposal_queue`), lalu dikerjakan worker.
- **Worker** adalah satu-satunya komponen yang memanggil MAGMA dan LLM.
- Kalau worker mati, web tetap melayani data terakhir dengan penanda kesegarannya.

---

## 4. Istilah & Use Case

| Istilah | Arti |
|---|---|
| Rekomendasi (`recommendation`) | Satu laporan resmi dengan teks rekomendasi: VAR per gunung, satu VEN, satu tanggapan gerakan tanah, atau satu kajian gempa |
| Poin rekomendasi | Satu butir teks rekomendasi hasil pemecahan R-POINTS. Teksnya tidak pernah diubah |
| Instansi (`agency`) | Calon PIC, misalnya Polri, Basarnas, BNPB/BPBD. Dikelola admin |
| Penugasan (`assignment`) | PIC utama, pendukung, prioritas, SLA, dan pemetaan poin ke instansi untuk satu rekomendasi |
| Usulan | Penugasan berstatus `proposed`, dibuat LLM (`origin = 'llm'`) atau aturan lokal (`origin = 'rules'`) |
| Prioritas penanganan | Label internal untuk mengurutkan kerja operator (R-PRIORITY). Bukan tingkat bahaya |
| Arsip | Rekomendasi yang tidak lagi berlaku (R-CURRENT). Hanya bisa dibaca |
| Operator / Admin | Pengguna dasbor. Admin bisa mengelola instansi dan akun operator |

| Use case | Nama |
|---|---|
| UC-01 | Masuk dan keluar (operator) |
| UC-02 | Sinkronisasi data MAGMA (sistem) |
| UC-03 | Membuat usulan PIC otomatis (sistem) |
| UC-04 | Melihat, menyaring, dan memantau beban kerja |
| UC-05 | Meminta usulan ulang |
| UC-06 | Meninjau, mengubah, dan menyetujui penugasan |
| UC-07 | Meninjau ulang penugasan karena rekomendasi berubah |
| UC-08 | Mengelola daftar instansi (admin) |
| UC-09 | Mengekspor dan membagikan ringkasan |
| UC-10 | Mengelola akun operator (admin) |
| UC-11 | Masyarakat melihat rekomendasi dan penanggung jawab |
| UC-12 | Melihat status sistem |

---

## 5. Model Data (SQLite)

Waktu disimpan sebagai teks ISO 8601 UTC (`2026-12-11T03:30:00.000Z`). JSON disimpan sebagai `TEXT` dan divalidasi di kode sebelum ditulis.

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ===== Operator & sesi =====
CREATE TABLE operators (
  id            TEXT PRIMARY KEY,                          -- uuid
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  password_hash TEXT NOT NULL,                             -- R-PASSWORD
  role          TEXT NOT NULL CHECK (role IN ('admin','operator')),
  disabled_at   TEXT,
  last_seen_at  TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash   BLOB PRIMARY KEY,                           -- sha256(token)
  operator_id  TEXT NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at   TEXT
);

-- ===== Instansi =====
CREATE TABLE agencies (
  id           TEXT PRIMARY KEY,                           -- mis. 'pic-polri'
  name         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role         TEXT NOT NULL,                              -- mandat
  division     TEXT,
  keywords     TEXT NOT NULL,                              -- JSON array string
  region_focus TEXT,
  max_capacity INTEGER NOT NULL CHECK (max_capacity BETWEEN 1 AND 100),
  active       INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  updated_at   TEXT NOT NULL
);

-- ===== Rekomendasi (cache MAGMA, diisi worker saja) =====
CREATE TABLE recommendations (
  id                     TEXT PRIMARY KEY,                 -- R-ID
  category               TEXT NOT NULL CHECK (category IN ('VAR','VEN','GERAKAN_TANAH','GEMPA_BUMI')),
  source_ref             TEXT NOT NULL,                    -- VAR: noticenumber · lainnya: id sumber
  title                  TEXT NOT NULL,
  location               TEXT NOT NULL,
  province               TEXT,
  lat                    REAL,
  lng                    REAL,
  official_status        TEXT NOT NULL,                    -- label resmi apa adanya
  official_status_since  TEXT,                             -- VAR: since.date dari volcano/list
  volcano_code           TEXT,
  magnitude              REAL,
  depth_km               REAL,
  tsunami_potential      INTEGER,                          -- 0/1 dari berpotensi_tsunami
  published_at           TEXT NOT NULL,
  published_tz           TEXT,                             -- 'WIB' / 'WITA' / 'WIT'
  reporter               TEXT,
  recommendation_text    TEXT NOT NULL,                    -- teks bersih (R-CLEAN), isi tidak diubah
  recommendation_points  TEXT NOT NULL,                    -- JSON array string (R-POINTS)
  source_url             TEXT,                             -- share.url
  priority               TEXT NOT NULL CHECK (priority IN ('Kritis','Tinggi','Sedang','Rendah')),
  content_hash           TEXT NOT NULL,                    -- R-HASH
  is_current             INTEGER NOT NULL CHECK (is_current IN (0,1)),
  fetched_at             TEXT NOT NULL
);
CREATE INDEX ix_rec_current ON recommendations (is_current, priority, published_at);

-- ===== Penugasan =====
CREATE TABLE assignments (
  recommendation_id  TEXT PRIMARY KEY REFERENCES recommendations(id) ON DELETE CASCADE,
  status             TEXT NOT NULL CHECK (status IN ('proposed','approved','needs_review')),
  origin             TEXT NOT NULL CHECK (origin IN ('llm','rules','operator')),
  model              TEXT,                                 -- nama model bila origin = 'llm'
  based_on_hash      TEXT NOT NULL,                        -- content_hash saat usulan/persetujuan dibuat
  primary_agency_id  TEXT NOT NULL REFERENCES agencies(id),
  support_agency_ids TEXT NOT NULL,                        -- JSON array, 0..3, tanpa primary
  priority           TEXT NOT NULL CHECK (priority IN ('Kritis','Tinggi','Sedang','Rendah')),
  sla_target         TEXT NOT NULL,
  point_owners       TEXT NOT NULL,                        -- JSON array, panjang = jumlah poin, isi agency_id | null
  extra_actions      TEXT NOT NULL DEFAULT '[]',           -- JSON [{agency_id, text, added_by}]
  reason             TEXT,
  note               TEXT,
  approved_snapshot  TEXT,                                 -- JSON {official_status, recommendation_points} saat disetujui
  version            INTEGER NOT NULL DEFAULT 1,           -- optimistic lock
  approved_by        TEXT REFERENCES operators(id) ON DELETE SET NULL,
  approved_at        TEXT,
  updated_by         TEXT REFERENCES operators(id) ON DELETE SET NULL,
  updated_at         TEXT NOT NULL
);

CREATE TABLE proposal_queue (
  recommendation_id TEXT PRIMARY KEY REFERENCES recommendations(id) ON DELETE CASCADE,
  include_approved  INTEGER NOT NULL CHECK (include_approved IN (0,1)),
  requested_by      TEXT REFERENCES operators(id) ON DELETE SET NULL,  -- NULL = dari sistem
  requested_at      TEXT NOT NULL
);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL,
  operator_id TEXT REFERENCES operators(id) ON DELETE SET NULL,   -- NULL = sistem
  action      TEXT NOT NULL,       -- 'login','approve','edit','request_proposal','agency_update', dst.
  target      TEXT,                -- id rekomendasi / instansi / operator
  detail      TEXT                 -- JSON ringkas, tanpa kata sandi atau token
);
CREATE INDEX ix_audit_target ON audit_log (target, at);

-- ===== Status integrasi (diisi worker saja) =====
CREATE TABLE magma_auth (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  token         TEXT,                                      -- jangan pernah di-log
  expired_at    TEXT,
  last_login_at TEXT
);

CREATE TABLE sync_state (
  job               TEXT PRIMARY KEY,                      -- 'volcano_list','var','ven','ground_movement','earthquake'
  last_success_at   TEXT,
  last_attempt_at   TEXT,
  consecutive_fails INTEGER NOT NULL DEFAULT 0,
  last_error        TEXT,                                  -- pesan singkat, tanpa token/URL berkunci
  not_before        TEXT                                   -- dari Retry-After
);

CREATE TABLE llm_usage (
  day      TEXT NOT NULL,                                  -- 'YYYY-MM-DD' WIB
  provider TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, provider)
);
```

Saat pertama kali dijalankan, worker mengisi `agencies` dari daftar bawaan di `src/lib/pic-roster.ts` **hanya kalau tabelnya kosong**.

---

## 6. Autentikasi & Sesi

### 6.1 Akun
- Tidak ada pendaftaran mandiri. Admin pertama dibuat lewat `npm run create-admin -- --username <u> --name "<nama>"`. Kata sandi dibaca dari stdin tanpa echo, **bukan** dari argumen (supaya tidak tersimpan di riwayat shell).
- Admin berikutnya dan operator dibuat dari S-11.
- **R-PASSWORD:** minimal 12 karakter, maksimal 128. Hash dengan `crypto.scrypt` (N = 2^17, r = 8, p = 1, keylen 64, salt 16 byte acak, `maxmem` 256 MiB). Simpan sebagai `scrypt$N$r$p$salt_b64$hash_b64`. Bandingkan dengan `crypto.timingSafeEqual`.
- Kalau nama pengguna tidak ditemukan, tetap jalankan scrypt terhadap hash dummy supaya waktu respons sama.

### 6.2 Token & cookie
- Token: 32 byte acak (`crypto.randomBytes(32)`), base64url. Yang disimpan di DB hanya `sha256(token)`.
- Cookie: `__Host-session=<token>; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800` (7 hari).
- Sesi berakhir kalau tidak aktif lebih dari **12 jam**, atau sudah **7 hari** sejak dibuat, atau dicabut.
- Token **tidak pernah** dikirim di body respons, tidak disimpan di localStorage, dan tidak di-log.

### 6.3 Middleware `resolveSession` (`src/middleware.ts`)
1. Baca cookie, hitung sha256, cari `sessions` dengan `revoked_at IS NULL`.
2. Tolak kalau sudah lewat batas 6.2 atau operatornya `disabled_at IS NOT NULL`.
3. Perbarui `sessions.last_seen_at` dan `operators.last_seen_at` (throttle maksimal 1 kali per menit).
4. Halaman `/` dan semua `/api/*` selain `/api/public/*` dan `/api/auth/login` wajib sesi valid. Halaman tanpa sesi dialihkan ke `/masuk?next=<path>`. API tanpa sesi mengembalikan `401`.
5. `next` hanya boleh path relatif yang diawali `/` dan bukan `//`, supaya tidak menjadi open redirect.

### 6.4 CSRF
Semua request non-GET wajib membawa header `Origin` yang sama persis dengan `APP_ORIGIN`. Kalau tidak, kembalikan `403`.

### 6.5 Matriks otorisasi

| Endpoint | Anonim | Operator | Admin |
|---|---|---|---|
| `GET /api/public/*`, `POST /api/auth/login` | ✔ | ✔ | ✔ |
| `POST /api/auth/logout`, `GET /api/auth/me` | ✘ | ✔ | ✔ |
| `/api/recommendations*`, `/api/assignments*`, `/api/proposals`, `/api/workload`, `/api/export*`, `/api/system/status`, `GET /api/agencies` | ✘ | ✔ | ✔ |
| `POST/PATCH /api/agencies*`, `/api/operators*` | ✘ | ✘ (`403`) | ✔ |

---

## 7. Alur Fitur (Endpoint)

Format error seragam: `{ "error": "CODE", "message": "Pesan bahasa Indonesia untuk pengguna." }`. Semua respons yang memuat rekomendasi membawa blok `sources` (Bagian 11.3).

### 7.1 Masuk & keluar (UC-01)
- `POST /api/auth/login` dengan body `{ username, password }`. Sukses: buat sesi, set cookie, kembalikan `{ operator: { id, display_name, role } }`. Gagal: `401 INVALID_CREDENTIALS` dengan pesan *"Nama pengguna atau kata sandi salah."* untuk semua penyebab (salah, tidak ada, nonaktif). Catat ke `audit_log`.
- `POST /api/auth/logout`: cabut sesi, hapus cookie, `204`.
- `GET /api/auth/me`: `{ operator: { id, display_name, role } }`.

### 7.2 Daftar & detail rekomendasi (UC-04)
`GET /api/recommendations?queue=&category=&priority=&agency=&q=&archived=0&page=1`
- `queue` ∈ {`proposed`, `needs_review`, `approved`, `pending_proposal`, `all`}. `pending_proposal` = belum punya penugasan atau ada di `proposal_queue`.
- `category` boleh berisi beberapa nilai dipisah koma (`VAR,VEN`).
- 50 item per halaman. Urutan: `needs_review`, `proposed`, lalu prioritas (Kritis → Rendah), lalu `published_at` terbaru.
- Respons: `{ items: [...ringkasan + assignment ringkas], counts: { by_queue, by_category }, page, total, sources }`.

`GET /api/recommendations/:id` mengembalikan rekomendasi lengkap, penugasan lengkap (dengan nama instansi), `history` dari `audit_log` (maksimal 20 entri terbaru, nama operator ditampilkan), beban kerja PIC utama, dan `sources`. Tidak ditemukan: `404`.

### 7.3 Menyetujui penugasan (UC-06, UC-07)
`POST /api/assignments/:id/approve` dengan body `{ version }`, dalam satu transaksi:
```
SELECT … FROM assignments a JOIN recommendations r ON r.id = a.recommendation_id
 WHERE a.recommendation_id = $id                         -- tidak ada → 404
IF r.is_current = 0                                      → 409 ARCHIVED
IF a.version <> $version                                 → 409 VERSION_CONFLICT (sertakan updated_by & updated_at)
UPDATE assignments SET status='approved', based_on_hash=r.content_hash,
  approved_snapshot=json({official_status, recommendation_points}),
  approved_by=$op, approved_at=now, updated_by=$op, updated_at=now, version=version+1
INSERT audit_log ('approve')
COMMIT
```
`POST /api/assignments/approve-bulk` dengan body `{ items: [{ id, version }] }` (1–50). Hanya item `proposed` yang disetujui. Respons: `{ approved: [...ids], skipped: [{ id, error }] }`.

### 7.4 Mengubah penugasan (UC-06)
`PUT /api/assignments/:id` dengan body:
```json
{ "version": 3, "primary_agency_id": "pic-pvmbg", "support_agency_ids": ["pic-basarnas"],
  "priority": "Kritis", "sla_target": "Segera (< 1 jam)",
  "point_owners": ["pic-polri", "pic-bpbd", null],
  "extra_actions": [{ "agency_id": "pic-kesehatan", "text": "Siapkan masker di posko." }],
  "note": "Dikoordinasikan dengan BPBD Lumajang." }
```
- Validasi (Bagian 12). Semua `agency_id` harus ada. PIC utama dan pendukung **baru** harus aktif. Instansi nonaktif yang sudah ada sebelumnya boleh dipertahankan.
- `point_owners.length` harus sama dengan jumlah poin rekomendasi saat ini.
- Simpan dengan `origin='operator'` dan `status='approved'` (sama dengan 7.3: snapshot, versi, audit). `added_by` pada tindak lanjut tambahan baru diisi operator yang menyimpan.
- Versi tidak cocok: `409 VERSION_CONFLICT`.

### 7.5 Meminta usulan ulang (UC-05)
`POST /api/proposals` dengan body `{ recommendation_ids: [...], include_approved: false }` (1–30 id).
- Abaikan id arsip. Kalau `include_approved = false`, abaikan juga id dengan status `approved`.
- UPSERT ke `proposal_queue`. Kembalikan `202 { queued: n, skipped: m }`.
- Worker (J6) mengerjakan antrean. Hasilnya menimpa penugasan dengan `status='proposed'`, `version+1`, dan mengosongkan `approved_*`.

### 7.6 Beban kerja (UC-04)
`GET /api/workload` mengembalikan per instansi: `{ agency_id, name, role, active, max_capacity, active_count, critical_or_high_count, over_capacity }`.
`active_count` = jumlah penugasan (status apa pun) dengan `primary_agency_id` = instansi itu dan rekomendasinya `is_current = 1`.

### 7.7 Ekspor & bagikan (UC-09)
- `GET /api/export.csv?<filter 7.2>&ids=&include_proposed=0`. Kolom: ID, Judul, Kategori, Lokasi, Status Resmi, Terbit, Status Penugasan, Prioritas, SLA, PIC Utama, Pendukung, Tindak Lanjut (dipisah ` | `), Disetujui Oleh, Disetujui Pada. Baris pertama setelah header berisi atribusi dan disclaimer. **R-CSV:** sel yang diawali `=`, `+`, `-`, `@`, tab, atau CR diberi awalan `'` (mencegah formula injection).
- `GET /api/export.json`: struktur sama, ditambah blok `sources`.
- `GET /api/share-text?<filter>&ids=&include_proposed=0` mengembalikan `{ text }` dengan format Bagian 7 dokumen alur. Maksimal 20 item. Kalau lebih, tambahkan baris *"…dan {n} lainnya. Lihat dasbor untuk daftar lengkap."*

### 7.8 Instansi (UC-08)
- `GET /api/agencies` (operator dan admin).
- `POST /api/agencies` (admin): body `{ name, role, division?, region_focus?, keywords[], max_capacity }`. `id` dibuat server: `pic-` + slug nama + 4 karakter acak.
- `PATCH /api/agencies/:id` (admin): field yang sama ditambah `active`. Menonaktifkan instansi aktif terakhir: `409 LAST_ACTIVE_AGENCY`.
- Tidak ada `DELETE`. Perubahan instansi tidak mengubah penugasan yang sudah ada.

### 7.9 Operator (UC-10)
- `GET /api/operators`, `POST /api/operators` (body `{ username, display_name, role, password }`), `PATCH /api/operators/:id` (body salah satu dari `{ role }`, `{ disabled: true|false }`, `{ password }`).
- Menonaktifkan atau mengganti kata sandi mencabut **semua** sesi operator itu.
- **R-LAST-ADMIN:** admin aktif terakhir tidak boleh diturunkan atau dinonaktifkan (`409 LAST_ADMIN`). Admin tidak boleh mengubah peran atau status dirinya sendiri (`409 SELF_CHANGE`).

### 7.10 Status sistem (UC-12)
`GET /api/system/status` mengembalikan `sync_state` per job (tanpa detail teknis sensitif), `llm: { provider, model, today_requests, daily_limit, available }`, dan `queue_length`.

### 7.11 Publik (UC-11)
- `GET /api/public/recommendations?category=VAR,VEN&q=&page=1`: hanya rekomendasi `is_current = 1`. 30 item per halaman.
- `GET /api/public/recommendations/:id`.
- Field yang **boleh** keluar: data resmi (judul, lokasi, provinsi, status resmi dan tanggal berlakunya, magnitudo, kedalaman, potensi tsunami, waktu terbit, teks dan poin rekomendasi, tautan sumber) dan, **hanya kalau status `approved` atau `needs_review`**, `{ primary_agency: {name, role}, support_agencies: [name], actions: ["[Instansi] teks"], approved_on: "YYYY-MM-DD", under_review: bool }`.
- Field yang **tidak boleh** keluar: prioritas, SLA, alasan, catatan, origin, model, nama operator, usulan yang belum disetujui. Untuk `needs_review`, yang ditampilkan adalah isi penugasan yang terakhir disetujui. Penugasan itu tetap tersimpan di baris yang sama sampai operator mengubahnya.
- Endpoint publik **tidak pernah** memicu sinkronisasi atau panggilan LLM.

---

## 8. Assignment Engine

Modul `src/lib/assignment-engine.ts`. Fungsi utama `proposeAssignments(items, agencies, load) → Proposal[]` dijalankan **hanya oleh worker**.

### 8.1 Aturan data
- **R-ID:** `VAR-{ga_code}` (satu baris per gunung, ditimpa saat VAR baru terbit) · `VEN-{id}` · `GT-{id}` · `GEMPA-{id}`.
- **R-CLEAN:** buang tag HTML dan komentar, decode entity, rapatkan spasi. Isi kalimat tidak diubah. Gunakan `cleanHtmlText` yang sudah ada di `src/lib/magma-parser.ts`.
- **R-POINTS:** pecah teks bersih per baris. Baris yang diawali nomor atau bullet (`1.`, `1)`, `a.`, `•`, `-`) memulai poin baru. Baris lain disambung ke poin sebelumnya. Buang baris yang hanya berisi "Rekomendasi". Gunakan `extractPoints` yang sudah ada.
- **R-HASH:** `sha256(category | official_status | title | location | recommendation_text)`, ambil 16 karakter hex pertama. `source_ref` dan `published_at` **tidak** ikut, supaya VAR baru dengan isi yang sama tidak dianggap berubah.
- **R-CURRENT:** `VAR` selalu `is_current = 1` (satu per gunung). `VEN`, `GERAKAN_TANAH`, dan `GEMPA_BUMI` bernilai `is_current = 1` kalau `published_at` ≥ sekarang − 30 hari.
- **R-PRIORITY** (deterministik, dihitung worker, tidak oleh LLM):

| Kategori | Kondisi | Prioritas |
|---|---|---|
| VAR | `gunung_api.status` = 4 / 3 / 2 / 1 | Kritis / Tinggi / Sedang / Rendah |
| VEN | `tingkat_aktivitas` memuat "Level IV" atau "Awas" | Kritis |
| VEN | lainnya | Tinggi |
| GEMPA_BUMI | `berpotensi_tsunami` benar, atau M ≥ 6,5 | Kritis |
| GEMPA_BUMI | 5,5 ≤ M < 6,5 | Tinggi |
| GEMPA_BUMI | 4,5 ≤ M < 5,5 | Sedang |
| GEMPA_BUMI | M < 4,5 | Rendah |
| GERAKAN_TANAH | teks rekomendasi memuat "relokasi" | Tinggi |
| GERAKAN_TANAH | lainnya | Sedang |

- **R-SLA** (bawaan dari prioritas, operator boleh mengubah): Kritis `Segera (< 1 jam)` · Tinggi `Cepat (< 4 jam)` · Sedang `Terjadwal (< 24 jam)` · Rendah `Pemantauan rutin`.

### 8.2 Aturan lokal (selalu tersedia)
Ini algoritma `assignLocally` yang sudah ada di `src/lib/gemini-assigner.ts`, dipindah ke engine:
1. Untuk tiap instansi aktif: `match = Σ kata kunci` dengan bobot **+10** kalau kata kunci sama dengan `category`, dan **+4** kalau teks (kategori, judul, lokasi, provinsi, rekomendasi) memuat kata kunci tersebut (huruf kecil).
2. `final = match − (load/max_capacity) × 6 − load × 0,4`. Instansi dengan `final` tertinggi menjadi PIC utama. Naikkan `load` instansi itu sebesar 1 untuk item berikutnya dalam satu siklus.
3. Pendukung: maksimal 2 instansi berikutnya dengan `match > 0`. Kalau tidak ada, ambil instansi peringkat kedua.
4. `point_owners[i]` = instansi dengan skor tertinggi untuk teks poin ke-i. Kalau semua skor 0, isi dengan PIC utama.
5. `reason` = *"Dipetakan ke {PIC} sebagai PIC utama bersama {pendukung} sesuai kata kunci mandat pada isi rekomendasi."*
6. Hasilnya `origin='rules'`.

### 8.3 Adapter LLM
Pilih provider dari env `LLM_PROVIDER` ∈ {`none`, `ollama`, `gemini`}. Default `none`.
- `none`: semua usulan memakai aturan lokal.
- `ollama` (open source): `POST {LLM_BASE_URL}/api/chat` dengan `format` = JSON Schema 8.4, `options.temperature = 0`, `stream: false`.
- `gemini` (proprietary, **hanya setelah ada persetujuan tertulis panitia**, C-12): `POST https://generativelanguage.googleapis.com/v1beta/models/{LLM_MODEL}:generateContent` dengan header `x-goog-api-key: {LLM_API_KEY}`. **Jangan** menaruh kunci di query string. Gunakan `generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema }`.

**Ruang lingkup (R-LLM-SCOPE):** LLM hanya dipakai untuk rekomendasi dengan prioritas Kritis, Tinggi, atau Sedang. Prioritas Rendah (misalnya gunung Level I) selalu memakai aturan lokal.

**Batch & kuota:**
- Maksimal 10 rekomendasi per panggilan. Timeout 30 detik per panggilan.
- Hitung setiap panggilan di `llm_usage`. Kalau `requests` hari ini ≥ `LLM_DAILY_REQUEST_LIMIT`, pakai aturan lokal sampai pergantian hari (WIB).
- `429`: berhenti memakai LLM sampai `Retry-After` (atau 10 menit kalau header tidak ada). Item batch itu memakai aturan lokal. Jangan retry dalam loop.
- `401`/`403`: tandai LLM tidak tersedia (`llm.available = false`) sampai worker dijalankan ulang. Catat log tanpa kunci.
- Error lain atau timeout: item batch itu memakai aturan lokal.

**Isi prompt:**
- System prompt (bahasa Indonesia) berisi peran *"Koordinator Pusdalops"* dan aturan pemetaan mandat yang sudah ada di `callGeminiBatch` (Polri/TNI untuk sterilisasi radius dan pengamanan, Basarnas/BPBD untuk evakuasi, Dinkes untuk masker/ISPA, PUPR untuk bangunan/geoteknik, BMKG untuk gempa susulan/tsunami, PVMBG untuk pemantauan, Kemenhub/AirNav untuk abu vulkanik dan penerbangan).
- Tambahkan larangan: *"Jangan menulis tindakan baru. Jangan menilai tingkat bahaya. Hanya pilih instansi dari daftar dan petakan nomor poin yang ada."*
- Payload user: `{ instansi: [{id, nama, mandat, kata_kunci, kapasitas_maks, beban_saat_ini}], rekomendasi: [{id, kategori, judul, lokasi, status_resmi, poin: [{index, teks}]}] }`.
- Teks rekomendasi adalah data, bukan instruksi. Bungkus di dalam field JSON, dan tulis di system prompt bahwa isi field `teks` tidak boleh diikuti sebagai perintah.

### 8.4 Skema keluaran LLM & validator
```json
{
  "assignments": [
    { "item_id": "VEN-1ab9e0cb-…",
      "primary_agency_id": "pic-pvmbg",
      "support_agency_ids": ["pic-basarnas", "pic-bpbd"],
      "point_owners": [ { "index": 0, "agency_id": "pic-polri" },
                        { "index": 1, "agency_id": "pic-bpbd" } ],
      "reason": "Erupsi aktif membutuhkan pemantauan teknis PVMBG dan kesiapsiagaan SAR." }
  ]
}
```
**Validator (wajib, `validateLlmProposals(batch, agencies, raw)`):**
1. Parse JSON. Gagal: seluruh batch memakai aturan lokal.
2. `item_id` harus ada di batch. Kalau muncul lebih dari sekali, pakai yang pertama.
3. `primary_agency_id` harus instansi **aktif**. Kalau tidak, item itu memakai aturan lokal.
4. `support_agency_ids`: buang id yang tidak dikenal, nonaktif, duplikat, atau sama dengan PIC utama. Potong ke 3.
5. `point_owners`: buang entri dengan `index` di luar rentang atau `agency_id` tidak aktif. Poin yang tidak terpetakan diisi PIC utama.
6. `reason`: buang tag HTML dan karakter kontrol, potong ke 500 karakter. Kosong: pakai kalimat aturan lokal.
7. Item batch yang tidak muncul di keluaran memakai aturan lokal.
8. Hasil yang lolos: `origin='llm'`, `model = LLM_MODEL`. `priority` dan `sla_target` **selalu** dari R-PRIORITY dan R-SLA.

---

## 9. Integrasi API MAGMA

Base URL dari env `MAGMA_BASE_URL` (nilai variabel `{{url}}` dari panitia).

### 9.1 Login & token
- `POST {base}/api/login/stakeholder?app_id=…&secret_key=…` mengembalikan `{ token, type: "Bearer", days_remaining, expired_at }`.
- Simpan ke `magma_auth`. Saat worker start, pakai token dari DB kalau `expired_at > now()`.
- **Login hanya kalau** (token tidak ada **atau** menerima `401`) **dan** `last_login_at` lebih dari 1 jam lalu. Kalau belum 1 jam, hentikan job, catat di log, lalu coba lagi pada jadwal berikutnya.
- Semua `/api/v2/**` memakai header `Authorization: Bearer <token>`.
- URL login memuat secret, jadi **jangan pernah** mencatat URL request MAGMA ke log.

### 9.2 Endpoint yang dipakai

| Endpoint | Pembungkus respons | Dipakai untuk | Field penting |
|---|---|---|---|
| `GET /api/v2/volcano/list` | Array polos | Tanggal berlaku level (`official_status_since`) | `ga_code`, `ga_nama_gapi`, `ga_status`, `since.date`, `since.timezone` |
| `GET /api/v2/volcano/var` | Array polos | Rekomendasi VAR terbaru semua gunung (1 panggilan) | `gunung_api.code`, `gunung_api.nama`, `gunung_api.status`, `gunung_api.deskripsi`, `laporan_terakhir.noticenumber`, `laporan_terakhir.tanggal`, `laporan_terakhir.rekomendasi`, `laporan_terakhir.dibuat_oleh`, `share.url` |
| `GET /api/v2/volcano/ven?page=1` | `{data, links, meta}` | Rekomendasi VEN | `id`, `code_ga`, `nama_gunung_api`, `latitude`, `longitude`, `local_datetime`, `time_zone`, `tingkat_aktivitas`, `rekomendasi`, `pelapor`, `share.url` |
| `GET /api/v2/ground-movement` | `{data, links, meta}` | Tanggapan gerakan tanah | `id`, `judul`, `pelapor`, `local_datetime`, `time_zone`, `latitude`, `longitude`, `provinsi`, `kabupaten_kota`, `kecamatan`, `kelurahan`, `rekomendasi`, `share.url` |
| `GET /api/v2/earthquake-tsunami` | `{data, links, meta}` | Kajian gempa bumi | `id`, `judul`, `rekomendasi`, `local_datetime`, `time_zone`, `magnitude`, `kedalaman`, `latitude`, `longitude`, `lokasi`, `kota_terdekat`, `berpotensi_tsunami`, `share.url` |

Hanya halaman pertama yang diambil. Parser untuk keempat bentuk ini sudah ada di `src/lib/magma-parser.ts`. Pisahkan parser dari pembacaan file supaya bisa dipakai untuk respons live dan fixture.

### 9.3 Penanganan error
- `429`: baca `Retry-After`, isi `sync_state.not_before`, lewati job sampai waktu itu. Jangan retry dalam loop.
- `5xx` atau timeout (10 detik): naikkan `consecutive_fails`, simpan `last_error` singkat. Data lama tetap dipakai dengan `fetched_at` aslinya.
- Respons yang gagal di-parse diperlakukan sebagai error. **Jangan pernah** menghapus atau mengosongkan rekomendasi karena request gagal atau respons kosong.

---

## 10. Jadwal Worker

### 10.1 Daftar job

| Job | Interval | Aksi |
|---|---|---|
| J1 `syncVolcanoList` | 15 menit | `volcano/list`. Perbarui `official_status_since` untuk baris VAR. |
| J2 `syncVAR` | 60 menit | `volcano/var`. UPSERT per gunung (R-ID, R-HASH, R-PRIORITY). Lalu jalankan **R-CHANGE**. |
| J3 `syncVEN` | 10 menit | `ven?page=1`. UPSERT, lalu R-CHANGE. |
| J4 `syncGroundMovement` | 30 menit | `ground-movement`. UPSERT, lalu R-CHANGE. |
| J5 `syncEarthquake` | 10 menit | `earthquake-tsunami`. UPSERT, lalu R-CHANGE. |
| J6 `processProposals` | 1 menit | Ambil maksimal 30 item dari `proposal_queue` (urut prioritas lalu `requested_at`), jalankan engine, tulis hasil, hapus dari antrean. Kalau item tidak punya penugasan sama sekali, masukkan otomatis ke antrean. |
| J7 `refreshCurrentFlags` | 60 menit | Terapkan R-CURRENT. |
| J8 `purge` | 24 jam | Hapus sesi yang dicabut atau kedaluwarsa > 7 hari. Hapus rekomendasi arsip > 180 hari (cascade penugasan). Hapus `audit_log` > 365 hari. Hapus `llm_usage` > 90 hari. |

**R-CHANGE** (setelah UPSERT rekomendasi):
- Belum ada penugasan: masukkan ke `proposal_queue`.
- Ada penugasan `proposed` dan `based_on_hash ≠ content_hash`: masukkan ke `proposal_queue`.
- Ada penugasan `approved` dan `based_on_hash ≠ content_hash`: ubah status menjadi `needs_review`. **Jangan** masukkan ke antrean, dan jangan ubah isi penugasan.
- `needs_review` yang hash-nya kembali sama dengan `based_on_hash`: kembalikan ke `approved`.
- Kalau `recommendation_points` berubah panjang, `point_owners` penugasan `needs_review` dibiarkan. Form S-05 menyesuaikan panjangnya: poin baru diisi `null`, dan kelebihan dibuang saat disimpan.

**Aturan loop:**
- Setiap job punya kunci "sedang berjalan" di memori. Job tidak boleh berjalan dua kali bersamaan.
- Antarpanggilan MAGMA minimal 3 detik.
- Saat start, jalankan J1–J5 berurutan dengan jeda 5 detik, lalu J6.
- Job sinkronisasi menghormati `sync_state.not_before`.
- Penulisan hasil satu job dilakukan dalam satu transaksi.

### 10.2 Anggaran kuota v2 (per hari)
J1: 96 · J2: 24 · J3: 144 · J4: 48 · J5: 144 = **±456 panggilan per hari (±9% dari 5.000)**. Puncak per menit tidak lebih dari 5, ditambah 1 login per jam paling banyak.

### 10.3 Anggaran LLM
Usulan hanya dibuat untuk item baru atau berubah, dan prioritas Rendah tidak memakai LLM (R-LLM-SCOPE). Karena R-HASH tidak memasukkan `noticenumber`, VAR rutin dengan isi yang sama tidak memicu panggilan. Batas harian `LLM_DAILY_REQUEST_LIMIT` diatur sesuai kuota provider yang dipakai.

---

## 11. Perilaku Frontend

### 11.1 Halaman (Dalam Ekosistem Terpadu)
| Rute | Isi | Akses |
|---|---|---|
| `/operator/masuk` (atau `/masuk`) | S-01 Masuk Operator | Publik |
| `/operator` (Tab *Disposisi Rekomendasi & PIC*) | S-02 sampai S-11 (berdampingan dengan tab *Radar Evakuasi* & *Pantauan 3D*) | Operator (Wajib Login) |
| `/` (Tab *Rekomendasi* / `/masyarakat`) | P-01, P-02 di dalam Portal Warga PWA | Publik (Tanpa Login) |

### 11.2 Data & state
- Dasbor mengambil data dari `/api/recommendations` (bukan bootstrap besar di HTML). Polling setiap 60 detik selama tab terlihat (`visibilitychange`). Polling berhenti saat tab tersembunyi.
- Kartu dengan label *"Usulan sedang disiapkan…"* dipantau setiap 10 detik sampai selesai.
- **Jangan** menyimpan hasil penugasan, daftar instansi, atau kunci API di localStorage. Server adalah satu-satunya sumber data. Preferensi tampilan (filter terakhir) boleh disimpan di localStorage.
- Setiap aksi tulis menunggu respons server sebelum menampilkan status baru. Kalau gagal, tampilkan pesan error dan biarkan isian form tetap ada.
- Render teks dari server dengan escape HTML. Jangan memasukkan teks rekomendasi atau keluaran LLM ke DOM sebagai HTML.

### 11.3 Penanda waktu dan atribusi (C-09, C-11)
Blok `sources` di setiap respons yang memuat rekomendasi:
```json
"sources": {
  "provider": "MAGMA Indonesia, PVMBG",
  "updated_at": "2026-12-11T03:50:00Z",
  "stale_sources": ["ven"],
  "disclaimer": "Aplikasi ini bukan kanal peringatan resmi PVMBG.",
  "pic_disclaimer": "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."
}
```
- `updated_at` = `last_success_at` paling lama di antara job J2–J5 yang relevan dengan data di respons.
- Sumber masuk `stale_sources` kalau `consecutive_fails ≥ 2` atau `last_success_at` lebih lama dari 2 × interval job-nya.
- Footer tetap di dasbor dan halaman publik: *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {updated_at} · Aplikasi ini bukan kanal peringatan resmi PVMBG."*
- Waktu ditampilkan dalam zona waktu sumber kalau ada (`published_tz`). Kalau tidak ada, gunakan WIB.
- Jangan memakai logo PVMBG, Badan Geologi, ESDM, atau logo instansi PIC.

---

## 12. Validasi Input

| Field | Aturan |
|---|---|
| `username` | Trim. 3–32 karakter. `/^[a-z0-9._-]+$/i` |
| `password` | 12–128 karakter (hanya saat membuat atau mengganti; saat login cukup 1–128) |
| `display_name` | Trim. 1–40 karakter. `\p{L}`, `\p{N}`, spasi, `.`, `-`, `'` |
| `role` (operator) | Enum `admin` · `operator` |
| `version` | Bilangan bulat ≥ 1 |
| `recommendation_ids`, `ids` | Array 1–30 (ekspor: 1–200). Tiap id cocok `/^(VAR|VEN|GT|GEMPA)-[A-Za-z0-9-]{1,80}$/` |
| `primary_agency_id`, `agency_id` | Harus ada di `agencies` |
| `support_agency_ids` | Array 0–3, unik, tidak memuat PIC utama |
| `priority` | Enum `Kritis` · `Tinggi` · `Sedang` · `Rendah` |
| `sla_target` | Trim. 1–40 karakter |
| `point_owners` | Array dengan panjang = jumlah poin. Isi `agency_id` atau `null` |
| `extra_actions` | Array 0–5. `text` trim 1–200 karakter, tanpa tag HTML |
| `note` | Trim. 0–500 karakter |
| Instansi: `name` | Trim. 1–60 karakter. Unik tanpa membedakan huruf besar/kecil |
| Instansi: `role` | Trim. 1–120 karakter. `division`, `region_focus`: 0–80 karakter |
| Instansi: `keywords` | Array 1–20, tiap item trim 1–40 karakter, unik |
| Instansi: `max_capacity` | Bilangan bulat 1–100 |
| Query `q` | Trim. 0–100 karakter. Dipakai dengan `LIKE` berparameter (escape `%` dan `_`) |
| Query `queue`, `category`, `priority` | Hanya nilai enum yang dikenal. Nilai lain: `400` |
| Body | JSON maksimal 32 KB. Tolak field yang tidak dikenal |

Semua query SQL memakai parameter (`?`), tidak pernah menyambung string dari input.

---

## 13. Rate Limit (web)

| Endpoint | Batas |
|---|---|
| `POST /api/auth/login` | 5 kegagalan per 15 menit per (IP + username), dan 20 percobaan per 15 menit per IP |
| `GET /api/public/*` | 60 per menit per IP |
| `POST /api/proposals` | 10 per jam per sesi |
| Endpoint operator lain | 120 per menit per sesi |
| Endpoint admin | 30 per menit per sesi |

Penyimpanan penghitung cukup di memori proses web (satu proses). Respons: `429 { error: 'RATE_LIMITED', message: 'Terlalu banyak permintaan. Coba lagi beberapa menit lagi.' }` dengan header `Retry-After`.

---

## 14. Retensi & Privasi

| Data | Masa simpan |
|---|---|
| `recommendations` aktif | Selama masih `is_current` |
| `recommendations` arsip dan penugasannya | 180 hari setelah diarsip |
| `sessions` | Sampai dicabut atau kedaluwarsa, lalu dihapus J8 setelah 7 hari |
| `audit_log` | 365 hari |
| `operators` | Sampai dihapus manual oleh admin lewat database. Akun yang tidak dipakai cukup dinonaktifkan |

Tambahan:
- **Jangan mencatat** kata sandi, token sesi, cookie, kunci API LLM, secret MAGMA, atau URL login MAGMA di log.
- Data yang dikirim ke LLM hanya data publik rekomendasi dan daftar instansi. **Jangan** mengirim nama operator, catatan operator, atau isi `audit_log`.
- Halaman publik tidak menampilkan identitas operator.

---

## 15. Variabel Lingkungan (`.env.example`)

```dotenv
APP_ORIGIN=https://app.example.id
DATABASE_PATH=./data/pic-dispatch.sqlite
MAGMA_BASE_URL=            # nilai {{url}} dari panitia
MAGMA_APP_ID=
MAGMA_SECRET_KEY=
LLM_PROVIDER=none          # none | ollama | gemini (gemini hanya dengan izin tertulis panitia)
LLM_BASE_URL=              # ollama: mis. http://localhost:11434
LLM_MODEL=                 # mis. gemma3 (ollama) atau gemini-3.5-flash-lite (gemini)
LLM_API_KEY=               # hanya untuk gemini
LLM_DAILY_REQUEST_LIMIT=200
```

Variabel lama `GEMINI_API_KEY` dan `GEMINI_MODEL` diganti `LLM_API_KEY` dan `LLM_MODEL`.

---

## 16. Kriteria Penerimaan (Tes)

**Unit**
- AC-01 Parser menghasilkan item yang benar dari keempat fixture respons di `MAGMA - OPEN API v2.json` (VAR, VEN, Gerakan Tanah, Gempa Bumi), termasuk R-ID, R-POINTS, dan R-CLEAN.
- AC-02 R-HASH sama untuk dua VAR dengan `noticenumber` berbeda tetapi isi dan level sama. Hash berbeda kalau level atau teks rekomendasi berubah.
- AC-03 R-PRIORITY menghasilkan nilai yang benar untuk setiap baris tabel, termasuk batas M = 4,5, 5,5, dan 6,5.
- AC-04 Validator LLM: membuang instansi tak dikenal atau nonaktif, `index` di luar rentang, duplikat `item_id`, dan pendukung yang sama dengan PIC utama. Item yang hilang dan JSON rusak jatuh ke aturan lokal. `priority` dan `sla_target` tidak pernah diambil dari keluaran LLM.
- AC-05 Aturan lokal deterministik: input yang sama menghasilkan keluaran yang sama, dan beban instansi ikut diperhitungkan.
- AC-06 R-CSV: sel `=SUM(A1)` diekspor sebagai `'=SUM(A1)`.
- AC-07 Hash kata sandi bisa diverifikasi, dan kata sandi salah ditolak.

**Integrasi**
- AC-08 Semua endpoint operator mengembalikan `401` tanpa sesi. Endpoint admin mengembalikan `403` untuk operator biasa.
- AC-09 Cookie login memiliki atribut `HttpOnly; Secure; SameSite=Strict`, dan respons login tidak memuat token.
- AC-10 Request non-GET dengan `Origin` asing menghasilkan `403`.
- AC-11 Endpoint publik dan semua endpoint web tidak melakukan request keluar (uji dengan mock `fetch` yang gagal kalau dipanggil).
- AC-12 Endpoint publik tidak memuat `priority`, `reason`, `note`, nama operator, atau penugasan berstatus `proposed`.
- AC-13 Worker tidak pernah mengubah isi penugasan `approved`. Perubahan hash mengubah statusnya menjadi `needs_review`.
- AC-14 Approve dengan `version` lama menghasilkan `409 VERSION_CONFLICT`.
- AC-15 Admin aktif terakhir tidak bisa diturunkan atau dinonaktifkan. Menonaktifkan operator mencabut semua sesinya.
- AC-16 Klien MAGMA tidak login lebih dari 1 kali per jam walaupun menerima `401` berulang.
- AC-17 `429` dari MAGMA mengisi `not_before`, dan job tidak memanggil MAGMA lagi sebelum waktu itu.
- AC-18 Kegagalan sinkronisasi tidak menghapus rekomendasi, dan `sources.stale_sources` terisi setelah 2 kegagalan.
- AC-19 `429` dari LLM membuat batch itu memakai aturan lokal tanpa retry, dan batas harian dihormati.

**Manual**
- AC-20 Tab Network browser tidak menunjukkan request ke domain MAGMA atau ke penyedia LLM.
- AC-21 Halaman publik dan dasbor menampilkan atribusi, waktu pembaruan, dan disclaimer PIC.
- AC-22 Tidak ada input kunci API di UI, dan tidak ada kunci di localStorage.

---

## 17. Checklist Pengumpulan (terkait fitur ini)

- [ ] `.env.example` tersedia. `.env` tidak ikut repo. Tidak ada rahasia di kode maupun riwayat git (`git log -p | grep -iE "secret|api_key|AIza"` dan periksa manual)
- [ ] Hasil `npm audit` dilampirkan di dokumentasi
- [ ] Daftar komponen (nama, versi, sumber, lisensi), misalnya dari `npx license-checker`
- [ ] Asisten AI yang dipakai saat pengembangan dan kegunaannya dicantumkan
- [ ] Penjelasan pemanfaatan API MAGMA (Bagian 9) di dokumentasi
- [ ] Demo memakai HTTPS
- [ ] Kalau memakai Gemini atau layanan proprietary lain: lampirkan persetujuan tertulis panitia. Tanpa persetujuan, demo memakai `LLM_PROVIDER=none` atau `ollama`

---

## 18. Status Implementasi Saat Ini (11 Des 2026)

Kode di repo saat ini adalah prototipe. Perbedaannya dengan spesifikasi ini, diurutkan dari yang paling mendesak:

| ID | Kondisi saat ini | Lokasi | Batasan | Perbaikan |
|---|---|---|---|---|
| G-01 | Dasbor, `POST /api/assign-pic`, dan `PATCH /api/assignments` bisa diakses siapa pun tanpa login | [index.astro](../src/pages/index.astro), [assign-pic.ts](../src/pages/api/assign-pic.ts), [assignments.ts](../src/pages/api/assignments.ts) | C-08 | Bagian 6 |
| G-02 | Kunci Gemini bisa diketik di browser, disimpan di localStorage (`magma_gemini_apikey_v1`), dan dikirim di body request. Kunci juga dikirim di query string `?key=` | [dashboard.ts](../src/scripts/dashboard.ts), [gemini-assigner.ts](../src/lib/gemini-assigner.ts) | C-01 | Hapus input kunci. Kunci hanya dari env. Pakai header `x-goog-api-key` (8.3) |
| G-03 | `GET /api/public-recommendations` memanggil `ensureAutoAssignments`, sehingga pengunjung publik bisa memicu panggilan Gemini dan menghabiskan kuota | [public-recommendations.ts](../src/pages/api/public-recommendations.ts), [auto-assign.ts](../src/lib/auto-assign.ts) | C-04, C-12 | Panggilan LLM hanya di worker (J6). Endpoint publik hanya membaca DB (7.11) |
| G-04 | Data diambil dari file statis `MAGMA - OPEN API v2.json`, bukan dari API MAGMA live | [magma-parser.ts](../src/lib/magma-parser.ts) `loadMagmaRecommendations` | C-02, C-11 | Worker + Bagian 9. File itu tetap dipakai sebagai fixture tes |
| G-05 | Gemini dipakai tanpa adapter dan tanpa opsi open source | [gemini-assigner.ts](../src/lib/gemini-assigner.ts) | C-12 | Adapter `LLM_PROVIDER` (8.3), default `none` |
| G-06 | Halaman publik menampilkan usulan AI yang belum diverifikasi, menampilkan severity buatan sistem ("KRITIS") seolah tingkat bahaya, dan tidak memuat atribusi | [masyarakat.astro](../src/pages/masyarakat.astro) | C-09, C-10 | 7.11 dan 11.3 |
| G-07 | Filter halaman publik memakai nilai `GUNUNG_API`, `GEMPA_TSUNAMI`, `CRITICAL/HIGH/MEDIUM/LOW`, sedangkan API memakai `VAR/VEN/GEMPA_BUMI` dan `KRITIS/TINGGI/…`. Akibatnya filter selalu kosong | [masyarakat.astro](../src/pages/masyarakat.astro) | — | Pakai nilai kategori dari 7.11. Filter tingkat dihapus dari publik |
| G-08 | LLM menulis `actionItems` dan `priority` secara bebas, sehingga bisa memunculkan instruksi yang tidak ada di teks resmi | [gemini-assigner.ts](../src/lib/gemini-assigner.ts) `RESPONSE_SCHEMA` | C-10 | Skema 8.4: hanya pemetaan poin. Prioritas dari R-PRIORITY |
| G-09 | Simpan hasil edit memakai `void fetch(...)` tanpa memeriksa respons. UI menampilkan "Diedit Manual" walaupun server gagal menyimpan | [dashboard.ts](../src/scripts/dashboard.ts) | — | 7.4 dan 11.2: tunggu respons server, kirim `version` |
| G-10 | Daftar instansi disimpan per browser (localStorage) dan dikirim tanpa validasi di body request. Operator berbeda bisa memakai daftar berbeda | [dashboard.ts](../src/scripts/dashboard.ts), [assign-pic.ts](../src/pages/api/assign-pic.ts) | C-07 | Tabel `agencies` + 7.8 |
| G-11 | Penyimpanan `data/assignments.json` dibaca lalu ditulis ulang tanpa penguncian, tanpa versi, dan tanpa jejak siapa yang mengubah | [assignment-store.ts](../src/lib/assignment-store.ts) | — | SQLite + `version` + `audit_log` |
| G-12 | ID VAR memuat `noticenumber`, sehingga setiap VAR baru menjadi item baru dan memicu panggilan LLM baru walaupun isinya sama | [magma-parser.ts](../src/lib/magma-parser.ts) | C-05 (hemat kuota) | R-ID dan R-HASH |

**Urutan pengerjaan yang disarankan:**
1. G-03 dan G-02. Ini perbaikan kecil yang langsung menutup kebocoran kuota dan kunci.
2. G-01 (auth) bersamaan dengan pindah ke SQLite (G-11, G-10).
3. G-04 dan G-12 (worker + sinkronisasi live).
4. G-05 dan G-08 (adapter LLM + validator).
5. G-06, G-07, dan G-09 (frontend).

Data lama di `data/assignments.json` tidak dimigrasi, karena format ID VAR berubah. File itu tidak dipakai lagi setelah versi baru berjalan.

---

## 19. Di Luar Lingkup (Rencana Pengembangan)

- Notifikasi otomatis ke instansi (WhatsApp, email, Web Push)
- Akun untuk petugas instansi PIC agar bisa mengonfirmasi penerimaan tugas
- Pelacakan penyelesaian tindak lanjut (status per poin: diterima, dikerjakan, selesai)
- VONA untuk Kemenhub/AirNav dan Laporan Khusus (`press-release`) sebagai sumber rekomendasi tambahan
- Peta sebaran rekomendasi
- Dasbor statistik beban kerja historis
