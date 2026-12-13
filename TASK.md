# TASK.md — Master Backlog & Pelacak Sinkronisasi GitHub Issues (**VULKAS**)

**Aplikasi:** **VULKAS** (*Volcanic Unified Location, Knowledge, Alert & Simulation*)  
**Kompetisi:** MAGMA API Hackathon 2026 (Batas Pengumpulan: Sebelum 14 Desember 2026)  
**Tim:** 4 Developer menggunakan **Antigravity** (Eksekusi via Container Podman/Docker — **tanpa Bun lokal di host**)

---

## Panduan Singkat & Aturan Wajib Tim / AI Agent

1. **Aturan Branch Git:**
   - `main` → **Khusus Deploy / Rilis Produksi.** Dilarang commit atau merge fitur langsung ke `main`.
   - `dev` → **Branch Integrasi Development.** Setiap task wajib dibuatkan branch sendiri dari `dev` (sesuai nama `Branch` di bawah) dan di-PR/merge kembali ke `dev`.
2. **Status Checkbox (Wajib Diupdate Agent Sebelum Commit):**
   - `- [ ]` = **Todo** (belum diambil)
   - `- [-]` = **In Progress** (sedang dikerjakan)
   - `- [x]` = **Done** (selesai, tes lulus di container, siap/sudah masuk `dev`)
3. **Sinkronisasi Otomatis ke GitHub Issues:**
   - Setiap perubahan `TASK.md` yang di-push ke `dev`/`main` otomatis membuat/memperbarui GitHub Issues lewat `.github/workflows/sync-task-issues.yml` dan menulis balik nomor `#Issue` ke file ini.
   - Uji pratinjau lokal kapan saja tanpa Bun: `node scripts/sync-issues.mjs --dry-run`.
   - **Penting:** Pertahankan pola baris judul `### - [ ] RADAR-03: ...` dan baris metadata `- **Epic:** ...` agar sinkronisasi otomatis tetap berjalan mulus.

---

## Format ID & Penanggung Jawab

- **Format ID:** `PREFIX-NN` per kelompok: `SETUP` (fondasi), `CORE` (backend bersama), `RADAR` (Radar Evakuasi), `CIRCLE` (Lingkar Keluarga), `PIC` (Disposisi PIC), `SIM` (Simulasi 3D), `FINAL` (integrasi & pengumpulan), `PLUS` (stretch).
- **Format branch & commit:** `feat/RADAR-03-nama-singkat`, pesan commit `feat(RADAR-03): ringkasan (Closes #N)`.
- **Owner:** `Dev-A` s/d `Dev-D` (label GitHub `dev-a`..`dev-d`). Ganti dengan nama asli tim di tabel di bawah dan di baris `**Owner:**` bila perlu; owner hanya penanda, siapa pun boleh membantu bila rekannya terblokir.

| Owner | Jalur Fitur Utama | Task Fondasi yang Dipegang |
| :--- | :--- | :--- |
| **Dev-A** | `RADAR-01..08` Radar Evakuasi & Alarm Level IV | `SETUP-01,02,03` (monorepo & container), `CORE-04` (sync worker), `CORE-06` (SSE hub) |
| **Dev-B** | `CIRCLE-01..09` Lingkar Aman Keluarga | `SETUP-04` (shared geo), `CORE-01` (MAGMA client + lock login), `CORE-02` (snapshot), `CORE-07` (middleware keamanan) |
| **Dev-C** | `PIC-01..08` Disposisi Rekomendasi & PIC | `SETUP-05,06` (Prisma & seed), `CORE-03` (extractor + LLM), `CORE-05` (risk engine), `CORE-08` (auth operator) |
| **Dev-D** | `SIM-01..08` Simulasi Gunung Api 3D | `SETUP-07,08` (design system & shell UI) |

## Alur Paralel 4 Orang (Agar Tidak Ada yang Menganggur)

```text
Gerbang 0 (±30–45 menit, Dev-A saja):  SETUP-01 monorepo skeleton -> merge ke dev
        |   Selama menunggu, Dev-B/C/D baca docs spesifikasi jalurnya dan baca TASK miliknya.
        v
Gelombang 1 (4 orang PARALEL, semua hanya butuh SETUP-01):
  Dev-A: SETUP-02 container dev  -> SETUP-03 container prod
  Dev-B: SETUP-04 shared geo     -> CORE-02 snapshot Postman
  Dev-C: SETUP-05 Prisma schema  -> SETUP-06 seed & admin CLI
  Dev-D: SETUP-07 shadcn design system -> SETUP-08 shell portal & footer atribusi
        v
Gelombang 2 (core backend, tiap orang paham area sendiri):
  Dev-B: CORE-01 MAGMA client (butuh SETUP-04,05)  -> CORE-07 middleware keamanan
  Dev-C: CORE-03 extractor + LLM (butuh SETUP-04,05)
  Dev-A: CORE-06 SSE hub (butuh SETUP-02)  -> CORE-04 sync worker (butuh CORE-02, CORE-03)
  Dev-D: mulai SIM-* bagian UI statis / layout (butuh SETUP-08) sambil menunggu API
        v
Gelombang 3: CORE-05 risk engine (Dev-C) & CORE-08 auth operator (Dev-C) selesai
        v
Gelombang 4 (4 JALUR PENUH PARALEL, masing-masing domain sendiri):
  Dev-A: RADAR-01..08 | Dev-B: CIRCLE-01..09 | Dev-C: PIC-01..08 | Dev-D: SIM-01..08
        v
Gelombang 5 (bersama): FINAL-01..05, lalu PLUS-* bila waktu masih ada
```

**Aturan agar tidak bentrok merge:**
1. Satu orang satu folder jalur: `apps/api/src/routes/<jalur>/`, `apps/web/src/components/<jalur>/`. Jangan edit file jalur orang lain tanpa koordinasi.
2. File bersama (`schema.prisma`, `packages/shared`, `unified_api_contract.md`) hanya diubah lewat task `SETUP-*`/`CORE-*` pemiliknya, atau dengan PR kecil terpisah ke `dev` lalu semua orang `git pull`.
3. Merge ke `dev` sering dan kecil (satu task = satu PR), lalu rekan lain `git pull origin dev` sebelum mulai task baru.

## Ringkasan Peta Fase

| Fase | Rentang Task | Fokus Utama |
| :--- | :--- | :--- |
| **Fase 0 — Setup & Fondasi** | `SETUP-01` s/d `SETUP-08` | Monorepo, Container, Prisma Schema, Design System `shadcn/ui`, Layout Dasar |
| **Fase 1 — Core Shared Backend** | `CORE-01` s/d `CORE-08` | Klien MAGMA (Lock Login 1x/Jam), Snapshot, Extractor/LLM, Risk Engine, SSE, Auth |
| **Fase 2 Jalur A — Radar Evakuasi** | `RADAR-01` s/d `RADAR-08` | Lokasi & Kerentanan Warga, Alarm Sirene Level IV, Anti-Status-Basi, Peta Radar & Drill |
| **Fase 2 Jalur B — Lingkar Keluarga** | `CIRCLE-01` s/d `CIRCLE-09` | Kode Keluarga, Verifikasi Pindah HP, Titik Tetap, Check-in, Offline IndexedDB |
| **Fase 2 Jalur C — Disposisi PIC** | `PIC-01` s/d `PIC-08` | Pemecah Poin Rekomendasi, Usulan PIC AI/Rules, Review/Edit Operator, Halaman Publik |
| **Fase 2 Jalur D — Simulasi 3D** | `SIM-01` s/d `SIM-08` | Terrain 3D 69 Gunung, Zona Bahaya, Replay & Kolom Abu 3D, CCTV/Seismik/Cuaca |
| **Fase 3 — Integrasi & Kepatuhan** | `FINAL-01` s/d `FINAL-05` | PWA, Uji E2E Demo, Audit Keamanan, Lisensi, `README` |
| **Fase 4 — Stretch Goals (Opsional)** | `PLUS-01` s/d `PLUS-03` | Hanya jika `SETUP-01..FINAL-05` sudah 100% beres |

---

## Fase 0 — Setup Fondasi Monorepo, Container, Database, & Design System (`P0`)

### - [x] SETUP-01: Inisialisasi Struktur Monorepo Workspace & File Konfigurasi Dasar
- **Epic:** `epic:setup` | **Owner:** `Dev-A` | **Priority:** `P0` | **Issue:** #58 | **Branch:** `chore/SETUP-01-monorepo-skeleton` | **Depends on:** `-`
- **Referensi Dokumen:** `docs/tech_stack_dan_container.md` (Bagian 2 & 4.3)
- **Tujuan Singkat:** Menyiapkan kerangka dasar folder monorepo (`apps/api`, `apps/web`, `packages/shared`) beserta template `.env.example` yang aman tanpa nilai rahasia.
- **Rincian Pekerjaan:**
  - Buat `package.json` root dengan workspace `["apps/*", "packages/*"]` dan `tsconfig.base.json`.
  - Buat kerangka minimal Hono di `apps/api` (dengan route `GET /api/health`), Astro 5 (`output: 'static'`) di `apps/web`, dan entry TypeScript di `packages/shared`.
  - Buat `.env.example` lengkap beserta komentar panduan alternatif open-source (PostgreSQL & Ollama) sesuai spesifikasi, dan pastikan `.gitignore` mengabaikan `.env` serta artefak build.
- **Kriteria Selesai (Acceptance Criteria):**
  - Struktur folder `apps/api`, `apps/web`, dan `packages/shared` terbentuk rapi tanpa ada satu pun kredensial/secret di dalam kode.
  - `.env.example` memuat seluruh variabel konfigurasi database, MAGMA API, AI adapter, dan VAPID dengan nilai kosong/placeholder aman.

### - [x] SETUP-02: Setup Container Development (`compose.yaml`) untuk Podman & Docker
- **Epic:** `epic:setup` | **Owner:** `Dev-A` | **Priority:** `P0` | **Issue:** #59 | **Branch:** `chore/SETUP-02-dev-containers` | **Depends on:** `SETUP-01`
- **Referensi Dokumen:** `docs/tech_stack_dan_container.md` (Bagian 3.3 & 4.1)
- **Tujuan Singkat:** Memastikan seluruh anggota tim bisa menyalakan server frontend dan backend secara *hot-reload* menggunakan Podman atau Docker tanpa menginstal `bun` di mesin host.
- **Rincian Pekerjaan:**
  - Buat `apps/api/Containerfile` berbasis `docker.io/oven/bun:1-slim` (wajib menginstal `openssl` & `ca-certificates` untuk Prisma).
  - Buat `apps/web/Containerfile` untuk menjalankan dev server Astro (`0.0.0.0:4321`) dan konfigurasi Vite proxy `/api` → `http://api:3000`.
  - Susun `compose.yaml` tanpa field `version:`, memakai named volume untuk `node_modules` agar aman di rootless Podman.
- **Kriteria Selesai (Acceptance Criteria):**
  - Perintah `podman compose up -d --build` (maupun `docker compose`) berhasil menjalankan service `api` dan `web` tanpa error permission.
  - Akses `http://localhost:4321/api/health` berhasil mengembalikan JSON status sehat dari container `api` dalam satu origin.

### - [x] SETUP-03: Setup Container Production (`compose.prod.yaml`) & Gateway Caddy Siap Cloudflare Tunnel
- **Epic:** `epic:setup` | **Owner:** `Dev-A` | **Priority:** `P0` | **Issue:** #60 | **Branch:** `chore/SETUP-03-prod-caddy-gateway` | **Depends on:** `SETUP-02`
- **Referensi Dokumen:** `docs/tech_stack_dan_container.md` (Bagian 3.4 & 4.2)
- **Tujuan Singkat:** Menyiapkan paket container produksi 1-origin menggunakan Caddy 2 yang menyajikan static build Astro sekaligus meneruskan `/api/*` & streaming SSE ke Hono di belakang Cloudflare Tunnel.
- **Rincian Pekerjaan:**
  - Tulis `Caddyfile` yang melayani hasil build statis Astro, me-rewrite `/j/*` ke `/join/index.html` (untuk tautan undangan Lingkar Keluarga), dan me-reverse-proxy `/api/*` ke `api:3000` dengan `flush_interval -1` (anti-buffering SSE).
  - Buat `compose.prod.yaml` dengan multi-stage build `gateway` (`docker.io/library/caddy:2-alpine`) dan `api` (non-root user + healthcheck).
- **Kriteria Selesai (Acceptance Criteria):**
  - `podman compose -f compose.prod.yaml build` berhasil mengompilasi Astro dan membangun image `gateway` serta `api`.
  - Rute `/`, `/api/health`, dan rewrite `/j/K7Q2XM` berjalan mulus melalui port gateway produksi.

### - [x] SETUP-04: Paket Shared Geometri Bola, Generator Kode, & Validasi Dasar (`packages/shared`)
- **Epic:** `epic:setup` | **Owner:** `Dev-B` | **Priority:** `P0` | **Issue:** #61 | **Branch:** `feat/SETUP-04-shared-geo-validators` | **Depends on:** `SETUP-01`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 8.2 & 12), `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 7 & 15.4)
- **Tujuan Singkat:** Menyediakan fungsi matematika geospasial dan validator Zod bersama yang dipakai seragam oleh backend maupun frontend.
- **Rincian Pekerjaan:**
  - Implementasikan fungsi `haversineKm`, `bearingDeg`, pemetaan 8 sektor mata angin (`utara` s/d `barat laut`), `inArc`, `circleRing`, `sectorRing`, dan `gridKey` (~220m: kelipatan `0.002` derajat).
  - Implementasikan `generateCircleCode` (6 karakter alfabet 32 huruf tanpa `I, O, 0, 1`), `normalizeNickname` (`NFKC`, lowercase, trim), dan parser `deviceLabel` dari User-Agent.
  - Buat skema Zod bersama untuk koordinat wilayah Indonesia (`lat: -11.5..6.5`, `lng: 94.5..141.5`), kode gunung PVMBG (`^[A-Z0-9]{2,6}$`), dan enum kerentanan/status.
- **Kriteria Selesai (Acceptance Criteria):**
  - Unit test di container (`bun test`) lulus untuk minimal 5 pasangan koordinat Haversine, batas sudut sektor 45°, normalisasi nama, dan penolakan koordinat di luar Indonesia.

### - [x] SETUP-05: Implementasi Skema Database Prisma Terpadu & Migrasi Awal ke Neon
- **Epic:** `epic:setup` | **Owner:** `Dev-C` | **Priority:** `P0` | **Issue:** #62 | **Branch:** `feat/SETUP-05-unified-prisma-schema` | **Depends on:** `SETUP-01`
- **Referensi Dokumen:** `docs/unified_database_schema.md`
- **Tujuan Singkat:** Mengunci seluruh tabel database dari ke-4 pilar fitur di `apps/api/prisma/schema.prisma` agar tidak terjadi konflik migrasi saat tim bekerja paralel.
- **Rincian Pekerjaan:**
  - Tulis `apps/api/prisma/schema.prisma` lengkap dengan `binaryTargets = ["native", "debian-openssl-3.0.x"]`, `url = env("DATABASE_URL")`, dan `directUrl = env("DIRECT_URL")`.
  - Buat singleton Prisma Client di `apps/api/src/db.ts` dan jalankan migrasi awal ke database pengembangan.
- **Kriteria Selesai (Acceptance Criteria):**
  - `bunx prisma validate` dan `bunx prisma generate` di dalam container `api` berhasil tanpa peringatan error.
  - Seluruh model (Shared MAGMA, Radar Evakuasi, Lingkar Keluarga, dan Disposisi PIC) siap diakses secara *type-safe* dari TypeScript.

### - [x] SETUP-06: Seed Daftar 9 Instansi PIC Bawaan & CLI Pembuat Akun Admin Pertama
- **Epic:** `epic:setup` | **Owner:** `Dev-C` | **Priority:** `P0` | **Issue:** #63 | **Branch:** `feat/SETUP-06-seed-agencies-admin-cli` | **Depends on:** `SETUP-05`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-technical-spec.md` (Bagian 5 & 6.1), `docs/rekomendasi/pic-dispatch-stitch-prompts.md` (Bagian S-07)
- **Tujuan Singkat:** Mengisi data awal 9 instansi penanggung jawab bencana beserta kata kunci mandatnya, serta menyediakan perintah aman untuk membuat akun Admin Pusdalops pertama.
- **Rincian Pekerjaan:**
  - Buat fungsi seed idempotent yang mengisi tabel `agencies` (Polri, Basarnas, BNPB/BPBD, TNI, PVMBG/Badan Geologi, BMKG, Kemenkes/Dinkes, Kementerian PUPR/Pemda, Kemenhub/AirNav) hanya jika tabel masih kosong.
  - Buat script CLI `apps/api/src/scripts/create-admin.ts` untuk membuat/mereset akun `admin` dengan hashing password aman (`Bun.password` Argon2id / `scrypt`) tanpa meninggalkan password di log.
- **Kriteria Selesai (Acceptance Criteria):**
  - Menjalankan seed mengisi tepat 9 instansi aktif lengkap dengan mandat, kapasitas, dan daftar kata kunci.
  - Akun Admin pertama berhasil dibuat lewat container dan tersimpan dalam bentuk hash aman di tabel `operators`.

### - [x] SETUP-07: Setup Tailwind, `shadcn/ui`, & Override Penuh ke Design System **VULKAS**
- **Epic:** `epic:setup` | **Owner:** `Dev-D` | **Priority:** `P0` | **Issue:** #64 | **Branch:** `feat/SETUP-07-shadcn-design-system` | **Depends on:** `SETUP-01`
- **Referensi Dokumen:** `docs/design_system_magma_geohazard_google_stitch.md`, `docs/tech_stack_dan_container.md` (Bagian 3.1)
- **Tujuan Singkat:** Memasang fondasi komponen React `shadcn/ui` di Astro dengan tampilan yang 100% mengikuti identitas visual *Modern Editorial Utility* **VULKAS** (bukan gaya abu-abu bawaan `shadcn`).
- **Rincian Pekerjaan:**
  - Konfigurasi `@astrojs/react`, Tailwind CSS, font `Plus Jakarta Sans`, dan `lucide-react` di `apps/web`.
  - Pasang komponen dasar `shadcn/ui` (`Button`, `Badge`, `Card`, `Dialog`, `Sheet`, `Tabs`, `Select`, `Switch`, `Checkbox`, `Input`, `Sonner/Toast`).
  - Override CSS variables & varian komponen: Midnight Navy `#0F0B2C`, Electric Blue `#303CEC`, Vibrant Yellow `#FED41E`, Danger `#F65A4B`, Safe `#3C8558`, Siaga `#F2994A`, tombol/chip/tab `rounded-full` (`9999px`), kartu `rounded-[24px]`, bottom sheet `rounded-t-[28px]`, serta wrapper `.theme-3d-navy` (tanpa `backdrop-filter: blur`).
- **Kriteria Selesai (Acceptance Criteria):**
  - Build `apps/web` sukses di dalam container dan seluruh komponen dasar tampil dengan tipografi, radius kapsul, serta warna kontras tinggi sesuai Design System.

### - [x] SETUP-08: Komponen Shell Navigasi 2 Portal, Badge Level Resmi, & Footer Atribusi Wajib
- **Epic:** `epic:setup` | **Owner:** `Dev-D` | **Priority:** `P0` | **Issue:** #65 | **Branch:** `feat/SETUP-08-portal-shells-attribution` | **Depends on:** `SETUP-07`
- **Referensi Dokumen:** `docs/brief_ekosistem_aplikasi.md` (Bagian 2 & 4), `docs/design_system_magma_geohazard_google_stitch.md`
- **Tujuan Singkat:** Membuat kerangka halaman bersama untuk Portal Warga (`/`) dan Dashboard Pusdalops (`/operator`) lengkap dengan komponen atribusi wajib anti-diskualifikasi.
- **Rincian Pekerjaan:**
  - Buat komponen `AttributionFooter` (menampilkan *"Sumber: MAGMA Indonesia, PVMBG"*, waktu pembaruan, indikator `LIVE API` / `SNAPSHOT LOKAL`, disclaimer resmi PVMBG, dan opsi tambahan disclaimer PIC — tanpa logo pemerintah).
  - Buat komponen `VolcanoLevelBadge` (4 warna resmi tetap Level I–IV) dan `DrillWarningRibbon` (pita kuning-hitam `#FED41E` / `#0F0B2C` untuk Mode Simulasi Latihan).
  - Buat shell layout Portal Warga (`/` dengan *Floating Pill Bottom Navigation Bar* 4 tab: *Risiko Saya*, *Lingkar Keluarga*, *Peta 3D*, *Rekomendasi*) dan shell layout Dashboard Operator (`/operator` dengan Top Bar `#0F0B2C` & tab *Radar Evakuasi*, *Disposisi Rekomendasi & PIC*, *Pantauan 3D*).
- **Kriteria Selesai (Acceptance Criteria):**
  - Navigasi antar-tab di Portal Warga (mobile & desktop) dan Dashboard Operator tampil rapi, responsif, dan selalu memuat footer atribusi resmi di bagian bawah.

---

## Fase 1 — Core Shared Backend Services (`P0`)

### - [x] CORE-01: Klien HTTP Resmi MAGMA & DB-Persisted Token Lock (Maks. 1x Login/Jam)
- **Epic:** `epic:core-backend` | **Owner:** `Dev-B` | **Priority:** `P0` | **Issue:** #66 | **Branch:** `feat/CORE-01-magma-auth-client` | **Depends on:** `SETUP-04, SETUP-05`
- **Referensi Dokumen:** `docs/Peraturan_MAGMA_API_Hack_2026.pdf` (Hal. 6–7), `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 9)
- **Tujuan Singkat:** Membangun satu-satunya pintu komunikasi ke server API MAGMA dengan pengunci login 1x/jam yang tersimpan di database agar aman dari blokir `429` walau container di-restart.
- **Rincian Pekerjaan:**
  - Pasang whitelist regex untuk seluruh endpoint resmi MAGMA yang dipakai aplikasi; tolak path di luar daftar sebelum request dikirim.
  - Simpan `token`, `expiredAt` (00:00 UTC hari berikutnya), `lastLoginAt`, dan `loginBlockedUntil` di tabel `magma_auth` (`id = 1`).
  - Terapkan *single-flight login promise* di memori + pengecekan `lastLoginAt` di DB (wajib catat `lastLoginAt` **sebelum** menembak `/api/login/stakeholder`).
  - Pastikan error jaringan/login tidak pernah mencetak URL yang mengandung `secret_key` ke log, tangani `429 Retry-After`, dan batasi budget lokal (50 req/menit, 4.800 req/hari).
- **Kriteria Selesai (Acceptance Criteria):**
  - Uji unit/integrasi membuktikan 10 request paralel saat cold-start hanya memanggil endpoint login tepat 1 kali, dan respons `401` di dalam masa < 1 jam tidak memicu login ulang.
  - Tidak ada string `secret_key` atau nilai token Bearer di output log pada skenario sukses maupun gagal.

### - [x] CORE-02: Indeks Mode Snapshot Lokal dari Koleksi Postman & Helper Blok `sources`
- **Epic:** `epic:core-backend` | **Owner:** `Dev-B` | **Priority:** `P0` | **Issue:** #67 | **Branch:** `feat/CORE-02-postman-snapshot-fallback` | **Depends on:** `SETUP-01`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 10 & 11)
- **Tujuan Singkat:** Memastikan aplikasi tetap berjalan 100% menggunakan contoh data resmi dari koleksi Postman apabila kredensial `.env` kosong atau server MAGMA sedang gangguan.
- **Rincian Pekerjaan:**
  - Buat modul pembaca *lazy* terhadap `docs/MAGMA - OPEN API v2 (Public).postman_collection.json` yang mengindeks contoh respons 200 untuk daftar 69 gunung, `status-date`, `var`, `ven`, `vona`, `visual`, `helicorder`, `ground-movement`, `earthquake-tsunami`, `my-location` (khusus koordinat contohnya), dan `map-layer/layers`.
  - Buat pembentuk objek metadata standar `sources` (`provider`, `mode: 'LIVE API' | 'SNAPSHOT LOKAL'`, `updated_at`, `stale`, `stale_sources`, `disclaimer`).
- **Kriteria Selesai (Acceptance Criteria):**
  - Saat `MAGMA_APP_ID` dikosongkan, fungsi pembacaan data gunung dan rekomendasi otomatis mengembalikan data dari koleksi Postman dengan `sources.mode === "SNAPSHOT LOKAL"`.

### - [x] CORE-03: Parser Heuristik Ekstraksi Zona Rekomendasi & Thin OpenAI-Compatible LLM Adapter
- **Epic:** `epic:core-backend` | **Owner:** `Dev-C` | **Priority:** `P0` | **Issue:** #68 | **Branch:** `feat/CORE-03-rekomendasi-extractor-llm` | **Depends on:** `SETUP-04, SETUP-05`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 13), `docs/rekomendasi/pic-dispatch-technical-spec.md` (Bagian 8.3 & 8.4)
- **Tujuan Singkat:** Mengekstrak radius lingkaran larangan, busur sektor bahaya, dan jenis ancaman dari teks rekomendasi bebas MAGMA, serta menyediakan adapter HTTP tipis ke API AI Cloud / Ollama lokal.
- **Rincian Pekerjaan:**
  - Implementasikan parser heuristik deterministik untuk memecah butir bernomor, mendeteksi radius utama (km/meter, mengabaikan jarak sempadan sungai & tinggi kolom abu), memetakan rentang arah mata angin ke busur derajat (`arcsFor`), dan mendeteksi 7 tag ancaman (*Awan Panas, Guguran Lava, Potensi Lahar, Hujan Abu, Lontaran Batu Pijar, Gas Beracun, Letusan Freatik*).
  - Buat klien HTTP `fetch` tipis ke `{LLM_BASE_URL}/chat/completions` (`temperature: 0`), lengkap dengan pencatatan kuota harian di tabel `llm_usage`, validator skema JSON ketat (kutipan/angka/instansi tidak valid otomatis ditolak), dan fallback instan ke heuristik/aturan lokal.
- **Kriteria Selesai (Acceptance Criteria):**
  - Unit test ekstraksi teks rekomendasi Semeru menghasilkan radius utama `5 km` serta sektor tenggara `13 km` dan `17 km` (tanpa salah memasukkan sempadan `500 m`).
  - Saat `LLM_BASE_URL` kosong atau AI mengembalikan JSON rusak / HTTP `429`, sistem jatuh mulus ke parser lokal tanpa melempar error ke pengguna.

### - [x] CORE-04: Background Worker Sinkronisasi Berkala MAGMA & Deteksi Kenaikan Aktivitas
- **Epic:** `epic:core-backend` | **Owner:** `Dev-A` | **Priority:** `P0` | **Issue:** #69 | **Branch:** `feat/CORE-04-magma-sync-worker` | **Depends on:** `CORE-02, CORE-03`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 10), `docs/rekomendasi/pic-dispatch-technical-spec.md` (Bagian 10)
- **Tujuan Singkat:** Menjalankan jadwal sinkronisasi latar belakang yang mengisi tabel database dari MAGMA secara hemat kuota (<10% batas harian) dengan jeda aman antar-panggilan.
- **Rincian Pekerjaan:**
  - Buat scheduler in-process dengan *mutex lock* per job dan jeda minimal 3–5 detik antar-panggilan MAGMA: `syncVolcanoes` (15 mnt), `syncVAR` (60 mnt), `syncVEN` (10 mnt), `syncVONA` (10 mnt), `syncGroundMovement` (30 mnt), dan `syncEarthquake` (10 mnt).
  - Simpan status keberhasilan/kegagalan tiap job ke tabel `sync_state` (tanpa pernah menghapus data lama jika sinkronisasi gagal).
  - Sediakan hook event internal ketika terdeteksi kenaikan `statusLevel` gunung (khususnya ke Level IV), `VEN` baru, atau `VONA` berwarna `ORANGE`/`RED`.
- **Kriteria Selesai (Acceptance Criteria):**
  - Saat server pertama kali menyala dengan DB kosong, seeding awal mengisi 69 gunung api dan rekomendasi terbaru ke database.
  - Kegagalan upstream ≥ 2 siklus berturut-turut tercatat di `sync_state` dan menandai sumber tersebut di `sources.stale_sources` tanpa mengosongkan tabel cache.

### - [x] CORE-05: Cache Grid Geohazard (`/my-location`) & Fungsi Shared `buildRiskProfile`
- **Epic:** `epic:core-backend` | **Owner:** `Dev-C` | **Priority:** `P0` | **Issue:** #70 | **Branch:** `feat/CORE-05-geohazard-risk-engine` | **Depends on:** `CORE-03, CORE-04`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 8), `docs/unified_api_contract.md`
- **Tujuan Singkat:** Menghitung profil risiko faktual untuk titik koordinat mana pun di Indonesia hanya dengan membaca cache lokal, serta mengekspos endpoint simulasi publik `GET /api/public/risk`.
- **Rincian Pekerjaan:**
  - Buat pengelola `geohazard_cache` per kotak grid ~220m (TTL 24 jam) yang memanggil `/api/public/geohazard/my-location` via backend saat jalur tulis menemukan grid baru.
  - Implementasikan `buildRiskProfile(lat, lng)` yang mencocokkan gunung terkait (via KRB `namobj` atau Haversine terdekat), jarak & arah dari puncak, perbandingan terhadap radius utama & sektor rekomendasi aktif, level KRB, kerentanan longsor, gempa, tsunami, dan kalimat status baku.
  - Pastikan output **tidak pernah** memuat vonis sistem seperti *"Aman"*, *"Bahaya"*, atau *"Zona Merah"*.
  - Ekspos route publik ber-rate-limit `GET /api/public/risk?lat&lng`.
- **Kriteria Selesai (Acceptance Criteria):**
  - Unit test semua variasi kalimat status baku lulus dan terverifikasi bebas kata vonis terlarang.
  - `GET /api/public/risk` mengembalikan profil risiko lengkap beserta blok atribusi `sources`.

### - [x] CORE-06: Hub Real-Time Server-Sent Events (SSE) Warga & Operator
- **Epic:** `epic:core-backend` | **Owner:** `Dev-A` | **Priority:** `P0` | **Issue:** #71 | **Branch:** `feat/CORE-06-sse-broadcast-hub` | **Depends on:** `SETUP-02`
- **Referensi Dokumen:** `docs/unified_api_contract.md` (Bagian 2.F), `docs/tech_stack_dan_container.md` (Bagian 3.4)
- **Tujuan Singkat:** Menyediakan saluran push satu arah yang ringan untuk memicu alarm darurat Level IV di HP warga dan memperbarui titik peta di layar operator secara instan.
- **Rincian Pekerjaan:**
  - Bangun manajer koneksi SSE menggunakan `streamSSE` Hono yang mengelompokkan subscriber warga berdasarkan `nearestVolcanoCode` dan subscriber operator terautentikasi.
  - Kirim komentar keep-alive (`: ping`) setiap **20 detik** agar koneksi tidak diputus oleh batas idle 100 detik Cloudflare Tunnel, dan bersihkan listener saat koneksi klien terputus (`onAbort`).
- **Kriteria Selesai (Acceptance Criteria):**
  - Event broadcast untuk gunung `SMR` diterima seketika (< 1 detik) hanya oleh klien warga di kawasan `SMR` dan oleh seluruh klien operator yang terhubung.

### - [x] CORE-07: Middleware Keamanan Global, Resolusi 3 Cookie Sesi, CSRF, & Rate Limiter
- **Epic:** `epic:core-backend` | **Owner:** `Dev-B` | **Priority:** `P0` | **Issue:** #72 | **Branch:** `feat/CORE-07-security-session-middleware` | **Depends on:** `SETUP-05`
- **Referensi Dokumen:** `docs/unified_api_contract.md` (Bagian 1.1 & 1.2), `docs/tech_stack_dan_container.md` (Bagian 3.4)
- **Tujuan Singkat:** Menegakkan lapisan keamanan aplikasi (bobot 7% penilaian lomba) melalui cookie HttpOnly terpisah, proteksi CSRF Origin, security headers, dan pembatas laju per IP.
- **Rincian Pekerjaan:**
  - Buat helper cookie & middleware untuk 3 sesi independen: `citizen` (`citizen_devices`), `circle` (`circle_sessions`), dan `operator` (`operator_sessions`) yang hanya menyimpan `sha256(token)` di DB dan otomatis menyesuaikan prefix `__Host-` + `Secure` pada produksi HTTPS vs `dev_` pada localhost.
  - Pasang pengecekan header `Origin === APP_ORIGIN` untuk seluruh request selain `GET`/`HEAD` (`403` jika tidak cocok).
  - Tambahkan header keamanan (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`) dan rate limiter per IP (membaca `CF-Connecting-IP` hanya bila `TRUST_PROXY=1`).
- **Kriteria Selesai (Acceptance Criteria):**
  - Request `POST` dengan header `Origin` asing ditolak `403`, token asli tidak pernah muncul di body JSON, dan pemalsuan `X-Forwarded-For` saat `TRUST_PROXY=0` tidak dapat mengakali rate limiter.

### - [x] CORE-08: Endpoint Login Operator & Manajemen Akun Pusdalops (`/api/operator/auth` & `/users`)
- **Epic:** `epic:core-backend` | **Owner:** `Dev-C` | **Priority:** `P0` | **Issue:** #73 | **Branch:** `feat/CORE-08-operator-auth-users` | **Depends on:** `SETUP-06, CORE-07`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-technical-spec.md` (Bagian 6, 7.1, & 7.9)
- **Tujuan Singkat:** Mengamankan akses ke Dashboard Pusdalops dengan autentikasi operator serta pengelolaan akun oleh Admin.
- **Rincian Pekerjaan:**
  - Implementasikan `POST /api/operator/auth/login` (verifikasi hash *timing-safe* termasuk terhadap hash dummy bila username tidak ada, pesan gagal seragam, rate-limit gagal login, & pencatatan `audit_logs`), `POST /api/operator/auth/logout`, dan `GET /api/operator/auth/me`.
  - Implementasikan `GET / POST / PATCH /api/operator/users*` khusus `role === 'admin'`: tambah operator (password minimal 12 karakter), ubah role, reset password, dan nonaktifkan akun (otomatis mencabut seluruh sesinya).
  - Terapkan aturan `R-LAST-ADMIN` (admin aktif terakhir tidak bisa dinonaktifkan/diturunkan) dan larangan mengubah status/role diri sendiri (`409`).
- **Kriteria Selesai (Acceptance Criteria):**
  - Seluruh tes otorisasi (`401` tanpa sesi, `403` untuk operator non-admin, pencabutan sesi saat akun dinonaktifkan, dan perlindungan `R-LAST-ADMIN`) lulus 100%.

---

## Fase 2 — Functional Requirements: 4 Jalur Fitur Paralel (`P1`)

---

### 🔴 JALUR A — Pilar 1: Radar Evakuasi & Peringatan Darurat Level IV

### - [x] RADAR-01: [Radar-API] Profil Kerentanan Perangkat Warga & Deteksi Kawasan Gunung (`/api/citizen/*`)
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #74 | **Branch:** `feat/RADAR-01-citizen-profile-location-api` | **Depends on:** `CORE-05, CORE-07`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-technical-spec.md` (Bagian 3 & 5.1)
- **Tujuan Singkat:** Memungkinkan perangkat warga menyimpan kategori kerentanan pribadinya tanpa login dan mendeteksi otomatis kawasan gunung api tempat ia berada.
- **Rincian Pekerjaan:**
  - Implementasikan `POST /api/citizen/profile` (membuat sesi anonim `citizen_devices`, mencatat waktu *consent*, `publicTag` pendek 4 karakter, & pilihan `general`/`elderly`/`disability`/`pregnant`), `GET /api/citizen/me`, dan `DELETE /api/citizen/data` (hapus data & cookie).
  - Implementasikan `POST /api/citizen/location` (rate-limit 1 kiriman/15 dtk): hitung gunung terdekat dalam radius 30 km, jalankan `buildRiskProfile`, simpan flag `insidePrimaryZone` & `inSectorWarning`, dan kembalikan profil risiko + info darurat/drill aktif di gunung tersebut.
- **Kriteria Selesai (Acceptance Criteria):**
  - Warga baru dapat menyimpan kategori kerentanan & mengirim koordinat tanpa akun, lalu menerima informasi jarak faktual ke gunung terdekat beserta blok `sources`.

### - [x] RADAR-02: [Radar-API] Respons Kondisi Darurat Warga & Mesin Anti-Status-Basi (`evaluateEmergencyMobility`)
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #75 | **Branch:** `feat/RADAR-02-emergency-mobility-engine` | **Depends on:** `CORE-06, RADAR-01`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-technical-spec.md` (Bagian 4.2, 4.3, & 5.1)
- **Tujuan Singkat:** Menangani laporan kondisi darurat warga sekaligus mencegah petugas menyambangi titik *"Butuh Bantuan"* yang ternyata warganya sudah bergerak mengungsi atau keluar zona bahaya.
- **Rincian Pekerjaan:**
  - Implementasikan `POST /api/citizen/emergency-response` (`need_help`, `evacuating`, `safe`), yang menyimpan titik jangkar awal (`anchorLat`, `anchorLng`, `anchorDistanceKm`) ketika warga memilih `need_help`.
  - Integrasikan fungsi `evaluateEmergencyMobility` pada setiap update lokasi warga:
    - Ubah `mobilityState` menjadi `auto_exited_zone` + kirim sinyal `prompt_reconfirm: 'exited_zone'` jika warga sudah keluar dari radius larangan utama & sektor bahaya.
    - Ubah menjadi `moving_away` jika warga masih di dalam zona namun sudah berpindah `≥ 300 m` dan menjauhi kawah `≥ 150 m`.
  - Implementasikan pengelompokan kesegaran sinyal 15 menit (`live` vs `stale`) ke dalam 5 bucket prioritas operator (`need_help_active`, `need_help_stale`, `moving_or_evacuating`, `safe_or_exited`, `unresponsive`).
- **Kriteria Selesai (Acceptance Criteria):**
  - Unit test untuk skenario warga diam, bergerak menjauh 450 m, otomatis keluar radius 5 km, dan sinyal kedaluwarsa > 15 menit lulus seluruhnya.

### - [x] RADAR-03: [Radar-API] Endpoint Radar Operator, Kunci Privasi Level I–II, & Kontrol Simulasi Drill
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #76 | **Branch:** `feat/RADAR-03-operator-radar-drills-api` | **Depends on:** `CORE-08, RADAR-02`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-technical-spec.md` (Bagian 2 & 5.2)
- **Tujuan Singkat:** Menyediakan data peta sebaran titik warga bagi operator Pusdalops dengan penegakan kunci privasi di sisi server serta fitur Admin untuk memicu Simulasi Latihan Level IV.
- **Rincian Pekerjaan:**
  - Implementasikan `GET /api/operator/radar/overview` dan `GET /api/operator/radar/:volcanoCode` (wajib login operator).
  - Tegakkan aturan privasi server-side: bila gunung berstatus Level I atau II, tidak memiliki VEN dalam 24 jam terakhir, dan tidak sedang menjalankan Drill, kembalikan `privacy_locked: true` dan `pins: []` (hanya kirim angka agregat).
  - Implementasikan `POST /api/operator/drills` dan `POST /api/operator/drills/:id/stop` (khusus `role === 'admin'`, durasi auto-expire 5/10/15 menit) tanpa pernah mengubah `volcanoes.status_level`, disertai pancaran SSE ke warga kawasan gunung tersebut & operator.
- **Kriteria Selesai (Acceptance Criteria):**
  - Pemanggilan radar pada gunung Level II tanpa drill terbukti mengembalikan `pins: []`, dan segera mengembalikan daftar titik warga begitu Admin menyalakan Drill dengan `official_status` gunung tetap utuh.

### - [x] RADAR-04: [Radar-API] Integrasi Web Push Notification Darurat Berbasis VAPID
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #77 | **Branch:** `feat/RADAR-04-vapid-web-push` | **Depends on:** `RADAR-03`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-technical-spec.md` (Bagian 2 & 5.1)
- **Tujuan Singkat:** Mengirim notifikasi darurat latar belakang berstandar terbuka Web Push (VAPID) ke ponsel warga sekitar gunung ketika status naik ke Level IV atau saat Simulasi Drill dimulai.
- **Rincian Pekerjaan:**
  - Implementasikan `POST /api/citizen/push-subscribe` dan endpoint pengambil `VAPID_PUBLIC_KEY`.
  - Buat pengirim push asinkron memakai `web-push` (dengan tag tegas `[SIMULASI LATIHAN]` apabila dipicu oleh Drill) yang otomatis membersihkan subscription kedaluwarsa (`404`/`410`) dan tetap berjalan aman (no-op) jika variabel `VAPID_*` belum diisi.
- **Kriteria Selesai (Acceptance Criteria):**
  - Perangkat yang berlangganan Web Push di kawasan gunung sasaran menerima payload notifikasi dengan `requireInteraction: true` saat Drill Level IV dipicu.

### - [x] RADAR-05: [Radar-UI Warga] Layar Orientasi Izin Lokasi & Pilihan Kategori Kerentanan (`W-01` & `W-05`)
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #78 | **Branch:** `feat/RADAR-05-citizen-onboarding-profile-ui` | **Depends on:** `SETUP-08, RADAR-01`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md` (`W-01`, `W-05`), `docs/radar_evakuasi/stitch-prompts-radar-evakuasi.md`
- **Tujuan Singkat:** Membuat layar pengantar ramah-lansia tanpa pendaftaran akun untuk meminta izin lokasi dan memilih kategori kerentanan pribadi dalam satu ketukan.
- **Rincian Pekerjaan:**
  - Bangun tampilan `W-01` dengan 4 chip besar (`Umum`, `Lansia`, `Disabilitas`, `Ibu Hamil`), kotak centang persetujuan lokasi berjenjang sesuai teks baku, tombol *Aktifkan Lokasi & Mulai* (meminta izin Geolocation & Notification browser), serta opsi *Masuk Tanpa Lokasi*.
  - Bangun panel pengaturan profil `W-05` agar warga dapat mengganti kategori kerentanannya kapan saja atau menghapus seluruh data lokasinya dari server.
- **Kriteria Selesai (Acceptance Criteria):**
  - Warga dapat masuk ke aplikasi dalam < 10 detik tanpa kolom email/password, dan aplikasi tetap berjalan tanpa memblokir layar walaupun izin GPS ditolak.

- [x] Tindak lanjut RADAR-05 pada `fix/RADAR-05-compact-agreement`. Buat W-01 sebagai dialog responsif dengan aksi tetap terlihat.

### - [x] RADAR-06: [Radar-UI Warga] Tab Utama Peta *Risiko Saya* (`W-02`)
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #79 | **Branch:** `feat/RADAR-06-citizen-my-risk-map-ui` | **Depends on:** `RADAR-05`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md` (`W-02`), `docs/design_system_magma_geohazard_google_stitch.md`
- **Tujuan Singkat:** Menampilkan posisi GPS warga terhadap gunung api terdekat, lingkaran radius larangan, dan sektor bahaya di atas peta OpenStreetMap bergaya bersih.
- **Rincian Pekerjaan:**
  - Render peta MapLibre 2D berbasis OpenStreetMap dengan titik lokasi pengguna, marker puncak gunung terkait, poligon lingkaran radius larangan `#F65A4B`, dan poligon sektor bahaya `#F2994A`.
  - Tampilkan *floating preview card* berisi level resmi gunung + tanggal berlaku, jarak & arah faktual dari puncak, peringatan sektor, tag KRB/Longsor, serta chip status kategori kerentanan & umur GPS.
  - Jalankan pengiriman lokasi adaptif saat aplikasi terlihat (`watchPosition` hemat baterai di kondisi normal, beralih ke interval darurat 30–45 detik saat alarm aktif).
- **Kriteria Selesai (Acceptance Criteria):**
  - Peta menampilkan atribusi `© OpenStreetMap contributors` & footer atribusi MAGMA, serta seluruh teks risiko menampilkan fakta terukur tanpa vonis *"Zona Aman"*.

- [x] Tindak lanjut RADAR-06 pada `feat/RADAR-06-my-risk-volcano-catalog`. Tampilkan seluruh katalog puncak di peta utama Risiko Saya.

### - [x] RADAR-07: [Radar-UI Warga] Layar Alarm Darurat Penuh Level IV, Sirene, & Konfirmasi Anti-Basi (`W-03` & `W-04`)
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #80 | **Branch:** `feat/RADAR-07-citizen-emergency-alarm-ui` | **Depends on:** `RADAR-02, RADAR-06`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md` (`W-03`, `W-04`), `docs/radar_evakuasi/stitch-prompts-radar-evakuasi.md`
- **Tujuan Singkat:** Mengambil alih layar ponsel warga secara penuh dengan sirene & getar ketika gunung masuk Level IV (atau Simulasi Drill), serta memunculkan konfirmasi ulang otomatis saat warga terdeteksi keluar radius bahaya.
- **Rincian Pekerjaan:**
  - Hubungkan klien ke SSE `/api/events/citizen`; saat alarm aktif dan belum dikonfirmasi, buka layar penuh `W-03` (`#0F0B2C` + kartu `#F65A4B`), tahan layar menyala (`navigator.wakeLock`), getarkan perangkat, dan bunyikan sirene dua-nada (`Web Audio API`) lengkap dengan tombol *Bisukan Sirene*.
  - Wajib tampilkan pita kuning atas **`SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA`** beserta status resmi gunung asli apabila `is_drill = true`.
  - Sediakan 3 tombol kapsul ekstra besar (*Butuh Bantuan Evakuasi*, *Sedang Mengungsi Mandiri*, *Sudah di Tempat Aman*) yang langsung menghentikan sirene, meminta/mengirim Live GPS, dan menyimpan respons.
  - Bangun *bottom sheet* ringan `W-04` ketika respons lokasi mengembalikan `prompt_reconfirm === 'exited_zone'` atau saat warga `need_help` membuka kembali aplikasi setelah sinyal > 15 menit.
- **Kriteria Selesai (Acceptance Criteria):**
  - Begitu Drill Level IV dipicu operator, HP warga yang sedang membuka aplikasi langsung menampilkan layar `W-03` & membunyikan sirene dalam hitungan detik, dan menekan satu tombol kondisi langsung menghentikan sirene serta mengirim titik GPS.

### - [x] RADAR-08: [Radar-UI Operator] Tab *Radar Evakuasi* di Dashboard Pusdalops & Modal Simulasi Drill (`R-01`..`R-03`)
- **Epic:** `epic:radar-evakuasi` | **Owner:** `Dev-A` | **Priority:** `P1` | **Issue:** #81 | **Branch:** `feat/RADAR-08-operator-radar-dashboard-ui` | **Depends on:** `SETUP-08, RADAR-03`
- **Referensi Dokumen:** `docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md` (`R-01`..`R-03`), `docs/radar_evakuasi/stitch-prompts-radar-evakuasi.md`
- **Tujuan Singkat:** Menampilkan peta pemantauan *real-time* titik warga berdasarkan warna kategori kerentanan, kesegaran sinyal GPS, filter cepat, dan statistik jiwa bagi petugas Pusdalops.
- **Rincian Pekerjaan:**
  - Bangun banner peringatan gunung kritis & pita kuning hitung-mundur Drill aktif di bagian atas halaman `/operator`.
  - Buat baris pemilih gunung (dengan tombol pintas *Buka Kontur 3D*) + 3 kartu statistik *color-blocked* (Total Warga Terdeteksi, Kelompok Rentan, Butuh Bantuan Aktif) + baris filter chip (Kategori, Status/Mobilitas, Di Dalam Radius Larangan, Live vs Sinyal Lama).
  - Render peta MapLibre dengan poligon radius/sektor rekomendasi serta pin warga 4 warna (`Umum #303CEC`, `Lansia #F65A4B`, `Disabilitas #F2994A`, `Ibu Hamil #8B5CF6`), lengkap dengan animasi *pulse* untuk *Butuh Bantuan (Diam)*, indikator panah untuk *Bergerak Menjauh*, opacity meredup untuk sinyal > 15 menit, dan kartu *Mode Privasi Lokasi Aktif* pada gunung Level I–II.
  - Bangun panel samping Detail Titik Warga (`R-02`, dengan tombol *Salin Koordinat*) dan modal Admin *Mulai / Hentikan Simulasi Latihan Level IV* (`R-03`), tersambung live ke SSE `/api/events/operator`.
- **Kriteria Selesai (Acceptance Criteria):**
  - Titik warga dan angka statistik di Dashboard berubah secara *real-time* tanpa reload halaman ketika warga merespons alarm atau bergerak keluar radius.

---

- [x] Tindak lanjut RADAR-08 pada `fix/RADAR-08-operator-freshness`. Jaga konsistensi pilihan gunung dan tampilkan kesegaran koneksi/data Radar.

- [x] Tindak lanjut RADAR-08 pada `feat/RADAR-08-operator-volcano-catalog`. Render puncak katalog pada Radar Operator dan hubungkan penanda ke pemilih gunung.

### - [x] RADAR-09: Sesuaikan header, peringatan peta, dan warna panel operator
- **Epic:** `epic:radar-evakuasi` | **Branch:** `feat/RADAR-09-operator-dashboard-polish` | **Depends on:** `RADAR-08, PIC-10`
- **Referensi Dokumen:** `docs/design_system_magma_geohazard_google_stitch.md`, `docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md` (`R-01`, `R-03`)
- **Kriteria Selesai (Acceptance Criteria):**
  - Header dashboard putih dan memakai aset logo VULKAS yang baru. Menu profil dan modal Simulasi menggunakan warna design system.
  - Di desktop, ikon peringatan mengembang menjadi panel di peta. Ikon berubah menjadi tombol silang untuk menutup panel.
  - Di seluler, ikon peringatan membuka dialog yang dapat ditutup lewat area di luarnya atau tombol Esc. Kedua tampilan memuat semua peringatan aktif dan tombol Fokus per gunung. Pita latihan tetap menandai simulasi.

---

### 🟢 JALUR B — Pilar 2: Lingkar Aman Keluarga

### - [x] CIRCLE-01: [Lingkar-API] Pembuatan Lingkar, Kode Undangan, & Pengajuan Gabung / Pindah HP
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #82 | **Branch:** `feat/CIRCLE-01-circle-create-join-api` | **Depends on:** `CORE-05, CORE-07`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 7.1–7.4 & 7.6)
- **Tujuan Singkat:** Memungkinkan keluarga membuat grup privat berkode 6 karakter dan mengajukan bergabung (anggota baru maupun pindah HP) menggunakan angka verifikasi 2 digit tanpa membocorkan daftar anggota.
- **Rincian Pekerjaan:**
  - Implementasikan `POST /api/circles` (membuat `circles`, `members` ber-role `admin`, dan cookie sesi `circle`), `GET /api/circles/me`, `POST /api/circles/me/clear`, serta `GET /api/circles/invite` (khusus pengelola).
  - Implementasikan `POST /api/circles/join` untuk `type: 'new'` dan `type: 'device_change'` lengkap dengan normalisasi nama/kode, batas 10 anggota & 5 antrean pending, kode verifikasi acak `10..99`, pesan error bahasa Indonesia yang presisi (`NAME_TAKEN`, `NAME_NOT_FOUND`, `REQUEST_ALREADY_PENDING`), dan rate-limit brute-force kode.
- **Kriteria Selesai (Acceptance Criteria):**
  - Calon anggota tidak pernah menerima daftar nama anggota di respons API mana pun, dan seluruh kode error validasi bergabung lulus uji integrasi.

### - [x] CIRCLE-02: [Lingkar-API] Persetujuan Pengelola, Pencabutan Sesi HP Lama, & Administrasi Lingkar
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #83 | **Branch:** `feat/CIRCLE-02-circle-approval-admin-api` | **Depends on:** `CIRCLE-01`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 7.5 & 7.11)
- **Tujuan Singkat:** Menangani transaksi persetujuan bergabung/ganti HP secara aman serta pengelolaan anggota, pengelola tambahan, dan kode keluarga.
- **Rincian Pekerjaan:**
  - Implementasikan transaksi `POST /api/circles/join-requests/:id/approve` (tolak `409 CANNOT_APPROVE_SELF` bila menyetujui pindah HP diri sendiri; cabut semua sesi lama target saat `device_change` dan pindahkan sesi baru ke `memberId` yang sama) serta `reject`.
  - Implementasikan `promote` (tambah pengelola), `remove` (keluarkan anggota), `DELETE /api/circles/membership` (keluar lingkar dengan perlindungan `R-LAST-ADMIN`), `rotate-code`, dan `DELETE /api/circles/current` (bubarkan lingkar), ditambah job pembersih permintaan kedaluwarsa.
- **Kriteria Selesai (Acceptance Criteria):**
  - Saat pindah HP disetujui pengelola lain, perangkat lama otomatis tercabut sesinya dan perangkat baru mewarisi lokasi terakhir serta status anggota tersebut.
  - Pengelola lintas lingkar yang mencoba mengakses ID objek lingkar lain menerima `404` (bukan `403`).

### - [x] CIRCLE-03: [Lingkar-API] State Peta Lingkar, Lokasi, Titik Tetap, Check-in, & Ringkasan WhatsApp
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #84 | **Branch:** `feat/CIRCLE-03-circle-locations-pins-api` | **Depends on:** `CIRCLE-02`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 7.7–7.10, 7.12, & 10.3)
- **Tujuan Singkat:** Menyajikan state risiko seluruh anggota dan tempat penting keluarga dari cache lokal serta mendukung check-in manual, status keselamatan, dan pembagian ringkasan teks.
- **Rincian Pekerjaan:**
  - Implementasikan `POST /api/circles/location` (hanya menimpa `last_locations` bila `recorded_at` lebih baru; catat `location_history` bila pindah ≥ 50 m atau ≥ 5 menit), `POST /api/circles/checkin` (`gps`, `pin`, `with_member`), dan `POST /api/circles/safety-status`.
  - Implementasikan CRUD `fixed_pins` (*Rumah/Ladang/Sekolah*, maks. 10 per lingkar), `GET /api/circles/state` (100% baca DB/cache tanpa request keluar ke MAGMA, termasuk deteksi `old_device_active_recently`), dan `GET /api/circles/share-text` (tanpa koordinat mentah).
  - Hubungkan pemicu Mode Darurat lingkar (saat gunung ≤ 30 km naik level / VEN / VONA Red-Orange) dan job penghapus `location_history` > 24 jam yang membeku selama Mode Darurat aktif.
- **Kriteria Selesai (Acceptance Criteria):**
  - Kiriman outbox lama dengan `recorded_at` lebih tua tidak menimpa posisi baru, `GET /api/circles/state` tidak memanggil HTTP eksternal, dan teks WhatsApp bebas koordinat mentah.

### - [x] CIRCLE-04: [Lingkar-UI Warga] Alur Buat/Gabung Lingkar, Rute `/j/:code`, & Layar Tunggu Verifikasi (`S-01`..`S-06`, `S-20`)
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #85 | **Branch:** `feat/CIRCLE-04-circle-onboarding-join-ui` | **Depends on:** `SETUP-08, CIRCLE-01`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md` (`S-01`..`S-06`, `S-20`), `docs/lingkar_keluarga/stitch-prompts-lingkar-aman-keluarga.md`
- **Tujuan Singkat:** Membangun alur masuk ke Lingkar Keluarga dengan pilihan nama panggilan siap ketuk dan verifikasi angka 2 digit lewat WhatsApp.
- **Rincian Pekerjaan:**
  - Bangun layar `S-01` (Beranda Lingkar), `S-02` (Buat Lingkar dengan chip *Ayah/Ibu/Kakek/Nenek/Anak/Lainnya*), `S-03` (Undang Keluarga kode `K7Q-2XM` + tombol WA), dan `S-06` (Pengantar izin lokasi).
  - Bangun halaman `join.astro` (`/j/:code`) & form `S-04` (Gabung Lingkar: anggota baru vs ganti HP + pesan error inline yang ramah), `S-05` (Menunggu Persetujuan dengan angka verifikasi besar + polling 10 dtk + pintasan WA), serta `S-20` (Perangkat Tidak Terhubung).
- **Kriteria Selesai (Acceptance Criteria):**
  - Membuka tautan `/j/K7Q2XM` langsung mengisi kode keluarga secara otomatis, dan UI sama sekali tidak memakai istilah *"akun"*, *"login"*, atau *"password"*.

### - [x] CIRCLE-05: [Lingkar-UI Warga] Peta Lingkar Bersama, Daftar Anggota, Detail Risiko, & Cek Titik (`S-07`, `S-08`, `S-17`, `S-19`)
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #86 | **Branch:** `feat/CIRCLE-05-circle-map-member-detail-ui` | **Depends on:** `CIRCLE-03, CIRCLE-04`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md` (`S-07`, `S-08`, `S-17`, `S-19`, Bagian 6 & 7)
- **Tujuan Singkat:** Menampilkan peta posisi seluruh anggota keluarga dan tempat penting beserta profil risiko resmi tiap anggota.
- **Rincian Pekerjaan:**
  - Bangun layar utama `S-07` dengan area banner berprioritas (1–6), peta MapLibre + OpenStreetMap berisi pin anggota, pin titik tetap, puncak gunung, dan lingkaran radius larangan, diikuti daftar kartu anggota (status baku, laporan keselamatan + pelapor + waktu, umur lokasi dengan gaya data lama bila > 24 jam).
  - Bangun layar `S-08` (Detail Anggota + glosarium ketuk istilah *KRB/awan panas/lahar*), `S-17` (Rekomendasi Resmi utuh), dan `S-19` (Simulasi Cek Risiko Titik Peta tanpa menyimpan data).
- **Kriteria Selesai (Acceptance Criteria):**
  - Kata *"Aman"* di layar peta maupun daftar anggota hanya pernah muncul sebagai status laporan manusia beserta nama pelapor dan jamnya.

- [x] Tindak lanjut CIRCLE-05 pada `feat/CIRCLE-05-all-volcanoes-on-risk-map`. Tampilkan seluruh puncak dari katalog pada peta S-19.

- [x] Tindak lanjut CIRCLE-05 pada `feat/CIRCLE-05-family-volcano-catalog`. Tampilkan katalog puncak pada peta utama Lingkar Keluarga.

### - [x] CIRCLE-06: [Lingkar-UI Warga] Check-in Manual, Lapor Kondisi, *"Bersama Saya"*, & Layar Darurat (`S-09`..`S-11`, `S-18`)
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #87 | **Branch:** `feat/CIRCLE-06-circle-checkin-status-ui` | **Depends on:** `CIRCLE-05`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md` (`S-09`, `S-10`, `S-11`, `S-18`)
- **Tujuan Singkat:** Memudahkan warga (termasuk yang menolak izin GPS atau mendampingi lansia) memperbarui posisi dan kondisi keselamatan keluarganya hanya dengan ketukan tombol.
- **Rincian Pekerjaan:**
  - Bangun `S-09` (Check-in via GPS sekarang atau pilih tempat *Saya di Rumah/Ladang/Sekolah*), `S-10` (Lapor Kondisi 1-ketukan *Aman / Sedang Mengungsi / Butuh Bantuan* untuk diri sendiri atau anggota lain tanpa teks bebas), dan `S-11` (centang anggota yang sedang *Bersama Saya*).
  - Bangun layar `S-18` (Laporan Kondisi Darurat Lingkar) yang muncul otomatis saat lingkar berstatus Mode Darurat dan anggota belum melapor.
- **Kriteria Selesai (Acceptance Criteria):**
  - Saat izin GPS browser mati, opsi GPS pada `S-09` nonaktif dengan penjelasan jelas sementara check-in memilih tempat tetap berjalan normal.

### - [x] CIRCLE-07: [Lingkar-UI Warga] Kelola Tempat Penting Keluarga (Titik Tetap) & Bagikan Ringkasan WA (`S-12`, `S-13`, `S-16`)
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #88 | **Branch:** `feat/CIRCLE-07-circle-fixed-pins-share-ui` | **Depends on:** `CIRCLE-05`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md` (`S-12`, `S-13`, `S-16`)
- **Tujuan Singkat:** Memungkinkan keluarga menandai lokasi aset penting (*Rumah, Ladang, Sekolah, Kebun*) dengan pratinjau risiko sebelum disimpan serta membagikan ringkasan keluarga ke WhatsApp.
- **Rincian Pekerjaan:**
  - Bangun `S-12` (daftar tempat penting keluarga, maks. 10) dan `S-13` (Tambah/Ubah Tempat: chip label siap pakai, pakai GPS atau ketuk peta, pratinjau langsung jarak/radius/KRB titik tersebut sebelum disimpan, & konfirmasi hapus).
  - Bangun `S-16` (pratinjau teks ringkasan kondisi keluarga tanpa koordinat lokasi + tombol *Kirim ke WhatsApp* & *Salin teks*).
- **Kriteria Selesai (Acceptance Criteria):**
  - Mengetuk titik di peta pada `S-13` langsung menampilkan kartu pratinjau profil risiko titik tersebut sebelum tombol *Simpan* ditekan.

- [x] Tindak lanjut audit CIRCLE-05/06/07 dan RADAR-07 pada `fix/CIRCLE-p0-audit-fixes`. Tampilkan placeholder lokasi di Lingkar baru, tampilkan puncak dan radius resmi di S-13/S-19, dan sinkronkan laporan insiden yang sama antara W-03 dan S-18.

### - [x] CIRCLE-08: [Lingkar-UI Warga] Panel Pengelola Lingkar — Persetujuan Bergabung & Pengaturan (`S-14`, `S-15`)
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #89 | **Branch:** `feat/CIRCLE-08-circle-manager-settings-ui` | **Depends on:** `CIRCLE-02, CIRCLE-05`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md` (`S-14`, `S-15`)
- **Tujuan Singkat:** Menyediakan antarmuka satu-keputusan bagi Pengelola Lingkar untuk memverifikasi permintaan anggota baru/pindah HP serta mengelola keamanan kode keluarga.
- **Rincian Pekerjaan:**
  - Bangun `S-14` (kartu permintaan bergabung & pindah HP lengkap dengan angka verifikasi, label perangkat, peringatan `⚠ HP lama masih aktif`, serta tombol nonaktif bila target pindah HP adalah diri sendiri).
  - Bangun `S-15` (Pengaturan Lingkar: daftar anggota, informasi privasi, tambah pengelola, ganti kode keluarga dengan konfirmasi, keluar lingkar dengan pencegahan pengelola terakhir, dan bubarkan lingkar dengan konfirmasi 2 langkah).
- **Kriteria Selesai (Acceptance Criteria):**
  - Seluruh aksi berisiko memiliki dialog konfirmasi yang jelas, dan pengelola terakhir yang menekan *Keluar* saat masih ada anggota lain diarahkan untuk menunjuk pengelola baru lebih dulu.

### - [x] CIRCLE-09: [Lingkar-UI Warga] Penyimpanan Snapshot Offline & Antrean Outbox di IndexedDB
- **Epic:** `epic:lingkar-keluarga` | **Owner:** `Dev-B` | **Priority:** `P1` | **Issue:** #90 | **Branch:** `feat/CIRCLE-09-circle-offline-indexeddb` | **Depends on:** `CIRCLE-06`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 11.4)
- **Tujuan Singkat:** Menjaga agar anggota keluarga di lereng gunung yang kehilangan sinyal tetap bisa membuka data terakhir peta keluarga dan menyimpan laporan kondisi/check-in untuk dikirim saat sinyal pulih.
- **Rincian Pekerjaan:**
  - Gunakan `idb` di klien untuk menyimpan snapshot `GET /api/circles/state` terakhir beserta waktu simpannya; tampilkan snapshot tersebut dengan banner *"Mode offline — data per {waktu}"* saat jaringan terputus.
  - Simpan antrean outbox di IndexedDB (1 lokasi GPS terbaru + seluruh check-in & laporan status keselamatan lengkap dengan `recorded_at` klien) dan kirim otomatis saat event `online` / aplikasi kembali terlihat.
- **Kriteria Selesai (Acceptance Criteria):**
  - Saat browser diset ke mode *Offline*, halaman Lingkar Keluarga tidak blank (menampilkan snapshot terakhir), aksi *Lapor Kondisi* tersimpan di outbox, dan otomatis terkirim begitu kembali *Online*.

---

### 🟠 JALUR C — Pilar 3: Disposisi Rekomendasi & Pembagian PIC

### - [x] PIC-01: [PIC-API] Parser Poin Rekomendasi Lintas Domain & Mesin Usulan PIC (Aturan Lokal + AI Batch)
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #91 | **Branch:** `feat/PIC-01-pic-assignment-engine` | **Depends on:** `CORE-03, CORE-04`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-technical-spec.md` (Bagian 8 & 10.1 `R-CHANGE`)
- **Tujuan Singkat:** Mengubah laporan `VAR`, `VEN`, `Gerakan Tanah`, dan `Gempa Bumi` menjadi butir-butir poin rekomendasi bernomor tanpa mengubah teks asli, lalu membuat usulan PIC Utama & PIC per poin secara otomatis.
- **Rincian Pekerjaan:**
  - Implementasikan normalisasi `R-ID`, `R-CLEAN`, `R-POINTS`, `R-HASH` (tanpa `noticenumber` agar VAR ber-isi sama tidak memicu AI ulang), `R-CURRENT`, serta perhitungan deterministik `R-PRIORITY` & `R-SLA`.
  - Implementasikan aturan transisi `R-CHANGE`: rekomendasi baru/usulan yang berubah masuk `proposal_queue`, sedangkan penugasan yang sudah `approved` berubah menjadi `needs_review` tanpa pernah ditimpa mesin.
  - Bangun worker pemroses `proposal_queue` (batch maks. 10 item ke adapter LLM untuk prioritas Kritis/Tinggi/Sedang + validator `validateLlmProposals`, dan fallback deterministik `assignLocally` berbasis skor kata kunci & beban aktif instansi).
- **Kriteria Selesai (Acceptance Criteria):**
  - Unit test AC-01 s/d AC-05 lulus: teks asli tidak berubah, `R-HASH` tahan pergantian `noticenumber`, penugasan `approved` tidak pernah tertimpa worker, dan output LLM tidak valid jatuh bersih ke aturan lokal.

### - [x] PIC-02: [PIC-API] Endpoint Antrean Rekomendasi, Detail Audit, Persetujuan, & Edit Penugasan Operator
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #92 | **Branch:** `feat/PIC-02-pic-operator-assignments-api` | **Depends on:** `CORE-08, PIC-01`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-technical-spec.md` (Bagian 7.2–7.5)
- **Tujuan Singkat:** Menyediakan API kerja harian operator Pusdalops untuk menyaring antrean rekomendasi, menyetujui usulan, mengubah pembagian PIC per poin, dan meminta usulan ulang.
- **Rincian Pekerjaan:**
  - Implementasikan `GET /api/operator/recommendations` (filter `queue`, multi-`category`, `priority`, `agency`, pencarian `q`, `archived`, urutan prioritas antrean, & hitungan ringkasan) serta `GET /api/operator/recommendations/:id` (termasuk beban PIC utama & 20 riwayat `audit_logs`).
  - Implementasikan `POST /api/operator/assignments/:id/approve`, `approve-bulk`, `PUT /api/operator/assignments/:id` (validasi panjang `pointOwners`, `extraActions` maks. 5, snapshot persetujuan, & *optimistic locking* `version` → `409 VERSION_CONFLICT`), serta `POST /api/operator/proposals`.
- **Kriteria Selesai (Acceptance Criteria):**
  - Dua penyimpanan yang memakai `version` lama ditolak dengan `409 VERSION_CONFLICT` beserta informasi siapa yang baru saja mengubahnya, dan seluruh aksi tercatat di `audit_logs`.

### - [x] PIC-03: [PIC-API] Endpoint Beban Kerja, Kelola Instansi, Status Sistem, Ekspor CSV/WA, & Feed Publik
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #93 | **Branch:** `feat/PIC-03-pic-export-agencies-public-api` | **Depends on:** `PIC-02`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-technical-spec.md` (Bagian 7.6–7.8, 7.10, & 7.11)
- **Tujuan Singkat:** Melengkapi fitur manajemen kapasitas instansi, ekspor laporan rapat Pusdalops, serta API halaman rekomendasi publik untuk masyarakat.
- **Rincian Pekerjaan:**
  - Implementasikan `GET /api/operator/workload`, `GET / POST / PATCH /api/operator/agencies*` (admin-only untuk tulis, tanpa `DELETE`, cegah menonaktifkan instansi aktif terakhir `409`), dan `GET /api/operator/system-status`.
  - Implementasikan `GET /api/operator/export.csv` (wajib sanitasi `R-CSV` awalan `'` untuk sel `= + - @`), `export.json`, dan `share-text` (format ringkasan WhatsApp dengan penanda *"(usulan, belum disetujui)"* bila disertakan).
  - Implementasikan `GET /api/public/recommendations` dan `/:id` (murni baca DB, hanya mengekspos PIC untuk item `approved`/`needs_review`, tanpa membocorkan `priority`, `sla`, `reason`, `note`, maupun nama operator).
- **Kriteria Selesai (Acceptance Criteria):**
  - Sel `=SUM(A1)` pada ekspor CSV ter-escape menjadi `'=SUM(A1)`, dan respons endpoint publik terbukti bersih dari seluruh field internal operator.

### - [x] PIC-04: [PIC-UI Operator] Halaman Login Pusdalops & Dasbor Antrean Rekomendasi (`S-01` & `S-02`)
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #94 | **Branch:** `feat/PIC-04-operator-login-pic-queue-ui` | **Depends on:** `SETUP-08, CORE-08, PIC-02`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md` (`S-01`, `S-02`, Bagian 6), `docs/rekomendasi/pic-dispatch-stitch-prompts.md`
- **Tujuan Singkat:** Membangun pintu masuk login operator (`/operator/masuk`) serta tampilan daftar antrean rekomendasi & ringkasan kerja di tab *Disposisi Rekomendasi & PIC*.
- **Rincian Pekerjaan:**
  - Bangun halaman `S-01` Masuk Operator (redirect kembali ke halaman tujuan `?next=` yang aman dari open-redirect).
  - Bangun `S-02` Dasbor Rekomendasi: area banner prioritas (data tidak terkini, perlu ditinjau ulang, antrean kritis, kelebihan kapasitas, kuota AI), 4 kartu statistik antrean yang bisa diklik untuk menyaring, bar filter & pencarian, bar seleksi massal (*Setujui yang dipilih* dengan konfirmasi & *Minta usulan ulang*), serta kartu rekomendasi (membedakan tegas badge level resmi gunung dari tag kotak internal `Prioritas ...`).
  - Terapkan pembaruan otomatis tiap 60 detik selama tab terlihat tanpa menggeser/menghilangkan kartu yang sedang dicentang operator.
- **Kriteria Selesai (Acceptance Criteria):**
  - Pengguna yang belum login saat membuka `/operator` otomatis diarahkan ke `/operator/masuk`, dan seluruh tampilan memakai palet Design System **VULKAS**.

### - [x] PIC-05: [PIC-UI Operator] Tampilan Detail 2-Kolom (Data Resmi Utuh vs Penugasan Per Poin) (`S-03`)
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #95 | **Branch:** `feat/PIC-05-operator-pic-detail-ui` | **Depends on:** `PIC-04`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md` (`S-03`), `docs/rekomendasi/pic-dispatch-stitch-prompts.md`
- **Tujuan Singkat:** Menyajikan teks rekomendasi resmi PVMBG secara utuh berdampingan dengan pembagian instansi penanggung jawab per poin untuk ditinjau dan disetujui operator.
- **Rincian Pekerjaan:**
  - Kolom kiri (*Data Resmi*): judul, kategori, wilayah, badge status resmi + tanggal berlaku, waktu terbit & pelapor, seluruh butir rekomendasi bernomor apa adanya, tautan ke MAGMA, dan baris sumber.
  - Kolom kanan (*Penugasan*): asal usulan (*Usulan AI / Aturan lokal / Diubah operator*), prioritas internal & SLA, PIC utama + indikator kapasitas (peringatan `⚠` bila melebihi kapasitas), chip pendukung, daftar pemetaan `[Instansi]` pada tiap poin rekomendasi + tindak lanjut tambahan, alasan usulan, riwayat audit, tombol *Setujui / Ubah / Minta usulan ulang / Salin ringkasan*, serta panel pembanding teks lama vs baru saat berstatus *Perlu ditinjau ulang*.
- **Kriteria Selesai (Acceptance Criteria):**
  - Teks rekomendasi resmi selalu dirender sebagai teks aman (anti-XSS, bukan `innerHTML` mentah) dan tampil lengkap tanpa pemotongan kalimat.

### - [x] PIC-06: [PIC-UI Operator] Form Ubah Penugasan, Modal Usulan Ulang, & Modal Ekspor/WA (`S-04`, `S-05`, `S-09`)
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #96 | **Branch:** `feat/PIC-06-operator-pic-edit-export-ui` | **Depends on:** `PIC-03, PIC-05`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md` (`S-04`, `S-05`, `S-09`)
- **Tujuan Singkat:** Memungkinkan operator mengoreksi pembagian PIC secara manual, meminta pembuatan usulan ulang, dan mengekspor ringkasan koordinasi ke WhatsApp/CSV/JSON.
- **Rincian Pekerjaan:**
  - Bangun form `S-05` Ubah Penugasan: pilih PIC utama (tampilkan beban aktif), chip pendukung (maks. 3, PIC utama otomatis dinonaktifkan), prioritas & SLA, dropdown instansi per butir poin (teks poin dikunci read-only), maks. 5 tindak lanjut tambahan, dan catatan. Tunggu konfirmasi server sebelum menampilkan tersimpan dan tangani error konflik versi `409` tanpa menghilangkan isian form.
  - Bangun modal `S-04` Minta Usulan Ulang (opsi lewati/sertakan yang sudah disetujui, maks. 30 item) dan modal `S-09` Ekspor & Bagikan (pratinjau teks WhatsApp + tombol unduh CSV & JSON).
- **Kriteria Selesai (Acceptance Criteria):**
  - Jika penyimpanan gagal atau terjadi konflik versi `409`, UI tidak pernah menampilkan status palsu *"Disetujui"* dan nilai isian operator tetap utuh di layar.

### - [x] PIC-07: [PIC-UI Operator] Sub-Halaman Beban Kerja, Daftar Instansi, Status Sistem, & Kelola Operator (`S-06`..`S-08`, `S-10`, `S-11`)
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #97 | **Branch:** `feat/PIC-07-operator-pic-admin-views-ui` | **Depends on:** `PIC-03, PIC-04`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md` (`S-06`, `S-07`, `S-08`, `S-10`, `S-11`)
- **Tujuan Singkat:** Menyediakan tampilan pemantauan beban instansi, kesehatan sinkronisasi MAGMA/AI, serta pengelolaan master instansi PIC dan akun operator oleh Admin.
- **Rincian Pekerjaan:**
  - Bangun `S-06` Beban Kerja Instansi (kartu bar kapasitas yang bila diklik memfilter dasbor `S-02`) dan `S-10` Status Sistem (tabel kesegaran tiap sumber MAGMA & pemakaian kuota AI harian, tanpa kolom input API key apa pun).
  - Bangun `S-07` & modal `S-08` Daftar/Tambah/Ubah Instansi PIC (input chip kata kunci mandat 1–20 item, sakelar aktif/nonaktif dengan dialog konfirmasi tugas aktif; mode baca-saja bagi operator non-admin).
  - Bangun `S-11` Kelola Operator khusus Admin (tambah akun, ubah peran, reset kata sandi, nonaktifkan akun).
- **Kriteria Selesai (Acceptance Criteria):**
  - Operator biasa (non-admin) tidak melihat tombol ubah/tambah pada Instansi maupun menu Kelola Operator, dan halaman Status Sistem tidak pernah mengekspos kunci rahasia.

### - [x] PIC-08: [PIC-UI Warga] Tab Info Rekomendasi Publik & Penanggung Jawab Terverifikasi (`P-01` & `P-02`)
- **Epic:** `epic:rekomendasi` | **Owner:** `Dev-C` | **Priority:** `P1` | **Issue:** #98 | **Branch:** `feat/PIC-08-citizen-public-pic-ui` | **Depends on:** `SETUP-08, PIC-03`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md` (`P-01`, `P-02`), `docs/rekomendasi/pic-dispatch-stitch-prompts.md`
- **Tujuan Singkat:** Menampilkan rekomendasi kebencanaan resmi lintas domain beserta instansi penanggung jawab yang sudah disetujui operator kepada masyarakat umum di Portal Warga.
- **Rincian Pekerjaan:**
  - Bangun tampilan `P-01` di tab **Rekomendasi** Portal Warga (`/`): pencarian teks, segmented filter (`Semua · Gunung Api · Gempa Bumi · Gerakan Tanah`), grid kartu rekomendasi dengan kotak instansi penanggung jawab (*"Penanggung jawab sedang ditetapkan"* bila belum disetujui, atau catatan peninjauan ulang bila `needs_review`).
  - Bangun tampilan detail publik `P-02` berisi seluruh butir rekomendasi resmi utuh, daftar lengkap tindak lanjut instansi yang disetujui, tautan ke MAGMA Indonesia, kotak disclaimer PIC, dan footer atribusi.
- **Kriteria Selesai (Acceptance Criteria):**
  - Layar publik terbukti tidak menampilkan tag `Prioritas`, `SLA`, alasan AI, maupun nama operator, serta nyaman dibaca di layar HP maupun desktop.

---

### - [x] PIC-09: Hapus antarmuka Rekomendasi Publik dan Disposisi PIC
- **Epic:** `epic:rekomendasi` | **Branch:** `fix/PIC-09-remove-recommendations-ui` | **Depends on:** `PIC-02, PIC-03, PIC-04, PIC-08`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md`, `docs/unified_api_contract.md`
- **Kriteria Selesai (Acceptance Criteria):**
  - Hapus tab Rekomendasi di Portal Warga serta tab Disposisi PIC di Dashboard Pusdalops, termasuk layar dan klien API khusus kedua tab.
  - Login, administrasi akun operator, Radar Evakuasi, Lingkar Keluarga, Peta 3D, dan kontrak API rekomendasi tetap tersedia.
- **Koreksi cakupan:** PIC-10 memulihkan Disposisi PIC di Dashboard Pusdalops. Penghapusan antarmuka berlaku untuk tab Rekomendasi Portal Warga.

### - [x] PIC-10: Pulihkan Disposisi Rekomendasi di Dashboard Pusdalops
- **Epic:** `epic:rekomendasi` | **Branch:** `fix/PIC-10-restore-operator-recommendations` | **Depends on:** `PIC-04, PIC-05, PIC-06, PIC-07, PIC-09`
- **Referensi Dokumen:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md` (`S-02`–`S-11`), `docs/unified_api_contract.md`
- **Kriteria Selesai (Acceptance Criteria):**
  - Pulihkan tab Disposisi Rekomendasi & PIC dan seluruh alur operator beserta pembatasan sesi dan peran yang sudah ada.
  - Portal Warga tetap memiliki tab Risiko Saya, Lingkar Keluarga, dan Peta 3D. Tautan Portal Publik dari halaman login menuju beranda.

### - [x] PIC-11 — Akun dan penugasan instansi
- **Branch** `dev` sesuai permintaan, implementasi lokal tanpa commit.
- [x] Admin membuat akun terikat satu instansi. Akses ke data internal operator dibatasi di server.
- [x] Terima, kembalikan, laporkan progres dan selesaikan tugas per instansi serta versi.
- [x] Tampilkan progres di detail PIC, catat riwayat dan hitung beban aktif.
- [x] Uji dengan PostgreSQL terisolasi dan browser. Aktivasi database bersama terpisah.
- [Panduan portal instansi](docs/dokumentasi-kode/06-rekomendasi-pic/portal-instansi.md)

### - [x] PIC-12 — Peta penugasan instansi
- **Branch** `dev`
- Sinkronkan daftar tugas, titik kejadian, radius yang tersedia dan jarak GPS lokal. Pertahankan pembatasan akses instansi.

---

### 🟣 JALUR D — Pilar 4: Simulasi Gunung Api 3D (`/3d`)

### - [x] SIM-01: [3D-API] Endpoint Daftar 69 Gunung, Detail Zona 3D, & Kronologi Riwayat VAR/VEN/VONA
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #99 | **Branch:** `feat/SIM-01-volcano3d-core-history-api` | **Depends on:** `CORE-03, CORE-04`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 11, 12, & 14)
- **Tujuan Singkat:** Menyediakan API cepat ber-cache untuk daftar 69 gunung api aktif, ekstraksi poligon zona bahaya gunung terpilih, serta gabungan kronologi kejadian untuk mode Replay 3D.
- **Rincian Pekerjaan:**
  - Implementasikan `GET /api/volcano3d/status`, `GET /api/volcano3d/volcanoes` (urut Level IV → I, menggabungkan tanggal berlaku resmi `status-date`), dan `GET /api/volcano3d/volcano/:code` (`var_latest`, `vona_latest`, teks rekomendasi utuh, zona lingkaran/sektor, & tag ancaman).
  - Implementasikan `GET /api/volcano3d/history/:code` (`start_date` & `end_date` opsional): gabungkan & urutkan `VAR`, `VEN`, dan `VONA` dari terlama ke terbaru, tangani perbedaan struktur paginator MAGMA, ekstrak tinggi & arah kolom abu (`ashFromIndonesian` & penanganan gotcha `vch_asl` pada `ashFromVona`), serta jatuh bersih ke Snapshot bila semua panggilan live gagal.
- **Kriteria Selesai (Acceptance Criteria):**
  - Respons `/api/volcano3d/volcano/SMR` memuat teks rekomendasi utuh + zona lingkaran/sektor, dan `/history/SMR` mengembalikan urutan waktu naik beserta parameter tinggi/arah kolom abu yang akurat.

### - [x] SIM-02: [3D-API] Endpoint Pos Pengamatan (CCTV, Seismik Helicorder, Cuaca Puncak, & Proxy WMS)
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #100 | **Branch:** `feat/SIM-02-volcano3d-observatory-api` | **Depends on:** `CORE-02, CORE-05`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 7, 11.2, & 14)
- **Tujuan Singkat:** Melengkapi backend halaman 3D dengan data kamera visual/thermal, rekaman seismograf, cuaca puncak untuk konteks lahar hujan, dan tile peta zonasi WMS MAGMA.
- **Rincian Pekerjaan:**
  - Implementasikan `GET /api/volcano3d/visual/:code` (page dimulai dari `0`, cache 60 dtk, filter URL `https://`), `helicorder/:code`, dan `helicorder-detail/:scnl` (validasi regex `scnl`).
  - Implementasikan `GET /api/volcano3d/location?lat&lng` (memakai cache geohazard), `weather/:code` (proxy Open-Meteo ber-cache 10 mnt dengan koreksi elevasi puncak, curah hujan 12 jam, serta angin permukaan & `700 hPa`), dan `wms?layers&bbox` (validasi daftar workspace resmi & bbox `EPSG:3857`, batas ukuran gambar 2 MB).
- **Kriteria Selesai (Acceptance Criteria):**
  - Input path/query yang tidak valid (`smr` huruf kecil, `../`, `bbox` rusak, workspace asing) ditolak dengan HTTP `400`, dan seluruh respons menyertakan metadata sumber yang sesuai.

### - [x] SIM-03: [3D-UI] Kanvas MapLibre 3D Terrain, Crop Per Gunung, Basemap Switcher, & Kontrol Kamera
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #101 | **Branch:** `feat/SIM-03-volcano3d-terrain-camera-ui` | **Depends on:** `SETUP-08, SIM-01`
- **Optimasi lanjutan:** `perf/volcano3d-optimization` menambahkan cache disk DEM, pemuatan MapLibre sesuai kebutuhan, mode Low GPU dan transisi basemap.
- **Referensi Dokumen:** `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 15.1, 15.2, & 15.5), `docs/simulasi_3d/stitch-prompts-gunung-api-3d.md`
- **Tujuan Singkat:** Membangun kanvas topografi 3D nyata yang mulus dan hemat GPU untuk 69 gunung api dengan tema Dark Midnight Navy **VULKAS**.
- **Rincian Pekerjaan:**
  - Bangun halaman `apps/web/src/pages/3d.astro` dengan tema `.theme-3d-navy` (`#0F0B2C` / `#18133D`, **tanpa `backdrop-filter: blur`**), header pemilih + kolom cari 69 gunung (dikelompokkan Level IV → I), badge mode `LIVE API` / `SNAPSHOT LOKAL`, dan tombol lipat panel samping.
  - Konfigurasi MapLibre GL JS dengan 1 source DEM AWS Terrarium (`maxzoom: 12`), *crop bounds* ±18–25 km per gunung (menggunakan `jumpTo` saat pindah gunung agar hemat bandwidth), dan 3 pilihan basemap terbuka: *Citra Sentinel-2 2016 (EOX)*, *Topografi (OpenTopoMap)*, serta *OpenStreetMap*.
  - Pasang kontrol kamera orbit/pan linear bergaya luncur halus (*glide*), slider Skala Tinggi 3D (`1.0x–2.5x`), tombol *Putar 360°*, *Reset Kamera*, dan pastikan 0% loop repaint saat idle.
- **Kriteria Selesai (Acceptance Criteria):**
  - Pindah antar-gunung langsung melompat ke kotak *crop* gunung tujuan dengan kontur 3D yang mulus tanpa error konsol WebGL dan tanpa membebani CPU/GPU saat diam.

### - [x] SIM-04: [3D-UI] Visualisasi Poligon Radius Larangan, Sektor Bahaya, Label GPU, & Overlay WMS
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #102 | **Branch:** `feat/SIM-04-volcano3d-hazard-zones-wms-ui` | **Depends on:** `SIM-02, SIM-03`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 15.5)
- **Tujuan Singkat:** Menggambar lingkaran radius larangan dan busur sektor bahaya hasil ekstraksi rekomendasi tepat menempel di atas kontur lereng 3D tanpa menurunkan FPS.
- **Rincian Pekerjaan:**
  - Render GeoJSON lingkaran radius larangan (`#F65A4B`) dan poligon sektor mata angin (`#F2994A`) di atas terrain 3D.
  - Gambar label kawah gunung dan label jarak radius/sektor menggunakan *canvas-generated GPU symbol layer* (**tanpa** HTML DOM Marker dan tanpa `ScaleControl` agar tidak memicu `gl.readPixels` stall).
  - Tambahkan bagian lipat *Overlay WMS MAGMA* di panel kontrol kiri untuk menampilkan/menyembunyikan layer `workspace:layer_name` beserta penghitung peringatan bila tile WMS gagal dimuat.
- **Kriteria Selesai (Acceptance Criteria):**
  - Memilih Gunung Semeru menampilkan lingkaran `Radius 5 km` serta sektor `TG 13 km` dan `TG 17 km` lengkap dengan label yang selalu menghadap kamera dan 0 elemen DOM Marker.

### - [x] SIM-05: [3D-UI] Dual-Mode Timeline (`Terkini` vs `Replay Riwayat`) & Ekstrusi Kolom Abu 3D
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #103 | **Branch:** `feat/SIM-05-volcano3d-timeline-ash-ui` | **Depends on:** `SIM-04`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-teknis-gunung-api-3d.md` (Bagian 15.5 & 15.6), `docs/simulasi_3d/spec-magma-3d.md` (Fitur 3)
- **Tujuan Singkat:** Memvisualisasikan kolom abu letusan 3D yang melengkung mengikuti arah angin pada kondisi VONA terkini maupun saat memutar ulang riwayat kejadian gunung api.
- **Rincian Pekerjaan:**
  - Bangun komponen kolom abu 3D menggunakan native MapLibre `fill-extrusion` 7 segmen bertingkat (dikompensasi selisih elevasi terrain centroid) dan poligon koridor arah sebaran abu di permukaan, disertai *ash chip* ber-disclaimer *"Koridor = indikasi arah, bukan prakiraan sebaran."*
  - Bangun panel Timeline bawah dengan toggle `Terkini (Live)` vs `Replay Riwayat Asli`, filter rentang tanggal opsional, kontrol pemutar (`◀`, `▶/⏸`, `▶▶`, slider posisi), hitungan `VAR / VEN / VONA`, dan banner detail kejadian (termasuk tombol *Lihat Foto Letusan* bila foto tersedia).
  - Pastikan layer kolom abu & koridor langsung dibersihkan (`setAsh(null)`) apabila kejadian tidak memiliki data tinggi abu atau hasil filter bernilai `0` kejadian.
- **Kriteria Selesai (Acceptance Criteria):**
  - Memutar mode Replay memperbarui banner kejadian serta tinggi/arah lengkungan kolom abu 3D di setiap langkah, dan memilih rentang tanggal kosong membersihkan visual abu lama dari peta.

### - [x] SIM-06: [3D-UI] Inspektor Titik Lereng 3D & Integrasi Pin Lokasi GPS Saya
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #104 | **Branch:** `feat/SIM-06-volcano3d-slope-inspector-ui` | **Depends on:** `SIM-04`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-magma-3d.md` (Fitur 4), `docs/simulasi_3d/stitch-prompts-gunung-api-3d.md` (`L-02`)
- **Tujuan Singkat:** Memungkinkan warga atau petugas mengklik titik mana pun di lereng 3D (atau memakai GPS ponsel) untuk mengecek jarak ke kawah dan keterpaparan kawasan rawan bencana.
- **Rincian Pekerjaan:**
  - Tangani klik pada lereng peta (abaikan klik setelah *drag* kamera) dan tombol *📍 Lokasi GPS Saya* untuk menggambar pin symbol GPU beserta garis putus-putus ke pusat kawah.
  - Tampilkan kartu *Inspektor Titik* di atas tab panel samping: koordinat, jarak lurus Haversine & arah dari kawah, baris perbandingan faktual terhadap radius larangan utama & sektor rekomendasi, serta informasi Wilayah, KRB Gunung Api, Advisory pemodelan lahar (dengan disclaimer provisional), Kerentanan Gerakan Tanah, Gempa, dan Tsunami dari `/api/volcano3d/location`.
- **Kriteria Selesai (Acceptance Criteria):**
  - Membuka `/3d?code=SMR&lat=-8.18&lng=112.98` atau mengklik lereng langsung memasang pin, menarik garis ke kawah, dan menampilkan jarak beserta profil geohazard titik tersebut.

### - [x] SIM-07: [3D-UI] Empat Tab Panel Samping Pos Pengamatan (*Info, CCTV, Seismik, & Cuaca Puncak*)
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #105 | **Branch:** `feat/SIM-07-volcano3d-observatory-tabs-ui` | **Depends on:** `SIM-02, SIM-03`
- **Referensi Dokumen:** `docs/simulasi_3d/spec-magma-3d.md` (Fitur 5), `docs/simulasi_3d/stitch-prompts-gunung-api-3d.md` (`L-01`, `L-04`..`L-07`)
- **Tujuan Singkat:** Menyajikan seluruh data pos pengamatan gunung api (teks rekomendasi original, kamera visual/thermal, rekaman gempa helicorder, dan curah hujan/angin puncak) dalam satu panel samping yang ringkas.
- **Rincian Pekerjaan:**
  - **Tab Info:** identitas gunung, status & tanggal berlaku resmi, chip ancaman terdeteksi, daftar zona yang divisualisasikan beserta kutipan, **teks rekomendasi original MAGMA utuh**, ringkasan visual/klimatologi/kegempaan VAR terbaru, dan VONA terakhir.
  - **Tab CCTV / Thermal:** grid kamera pos pengamatan dengan penanda umur frame, tombol *Refresh* ber-debounce 5 detik, dan klik gambar untuk perbesar di modal ber-atribusi.
  - **Tab Seismik:** daftar kartu stasiun helicorder dengan cache-buster ringan 3 menit dan tombol *Full Size* yang memuat detail seismogram penuh.
  - **Tab Cuaca Puncak:** 4 kotak metrik (suhu puncak, curah hujan mm/jam, angin 10 m, angin `700 hPa`), grafik batang hujan 12 jam ke depan, dan kotak konteks kesiapsiagaan lahar hujan bila rekomendasi menyebut potensi lahar.
- **Kriteria Selesai (Acceptance Criteria):**
  - Keempat tab memuat data dengan caching klien per gunung, memiliki state loading/error dengan tombol *Coba lagi*, dan setiap blok menampilkan baris atribusi sumbernya.

### - [x] SIM-08: [3D-UI] Tautan Ringan ke Halaman Simulasi 3D Edukasi Standalone (`/3d`)
- **Epic:** `epic:simulasi-3d` | **Owner:** `Dev-D` | **Priority:** `P1` | **Issue:** #106 | **Branch:** `chore/SIM-08-standalone-3d-link` | **Depends on:** `SIM-07`
- **Catatan Revisi Scope:** Simulasi 3D dipertahankan sebagai halaman edukasi standalone (`/3d`, selesai pada `SIM-01`..`SIM-07`) **tanpa** embed iframe WebGL maupun sinkronisasi state lintas fitur agar Portal Warga (`/`) dan Dashboard Operator (`/operator`) tetap ringan. Tab *Peta 3D* & *Pantauan 3D* cukup menyediakan tombol tautan langsung ke `/3d`.

---

## Fase 3 — Integrasi Akhir, PWA, Audit Keamanan (7%), & Pengumpulan (`P2`)

### - [x] FINAL-01: Konfigurasi PWA Manifest, Ikon **VULKAS**, & Service Worker (`@vite-pwa/astro`)
- **Epic:** `epic:compliance` | **Owner:** `Dev-A` | **Priority:** `P2` | **Issue:** #107 | **Branch:** `feat/FINAL-01-pwa-service-worker` | **Depends on:** `RADAR-07, CIRCLE-09, PIC-08, SIM-07`
- **Referensi Dokumen:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md` (Bagian 11.4), `docs/radar_evakuasi/radar-evakuasi-technical-spec.md`
- **Tujuan Singkat:** Menjadikan aplikasi warga dapat di-install ke layar utama ponsel sebagai PWA penuh dengan dukungan Web Push dan cache aset statis yang aman.
- **Rincian Pekerjaan:**
  - Konfigurasi `manifest.webmanifest` **VULKAS** (ikon vektor gunung orisinal `#FED41E`/`#0F0B2C` — tanpa elemen logo pemerintah, `display: standalone`, `theme_color: #0F0B2C`).
  - Konfigurasi Service Worker untuk menyimpan cache shell HTML/JS/CSS/Font **tanpa pernah men-cache response `/api/*`**, menangani event klik `push` notification agar langsung memfokuskan/membuka tab aplikasi ke layar darurat, dan menyediakan banner ajakan pasang PWA ke layar utama.
- **Kriteria Selesai (Acceptance Criteria):**
  - Aplikasi terdeteksi *Installable PWA* di browser Chromium/Android, klik notifikasi Web Push membuka aplikasi dengan benar, dan endpoint `/api/*` selalu mengambil data segar / snapshot IndexedDB.

### - [ ] FINAL-02: Pengujian End-to-End Skenario Demo Penjurian Lintas Portal
- **Epic:** `epic:compliance` | **Owner:** `Dev-A` | **Priority:** `P2` | **Issue:** #108 | **Branch:** `chore/FINAL-02-e2e-demo-verification` | **Depends on:** `RADAR-08, PIC-06, PIC-07, FINAL-01`
- **Referensi Dokumen:** `docs/brief_ekosistem_aplikasi.md`
- **Tujuan Singkat:** Menguji keseluruhan alur demonstrasi juri dari hulu ke hilir di atas container produksi (`compose.prod.yaml`) agar bebas bug saat live demo maupun rekaman video.
- **Rincian Pekerjaan:**
  - Jalankan verifikasi otomatis/Playwright untuk skenario utuh:
    1. Warga membuka `/`, memilih kategori *Lansia*, memberi izin lokasi, dan membuat *Lingkar Keluarga*.
    2. Admin login ke `/operator`, memeriksa kunci privasi pada gunung Level II, lalu menyalakan *Simulasi Drill Level IV* pada gunung warga.
    3. Layar HP warga otomatis berubah menjadi alarm penuh + sirene → warga klik *Butuh Bantuan* → titik merah berdenyut muncul live di Radar Operator → saat GPS warga berpindah keluar radius, status otomatis terdeteksi keluar zona.
    4. Operator meninjau usulan PIC rekomendasi gunung tersebut, menyetujuinya, memeriksa tampilannya di tab *Rekomendasi* publik warga, dan membuka *Pantauan 3D* + *Replay* kolom abu.
- **Kriteria Selesai (Acceptance Criteria):**
  - Seluruh alur di atas berjalan lancar di atas `compose.prod.yaml` tanpa error `500`, tanpa error konsol browser, dan seluruh suite `bun test` lulus 100%.

### - [ ] FINAL-03: Audit Keamanan Kode, Riwayat Git, & Kepatuhan Atribusi (Bobot 7% Nilai Teknis)
- **Epic:** `epic:compliance` | **Owner:** `Dev-B` | **Priority:** `P2` | **Issue:** #109 | **Branch:** `chore/FINAL-03-security-attribution-audit` | **Depends on:** `FINAL-02`
- **Referensi Dokumen:** `docs/Peraturan_MAGMA_API_Hack_2026.pdf` (Hal. 6–8 Pasal 2–8)
- **Tujuan Singkat:** Memastikan tidak ada satu pun celah keamanan atau pelanggaran aturan atribusi/API MAGMA yang dapat mengurangi nilai atau mendiskualifikasi tim.
- **Rincian Pekerjaan:**
  - Pindai kode sumber dan seluruh riwayat `git log -p` untuk memastikan 0 kebocoran `secret_key`, token Bearer, URL database Neon asli, maupun API key LLM.
  - Uji akses langsung ke URL sensitif (`/.env`, `/package.json`), uji semua endpoint `/api/operator/*` tanpa cookie sesi (`401`) dan dengan cookie warga (`401`), serta audit tab Network browser pada seluruh halaman untuk memastikan 0 request langsung ke domain API `/api/v2` MAGMA.
  - Periksa keberadaan footer atribusi *"MAGMA Indonesia, PVMBG"*, waktu pembaruan, dan disclaimer resmi di seluruh layar Warga, Operator, dan `/3d`.
- **Kriteria Selesai (Acceptance Criteria):**
  - Semua poin pemeriksaan keamanan Pasal 7 dan pemeriksaan atribusi Pasal 8 lulus 100% tanpa temuan kritis.

### - [ ] FINAL-04: Pemindaian Kerentanan Dependensi (`npm audit`) & Inventaris Lisensi Open Source
- **Epic:** `epic:compliance` | **Owner:** `Dev-C` | **Priority:** `P2` | **Issue:** #110 | **Branch:** `chore/FINAL-04-dependency-audit-licenses` | **Depends on:** `FINAL-03`
- **Referensi Dokumen:** `docs/Peraturan_MAGMA_API_Hack_2026.pdf` (Hal. 3 Pasal 6.5, Hal. 8 Pasal 7.2, Hal. 9 Pasal 10)
- **Tujuan Singkat:** Menghasilkan lampiran resmi pemindaian keamanan dependensi dan daftar lengkap lisensi seluruh komponen perangkat lunak pihak ketiga sesuai syarat wajib pengumpulan.
- **Rincian Pekerjaan:**
  - Jalankan `bun pm audit` serta generate laporan standar `npm audit` (perbaiki/upgrade jika ada paket berkerentanan tinggi/kritis hingga mencapai `0 critical/high vulnerabilities`).
  - Ekstrak daftar seluruh library, framework, runtime, basemap peta, DEM terrain, dan API cuaca beserta nama, versi, sumber URL, dan jenis lisensinya (`npx license-checker`) ke dalam dokumen rapi `docs/security_and_licenses_report.md`.
- **Kriteria Selesai (Acceptance Criteria):**
  - File `docs/security_and_licenses_report.md` tersedia lengkap dengan output `npm audit` bersih dan tabel lisensi open-source seluruh komponen runtime.

### - [ ] FINAL-05: Penyusunan `README.md` Pengumpulan Resmi & Verifikasi Deploy HTTPS Cloudflare Tunnel
- **Epic:** `epic:compliance` | **Owner:** `Dev-D` | **Priority:** `P2` | **Issue:** #111 | **Branch:** `chore/FINAL-05-submission-readme-tunnel` | **Depends on:** `FINAL-04`
- **Referensi Dokumen:** `docs/Peraturan_MAGMA_API_Hack_2026.pdf` (Hal. 2 Pasal 6.3, Hal. 8 Pasal 9, Hal. 9 Pasal 10.5), `docs/tech_stack_dan_container.md` (Bagian 5)
- **Tujuan Singkat:** Menyelesaikan dokumentasi utama pengumpulan lomba dan memastikan URL demo publik HTTPS berjalan stabil melalui server tim + Cloudflare Tunnel.
- **Rincian Pekerjaan:**
  - Tulis `README.md` komprehensif di root repo yang mencakup seluruh butir wajib Pasal 6.3: nama & deskripsi **VULKAS**, permasalahan yang diselesaikan, penjelasan 4 fitur utama & cara kerja, detail pemanfaatan endpoint API MAGMA & arsitektur cache/token 1x/jam, teknologi yang digunakan, petunjuk instalasi/menjalankan via Podman & Docker Compose, penjelasan alternatif open-source drop-in (PostgreSQL untuk Neon & Ollama untuk Cloud AI sesuai Pasal 10.5), tautan ke laporan `npm audit` & lisensi komponen, serta pencantuman penggunaan asisten AI (**Antigravity**) sesuai Pasal 9.
  - Verifikasi deployment `compose.prod.yaml` di server melalui HTTPS Cloudflare Tunnel (uji Geolocation GPS di HP nyata, cookie `__Host-`, dan koneksi SSE > 2 menit).
- **Kriteria Selesai (Acceptance Criteria):**
  - `README.md` menjawab 100% syarat dokumen pengumpulan lomba dan URL demo HTTPS dapat diakses lancar dari HP maupun laptop juri.

---

## Fase 4 — Fitur Tambahan / Stretch Goals (`P3` — Opsional)
*HANYA dikerjakan apabila seluruh task `SETUP-01` s/d `FINAL-05` sudah selesai (`[x]`) dan stabil di branch `dev`.*

### - [x] PLUS-01: [Stretch-3D] Overlay Titik Kepatuhan Warga (Khusus Operator) & Desa Terdekat di Lereng 3D
- **Epic:** `epic:stretch` | **Owner:** `Dev-D` | **Priority:** `P3` | **Issue:** #112 | **Branch:** `feat/PLUS-01-stretch-3d-citizens-villages` | **Depends on:** `SIM-08`
- **Referensi Dokumen:** `docs/fitur_tambahan.md` (Bagian 1)
- **Tujuan Singkat:** Menampilkan posisi warga yang masih bertahan di zona larangan vs warga yang sudah bergerak mengungsi beserta titik desa terdekat langsung di atas kontur lereng 3D khusus bagi sesi Operator.
- **Rincian Pekerjaan:**
  - Tambahkan layer symbol GPU pada `/3d` (hanya dimuat jika sesi cookie `operator` valid dan gunung tidak terkunci privasinya) yang membedakan warga diam di dalam radius larangan vs bergerak keluar zona, ditambah marker nama & jarak desa-desa terdekat di sekitar lereng.
- **Kriteria Selesai (Acceptance Criteria):**
  - Pengunjung `/3d` publik tidak pernah menerima data titik warga, sedangkan operator yang login dapat melihat sebaran warga & desa terdekat di lereng 3D tanpa penurunan FPS.

### - [x] ~~PLUS-02: [Stretch-Lingkar] Perwakilan Anggota Keluarga Rentan Tanpa HP ke Peta Radar Evakuasi~~ *(Dieliminasi)*
- **Epic:** `epic:stretch` | **Owner:** `Dev-B` | **Priority:** `P3` | **Issue:** #113 | **Status:** Dieliminasi sesuai keputusan tim (tidak dipakai pada rilis hackathon; tetap menjadi ide pengembangan lanjutan di `docs/fitur_tambahan.md`).

### - [ ] PLUS-03: [Stretch-Radar] Pin Posko Pengungsian & Ekspor Koordinat Klaster Prioritas SAR
- **Epic:** `epic:stretch` | **Owner:** `Dev-A` | **Priority:** `P3` | **Issue:** #114 | **Branch:** `feat/PLUS-03-stretch-shelter-pins-sar-export` | **Depends on:** `RADAR-08`
- **Referensi Dokumen:** `docs/fitur_tambahan.md` (Bagian 3)
- **Tujuan Singkat:** Menambahkan alat bantu komando di peta Radar Evakuasi untuk menandai lokasi Posko Darurat serta mengekspor daftar koordinat warga prioritas bagi tim SAR lapangan.
- **Rincian Pekerjaan:**
  - Izinkan operator memasang/menghapus pin lokasi Posko Pengungsian / Titik Kumpul di luar zona bahaya pada peta Radar Evakuasi dan mengunduh/menyalin daftar koordinat titik warga *Butuh Bantuan* yang sedang disaring.
- **Kriteria Selesai (Acceptance Criteria):**
  - Operator dapat menambahkan pin posko di peta dan mengekspor daftar koordinat warga prioritas dengan sanitasi CSV yang aman.

- [x] Tindak lanjut RADAR-06/CIRCLE-05 pada `feat/RADAR-06-my-risk-volcano-catalog`. Ketuk puncak untuk melihat informasi gunung, kembali ke gunung terdekat melalui GPS, dan popup informasi yang sama di Lingkar Keluarga.
