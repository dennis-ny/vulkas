# Panduan Deployment Production — **VULKAS**

Dokumen ini merangkum arsitektur deployment production (`compose.prod.yaml`), konfigurasi environment (`.env`), serta strategi optimasi jaringan **sidecar VPN opsional (Gluetun + ProtonVPN WireGuard)** untuk server yang IP/ISP-nya diblokir oleh firewall `vsi.esdm.go.id`.

---

## 1. Arsitektur Container Production (`compose.prod.yaml`)

Stack production terdiri dari 2 service inti + 1 service opsional:

| Service | Image / Build | Fungsi | Port |
| :--- | :--- | :--- | :--- |
| **`api`** | `apps/api/Containerfile` (`target: prod`) | Backend Hono + Prisma + SSE + Web Push (VAPID) + Klien MAGMA terpusat (1x login/jam) | Internal `3000` |
| **`gateway`** | `apps/web/Containerfile` (`target: prod`, Caddy 2) | Menyajikan static build Astro + PWA (`/manifest.webmanifest`, `/sw.js`) dan reverse-proxy `/api/*` ke `api:3000` | `127.0.0.1:8080` |
| **`vpn`** *(opsional, `--profile vpn`)* | `docker.io/qmcgaw/gluetun` | HTTP proxy internal (`http://vpn:8888`) via ProtonVPN Free WireGuard (Singapore) **khusus untuk request backend ke `vsi.esdm.go.id`** | Internal `8888` |

> **Prinsip Optimasi Jaringan:**
> - **HANYA panggilan ke `vsi.esdm.go.id`** yang melewati `MAGMA_HTTP_PROXY=http://vpn:8888` (dan seluruh respons MAGMA di-cache di PostgreSQL/memory).
> - **Neon PostgreSQL, LLM Adapter (Gemini/Ollama), Google FCM Web Push, Open-Meteo, serta Cloudflare Tunnel** tetap berjalan melalui koneksi langsung server (0% terpengaruh latency VPN).
> - Service `api` dan `gateway` dikonfigurasi dengan `dns: [1.1.1.1, 8.8.8.8]` agar kebal dari gangguan DNS lokal / Tailscale MagicDNS (`100.100.100.100`).

---

## 2. Uji Konektivitas Awal di Server Production

Sebelum deploy, cek apakah server bisa mengakses endpoint publik MAGMA secara langsung (jangan pakai `/api/login/stakeholder` agar tidak memakan jatah login 1x/jam):

```bash
curl -4 -i --max-time 15 "https://vsi.esdm.go.id/data/api/public/geohazard/my-location?lat=-7.542&lng=110.446"
```

- **Jika keluar `HTTP/1.1 200 OK`:** deploy **tanpa** profile `vpn` (biarkan `MAGMA_HTTP_PROXY=""`).
- **Jika `Connection timed out`:** aktifkan **Mode Sidecar VPN (`--profile vpn`)** di Bagian 4.

---

## 3. Persiapan `.env` Production

Salin `.env.example` menjadi `.env` di server production (jangan pernah commit `.env` ke Git!):

```bash
cp .env.example .env
```

Isi variabel utama berikut:
- `NODE_ENV=production`
- `APP_ORIGIN="https://domain-production-kamu.tld"` *(harus cocok persis dengan domain publik HTTPS; mendukung multi-origin dipisah koma)*
- `TRUST_PROXY=1` *(wajib `1` di balik Cloudflare Tunnel / Caddy)*
- `DATABASE_URL` & `DIRECT_URL` *(Neon PostgreSQL atau PostgreSQL 16 lokal)*
- `MAGMA_APP_ID` & `MAGMA_SECRET_KEY` *(kredensial resmi MAGMA API v2; di `compose.prod.yaml`, `MAGMA_ALLOW_LOGIN=true` & `MAGMA_SYNC_WORKER=true` aktif otomatis, sedangkan di `compose.yaml` dev lokal dipaksa `false` agar laptop developer tidak pernah merusak token/cooldown 1 jam di DB bersama)*
- `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_PROVIDER` (`"openai-compatible"` / `"ollama"` / `"none"`), & `PROPOSAL_WORKER=true` *(opsional; kosongkan `LLM_BASE_URL` & set `LLM_PROVIDER="none"` untuk parser heuristik lokal)*
- `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` *(generate lewat container: `docker compose -f compose.prod.yaml run --rm api bunx web-push generate-vapid-keys`)*

---

## 4. Menyalakan Production Stack

### A. Server dengan Akses Langsung ke `vsi.esdm.go.id`
```bash
docker compose -f compose.prod.yaml up -d --build
```
*(Ganti `docker compose` dengan `podman compose` bila server memakai Podman.)*

### B. Server yang ISP-nya Diblokir `vsi.esdm.go.id` (Menggunakan Gluetun + ProtonVPN WireGuard)

Terbukti pada uji coba server `colab` menggunakan **ProtonVPN Free Singapore (`SG-FREE`) + WireGuard**:
- Latency ke `vsi.esdm.go.id`: **0,25 – 0,43 detik** (`HTTP 200`)
- Throughput: **~2,15 MB/s (~17 Mbps)**

Langkah konfigurasi di `.env`:
```env
MAGMA_HTTP_PROXY="http://vpn:8888"
VPN_WIREGUARD_PRIVATE_KEY="ISI_PRIVATE_KEY_WIREGUARD_PROTONVPN"
VPN_COUNTRIES="Singapore"
```

Cara mendapatkan `VPN_WIREGUARD_PRIVATE_KEY`:
1. Login ke [account.protonvpn.com](https://account.protonvpn.com) → **Downloads** → **WireGuard configuration**.
2. Platform: **GNU/Linux** → pilih server **Singapore (Free)** (`SG-FREE#1` atau load terendah) → **Create**.
3. Salin nilai `PrivateKey` dari file `.conf` ke `VPN_WIREGUARD_PRIVATE_KEY` di `.env` (jangan pernah commit ke Git!).

Jalankan stack bersama profile `vpn`:
```bash
docker compose -f compose.prod.yaml --profile vpn up -d --build
```

---

## 5. Inisialisasi Database & Akun Admin Pertama

Jalankan di dalam container `api` (tanpa perlu `bun` di mesin host):

```bash
# 1. Terapkan migrasi skema Prisma
docker compose -f compose.prod.yaml exec api bunx prisma migrate deploy

# 2. Seed 9 instansi PIC (idempotent)
docker compose -f compose.prod.yaml exec api bun src/scripts/seed.ts

# 3. Buat akun Admin Pusdalops pertama (password min. 12 karakter, Argon2id)
docker compose -f compose.prod.yaml exec api bun src/scripts/create-admin.ts
```

---

## 6. Publikasi HTTPS via Traefik + Cloudflare Tunnel (`vulkas.web.id`)

### A. Server dengan Traefik + Network Eksternal `proxy` (seperti `colab`)

Gunakan file overlay `compose.traefik.yaml` bersama `compose.prod.yaml`. Pastikan di `.env`:
```env
NODE_ENV=production
APP_DOMAIN="vulkas.web.id"
APP_ORIGIN="https://vulkas.web.id"
TRUST_PROXY=1
MAGMA_HTTP_PROXY="http://vpn:8888"
VPN_WIREGUARD_PRIVATE_KEY="ISI_PRIVATE_KEY_WIREGUARD_PROTONVPN"
VPN_COUNTRIES="Singapore"
```

Jalankan stack dari folder `~/apps/vulkas`:
```bash
docker compose -f compose.prod.yaml -f compose.traefik.yaml --profile vpn up -d --build
```

Untuk perintah Prisma/seed/admin, sertakan kedua file compose:
```bash
docker compose -f compose.prod.yaml -f compose.traefik.yaml exec api bunx prisma migrate deploy
docker compose -f compose.prod.yaml -f compose.traefik.yaml exec api bun src/scripts/seed.ts
docker compose -f compose.prod.yaml -f compose.traefik.yaml exec api bun src/scripts/create-admin.ts
```

### B. Server Standalone Tanpa Traefik (Langsung Cloudflare Tunnel)

Arahkan Cloudflare Tunnel ke `http://127.0.0.1:8080`:

```bash
cloudflared tunnel run <NAMA_TUNNEL>
```

Pastikan pada dashboard Cloudflare Zero Trust, Public Hostname diarahkan ke `http://127.0.0.1:8080` dan domain HTTPS tersebut dicantumkan persis pada `APP_ORIGIN` di `.env`.

---

## 7. Verifikasi Pasca-Deploy

1. **Health check gateway & API:**
   ```bash
   curl -i http://127.0.0.1:8080/api/health
   ```
2. **Status koneksi MAGMA (LIVE API vs Snapshot Lokal):**
   ```bash
   curl -s http://127.0.0.1:8080/api/volcano3d/status
   ```
3. **Verifikasi VAPID Web Push aktif (`enabled: true`):**
   ```bash
   curl -s http://127.0.0.1:8080/api/citizen/push-key
   ```
4. **Verifikasi PWA & HTTPS:** buka `https://<domain-kamu>/` di HP → pastikan tombol **Pasang PWA** & **Aktifkan Notifikasi Darurat (Web Push)** muncul, izin GPS berjalan, `/3d` memuat topografi 3D, dan `/operator` dapat login dengan akun Admin.
