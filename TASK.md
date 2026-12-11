# TASK.md — Master Backlog & Pelacak Sinkronisasi GitHub Issues (**VULKAS**)

**Kompetisi:** MAGMA API Hackathon 2026 (Batas Pengumpulan: Sebelum 14 Desember 2026)  
**Tim:** 4 Developer menggunakan **Antigravity** (Eksekusi via Container Podman/Docker — **tanpa Bun lokal di host**)

---

## Aturan Wajib Penggunaan `TASK.md` (Untuk Tim & AI Agent)

1. **Alur Branching Git:**
   - `main` = **Deploy / Production saja** (dilarang commit/merge fitur langsung ke `main`).
   - `dev` = **Integrasi Development** (seluruh branch task dibuat dari `dev` dan di-PR/merge kembali ke `dev`).
2. **Legenda Status Checkbox (Wajib Diupdate Agent):**
   - `- [ ]` = **Todo** (belum dikerjakan)
   - `- [-]` = **In Progress** (sedang dikerjakan di branch fitur terkait)
   - `- [x]` = **Done** (kode selesai, tes lulus di container, siap/sudah merge ke `dev`)
3. **Sinkronisasi Otomatis ke GitHub Issues:**
   - Otomatis via GitHub Actions (`.github/workflows/sync-task-issues.yml`) setiap `TASK.md` di-push ke `dev`/`main`, **atau** jalankan manual di host:
     - Cek pratinjau: `node scripts/sync-issues.mjs --dry-run`
     - Buat/sinkronkan ke GitHub: `GITHUB_TOKEN=<token> node scripts/sync-issues.mjs --apply`
   - **Jangan mengubah format baris `### - [ ] T-XX:` dan baris `- **Epic:** ...`** agar parser sinkronisasi GitHub Issue tetap berjalan akurat.

---

## Fase 0 — Setup Monorepo, Container, Database, & Design System (`P0`)
*Selesaikan & merge Fase 0 ke `dev` terlebih dahulu sebagai fondasi bersama.*

### - [ ] T-01: Setup Monorepo Bun, Container Podman/Docker, & Konfigurasi Dasar
- **Epic:** `epic:setup` | **Priority:** `P0` | **Issue:** `-` | **Branch:** `chore/T-01-monorepo-container-setup` | **Depends on:** `-`
- **Spec:** `docs/tech_stack_dan_container.md`
- **Scope:** Inisialisasi workspace (`apps/api`, `apps/web`, `packages/shared`), `apps/api/Containerfile` (`docker.io/oven/bun:1-slim` + `openssl`), `apps/web/Containerfile`, `compose.yaml` (dev hot-reload), `compose.prod.yaml` (Caddy 2 + Hono API siap Cloudflare Tunnel), `Caddyfile` (`flush_interval -1` & rewrite `/j/*`), `.env.example`, dan `.gitignore`.
- **Acceptance Criteria:**
  - `podman compose up -d --build` (maupun `docker compose`) berhasil menyalakan `web` (:4321) dan `api` (:3000) tanpa membutuhkan `bun` di mesin host.
  - Endpoint `GET /api/health` dapat diakses lewat origin frontend (`http://localhost:4321/api/health`).
  - `.gitignore` mengabaikan `.env`, `.env.*` (`!.env.example`), `node_modules/`, `dist/`, dan data lokal.

### - [ ] T-02: Implementasi Unified Prisma Schema, Migrasi Awal, & Shared Zod/Geo Helpers
- **Epic:** `epic:setup` | **Priority:** `P0` | **Issue:** `-` | **Branch:** `feat/T-02-prisma-schema-shared` | **Depends on:** `T-01`
- **Spec:** `docs/unified_database_schema.md`, `docs/unified_api_contract.md`
- **Scope:** Buat `apps/api/prisma/schema.prisma` persis sesuai kontrak terpadu, script seed awal daftar 9 instansi PIC bawaan (`agencies`) + CLI pembuat akun Admin pertama, serta paket `packages/shared` berisi perhitungan Haversine, bearing 8 sektor mata angin, generator kode 6 karakter, dan skema Zod validasi dasar Indonesia (`lat -11.5..6.5`, `lng 94.5..141.5`, `code`).
- **Acceptance Criteria:**
  - `podman compose exec api bunx prisma validate` dan migrasi ke database Neon (`DATABASE_URL` / `DIRECT_URL`) berhasil tanpa error.
  - Unit test geometri (`haversine`, `bearing -> 8 sektor`, normalisasi kode & nickname) lulus 100% di container.

### - [ ] T-03: Setup Design System `shadcn/ui`, App Shells 2 Portal, & Footer Atribusi Wajib
- **Epic:** `epic:setup` | **Priority:** `P0` | **Issue:** `-` | **Branch:** `feat/T-03-design-system-app-shells` | **Depends on:** `T-01`
- **Spec:** `docs/design_system_magma_geohazard_google_stitch.md`, `docs/brief_ekosistem_aplikasi.md`
- **Scope:** Pasang Tailwind CSS + `@astrojs/react` + `shadcn/ui` + `lucide-react` + `maplibre-gl` di `apps/web`. Override penuh CSS variables `shadcn/ui` ke palet `#0F0B2C` (Midnight Navy), `#303CEC` (Electric Blue), `#FED41E` (Vibrant Yellow), `#F65A4B` (Danger), `#3C8558` (Safe), font `Plus Jakarta Sans`, radius pill `rounded-full` & kartu `rounded-[24px]`, serta kelas `.theme-3d-navy` (tanpa `backdrop-filter: blur`). Buat shell Portal Warga (`/` dengan 4-tab Floating Pill Bottom Nav), shell Dashboard Operator (`/operator` dengan Top Bar Navy), dan komponen reusable `AttributionFooter` + `LevelBadge`.
- **Acceptance Criteria:**
  - Komponen `Button`, `Card`, `Badge`, `Tabs`, `Sheet`, dan `Dialog` tampil 100% mengikuti Design System (bukan gaya abu-abu standar `shadcn`).
  - `AttributionFooter` selalu merender *"Sumber: MAGMA Indonesia, PVMBG"*, waktu pembaruan, mode (`LIVE API` / `SNAPSHOT LOKAL`), dan disclaimer resmi tanpa logo pemerintah.

---

## Fase 1 — Core Shared Backend (`P0`)
*Menyediakan layanan pusat MAGMA, ekstraksi AI/heuristik, sesi keamanan, dan SSE untuk dipakai ke-4 pilar fitur.*

### - [ ] T-04: Shared MAGMA Client, Lock Login 1x/Jam di DB, Snapshot Fallback, & Sync Worker
- **Epic:** `epic:core-backend` | **Priority:** `P0` | **Issue:** `-` | **Branch:** `feat/T-04-magma-client-worker` | **Depends on:** `T-02`
- **Spec:** `docs/tech_stack_dan_container.md`, `docs/simulasi_3d/spec-teknis-gunung-api-3d.md`, `docs/rekomendasi/pic-dispatch-technical-spec.md`
- **Scope:** Bangun klien terpusat `apps/api/src/magma/` dengan whitelist resmi endpoint Postman collection, penyimpanan token di tabel `magma_auth` (`id=1`), *single-flight login lock*, *cooldown* keras 1 jam (berhasil maupun gagal, tanpa pernah menulis URL ber-`secret_key` ke log), penghormatan header `429 Retry-After`, indeks *Mode Snapshot Lokal* dari `docs/MAGMA - OPEN API v2 (Public).postman_collection.json`, serta worker sinkronisasi berkala (`volcano/list`, `status-date`, `var`, `ven`, `vona`, `ground-movement`, `earthquake-tsunami`) dengan jeda antar-request ≥ 3 detik.
- **Acceptance Criteria:**
  - 10 panggilan paralel saat token kosong/401 hanya memicu tepat **1 request login**, dan panggilan dalam masa cooldown < 1 jam tidak pernah menembak endpoint login lagi (teruji unit test).
  - Saat `MAGMA_APP_ID`/`MAGMA_SECRET_KEY` kosong atau upstream gagal, data otomatis terisi dari Snapshot Postman dengan penanda `mode: "SNAPSHOT LOKAL"`.

### - [ ] T-05: Shared Geohazard Risk Engine, Ekstraktor Zona/Rekomendasi, Thin LLM Adapter, & SSE Hub
- **Epic:** `epic:core-backend` | **Priority:** `P0` | **Issue:** `-` | **Branch:** `feat/T-05-risk-engine-llm-sse` | **Depends on:** `T-04`
- **Spec:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md`, `docs/simulasi_3d/spec-teknis-gunung-api-3d.md`, `docs/tech_stack_dan_container.md`
- **Scope:** Implementasi cache grid ~220m (`geohazard_cache`) untuk `/api/public/geohazard/my-location`, fungsi murni `buildRiskProfile` (tanpa vonis kata *"Aman/Bahaya"* buatan sistem), parser heuristik ekstraksi radius lingkaran & sektor mata angin + tag ancaman dari teks rekomendasi bebas, adapter HTTP tipis `fetch` OpenAI-compatible (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`) dengan validator ketat & fallback deterministik 100%, serta Hub SSE (`GET /api/events/citizen` & `GET /api/events/operator`) dengan heartbeat 20 detik.
- **Acceptance Criteria:**
  - Parser heuristik lulus uji teks rekomendasi Semeru (radius 5 km + sektor TG 13 km & 17 km, mengabaikan sempadan 500 m), Merapi, dan Anak Krakatau.
  - Tanpa konfigurasi `LLM_*`, ekstraksi zona dan pemetaan kata kunci tetap berjalan 100% tanpa error.
  - Endpoint `GET /api/public/risk?lat&lng` mengembalikan fakta jarak, arah sektor, radius rekomendasi, KRB, dan blok `sources`.

### - [ ] T-06: Middleware Keamanan, Sesi Perangkat Warga, Auth Operator, CSRF, & Rate Limiter
- **Epic:** `epic:core-backend` | **Priority:** `P0` | **Issue:** `-` | **Branch:** `feat/T-06-auth-security-middleware` | **Depends on:** `T-02`
- **Spec:** `docs/unified_api_contract.md`, `docs/rekomendasi/pic-dispatch-technical-spec.md`
- **Scope:** Implementasi 3 resolusi cookie terpisah (`citizen`, `circle`, `operator` dengan prefix `__Host-` di prod HTTPS dan `dev_` di localhost), hashing password operator (`Bun.password` Argon2id / `crypto.scrypt` timing-safe), endpoint `/api/operator/auth/{login,logout,me}` & manajemen akun `/api/operator/users*` (termasuk aturan `R-LAST-ADMIN`), pengecekan wajib header `Origin === APP_ORIGIN` pada metode non-GET/HEAD, security headers, dan rate limiter per IP (`CF-Connecting-IP` saat `TRUST_PROXY=1`).
- **Acceptance Criteria:**
  - Request non-GET dengan `Origin` asing ditolak `403`; akses `/api/operator/*` tanpa login ditolak `401`; operator biasa yang mengakses aksi Admin ditolak `403`.
  - Admin aktif terakhir tidak dapat dinonaktifkan atau diturunkan perannya (`409 LAST_ADMIN`).

---

## Fase 2 — Functional Requirements (4 Jalur Fitur Paralel untuk 4 Developer) (`P1`)
*Setelah Fase 0 & Fase 1 masuk ke `dev`, keempat jalur di bawah ini dapat dikerjakan secara paralel oleh 4 anggota tim di branch masing-masing.*

### Jalur A — Pilar 1: Radar Evakuasi & Peringatan Darurat Level IV

### - [ ] T-07: [FR-Radar] Backend Radar Evakuasi, Kunci Privasi Level I–II, Drill Level IV, & Anti-Status-Basi
- **Epic:** `epic:radar-evakuasi` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-07-radar-evakuasi-backend` | **Depends on:** `T-05, T-06`
- **Spec:** `docs/radar_evakuasi/radar-evakuasi-technical-spec.md`
- **Scope:** Implementasi `/api/citizen/{me,profile,location,emergency-response,push-subscribe,data}`, `/api/operator/radar/{overview,:volcanoCode}`, dan `/api/operator/drills*` + pengiriman Web Push VAPID & broadcast SSE. Terapkan kunci privasi server-side (`pins: []` saat gunung Level I–II tanpa VEN 24 jam & tanpa Drill), isolasi penuh `evacuation_drills` dari `volcanoes.status_level`, algoritma `evaluateEmergencyMobility` (`stationary` → `moving_away` ≥ 300 m → `auto_exited_zone` keluar radius), dan *staleness decay* 15 menit.
- **Acceptance Criteria:**
  - Gunung Level I/II tanpa darurat mengembalikan `privacy_locked: true` dan `pins: []` dari server.
  - Saat Drill Level IV diaktifkan Admin, `official_status` gunung tidak berubah, namun warga di radius ≤ 30 km menerima sinyal SSE/Web Push berlabel drill dan `pins` terbuka bagi operator.
  - Unit test `evaluateEmergencyMobility` dan *staleness decay* (AC-RADAR-01 s/d AC-RADAR-08) lulus seluruhnya.

### - [ ] T-08: [FR-Radar] Frontend Warga — Orientasi Kerentanan, Tab Risiko Saya, & Layar Alarm Sirene Level IV
- **Epic:** `epic:radar-evakuasi` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-08-citizen-radar-alarm-ui` | **Depends on:** `T-03, T-07`
- **Spec:** `docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md`, `docs/radar_evakuasi/stitch-prompts-radar-evakuasi.md`
- **Scope:** Bangun layar `W-01` (consent lokasi + chip 1-tap `Umum/Lansia/Disabilitas/Ibu Hamil` tanpa akun), `W-02` (peta MapLibre + OpenStreetMap *Risiko Saya*, radius/sektor gunung terdekat, floating preview card), `W-03` (*Full-Screen Emergency Takeover* saat Level IV/Drill dengan pita kuning `SIMULASI LATIHAN`, sirene `Web Audio API`, getar, `Screen Wake Lock`, & 3 tombol raksasa yang otomatis mengaktifkan Live GPS 30–60 dtk), `W-04` (bottom sheet konfirmasi otomatis saat terdeteksi keluar radius / > 15 mnt), dan `W-05` (pengaturan profil & hapus data).
- **Acceptance Criteria:**
  - Begitu event SSE darurat/drill masuk, layar warga langsung beralih ke `W-03` + membunyikan sirene; satu ketukan tombol kondisi mematikan sirene dan mengirim status + GPS live.
  - Saat warga `Butuh Bantuan` berpindah ke luar radius larangan, bottom sheet konfirmasi `W-04` otomatis muncul.

### - [ ] T-09: [FR-Radar] Frontend Operator — Tab Radar Evakuasi Peta, Pin Berwarna, Filter, & Modal Drill
- **Epic:** `epic:radar-evakuasi` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-09-operator-radar-dashboard-ui` | **Depends on:** `T-03, T-07`
- **Spec:** `docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md`, `docs/radar_evakuasi/stitch-prompts-radar-evakuasi.md`
- **Scope:** Bangun tab **Radar Evakuasi** di `/operator` (`R-01`..`R-03`): banner peringatan gunung kritis & pita kuning Drill aktif, dropdown gunung + pintasan ke 3D, 4 kartu metrik, filter cepat (kategori kerentanan, status, di dalam radius, sinyal live vs lama), peta MapLibre dengan titik warga berwarna (`Umum #303CEC`, `Lansia #F65A4B`, `Disabilitas #F2994A`, `Ibu Hamil #8B5CF6`), efek pulse *Butuh Bantuan (Diam)*, panah gerak menjauh, titik meredup > 15 mnt, kartu Mode Privasi Terkunci untuk Level I–II, panel detail titik warga, dan modal Admin *Mulai/Hentikan Simulasi Drill Level IV*.
- **Acceptance Criteria:**
  - Perubahan status/lokasi warga dari `W-03` langsung memperbarui titik & angka statistik di peta Radar Operator secara *real-time* via SSE.
  - Tidak ada aksi kompleks plotting posko/penugasan tim di luar scope inti, dan seluruh elemen mengikuti Design System.

---

### Jalur B — Pilar 2: Lingkar Aman Keluarga

### - [ ] T-10: [FR-Lingkar] Backend Lingkar Aman Keluarga (Kode 6 Karakter, Pindah HP, Pin Tetap, & Check-in)
- **Epic:** `epic:lingkar-keluarga` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-10-lingkar-keluarga-backend` | **Depends on:** `T-05, T-06`
- **Spec:** `docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md`, `docs/unified_api_contract.md`
- **Scope:** Implementasi seluruh endpoint `/api/circles/*`: pembuatan lingkar, pengajuan gabung anggota baru & pindah HP (`verification_code` 2 digit, tanpa membocorkan daftar anggota ke calon), persetujuan/penolakan pengelola (mencabut sesi HP lama saat `device_change`, larangan approve diri sendiri), pengiriman GPS & riwayat 24 jam (dibekukan saat Mode Darurat), titik tetap keluarga (*Rumah/Ladang/Sekolah*, maks. 10), check-in manual (`gps`, `pin`, `with_member`), laporan status keselamatan, aturan `R-LAST-ADMIN`, rotasi kode, dan generator teks ringkasan WhatsApp tanpa koordinat mentah.
- **Acceptance Criteria:**
  - Seluruh skenario integrasi AC-05 s/d AC-18 pada spesifikasi teknis Lingkar Keluarga lulus (termasuk outbox `recorded_at` lama tidak menimpa lokasi yang lebih baru, dan `GET /api/circles/state` 0 request keluar ke MAGMA).

### - [ ] T-11: [FR-Lingkar] Frontend Warga — Tab Lingkar Aman Keluarga & Dukungan Offline IndexedDB
- **Epic:** `epic:lingkar-keluarga` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-11-lingkar-keluarga-ui-offline` | **Depends on:** `T-03, T-10`
- **Spec:** `docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md`, `docs/lingkar_keluarga/stitch-prompts-lingkar-aman-keluarga.md`
- **Scope:** Bangun seluruh alur layar `S-01` s/d `S-20` di dalam tab **Lingkar Keluarga** Portal Warga (`/`) serta rute undangan `/j/:code` (`join.astro`): buat/gabung lingkar dengan chip nama panggilan siap ketuk, layar tunggu angka verifikasi 2 digit + tombol WA, peta lingkar bersama + pin anggota & titik tetap, detail profil risiko anggota, check-in manual (tetap berfungsi walau izin GPS ditolak), tandai *"Bersama saya"*, kelola pengelola/kode, laporan kondisi darurat `S-18`, serta penyimpanan snapshot terakhir & antrean outbox offline di IndexedDB (`idb`).
- **Acceptance Criteria:**
  - Tidak ada kata *"login"*, *"akun"*, atau vonis sistem *"Aman/Bahaya"* di UI (kata *"Aman"* hanya tampil bersama nama pelapor & jam).
  - Saat koneksi dimatikan (offline), peta/daftar tetap memuat snapshot terakhir dengan banner waktu data, dan check-in/lapor kondisi terkirim otomatis saat kembali online.

---

### Jalur C — Pilar 3: Disposisi Rekomendasi & Pembagian PIC

### - [ ] T-12: [FR-PIC] Backend Assignment Engine, Antrean Usulan AI/Rules, Approval, & Ekspor CSV/WA
- **Epic:** `epic:rekomendasi` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-12-pic-dispatch-backend` | **Depends on:** `T-05, T-06`
- **Spec:** `docs/rekomendasi/pic-dispatch-technical-spec.md`, `docs/unified_api_contract.md`
- **Scope:** Implementasi pemecah butir rekomendasi bernomor (`R-CLEAN`, `R-POINTS` tanpa mengubah isi kalimat resmi), `R-HASH`, `R-PRIORITY` & `R-SLA` deterministik, worker pemroses `proposal_queue` dengan adapter AI + validator ketat & fallback `assignLocally` berbasis kata kunci/beban kapasitas instansi, transisi `needs_review` saat rekomendasi yang sudah `approved` berubah isi, endpoint `/api/operator/{recommendations*,assignments*,proposals,workload,agencies*,export.csv,export.json,share-text,system-status}` (optimistic lock `version` + sanitasi CSV formula injection), serta endpoint publik `/api/public/recommendations*`.
- **Acceptance Criteria:**
  - Endpoint publik hanya menampilkan penugasan `approved` / `needs_review` tanpa pernah membocorkan `priority`, `sla`, `reason`, `note`, nama operator, maupun memicu panggilan AI/MAGMA.
  - Perubahan teks rekomendasi resmi tidak pernah menimpa penugasan yang sudah disetujui operator (status berubah menjadi `needs_review`).

### - [ ] T-13: [FR-PIC] Frontend Operator — Tab Disposisi Rekomendasi & PIC, Beban Kerja, & Kelola Instansi
- **Epic:** `epic:rekomendasi` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-13-operator-pic-dashboard-ui` | **Depends on:** `T-03, T-12`
- **Spec:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md`, `docs/rekomendasi/pic-dispatch-stitch-prompts.md`
- **Scope:** Bangun halaman login `/operator/masuk` (`S-01`) dan tab **Disposisi Rekomendasi & PIC** di `/operator` (`S-02`..`S-11`): kartu ringkasan antrean, filter multi-kriteria & arsip, kartu rekomendasi dengan tag internal `Prioritas ...` (dibedakan tegas dari badge level resmi gunung), halaman/panel 2 kolom Detail Data Resmi Utuh vs Penugasan Per Poin (`S-03`) termasuk mode pembanding teks saat *Perlu ditinjau ulang*, form Ubah Penugasan dengan penanganan konflik versi `409` (`S-05`), modal Minta Usulan Ulang (`S-04`) & Ekspor/WA (`S-09`), sub-halaman Beban Kerja Instansi (`S-06`), Daftar/Form Instansi (`S-07`/`S-08`), Status Sistem (`S-10`), dan Kelola Operator (`S-11`).
- **Acceptance Criteria:**
  - Tidak ada input API key di UI dan tidak ada penyimpanan penugasan di `localStorage`; semua aksi simpan menunggu konfirmasi server sebelum mengubah tampilan status.
  - Disclaimer PIC dan atribusi MAGMA selalu tampil di footer.

### - [ ] T-14: [FR-PIC] Frontend Warga — Tab Info Rekomendasi Publik & PIC Terverifikasi
- **Epic:** `epic:rekomendasi` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-14-citizen-public-recommendations-ui` | **Depends on:** `T-03, T-12`
- **Spec:** `docs/rekomendasi/pic-dispatch-alur-aplikasi.md` (`P-01`, `P-02`)
- **Scope:** Bangun tab **Rekomendasi** di Portal Warga (`/`): pencarian lokasi/gunung, filter kategori (`Semua · Gunung Api · Gempa Bumi · Gerakan Tanah`), daftar kartu rekomendasi resmi dengan kotak instansi penanggung jawab yang sudah disetujui (*"Penanggung jawab sedang ditetapkan"* bila belum disetujui), tampilan detail lengkap butir rekomendasi resmi + tautan MAGMA, serta disclaimer PIC & atribusi resmi.
- **Acceptance Criteria:**
  - Tampilan responsif mobile & desktop sesuai Design System, bebas label internal operator (`Prioritas`, `SLA`, nama operator, atau label AI).

---

### Jalur D — Pilar 4: Simulasi Gunung Api 3D (`/3d`)

### - [ ] T-15: [FR-3D] Backend Endpoints Simulasi Gunung Api 3D (`/api/volcano3d/*`)
- **Epic:** `epic:simulasi-3d` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-15-volcano3d-backend` | **Depends on:** `T-04, T-05`
- **Spec:** `docs/simulasi_3d/spec-magma-3d.md`, `docs/simulasi_3d/spec-teknis-gunung-api-3d.md`, `docs/unified_api_contract.md`
- **Scope:** Implementasi seluruh endpoint `/api/volcano3d/{status,volcanoes,volcano/:code,history/:code,visual/:code,helicorder/:code,helicorder-detail/:scnl,location,weather/:code,wms}` di Hono menggunakan cache/snapshot bersama: penggabungan kronologis `VAR` + `VEN` + `VONA` (menangani perbedaan bentuk paginator MAGMA & gotcha tinggi kolom abu `ashFromVona` / `ashFromIndonesian`), proxy Open-Meteo (suhu terkoreksi elevasi puncak, hujan 12 jam, angin 10 m & `700 hPa`), serta proxy tile WMS MAGMA ber-validasi workspace.
- **Acceptance Criteria:**
  - `GET /api/volcano3d/volcanoes` mengembalikan 69 gunung urut Level IV → I baik dalam Mode Live maupun Mode Snapshot Lokal.
  - Seluruh validasi parameter (`code`, `scnl`, `lat/lng`, rentang tanggal, `workspace:layer`, `bbox`) menolak input tidak valid dengan `400`.

### - [ ] T-16: [FR-3D] Frontend Simulasi 3D (`/3d` Standalone & `?embed=1`) — Terrain, Zona, Kolom Abu, & 4 Tab Pos
- **Epic:** `epic:simulasi-3d` | **Priority:** `P1` | **Issue:** `-` | **Branch:** `feat/T-16-volcano3d-frontend` | **Depends on:** `T-03, T-15`
- **Spec:** `docs/simulasi_3d/spec-magma-3d.md`, `docs/simulasi_3d/spec-teknis-gunung-api-3d.md`, `docs/simulasi_3d/stitch-prompts-gunung-api-3d.md`
- **Scope:** Bangun halaman `apps/web/src/pages/3d.astro` + komponen React/shadcn varian `.theme-3d-navy` (Dark Midnight Navy **tanpa `backdrop-filter: blur`**): pemilih/pencarian 69 gunung, kanvas MapLibre GL + AWS Terrarium DEM dengan *crop bounds* ±18–25 km per gunung & `jumpTo`, 3 basemap terbuka (EOX Sentinel-2 2016, OpenTopoMap, OpenStreetMap), kontrol orbit/pan mulus + Putar 360° + skala tinggi 3D + toggle WMS, poligon lingkaran radius & sektor bahaya + label symbol GPU (tanpa DOM Marker), Dual Mode Timeline (`Terkini` vs `Replay Riwayat Asli`) dengan kolom abu 3D `fill-extrusion` 7 segmen & pembersihan layer saat 0 kejadian, Inspektor Titik Lereng & Pin GPS, 4 tab Pos Pengamatan (*Info + teks rekomendasi original utuh*, *CCTV/Thermal* debounce 5 dtk, *Seismik Helicorder + modal Full Size*, *Cuaca Puncak*), serta dukungan penuh URL `?code=...&lat=...&lng=...&mode=replay&embed=1` untuk di-embed di tab **Peta 3D** Warga dan **Pantauan 3D** Operator.
- **Acceptance Criteria:**
  - Kanvas 3D ringan (0% loop `triggerRepaint` saat idle, 0 DOM Marker), teks rekomendasi original tampil utuh, dan parameter `?embed=1` bekerja mulus di dalam Portal Warga maupun Dashboard Operator.

---

## Fase 3 — Integrasi Lintas Portal, Audit Keamanan (7%), & Pengumpulan (`P2`)

### - [ ] T-17: Integrasi End-to-End 2 Portal, PWA Service Worker, & Uji Skenario Demo Juri
- **Epic:** `epic:compliance` | **Priority:** `P2` | **Issue:** `-` | **Branch:** `feat/T-17-e2e-portal-pwa-integration` | **Depends on:** `T-08, T-09, T-11, T-13, T-14, T-16`
- **Spec:** `docs/brief_ekosistem_aplikasi.md`, `docs/tech_stack_dan_container.md`
- **Scope:** Konfigurasi `@vite-pwa/astro` (manifest installable + cache aset aplikasi tanpa men-cache `/api/*`), sambungkan pintasan lintas modul (mis. klik *"Buka Kontur 3D Gunung Ini"* dari Radar Evakuasi Operator atau dari kartu Risiko Saya Warga langsung membuka `/3d?code=...&lat=...&lng=...&embed=1`), dan jalankan pengujian end-to-end penuh (termasuk alur demo: Admin klik *Mulai Simulasi Drill Level IV* → HP Warga berbunyi sirene layar penuh → Warga klik *Butuh Bantuan* → titik muncul live di Radar Operator → rekomendasi gunung tersebut dipetakan & disetujui PIC-nya → tampil di halaman publik Warga).
- **Acceptance Criteria:**
  - `compose.prod.yaml` berhasil di-build penuh dan seluruh alur Warga ↔ Operator ↔ 3D berjalan tanpa error konsol maupun request bocor ke domain MAGMA dari tab Network browser.

### - [ ] T-18: Hardening Keamanan (Bobot 7%), Laporan `npm audit`, & Inventaris Lisensi Open Source
- **Epic:** `epic:compliance` | **Priority:** `P2` | **Issue:** `-` | **Branch:** `chore/T-18-security-audit-licenses` | **Depends on:** `T-17`
- **Spec:** `docs/Peraturan_MAGMA_API_Hack_2026.pdf` (Hal. 8–9 Pasal 7–10), `docs/tech_stack_dan_container.md`
- **Scope:** Audit seluruh repositori & riwayat git terhadap kebocoran kredensial, verifikasi proteksi akses file sensitif (`/.env`, `/package.json`), jalankan pemindaian kerentanan dependensi (`bun pm audit` serta generate laporan resmi `npm audit` = 0 kerentanan kritis/tinggi), dan ekstrak tabel lengkap seluruh komponen runtime beserta versi, sumber, dan jenis lisensinya (`license-checker`) ke `docs/security_and_licenses_report.md`.
- **Acceptance Criteria:**
  - Hasil `npm audit` bersih dari kerentanan kritis dan terdokumentasi rapi beserta daftar lisensi open-source seluruh dependensi.

### - [ ] T-19: Dokumentasi Pengumpulan Resmi (`README.md`) & Verifikasi Deploy Cloudflare Tunnel
- **Epic:** `epic:compliance` | **Priority:** `P2` | **Issue:** `-` | **Branch:** `chore/T-19-submission-readme-deploy` | **Depends on:** `T-18`
- **Spec:** `docs/Peraturan_MAGMA_API_Hack_2026.pdf` (Hal. 2 Pasal 6.3, Hal. 8 Pasal 9, Hal. 9 Pasal 10.5)
- **Scope:** Tulis `README.md` utama yang memuat seluruh poin wajib pengumpulan: nama & deskripsi aplikasi, permasalahan, 4 fitur utama & cara kerja, detail pemanfaatan endpoint API MAGMA & skema caching/token 1x/jam, teknologi & petunjuk menjalankan via Podman/Docker Compose, penjelasan resmi alternatif open-source drop-in (PostgreSQL untuk Neon & Ollama untuk Cloud AI), lampiran ringkasan `npm audit` & lisensi komponen, serta deklarasi penggunaan asisten AI (Antigravity). Verifikasi aplikasi berjalan mulus melalui HTTPS Cloudflare Tunnel.
- **Acceptance Criteria:**
  - Seluruh checklist pengumpulan pada Pasal 6, 7, 8, 9, dan 10 Peraturan MAGMA API Hackathon 2026 terpenuhi 100%.

---

## Fase 4 — Fitur Tambahan / Stretch Goals (`P3` — Opsional)
*HANYA boleh dikerjakan apabila `T-01` s/d `T-19` sudah selesai `[x]` dan stabil di branch `dev`.*

### - [ ] T-20: [Stretch-3D] Overlay Avatar Kepatuhan Warga (Khusus Operator) & Desa Terdekat di Lereng 3D
- **Epic:** `epic:stretch` | **Priority:** `P3` | **Issue:** `-` | **Branch:** `feat/T-20-stretch-3d-citizens-villages` | **Depends on:** `T-17`
- **Spec:** `docs/fitur_tambahan.md` (Bagian 1)
- **Scope:** Render symbol layer GPU di kanvas `/3d` (hanya untuk sesi Operator terautentikasi) yang membedakan titik warga yang masih diam di dalam radius larangan vs warga yang sudah bergerak mengungsi, ditambah marker desa-desa terdekat di sekitar lereng beserta jaraknya ke kawah.
- **Acceptance Criteria:**
  - Titik warga tidak pernah tampil pada akses `/3d` publik tanpa sesi operator, dan FPS WebGL tetap mulus (0 DOM Marker).

### - [ ] T-21: [Stretch-Lingkar] Perwakilan Anggota Rentan Tanpa HP dari Lingkar Keluarga ke Radar Evakuasi
- **Epic:** `epic:stretch` | **Priority:** `P3` | **Issue:** `-` | **Branch:** `feat/T-21-stretch-family-vulnerable-proxy` | **Depends on:** `T-17`
- **Spec:** `docs/fitur_tambahan.md` (Bagian 2)
- **Scope:** Izinkan Pengelola Lingkar Keluarga menandai profil rentan anggota tanpa HP (mis. Lansia) dan dengan persetujuan eksplisit meneruskan titik tetap/pendampingannya ke peta Radar Evakuasi saat Mode Darurat/Level IV dengan label tegas *"Dilaporkan Keluarga (Tanpa Perangkat)"*.
- **Acceptance Criteria:**
  - Titik perwakilan dapat dibedakan jelas dari titik GPS perangkat langsung dan hanya terbuka saat gunung Level III/IV/VEN/Drill.

### - [ ] T-22: [Stretch-Radar] Pin Posko Pengungsian & Penugasan Klaster Evakuasi ke Instansi PIC
- **Epic:** `epic:stretch` | **Priority:** `P3` | **Issue:** `-` | **Branch:** `feat/T-22-stretch-shelter-pins-plotting` | **Depends on:** `T-17`
- **Spec:** `docs/fitur_tambahan.md` (Bagian 3)
- **Scope:** Tambahkan fitur pemasangan pin Posko Darurat / Titik Kumpul di luar zona bahaya pada peta Radar Evakuasi Operator, penandaan klaster warga prioritas ke tim PIC (mis. Basarnas/BPBD), serta ekspor daftar koordinat penyelamatan untuk tim SAR lapangan.
- **Acceptance Criteria:**
  - Operator dapat menambah/menghapus pin posko dan mengekspor daftar koordinat titik warga prioritas dengan format aman.
