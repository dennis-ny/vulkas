# Spesifikasi Tech Stack, Arsitektur Container (Podman/Docker), & MCP

**Aplikasi:** **VULKAS** · **Kompetisi:** MAGMA API Hackathon 2026  
**Versi dokumen:** 1.0 (11 Des 2026) · **Status:** **SUMBER KEBENARAN UTAMA (LOCKED STACK)**

Dokumen ini mengunci keputusan teknologi, struktur monorepo, konfigurasi container (`compose.yaml` & `compose.prod.yaml` untuk **Podman** maupun **Docker**), skenario deployment **Server Mandiri + Cloudflare Tunnel**, kepatuhan alternatif open-source (Pasal 10.5), serta daftar **MCP Server** untuk mempercepat pengembangan bersama AI Coding Agent.

> **Penting:** Seluruh spesifikasi stack individual yang tertulis pada prototipe dokumen lama (*Express+Postgres* di Lingkar Keluarga, *Astro SSR+SQLite* di Rekomendasi, dan *Vanilla Node HTTP* di Simulasi 3D) **digantikan dan disatukan** ke dalam arsitektur monorepo tunggal di dokumen ini. Logika bisnis, aturan validasi, alur UX, dan batasan wajib (`C-xx`) pada masing-masing dokumen modul tetap berlaku 100%.

---

## 1. Ringkasan Tech Stack Terkunci

| Lapisan | Teknologi Utama | Lisensi | Alternatif Open-Source Drop-In (Pasal 10.5) |
| :--- | :--- | :--- | :--- |
| **Package Manager & Runtime Backend** | **Bun** (`oven/bun:1-slim`, Debian glibc) | MIT | — (100% Open Source) |
| **Frontend Shell & Build** | **Astro 5** (`output: 'static'`) + **`@astrojs/react`** | MIT | — (100% Open Source) |
| **UI Component & Styling** | **`shadcn/ui`** (Radix UI) + **Tailwind CSS** + **`lucide-react`** *(wajib override ke Design System)* | MIT / ISC | — (100% Open Source) |
| **Peta 2D & Terrain 3D** | **MapLibre GL JS** + OSM / OpenTopoMap / EOX Sentinel-2 (2016) / AWS Terrarium + Open-Meteo | BSD-3-Clause / CC BY 4.0 / ODbL | — (100% Open Source & Open Data) |
| **PWA, Offline & Push** | **`@vite-pwa/astro`** (Workbox) + **`idb`** + **`web-push`** (VAPID) + Web Audio & Wake Lock API | MIT / ISC | — (100% Open Source, tanpa Firebase) |
| **Backend API, SSE & Worker** | **Hono** + **`zod`** + **`@hono/zod-validator`** + Hono RPC (`hc`) | MIT | — (100% Open Source) |
| **ORM & Database** | **Prisma ORM** (`postgresql`) + **Neon Serverless PostgreSQL** | Apache-2.0 | **Self-Hosted PostgreSQL 16/17** (cukup ganti `DATABASE_URL` di `.env`, tanpa ubah kode) |
| **AI Ekstraksi & Pemetaan PIC** | **Thin HTTP `fetch` Adapter** (OpenAI-compatible API Cloud) + **Fallback Deterministik Lokal** | Native / MIT | **Ollama (`llama3.2` / `qwen2.5:7b` / `mistral`)** atau **vLLM** (cukup ganti `LLM_BASE_URL` & `LLM_MODEL` di `.env`, tanpa ubah kode) |
| **Web Server & Reverse Proxy 1-Origin** | **Caddy 2** (`caddy:2-alpine`) di belakang **Cloudflare Tunnel** | Apache-2.0 | **Caddy 2 Auto-HTTPS langsung di VPS/Lokal** tanpa Cloudflare Tunnel |

---

## 2. Arsitektur Monorepo & Aliran Trafik (1 Origin)

Seluruh fitur (**Portal Warga `/`**, **Dashboard Operator `/operator`**, dan **Simulasi 3D `/3d`**) berjalan dalam **satu origin domain** sehingga cookie autentikasi bersifat *first-party*, bebas masalah CORS, dan **hanya ada satu proses backend** yang mengelola token MAGMA (mencegah pelanggaran batas login 1x/jam).

```mermaid
flowchart LR
    User(["Browser Warga (PWA)\n& Laptop Operator"])
    CF["Cloudflare Tunnel\n(Terminasi HTTPS Publik)"]

    subgraph Server["Container Host (Podman / Docker)"]
        subgraph ProdNet["Jaringan Internal Compose"]
            Caddy["Caddy Gateway (:8080)\n• Sajikan Static Build Astro (/, /operator, /3d)\n• Reverse Proxy /api/* (flush_interval -1)"]
            API["Bun + Hono API (:3000)\n• REST API + Cookie Auth + CSRF\n• SSE Stream (/api/events/*)\n• Background Worker MAGMA & Lock Login 1x/jam\n• Prisma Client + Snapshot Fallback"]
        end
    end

    Neon[("Neon PostgreSQL\n(Alternatif OSS: PostgreSQL 16)")]
    Magma["API Resmi MAGMA v2\n(PVMBG)"]
    LLM["OpenAI-Compatible AI API\n(Alternatif OSS: Ollama Lokal)"]

    User -- "HTTPS" --> CF --> Caddy
    Caddy -- "Static Files" --> Caddy
    Caddy -- "/api/*" --> API
    API -- "Prisma (Pooler)" --> Neon
    API -- "Server-Side Only\n(Cache & Cooldown 1 Jam)" --> Magma
    API -- "Adapter HTTP\n(Fallback Rules Lokal)" --> LLM
```

### Struktur Direktori Monorepo

```text
/home/dns/Projects/magma
├── .env                         # Rahasia lokal/server (WAJIB gitignored)
├── .env.example                 # Template konfigurasi lengkap + panduan alternatif OSS
├── .gitignore
├── compose.yaml                 # Container Development (Podman & Docker compatible)
├── compose.prod.yaml            # Container Production (Caddy + Hono Bun API, siap Cloudflare Tunnel)
├── Caddyfile                    # Routing 1-origin: static Astro + proxy /api/* & SSE
├── package.json                 # Bun workspaces: ["apps/*", "packages/*"]
├── docs/                        # Seluruh spesifikasi, aturan lomba, & koleksi Postman
│   └── MAGMA - OPEN API v2 (Public).postman_collection.json
├── packages/
│   └── shared/                  # Skema Zod bersama, konstanta warna/status, helper Haversine & sektor
├── apps/
│   ├── api/                     # Backend Bun + Hono + Prisma + Worker MAGMA
│   │   ├── Containerfile        # Berbasis docker.io/oven/bun:1-slim (Debian glibc + OpenSSL)
│   │   ├── prisma/
│   │   │   └── schema.prisma    # Skema database terpadu (4 pilar fitur + magma_auth)
│   │   └── src/
│   │       ├── index.ts         # Entry Hono server + inisialisasi background worker
│   │       ├── magma/           # Single-flight token lock (DB-persisted), cache, & Postman snapshot
│   │       ├── worker/          # Scheduler sync MAGMA, deteksi darurat, & antrean AI PIC
│   │       ├── llm/             # Thin fetch OpenAI-compatible adapter + fallback heuristik/rules
│   │       ├── sse/             # Hub Server-Sent Events (warga & operator, heartbeat 20 dtk)
│   │       └── routes/          # citizen, circles, recommendations, operator/radar, volcano3d
│   └── web/                     # Frontend Astro 5 (Static) + React Islands + shadcn + MapLibre + PWA
│       ├── Containerfile        # Dev: Astro Vite HMR | Prod: Multi-stage build ke Caddy
│       ├── astro.config.mjs     # Proxy /api -> api:3000 saat dev, @astrojs/react, @vite-pwa/astro
│       └── src/
│           ├── styles/          # Override CSS variables shadcn sesuai Design System
│           ├── components/      # UI shadcn kustom + pulau React (Radar, Lingkar, PIC, 3D)
│           └── pages/
│               ├── index.astro          # Portal Warga (4 tab: Risiko Saya, Lingkar, 3D, Rekomendasi)
│               ├── join.astro           # Handler tautan undangan /j/:code (via rewrite Caddy/Vite)
│               ├── 3d.astro             # Modul Simulasi 3D (standalone & ?embed=1, Dark Midnight Navy)
│               └── operator/
│                   ├── masuk.astro      # Login Operator Pusdalops
│                   └── index.astro      # Dashboard Terpadu (Radar Evakuasi, Disposisi PIC, Pantauan 3D, Drill)
```

---

## 3. Aturan Teknis Kritis untuk Integrasi Stack

### 3.1 Kepatuhan `shadcn/ui` terhadap Design System (`design_system_magma_geohazard_google_stitch.md`)
Komponen `shadcn/ui` **dilarang** tampil dengan gaya bawaan (*default zinc/slate 8px radius*). Konfigurasi global di `apps/web/src/styles/global.css` wajib mengunci:
- **Font Utama:** `'Plus Jakarta Sans', 'Inter', sans-serif` (Heading `font-extrabold tracking-tight`).
- **Token Warna Portal Warga & Dashboard Operator:**
  - `--background`: `#F6F6FA` · `--card` / `--popover`: `#FFFFFF`
  - `--foreground`: `#0F0B2C` (*Deep Midnight Navy*) · `--muted-foreground`: `#6E6B85`
  - `--primary`: `#303CEC` (*Electric Blue*, teks `#FFFFFF`)
  - `--accent`: `#FED41E` (*Vibrant Yellow*, teks `#0F0B2C`)
  - `--destructive`: `#F65A4B` (*Danger Red*) · `--safe`: `#3C8558` (*Safe Green*) · `--alert`: `#F2994A` (*Siaga Orange*)
- **Bentuk & Elevasi:**
  - `Button`, `Badge`, `TabsTrigger`, dan *Floating Bottom Nav* wajib memakai `rounded-full` (`9999px`).
  - `Card` dan `Dialog` memakai `rounded-[24px]`; `Sheet` bawah memakai `rounded-t-[28px]`.
  - Khusus halaman `/3d` (`3d.astro`), bungkus root dengan kelas `.theme-3d-navy` (`#0F0B2C` & `#18133D` solid/92% opacity, **tanpa `backdrop-filter: blur`** demi performa WebGL).

### 3.2 Penyimpanan Token MAGMA di Database (Anti-Blokir `429` Saat Rebuild Container)
- Karena proses development & deployment berbasis container sering melakukan `compose up --build` atau restart container, **token Bearer MAGMA dilarang disimpan hanya di memori atau file sementara di dalam container**.
- Tabel `MagmaAuth` (`id = 1`) disimpan di **Neon PostgreSQL** bersama `token`, `expiredAt`, `lastLoginAt`, dan `loginBlockedUntil`.
- Sebelum `apps/api` menembak `POST /api/login/stakeholder`, proses melakukan pembacaan + *single-flight lock* dan memastikan `now - lastLoginAt >= 1 jam`. Walau container `api` di-restart berkali-kali, token yang masih aktif langsung dipakai ulang dari database tanpa memicu login baru.
- Koleksi `docs/MAGMA - OPEN API v2 (Public).postman_collection.json` di-mount/dibundel ke `apps/api` sebagai **Mode Snapshot Lokal** otomatis apabila kredensial belum diisi atau server MAGMA sedang tidak terjangkau.

### 3.3 Kompatibilitas Podman & Docker (`compose.yaml` & `compose.prod.yaml`)
Agar berjalan identik dengan `podman compose up` maupun `docker compose up`:
1. **Tanpa `version:`** di puncak file Compose (mengikuti Compose Specification modern).
2. **Nama Image Registry Lengkap (`docker.io/...`):** Gunakan `docker.io/oven/bun:1-slim` dan `docker.io/library/caddy:2-alpine` (mencegah error *short-name resolution* pada Podman di Linux).
3. **Base Image Debian Slim (`oven/bun:1-slim`):** Wajib memasang paket `openssl` (`apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates`) agar query engine **Prisma** berjalan stabil di atas Bun tanpa isu `musl` Alpine.
4. **Named Volumes untuk `node_modules` di Dev:** Pada `compose.yaml` development, source code di-mount dari host namun `node_modules` disimpan di named volume container supaya aman dari konflik permission UID rootless Podman maupun perbedaan binary Linux vs host.
5. **Tanpa Container Postgres / Ollama:** Sesuai keputusan arsitektur tim, `compose.yaml` dan `compose.prod.yaml` hanya menjalankan container aplikasi (`web`/`gateway` dan `api`) yang terhubung ke Neon & AI API lewat `.env`, sehingga ringan RAM dan cepat dijalankan.

### 3.4 Aturan Khusus Cloudflare Tunnel, Cookie, & SSE
1. **Deteksi IP Asli & HTTPS (`TRUST_PROXY=1`):**
   - Cloudflare Tunnel meneruskan trafik HTTP internal ke container `caddy:8080` dengan header `CF-Connecting-IP` dan `X-Forwarded-Proto: https`.
   - Saat `TRUST_PROXY=1`, middleware Hono membaca `CF-Connecting-IP` (fallback ke entri paling kanan `X-Forwarded-For`) untuk rate-limiter per pengguna.
2. **Atribut Cookie Sesi Adaptif (Prod HTTPS vs Dev Localhost):**
   - Di produksi (`NODE_ENV=production`, diakses via HTTPS Cloudflare Tunnel): gunakan nama cookie `__Host-citizen` dan `__Host-operator` dengan atribut `HttpOnly; Secure; SameSite=Lax; Path=/`.
   - Di development lokal (`http://localhost:4321` tanpa TLS): gunakan nama `dev_citizen` dan `dev_operator` (`HttpOnly; SameSite=Lax; Path=/`) agar sesi langsung berfungsi tanpa paksaan TLS lokal.
3. **Anti-Timeout & Anti-Buffer SSE (`streamSSE`):**
   - `Caddyfile` memasang `flush_interval -1` pada blok `reverse_proxy /api/* api:3000`.
   - Hono mengirim komentar keep-alive (`: ping\n\n`) setiap **20 detik** pada `/api/events/citizen` dan `/api/events/operator` agar koneksi alarm Level IV tidak diputus oleh batas idle 100 detik Cloudflare.
4. **Rewrite Rute Undangan Lingkar Keluarga (`/j/:code`) di Build Statis:**
   - Pada `Caddyfile` (prod) dan middleware dev Astro, path `/j/*` di-rewrite ke `/join/index.html` sehingga tautan WhatsApp `/j/K7Q2XM` tetap bekerja mulus pada build statis Astro (`window.location.pathname` dibaca oleh pulau React `JoinCircle`).

---

## 4. Rancangan File Container & Konfigurasi

### 4.1 `compose.yaml` (Development — Hot Reload)
- Service `api`: build dari `apps/api/Containerfile` (target `dev`), perintah `bun run --watch src/index.ts`, membaca `.env`, expose port internal `3000` (dan opsional `127.0.0.1:3000:3000` untuk inspeksi lokal).
- Service `web`: build dari `apps/web/Containerfile` (target `dev`), perintah `bun run dev --host 0.0.0.0 --port 4321`, Vite dev proxy meneruskan `/api` ke `http://api:3000`, expose `127.0.0.1:4321:4321` (atau `0.0.0.0:4321:4321`).

### 4.2 `compose.prod.yaml` (Production — Server Mandiri + Cloudflare Tunnel)
- Service `api`: build target `prod` (`oven/bun:1-slim` non-root), menjalankan `bunx prisma migrate deploy && bun run src/index.ts`, healthcheck `GET http://127.0.0.1:3000/api/health`. Hanya berada di network internal (tidak perlu expose port keluar).
- Service `gateway`: multi-stage build yang mengompilasi `apps/web` (`astro build` → folder `dist/`) lalu menyalinnya ke `docker.io/library/caddy:2-alpine` bersama `Caddyfile`. Expose `127.0.0.1:${GATEWAY_PORT:-8080}:8080` untuk diarahkan oleh **Cloudflare Tunnel (`cloudflared`)** di server host (mis. `http://localhost:8080`).

### 4.3 Variabel Lingkungan Standar (`.env.example`)

```dotenv
NODE_ENV=development
APP_ORIGIN=http://localhost:4321
TRUST_PROXY=0
GATEWAY_PORT=8080

# ─── Database (Prisma PostgreSQL) ─────────────────────────────────────────
# Produksi/Dev Cloud: gunakan connection string Neon (-pooler untuk DATABASE_URL, direct untuk DIRECT_URL).
# Alternatif Open-Source Drop-In (Pasal 10.5): arahkan keduanya ke PostgreSQL 16 mandiri,
# contoh: postgresql://postgres:password@localhost:5432/magma_app?schema=public
DATABASE_URL="postgresql://user:password@ep-example-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"
DIRECT_URL="postgresql://user:password@ep-example.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

# ─── MAGMA Open API v2 (PVMBG) ────────────────────────────────────────────
# Kosongkan APP_ID & SECRET_KEY untuk berjalan otomatis di Mode Snapshot Lokal.
MAGMA_BASE_URL="https://vsi.esdm.go.id/data"
MAGMA_APP_ID=""
MAGMA_SECRET_KEY=""

# ─── AI Adapter (OpenAI-Compatible HTTP Endpoint) ─────────────────────────
# Kosongkan LLM_BASE_URL untuk memakai parser heuristik & aturan kata kunci lokal 100%.
# Cloud API (contoh OpenAI / Groq / OpenRouter / Gemini OpenAI-endpoint):
#   LLM_BASE_URL="https://api.openai.com/v1"
#   LLM_MODEL="gpt-4o-mini"
# Alternatif Open-Source Drop-In (Pasal 10.5 — Ollama / vLLM lokal, tanpa ubah kode):
#   LLM_BASE_URL="http://localhost:11434/v1"
#   LLM_MODEL="llama3.2"        # atau model Apache-2.0: "qwen2.5:7b" / "mistral"
#   LLM_API_KEY=""              # tidak diperlukan untuk Ollama lokal
LLM_BASE_URL=""
LLM_MODEL=""
LLM_API_KEY=""
LLM_DAILY_REQUEST_LIMIT=200

# ─── Web Push Darurat (VAPID — Open Source RFC 8030) ──────────────────────
# Generate dengan: bunx web-push generate-vapid-keys
VAPID_SUBJECT="mailto:tim@example.id"
VAPID_PUBLIC_KEY=""
VAPID_PRIVATE_KEY=""
```

---

## 5. Penjelasan Kepatuhan Alternatif Open Source (Untuk Dokumentasi Pengumpulan Juri)

Sesuai **Bagian 10 Angka 5–7 Ketentuan Teknis dan Keamanan** pada [Peraturan_MAGMA_API_Hack_2026.pdf](file:///home/dns/Projects/magma/docs/Peraturan_MAGMA_API_Hack_2026.pdf), berikut penjelasan resmi yang wajib dicantumkan pada `README.md` pengumpulan akhir:

1. **Basis Data (Neon Serverless PostgreSQL → Alternatif Open Source: PostgreSQL 16/17):**
   - Aplikasi berkomunikasi semata-mata menggunakan protokol standar PostgreSQL melalui **Prisma ORM** (Apache-2.0) tanpa memakai SDK atau ekstensi proprietary terkunci.
   - PVMBG dapat menjalankan aplikasi di atas instalasi **PostgreSQL** open-source mandiri (Lisensi PostgreSQL) cukup dengan mengganti nilai `DATABASE_URL` dan `DIRECT_URL` di `.env` lalu menjalankan `bunx prisma migrate deploy`.
2. **Layanan AI Pemetaan Rekomendasi (Cloud LLM API → Alternatif Open Source: Ollama / vLLM + Model Open-Weight):**
   - Pemanggilan AI dikapsulasi melalui adapter standar `POST {LLM_BASE_URL}/chat/completions` tanpa SDK proprietary.
   - Dapat langsung dialihkan ke runtime open-source **Ollama** (MIT) atau **vLLM** (Apache-2.0) dengan model seperti **Llama 3.2** maupun model berlisensi OSI murni **Qwen 2.5 7B / Mistral 7B** (Apache-2.0) hanya dengan mengubah variabel `.env`. Bahkan bila layanan AI dimatikan sepenuhnya (`LLM_BASE_URL=""`), aplikasi tetap berjalan 100% menggunakan mesin aturan kata kunci & regex deterministik lokal.
3. **Pemindaian Keamanan Dependensi (Bagian 7 Angka 2):**
   - Selain menggunakan lockfile Bun saat development, sebelum pengumpulan tim menjalankan pembuatan laporan audit keamanan standar (`bun pm audit` dan `npm audit --package-lock-only`) serta daftar lisensi seluruh paket (`npx license-checker --summary`) untuk dilampirkan di dokumentasi pengumpulan.

---

## 6. Konfigurasi MCP untuk AI Coding Agent (Khusus Development)

MCP digunakan **khusus untuk mempercepat dan menjaga akurasi AI Coding Agent selama pengembangan** (tidak mengekspos endpoint MCP di dalam aplikasi produksi). Berikut daftar MCP server resmi yang direkomendasikan pada workspace agent:

| MCP Server | Kegunaan bagi AI Coding Agent | Perintah / Endpoint MCP |
| :--- | :--- | :--- |
| **Astro Docs MCP** | Membaca referensi resmi Astro 5, konfigurasi Islands, dan integrasi Vite/PWA secara akurat | Remote HTTP: `https://mcp.docs.astro.build/mcp` |
| **shadcn/ui MCP** | Menginspeksi struktur komponen `shadcn/ui` sebelum dikustomisasi ke Design System | `npx -y shadcn@latest mcp` |
| **Prisma MCP** | Memvalidasi `schema.prisma`, memeriksa status migrasi, dan membantu penulisan query relasional | `npx -y prisma mcp` |
| **Neon MCP** | Menginspeksi tabel di Neon, mengecek hasil seeding cache MAGMA, dan mengelola dev branch DB | Remote HTTP: `https://mcp.neon.tech/mcp` (atau `npx -y @neondatabase/mcp-server-neon`) |
| **Context7 MCP** | Mengambil dokumentasi terbaru untuk **Hono**, **Bun**, **MapLibre GL JS**, dan **Tailwind CSS** | `npx -y @upstash/context7-mcp` |
| **Playwright MCP** | Menguji interaksi browser secara otomatis: kanvas 3D WebGL, alarm sirene darurat, form Lingkar Keluarga, serta mengaudit tab Network agar 0 request bocor ke domain MAGMA | `npx -y @playwright/mcp@latest` |
