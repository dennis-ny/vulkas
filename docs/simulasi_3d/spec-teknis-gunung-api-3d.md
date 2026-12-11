# Spesifikasi Teknis — Modul Halaman 3D Gunung Api

**Aplikasi:** **VULKAS** — Modul Simulasi Gunung Api 3D · **Kompetisi:** MAGMA API Hackathon 2026
**Versi dokumen:** 1.1 (Sinkron Ekosistem, 11 Des 2026) · **Pembaca:** coding agent dan tim pengembang

> **Catatan Sinkronisasi Ekosistem (`brief_ekosistem_aplikasi.md`):**
> - **Akses Dual-Mode (Standalone & Embed):** Modul 3D wajib tetap dapat diakses penuh secara standalone (`/3d?code=...`) maupun di-embed (`?embed=1`) di dalam tab **Peta 3D** Portal Warga (`/`) dan tab **Pantauan 3D** / pintasan gunung di **Radar Evakuasi** Dashboard Pusdalops (`/operator`).
> - **Tech Stack Terkunci & Integrasi Monorepo:** Sesuai **[tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md)**, modul 3D diintegrasikan penuh ke dalam monorepo utama: halaman `/3d` dibangun di **Astro 5 (`apps/web/src/pages/3d.astro`) + React/shadcn + MapLibre GL JS**, dan seluruh endpoint datanya dilayani oleh backend **Bun + Hono (`apps/api`)** dengan penyimpanan token & cache database **Prisma + Neon PostgreSQL** (serta fallback Snapshot Postman yang sama).
> - **Shared MAGMA Token & Cache:** Ketika disatukan dalam satu backend monorepo **VULKAS**, modul 3D **wajib berbagi satu penyimpanan token & single-flight login lock yang sama** dengan worker modul *Radar Evakuasi*, *Lingkar Keluarga*, dan *Disposisi PIC* agar aplikasi secara keseluruhan tidak pernah memanggil `/api/login/stakeholder` lebih dari 1x per jam.
> - **Penyelarasan Design System (Varian Dark Midnight Navy):** Token warna UI panel di atas kanvas WebGL diselaraskan ke varian *Dark Midnight Navy* pada [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md) (`--bg: #0B0820`, `--panel: #0F0B2C`, `--panel-2: #18133D`, `--overlay: rgba(15, 11, 44, 0.92)`, `--accent: #FED41E` / `#303CEC`, level I–IV `#3C8558` / `#FED41E` / `#F2994A` / `#F65A4B`, font `Plus Jakarta Sans`), **tetap tanpa `backdrop-filter: blur(...)`** demi menjaga performa GPU WebGL.
> - **Fitur Tambahan Opsional:** Rencana overlay avatar kepatuhan warga (khusus sesi operator) dan titik desa terdekat didokumentasikan terpisah di [fitur_tambahan.md](file:///home/dns/Projects/magma/docs/fitur_tambahan.md).

---

## 0. Aturan untuk Agent

1. Dokumen ini dan `ALUR_APLIKASI_GUNUNG_API_3D.md` adalah sumber kebenaran prototipe. Keduanya menjelaskan prototipe yang **sudah jadi dan sudah teruji** (37/37 tes lulus). Bangun ulang **persis**: struktur folder, nama file, endpoint, konstanta, regex, dan teks UI. Kalau ada yang ambigu, **tanyakan dulu** dan jangan menebak.
2. Bagian **C-xx (Batasan Wajib)** tidak boleh dilanggar dengan alasan apa pun. Pelanggarannya bisa membuat tim didiskualifikasi.
3. **File yang wajib disalin dari perangkat asal** (tidak bisa dibuat ulang):
   - `MAGMA - OPEN API v2 (Public).postman_collection.json` (±954 KB). Berisi kontrak API resmi sekaligus **data Mode Snapshot**. Nama file harus persis sama karena path-nya di-hardcode.
   - `Peraturan_MAGMA_API_Hack_2026.pdf` (rujukan aturan).
   - `SPEC_MAGMA_3D.md` (spesifikasi awal).
4. Jangan mengarang endpoint MAGMA. Pakai hanya yang ada di whitelist Bagian 9.2.
5. Identifier kode memakai bahasa Inggris. Komentar dan semua teks untuk pengguna memakai bahasa Indonesia.
6. Setelah setiap bagian selesai, jalankan `npm test`. Jangan menandai selesai kalau ada tes yang gagal.
7. **Jangan menambah dependensi.** Backend hanya memakai modul bawaan Node.js. Frontend hanya memakai `maplibre-gl`. Tidak ada bundler atau build step.

### Stack

| Lapisan | Pilihan |
|---|---|
| Runtime | Node.js ≥ 20.12 (diuji v24.16.0). ES module (`"type": "module"`) |
| Backend | `node:http` murni (tanpa Express). `.env` dibaca dengan `process.loadEnvFile` |
| Frontend | HTML + CSS + ES module native, tanpa framework, tanpa build |
| Peta | MapLibre GL JS **5.24.1**, build CSP (`maplibre-gl-csp.js` + worker), disajikan lokal dari `node_modules` |
| Tes | `node --test` (runner bawaan) |
| Penyimpanan | Tanpa database. Cache in-memory dan satu file `data/token-cache.json` |

---

## 1. Ringkasan

Satu halaman web menampilkan 69 gunung api Indonesia di atas terrain 3D. Data MAGMA selalu diambil lewat **backend proxy** milik aplikasi ini, sehingga kredensial dan token tidak pernah sampai ke browser. Kalau kredensial kosong atau API gagal, backend otomatis memakai **Mode Snapshot Lokal**, yaitu contoh respons asli dari Postman collection.

Lima fitur:
1. Kanvas 3D dan pemilih gunung.
2. Zona bahaya hasil ekstraksi teks rekomendasi.
3. Timeline Terkini atau Replay (VAR, VEN, VONA) dengan kolom abu 3D.
4. Inspektor titik dan GPS.
5. Panel samping: Info, CCTV, Seismik, dan Cuaca.

---

## 2. Batasan Wajib

| ID | Batasan | Implementasi |
|---|---|---|
| C-01 | Secret key dan token MAGMA tidak boleh ada di kode, repo, frontend, atau log | Hanya di `.env` (gitignored) dan objek `config`. Token disimpan di `data/token-cache.json` (0600, gitignored). Pesan error login tidak pernah meneruskan pesan asli `fetch` karena bisa memuat URL beserta `secret_key` |
| C-02 | Semua request ke MAGMA dari backend | Browser hanya memanggil `/api/*` milik sendiri |
| C-03 | Login maksimal 1 kali per jam | Single-flight `loginPromise`, cooldown 1 jam sejak **percobaan** (berhasil maupun gagal), dicatat **sebelum** request dan disimpan ke disk. Token dipakai ulang setelah restart |
| C-04 | Wajib cache. Polling tidak boleh berinterval < 3 detik | Cache TTL di backend (Bagian 8). Frontend tidak polling sama sekali |
| C-05 | Kuota 60 request/menit dan 5.000/hari | Anggaran lokal 50/menit dan 4.800/hari. `Retry-After` dari 429 dihormati. Circuit breaker 60 detik saat host tidak terjangkau |
| C-06 | HTTPS untuk demo daring | Server bind ke `127.0.0.1`, lalu dipasang reverse proxy TLS (Caddy atau nginx) dengan `TRUST_PROXY=1` |
| C-07 | Validasi semua input | Bagian 7. Divalidasi di backend, dan diulang di frontend untuk parameter URL |
| C-08 | Tanpa upload dan tanpa admin | Hanya GET/HEAD. File statis dilayani dari whitelist |
| C-09 | Atribusi "MAGMA Indonesia, PVMBG", waktu pembaruan, indikator LIVE API/SNAPSHOT LOKAL, dan disclaimer di setiap tampilan | Setiap respons membawa `meta`. UI menampilkan baris sumber per blok dan footer tetap |
| C-10 | Status gunung tidak boleh diubah, ditafsirkan ulang, atau diprakirakan | Level hanya dari `list/status-date` (atau `ga_status` di `list`). `gunung_api.status` di VAR **tidak** dipakai sebagai status terkini. Teks rekomendasi tampil utuh |
| C-11 | Cache kedaluwarsa tidak boleh tampil sebagai data terkini | `meta.stale` dan `meta.mode`, dengan label ⚠ di UI |
| C-12 | Komponen open source dan data terbuka | MapLibre, EOX S2 Cloudless 2016 (CC BY 4.0), OpenTopoMap, OSM, AWS Terrarium, Open-Meteo. **Tidak memakai Esri atau Google.** LLM opsional dengan alternatif open source |
| C-13 | Lampirkan `npm audit`, daftar komponen, dan asisten AI | Ada di README (Bagian 19) |
| C-14 | Hanya endpoint yang terdokumentasi | Whitelist regex di `magma.js`. Path lain ditolak sebelum request dikirim |
| C-15 | Tanpa logo PVMBG, Badan Geologi, atau ESDM | Ikon aplikasi adalah SVG orisinal |
| C-16 | Anti-lag | Satu source DEM (maxzoom 12), kolom abu dengan `fill-extrusion` native (tanpa Three.js), tanpa `backdrop-filter`, tanpa `triggerRepaint` terus-menerus, tanpa DOM Marker, tanpa ScaleControl, dan tile di-crop ke kotak gunung |

---

## 3. Arsitektur & Struktur Folder

```
Browser (public/)                    Server Node.js (server.js + src/)                Sumber eksternal
─────────────────                    ─────────────────────────────────                ────────────────
MapLibre GL: terrain, zona,  /api/* ─▶ routes.js       validasi input, rate limit/IP
kolom abu (fill-extrusion)            data.js         cache TTL, fallback snapshot ─▶ Open-Meteo (cuaca puncak)
timeline · panel · app                magma.js        token, cooldown, whitelist  ─▶ API MAGMA v2 + geohazard publik
                                      rekomendasi.js  ekstraksi zona               ─▶ LLM OpenAI-compatible (opsional)
                                      snapshot.js     indeks respons Postman
tile basemap & DEM ◀─────── diambil langsung oleh browser ─────────────────────────── EOX · OpenTopoMap · OSM · AWS Terrain
```

```
.
├── .env                      # dibuat dari .env.example, JANGAN di-commit
├── .env.example
├── .gitignore
├── package.json              # satu dependensi: maplibre-gl ^5.24.1
├── package-lock.json
├── server.js                 # entry point (±73 baris)
├── README.md                 # dokumentasi pengumpulan (Bagian 19)
├── SPEC_MAGMA_3D.md          # salin dari perangkat asal
├── Peraturan_MAGMA_API_Hack_2026.pdf                      # salin
├── MAGMA - OPEN API v2 (Public).postman_collection.json   # salin (WAJIB)
├── data/                     # dibuat otomatis (token-cache.json), gitignored
├── src/
│   ├── config.js             # baca .env, validasi (±70)
│   ├── http.js               # header keamanan, CSP, sendJson, rate limiter (±63)
│   ├── validate.js           # validator input (±71)
│   ├── cache.js              # TtlCache single-flight + stale (±44)
│   ├── magma.js              # klien MAGMA: token, budget, whitelist (±274)
│   ├── snapshot.js           # indeks contoh respons Postman (±116)
│   ├── normalize.js          # normalisasi gunung/VAR/VEN/VONA/abu (±174)
│   ├── rekomendasi.js        # ekstraksi zona + tag ancaman + LLM opsional (±265)
│   ├── data.js               # lapisan layanan + meta (±370)
│   └── routes.js             # router /api/* (±66)
├── public/
│   ├── index.html            # (±136)
│   ├── style.css             # (±301)
│   ├── favicon.svg
│   └── js/
│       ├── app.js            # orkestrasi halaman (±319)
│       ├── api.js            # fetch ke backend sendiri (7)
│       ├── ui.js             # helper DOM & format (±86)
│       ├── geo.js            # geometri bola (±78)
│       ├── map3d.js          # MapLibre, zona, abu, ikon, mouse, crop (±530)
│       ├── timeline.js       # Live/Replay (±226)
│       └── panel.js          # tab Info/CCTV/Seismik/Cuaca + inspektor (±256)
└── test/
    ├── cache.test.js
    ├── magma-login-fail.test.js
    ├── magma-token.test.js
    ├── rekomendasi.test.js
    ├── server.test.js
    └── validate.test.js
```

---

## 4. Konfigurasi

### 4.1 `package.json`
```json
{
  "name": "magma-3d-gunung-api",
  "version": "1.0.0",
  "private": true,
  "description": "Modul Halaman 3D Gunung Api — MAGMA API Hackathon 2026 (backend proxy + frontend MapLibre 3D)",
  "license": "UNLICENSED",
  "type": "module",
  "main": "server.js",
  "engines": { "node": ">=20.12" },
  "scripts": { "start": "node server.js", "test": "node --test" },
  "dependencies": { "maplibre-gl": "^5.24.1" }
}
```

### 4.2 `.gitignore`
```gitignore
# Rahasia & konfigurasi lokal
.env
.env.*
!.env.example

# Cache token MAGMA & data runtime (jangan pernah di-commit)
data/

# Dependensi & log
node_modules/
*.log
npm-debug.log*
```

### 4.3 `.env.example` (salin persis)
```dotenv
# Salin file ini menjadi .env lalu isi nilainya:  cp .env.example .env
# JANGAN pernah meng-commit file .env (sudah diabaikan oleh .gitignore).

HOST=127.0.0.1
PORT=3030
# Isi 1 HANYA bila server berada di belakang reverse proxy HTTPS (Caddy/nginx) agar
# pembatas laju per-IP membaca IP klien asli dari X-Forwarded-For.
TRUST_PROXY=

# ─── MAGMA Open API v2 (PVMBG) ────────────────────────────────────────────
# Kredensial tim (App ID berformat UUID + Secret Key) dari panitia.
# Kosongkan keduanya untuk menjalankan Mode Snapshot Lokal (data contoh dari
# "MAGMA - OPEN API v2 (Public).postman_collection.json").
# Login hanya dilakukan backend, maksimal 1x per jam; token disimpan di
# data/token-cache.json (permission 0600, diabaikan git).
MAGMA_BASE_URL=https://vsi.esdm.go.id/data
MAGMA_APP_ID=your-magma-app-id-uuid
MAGMA_SECRET_KEY=your-magma-secret-key

# [OPSIONAL] Folder state lokal (cache token). Default: ./data di folder aplikasi.
# Contoh server: DATA_DIR=/var/lib/magma-3d
DATA_DIR=

# ─── [OPSIONAL] Ekstraksi rekomendasi via LLM (antarmuka OpenAI-compatible) ─
# Kosongkan untuk memakai parser heuristik deterministik (tetap berfungsi 100%).
#
# Alternatif open source (disarankan, drop-in):
#   Ollama (MIT) + Qwen 2.5 Instruct 7B (Apache 2.0):
#     ollama pull qwen2.5:7b          (versi ringan: qwen2.5:1.5b, juga Apache 2.0)
#     LLM_BASE_URL=http://127.0.0.1:11434/v1
#     LLM_MODEL=qwen2.5:7b
#     LLM_API_KEY=            (boleh kosong untuk Ollama)
#   Catatan lisensi: Qwen2.5-3B (Qwen Research License) dan 72B (Qwen License) BUKAN
#   Apache 2.0 — hindari agar seluruh komponen tetap open source.
#   vLLM (Apache 2.0):
#     vllm serve Qwen/Qwen2.5-7B-Instruct
#     LLM_BASE_URL=http://127.0.0.1:8000/v1
#     LLM_MODEL=Qwen/Qwen2.5-7B-Instruct
#
# Cloud (hanya untuk demo, model tetap Qwen 2.5 open-weight):
#   Groq:       LLM_BASE_URL=https://api.groq.com/openai/v1
#   OpenRouter: LLM_BASE_URL=https://openrouter.ai/api/v1  LLM_MODEL=qwen/qwen-2.5-7b-instruct
LLM_BASE_URL=
LLM_MODEL=
LLM_API_KEY=
```

`.env` untuk Mode Snapshot sama dengan template di atas, tetapi `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` **dikosongkan**. Placeholder `your-magma-app-id-uuid` bukan UUID, jadi otomatis terdeteksi sebagai "masih placeholder" dan server tetap berjalan di mode snapshot.

### 4.4 `src/config.js`
- `ROOT` = folder induk `src/`. Kalau `<ROOT>/.env` ada, panggil `process.loadEnvFile(envPath)`. Catatan: fungsi ini **tidak menimpa** env var yang sudah di-set di shell, jadi `PORT=3031 npm start` tetap berlaku.
- Setiap nilai diambil dengan `env(key, fallback='')` lalu di-trim.
- `PORT`: bilangan bulat 1–65535. Kalau tidak, lempar `Error('PORT harus bilangan 1–65535')`.
- Masalah kredensial (`credentialsProblem`), dicek hanya kalau salah satu dari dua nilai terisi:
  - Hanya satu yang terisi: `'MAGMA_APP_ID dan MAGMA_SECRET_KEY harus diisi keduanya'`.
  - `appId` tidak cocok `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`: `'MAGMA_APP_ID bukan UUID yang valid (masih placeholder?)'`. Alasannya: API menolak app_id non-UUID dengan 401, dan itu terhitung sebagai percobaan login.
- `parseUrl(value, name, protocols)`: `new URL()` dengan protokol yang diizinkan, lalu hapus `/` di akhir. `MAGMA_BASE_URL` hanya boleh `https:` (default `https://vsi.esdm.go.id/data`). `LLM_BASE_URL` boleh `http:` atau `https:`.
- Objek `config` yang dibekukan (`Object.freeze`, termasuk sub-objeknya):
```js
{
  host: env('HOST','127.0.0.1'), port, trustProxy: env('TRUST_PROXY') === '1',
  magma: { baseUrl, appId, secretKey, hasCredentials: Boolean(appId && secretKey && !credentialsProblem), credentialsProblem },
  llm: { baseUrl, model, apiKey, enabled: Boolean(llmBaseUrl && llmModel) },
  paths: {
    data: path.resolve(env('DATA_DIR') || <ROOT>/data),
    tokenCache: <data>/token-cache.json,
    snapshot: <ROOT>/MAGMA - OPEN API v2 (Public).postman_collection.json,
    public: <ROOT>/public,
    maplibre: <ROOT>/node_modules/maplibre-gl/dist,
  },
}
```

---

## 5. `server.js`

1. **Whitelist file statis, dibangun sekali saat start.** URL tidak pernah digabung menjadi path disk.
   - Folder `public/` ditelusuri rekursif. Setiap file yang ekstensinya ada di tabel `TYPES` didaftarkan ke `Map` dengan kunci `'/<path relatif>'` dan `Cache-Control: no-cache`.
   - `TYPES`:

     | Ekstensi | Content-Type |
     |---|---|
     | `.html` | `text/html; charset=utf-8` |
     | `.js` | `text/javascript; charset=utf-8` |
     | `.css` | `text/css; charset=utf-8` |
     | `.svg` | `image/svg+xml` |
     | `.png` | `image/png` |
     | `.txt` | `text/plain; charset=utf-8` |

   - `'/'` dipetakan ke entri `/index.html`.
   - `/vendor/maplibre/{maplibre-gl-csp.js, maplibre-gl-csp-worker.js, maplibre-gl.css, LICENSE.txt}` dipetakan ke `node_modules/maplibre-gl/dist/…` dengan `Cache-Control: public, max-age=86400`.
   - **Konsekuensi:** file **baru** di `public/` baru tersaji setelah restart. Isi file lama dibaca ulang setiap request.
2. **Handler** `http.createServer`, urutannya:
   1. `applySecurityHeaders(res)`.
   2. Metode selain GET/HEAD: 405 `{error:'Metode tidak diizinkan'}` dengan header `Allow: GET, HEAD`.
   3. `req.url.length > 2048`: 414 `{error:'URL terlalu panjang'}`.
   4. `url = new URL(req.url, 'http://localhost')`. Path yang diawali `/api/` diteruskan ke `handleApi`. Selain itu, `serveStatic`: kalau tidak ada di whitelist, 404 `{error:'Tidak ditemukan'}` (JSON). Kalau ada, baca file dan kirim 200 dengan `Content-Type`, `Content-Length`, dan `Cache-Control`.
   5. Exception tidak terduga: `console.error('[server]', err.code||'', err.message)`, lalu 500 `{error:'Terjadi kesalahan internal'}` kalau header belum terkirim.
3. **`server.on('error')`:**
   - `EADDRINUSE`: cetak dua baris:
     - `Port {port} di {host} sudah dipakai proses lain (mungkin server ini masih berjalan di terminal lain).`
     - `Hentikan proses tersebut, atau jalankan di port lain dengan mengisi PORT=... di .env.`
   - Error lain: `[server] gagal start: …`.
   - Lalu `process.exit(1)`.
4. **Log saat listen.** Baris pertama ini dipakai tes untuk mendeteksi server siap:
   - `MAGMA 3D berjalan di http://{host}:{port}`
   - Baris mode:
     - `Mode: LIVE API MAGMA (fallback snapshot otomatis) · token tersimpan: {ya, berlaku s.d. ISO | tidak}`
     - atau `Mode: SNAPSHOT LOKAL — {credentialsProblem | 'MAGMA_APP_ID/MAGMA_SECRET_KEY belum diisi di .env'}`
   - `Ekstraksi rekomendasi: {LLM {model} (fallback heuristik) | heuristik deterministik}`

---

## 6. `src/http.js`

- `class HttpError extends Error { constructor(status, message) }`.
- **Header keamanan** di **setiap** respons:
```
X-Content-Type-Options: nosniff
X-Frame-Options: SAMEORIGIN
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(self), camera=(), microphone=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://vsi.esdm.go.id https://magma.vsi.esdm.go.id https://magma.esdm.go.id https://tiles.maps.eox.at https://*.tile.opentopomap.org https://tile.openstreetmap.org https://s3.amazonaws.com; connect-src 'self' https://tiles.maps.eox.at https://*.tile.opentopomap.org https://tile.openstreetmap.org https://s3.amazonaws.com; worker-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```
  `'unsafe-inline'` di `style-src` diperlukan karena MapLibre mengatur style elemen secara inline.
- `sendJson(res, status, body, headers={})`:
  - `Content-Type: application/json; charset=utf-8`
  - `Content-Length` dihitung dengan `Buffer.byteLength`
  - `Cache-Control: no-store`
- `createRateLimiter({limit, windowMs})`: fixed window per IP. Pembersihan berkala memakai `setInterval(...).unref()`. Fungsi mengembalikan `0` kalau lolos, atau sisa detik `Retry-After` kalau `count > limit`.

---

## 7. Validasi Input (`src/validate.js`)

Semua kegagalan melempar `HttpError(400, pesan)`.

| Fungsi | Aturan | Pesan |
|---|---|---|
| `validateCode` | `CODE_RE = /^[A-Z0-9]{2,6}$/` | `Parameter code harus 2–6 huruf kapital/angka (kode PVMBG)` |
| `validateScnl` | `SCNL_RE = /^[A-Za-z0-9_.-]{3,40}$/` | `Parameter scnl tidak valid` |
| `validateDateRange(start,end)` | Kosong, `null`, atau `undefined` menjadi `null`. Selain itu: `DATE_RE = /^\d{4}-\d{2}-\d{2}$/`, tanggal nyata (round-trip ISO), dan `2015-05-01 ≤ tgl ≤ hari ini (UTC)`. `end < start` ditolak | `{name} harus berformat YYYY-MM-DD` · `{name} bukan tanggal yang valid` · `{name} harus di antara 2015-05-01 dan {today}` · `end_date tidak boleh sebelum start_date` |
| `validateLatLng` | Keduanya cocok `COORD_RE = /^-?\d{1,3}(\.\d{1,10})?$/` (notasi eksponen ditolak), lat −11,5..6,5, lng 94,5..141,5. Mengembalikan `[lat, lng]` sebagai Number | `lat dan lng harus berupa angka desimal` · `Koordinat di luar rentang Indonesia (lat -11.5..6.5, lng 94.5..141.5)` |
| `validateLayer` | `/^[A-Za-z0-9_-]{2,40}:[A-Za-z0-9_.-]{1,80}$/` | `Nama layer WMS harus berformat workspace:layer_name` |
| `validateBbox` | Tepat 4 angka finite, `|n| ≤ 20037508.35 × 1.0001`, `minx < maxx`, `miny < maxy` | `bbox harus 4 angka EPSG:3857 (minx,miny,maxx,maxy)` |
| `pathParam(raw)` | `decodeURIComponent`. Kalau gagal: 400 | `Path tidak valid` |

Ekspor `CODE_RE`, `DATE_RE`, dan `SCNL_RE`.

---

## 8. Cache (`src/cache.js`)

`class TtlCache(maxEntries = 500)` dengan dua Map: `entries` dan `inflight`.

`get(key, ttlMs, loader)` berjalan begini:
1. Kalau ada entri dan `expiresAt > now`, kembalikan `{ value, fetchedAt, ttlMs, stale: false }`.
2. Kalau ada promise inflight untuk kunci yang sama, kembalikan promise itu (**single-flight**).
3. Kalau tidak, panggil `loader()`:
   - **Berhasil:** simpan `{value, fetchedAt: now, expiresAt: now + ttl}` lalu kembalikan `stale: false`.
   - **Gagal:** kalau entri lama ada, umurnya `< MAX_STALE_MS` (6 jam), dan `err.code` bukan `NOT_FOUND` atau `BAD_REQUEST`, kembalikan `{ value: lama, fetchedAt: lama, ttlMs, stale: true, error: err }`. Selain itu lempar error.
   - Apa pun hasilnya, hapus kunci dari `inflight`.
4. Urutan LRU: entri dihapus lalu di-set ulang setiap kali disimpan. Kalau jumlah melebihi `maxEntries`, kunci pertama (tertua) dibuang.

---

## 9. Klien MAGMA (`src/magma.js`)

Ini satu-satunya modul yang berbicara dengan server PVMBG.

### 9.1 Konstanta
```js
LOGIN_COOLDOWN_MS = 3600_000; REQUEST_TIMEOUT_MS = 10_000; LOGIN_TIMEOUT_MS = 15_000;
HOST_DOWN_MS = 60_000; EXPIRY_MARGIN_MS = 5 * 60_000; BUDGET_PER_MINUTE = 50; BUDGET_PER_DAY = 4800;
```
`class MagmaError extends Error { constructor(code, message, status) }`

### 9.2 Whitelist endpoint resmi
```js
/^\/api\/login\/stakeholder$/
/^\/api\/v2\/volcano\/list$/
/^\/api\/v2\/volcano\/list\/status-date$/
/^\/api\/v2\/volcano\/var$/
/^\/api\/v2\/volcano\/var\/filter$/
/^\/api\/v2\/volcano\/var\/[A-Z0-9]{2,6}$/
/^\/api\/v2\/volcano\/ven\/filter$/
/^\/api\/v2\/volcano\/vona\/filter$/
/^\/api\/v2\/volcano\/visual$/
/^\/api\/v2\/volcano\/helicorder$/
/^\/api\/v2\/volcano\/helicorder\/[A-Za-z0-9_.-]{3,40}\/detail$/
/^\/api\/public\/geohazard\/my-location$/
/^\/api\/public\/geohazard\/map-layer\/wms$/
/^\/api\/public\/geohazard\/map-layer\/layers$/
```
`officialUrl(pathname, query)`:
- Kalau path tidak cocok dengan whitelist, lempar `MagmaError('NOT_OFFICIAL', 'Endpoint {path} tidak tercantum di dokumentasi resmi')` **sebelum** ada request.
- Kalau cocok, kembalikan `new URL(baseUrl + pathname)` dengan query yang nilainya bukan kosong, `null`, atau `undefined`.

### 9.3 Token persisten
- `fingerprint = sha256(baseUrl + '|' + appId)` dalam hex.
- State: `token = { value, expiresAt, lastLoginAt, loginBlockedUntil }` (semua dalam ms).
- Format file `token-cache.json`:
  ```json
  {"fingerprint":"…","token":"…","expired_at":"ISO","last_login_at":"ISO","login_blocked_until":"ISO|null"}
  ```
  Secret key **tidak pernah** ditulis.
- `loadTokenCache()` dipanggil saat modul dimuat, hanya kalau `hasCredentials`. File dengan fingerprint berbeda diabaikan. File rusak dianggap kosong.
- `saveTokenCache()`:
  1. `mkdirSync(data, {recursive, mode 0o700})`
  2. tulis ke `.tmp` dengan mode `0o600`
  3. `renameSync`
  4. `chmodSync 0o600`
  5. Kalau gagal, cukup `console.error('[magma] gagal menyimpan cache token:', code)`.
- `expiryFrom(expired_at)`: ambil `YYYY-MM-DD` dari `expired_at`, lalu kembalikan `Date.UTC(y, m-1, d+1)` (token berlaku sampai 00:00 UTC hari berikutnya). Kalau tidak bisa dibaca, pakai 00:00 UTC besok.
- `tokenValid() = token.value && now < expiresAt − 5 menit`.
- `nextLoginAllowedAt() = max(lastLoginAt + 1 jam, loginBlockedUntil)`.

### 9.4 `getBearerToken()` (urutan cek penting)
1. Tanpa kredensial: reject `NO_CREDENTIALS` (pesan = `credentialsProblem` atau `'Kredensial MAGMA belum diisi'`).
2. Token valid: resolve token.
3. `loginPromise` sedang berjalan: kembalikan promise yang sama (single-flight).
4. `now < nextLoginAllowedAt()`: reject `LOGIN_COOLDOWN` (`'Login MAGMA dibatasi 1x per jam; menunggu cooldown'`).
5. `now < hostDownUntil`: reject `HOST_DOWN`.
6. Kalau semua lolos: `loginPromise = login().finally(() => loginPromise = null)`.

`login()`:
1. **Sebelum** request: `token.lastLoginAt = now`, lalu `saveTokenCache()`.
2. `POST {base}/api/login/stakeholder?app_id=…&secret_key=…` dengan header `Accept: application/json`, `redirect: 'error'`, dan timeout 15 detik.
3. Tangani hasilnya:

   | Hasil | Tindakan |
   |---|---|
   | `fetch` melempar | `hostDownUntil = now + 60 s`, lalu lempar `NETWORK` (`'Login gagal: host MAGMA tidak dapat dihubungi'`). Pesan asli tidak diteruskan |
   | 429 | Kalau `Retry-After > 0`, `loginBlockedUntil = now + RA×1000`. Simpan, lalu lempar `LOGIN_RATE_LIMITED` |
   | `!ok` | Lempar `LOGIN_FAILED` (`Login MAGMA ditolak (HTTP {s})`) |
   | Body tanpa `token` string | Lempar `LOGIN_FAILED` |
   | Berhasil | Simpan token dan `expiresAt`, lalu log `[magma] login berhasil; token berlaku hingga {ISO}` (tanpa isi token) |

`invalidateToken()` mengosongkan token dan menyimpan.

`tokenStatus()` mengembalikan `{ valid, expires_at, last_login_at, next_login_allowed_at }` dalam ISO. Nilai token tidak pernah ikut dikembalikan.

### 9.5 Request
- `takeBudget()`: jendela geser 60 detik (array timestamp) dan hitungan harian yang direset saat tanggal UTC berganti. Kalau batas tercapai, lempar `LOCAL_BUDGET`.
- `send(url, {bearer, binary})`:
  - Kalau host masih ditandai down, lempar `HOST_DOWN`.
  - Header `Accept`: `image/png,image/*` kalau `binary`, selain itu `application/json`. `Authorization: Bearer …` ditambahkan kalau ada bearer.
  - `redirect`: `'error'` kalau ada bearer (supaya token tidak bocor ke host lain lewat redirect), selain itu `'follow'`.
  - Timeout 10 detik.
  - Kalau `fetch` melempar: `hostDownUntil = now + 60 s`, lalu `NETWORK`.
- `checkStatus(res)`:

  | Status | Error |
  |---|---|
  | 429 | `rateLimitedUntil = now + (Retry-After \|\| 60) s`, lalu `RATE_LIMITED` |
  | 401 | `UNAUTHORIZED` |
  | 404 | `NOT_FOUND` (`'Data tidak ditemukan di MAGMA'`) |
  | 400 / 422 | `BAD_REQUEST` (`'Parameter ditolak oleh API MAGMA'`) |
  | lainnya (bukan ok) | `UPSTREAM` |

- `readJson(res)`: `checkStatus`, lalu `res.json()`. Kalau parse gagal, `UPSTREAM` (`'Respons API MAGMA bukan JSON yang valid'`).
- `apiV2(pathname, query)`:
  1. `officialUrl`.
  2. Kalau `now < rateLimitedUntil`, lempar `RATE_LIMITED`.
  3. `getBearerToken`, lalu `takeBudget`, lalu `send`.
  4. Kalau respons **401**: `invalidateToken()`. Kalau `now ≥ nextLoginAllowedAt()`, ulangi token, budget, dan send **satu kali**. Kalau masih dalam cooldown, jangan login ulang (hasilnya `UNAUTHORIZED`).
  5. `readJson`.
- `publicJson(pathname, query)` = `readJson(send(officialUrl(...)))`, tanpa token dan tanpa budget.
- `publicImage(pathname, query)`: `send` dengan `binary`, lalu `checkStatus`. Content-Type harus `image/*`, ukuran maksimal 2 MB. Mengembalikan `{ contentType, buffer }`.

---

## 10. Snapshot (`src/snapshot.js`)

- Postman collection dibaca **lazy** (sekali, saat pertama kali dibutuhkan). Item ditelusuri rekursif. Kunci indeks adalah `'/' + request.url.path.join('/')`, yaitu template seperti `/api/v2/volcano/var/:code`. Hanya respons `code === 200` dengan body JSON yang diindeks. Body non-JSON (misalnya XML CAP) dilewati.
- `first(template)` mengembalikan contoh pertama. `listOf(body)`: array apa adanya, atau `body.data` kalau array, atau `[body.data]`.
- Accessor:

| Fungsi | Isi |
|---|---|
| `volcanoList()` | `/api/v2/volcano/list` atau `[]` |
| `statusDate()` | `/api/v2/volcano/list/status-date` atau `{latest:[]}` |
| `varAll()` | `/api/v2/volcano/var` atau `[]` |
| `varsFor(code)` | Gabungan `var/:code`, `var/filter`, dan `varAll`, difilter `gunung_api.code === code`, unik per `laporan_terakhir.noticenumber`, urut noticenumber menurun (terbaru dulu) |
| `vensFor(code)` | Gabungan `ven`, `ven/filter`, `ven/latest`, dan `ven/:id`, difilter `code_ga`, unik per `id`, urut `iso_datetime` menurun |
| `vonasFor(code)` | Gabungan `vona`, `vona/filter`, `vona/latest`, dan `vona/:uuid`, difilter `code_id`, unik per `uuid`, urut `issued_utc` menurun |
| `visualFor(code)` | `visual.data.data` dan `visual/:id/detail`, difilter `volcano_code`, unik per `id` |
| `helicorderFor(code)` | `helicorder.data.data` dan `helicorder/:scnl/detail`, difilter `volcano_code`, unik per `scnl` |
| `helicorderDetail(scnl)` | Data detail kalau `scnl` cocok. Kalau tidak, item daftar dengan scnl itu, atau `null` |
| `myLocation(lat,lng)` | Contoh `my-location` **hanya** untuk koordinat contohnya sendiri (`lat −7.542`, `lng 110.446`, toleransi 1e-6). Titik lain mendapat `null` (dilarang memakai contoh untuk titik lain) |
| `mapLayers()` | `map-layer/layers.data` atau `{workspaces:[], layers:[]}` |

---

## 11. Lapisan Data (`src/data.js`)

### 11.1 Konstanta & meta
```js
TTL = { list: 10 min, report: 5 min, visual: 60 s, geo: 10 min, weather: 10 min, layers: 60 min, wms: 60 min }
SOURCE = 'MAGMA Indonesia, PVMBG'
DISCLAIMER = 'Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG'
cache = new TtlCache(800); tileCache = new TtlCache(400)
```
Alasan fallback (`REASONS[err.code]`):

| Kode | Alasan |
|---|---|
| `NO_CREDENTIALS` | `Kredensial MAGMA belum diisi di .env`, atau `credentialsProblem` kalau ada |
| `LOGIN_COOLDOWN` | `Login MAGMA dibatasi 1x/jam; menunggu cooldown` |
| `LOGIN_FAILED` | `Login MAGMA gagal` |
| `LOGIN_RATE_LIMITED` | `Batas login MAGMA tercapai (429)` |
| `NETWORK`, `HOST_DOWN` | `Host MAGMA tidak dapat dihubungi` |
| `RATE_LIMITED` | `Batas permintaan API MAGMA tercapai (429)` |
| `LOCAL_BUDGET` | `Kuota lokal permintaan API tercapai` |
| `UNAUTHORIZED` | `Token MAGMA ditolak (401)` |
| lainnya | `Endpoint live MAGMA gagal` |

Bentuk `meta`:
- `liveMeta(r)` = `{ mode:'LIVE API', source, fetched_at, expires_at, stale, reason }`. Kalau stale, `reason` = `'{alasan}; menampilkan cache terakhir'`, selain itu `null`.
- `snapshotMeta(reason)` = `{ mode:'SNAPSHOT LOKAL', source, fetched_at:null, expires_at:null, stale:false, reason }`.
- `combineMeta(...metas)`:
  - `mode` = `SNAPSHOT LOKAL` kalau ada satu saja yang bukan live
  - `fetched_at` = waktu **tertua**
  - `stale` = OR dari semua
  - `reason` = alasan pertama yang tidak kosong

`logFallback(key, err)` mencetak `[data] {key}: {message} → fallback snapshot`, dengan throttle 5 menit per pasangan key+kode.

`fromMagma(key, ttl, live, snap, {auth = true})`:
1. `auth` tetapi tanpa kredensial: kembalikan `{data: snap(), meta: snapshotMeta(alasan NO_CREDENTIALS)}`.
2. Coba `cache.get(key, ttl, live)`. Berhasil: `{data, meta: liveMeta}`.
3. Error `NOT_FOUND` atau `BAD_REQUEST` dilempar apa adanya. Error lain: log, lalu kembalikan snapshot dengan alasannya.

`expect(ok, body)`: kalau `ok` salah, lempar `UPSTREAM` (`'Bentuk respons API MAGMA tidak sesuai dokumentasi'`). `httpsOnly(url)` meneruskan URL hanya kalau diawali `https://`, selain itu `null`.

### 11.2 Fungsi layanan

| Fungsi | Kunci cache | Panggilan MAGMA | Cek bentuk | Snapshot |
|---|---|---|---|---|
| `getVolcanoes()` | `list`, `status-date` (paralel) | `/api/v2/volcano/list` (**array langsung**), `/api/v2/volcano/list/status-date` | array tidak kosong; `Array.isArray(body.latest)` | `volcanoList`, `statusDate` |
| `getVolcanoDetail(code)` | `var:{code}`, `vona-filter:{code}::` | `/api/v2/volcano/var/{code}` (`{data,links,meta}`), `/api/v2/volcano/vona/filter?code=` | `Array.isArray(body.data)` | `{data: varsFor}`, `{data: vonasFor}` |
| `getHistory(code,start,end)` | `{var\|ven\|vona}-filter:{code}:{start}:{end}` | `var/filter` (**Laravel flat paginator**), `ven/filter`, `vona/filter` dengan `{code, start_date, end_date}` | `Array.isArray(body.data)` | `varsFor`, `vensFor`, `vonasFor` |
| `getVisual(code)` | `visual:{code}` | `/api/v2/volcano/visual?volcano_code=&page=0&size=20` | `Array.isArray(body.data.data)`, mengembalikan `body.data` | `{total, data: visualFor}` |
| `getHelicorder(code)` | `helicorder:{code}` | `/api/v2/volcano/helicorder?volcano_code=&page=0&size=20` | sama | `{total, data: helicorderFor}` |
| `getHelicorderDetail(scnl)` | `helicorder-detail:{scnl}` | `/api/v2/volcano/helicorder/{scnl}/detail` | `body.data.scnl` | `helicorderDetail`. Kalau `null`: 404 `Stasiun {scnl} tidak ada di snapshot lokal` |
| `getLocation(lat,lng)` | `my-location:{lat5}:{lng5}` | publik `/api/public/geohazard/my-location` | `body.data` berupa objek | lihat di bawah |
| `getWmsTile(layers,bbox)` | `map-layers` (`auth:false`); tile di `tileCache` `{layers}\|{bbox}` | publik `map-layer/layers`, lalu `map-layer/wms` | `Array.isArray(data.workspaces)` | `mapLayers` |
| `getWeather(code)` | `weather:{code}` | Open-Meteo | — | tidak ada (error 502) |

Detail tambahan per fungsi:
- **`getVolcanoes`** mengembalikan `{ data: buildVolcanoList(list, statusDate), meta: combineMeta }`. `statusDate` hanya dipakai kalau **modenya sama** dengan list (status live dan snapshot tidak boleh dicampur). Kalau berbeda, dipakai `null`, sehingga level jatuh ke `ga_status`.
- **`requireVolcano(code)`** memanggil `getVolcanoes`. Kalau kode tidak ada, `HttpError(404, 'Gunung api dengan kode {code} tidak ditemukan')`.
- **`getVolcanoDetail`** mengembalikan:
```js
{ data: { volcano, var_latest: normalizeVar(data[0]) | null, vona_latest: normalizeVona(data[0]) | null,
          rekomendasi: { text, report_date, ...analyzeRekomendasi(text) } },
  meta: { ...combineMeta(listMeta, varMeta, vonaMeta), parts: { status, var, vona } } }
```
- **`getHistory`**, algoritmanya:
  1. Tanpa kredensial: langsung snapshot.
  2. Dengan kredensial: **`await getBearerToken()` dulu** (verifikasi token sebelum tiga panggilan paralel), lalu `Promise.allSettled` untuk ketiga panggilan lewat `cache.get`.
  3. **Kalau semuanya gagal, lempar error pertama**, sehingga seluruhnya jatuh ke snapshot (bukan tiga array kosong).
  4. Kalau ada yang gagal dengan `BAD_REQUEST`, lempar (menjadi 400). Kegagalan lain menambah `warnings`: `'{VAR|VEN|VONA} gagal dimuat dari API live: {pesan}'`.
  5. `totals = totalOf(body)` per jenis. `meta = combineMeta(liveMeta yang berhasil)`.
  6. Catch: `BAD_REQUEST` dilempar, error lain jatuh ke snapshot.
  7. Event = normalisasi VAR, VEN, dan VONA. **Hanya di mode snapshot**, event difilter dengan `inRange` (memakai `time_utc.slice(0,10)`).
  8. Urutkan `time_utc` naik (terlama → terbaru).
  9. `counts = [{type, shown, total: totals[i] ?? shown}]`.
  10. Kembalikan `{ data: { volcano_code, start_date, end_date, counts, events, warnings }, meta }`.
- **`getVisual`** memetakan kamera ke `{ id, station, sensor, captured_at|null, image: httpsOnly(urls[0]) }`, lalu `{ total: data.total ?? n, cameras }`.
- **`getHelicorder` / `getHelicorderDetail`** memakai `heliItem(h)` = `{ scnl, station, channel, network, location, image: httpsOnly(preview.url) }`. Hasilnya `{ total, stations }`, atau satu item untuk detail.
- **`getLocation`** membulatkan koordinat ke 5 desimal, lalu memakai cache TTL 10 menit (**tanpa** cek kredensial, karena endpoint ini publik).
  - Error `BAD_REQUEST`: `HttpError(400, 'Koordinat ditolak oleh layanan my-location')`.
  - Error lain: kalau `snapshot.myLocation` ada, kembalikan dengan `snapshotMeta`. Kalau tidak, `HttpError(503, 'Layanan Geohazard Location Awareness MAGMA tidak dapat dihubungi; info zona untuk titik ini tidak tersedia')`.
- **`getWmsTile`** memastikan workspace (bagian sebelum `:`) ada di `workspaces`. Kalau tidak: 400 `Workspace "{ws}" tidak diizinkan ({daftar})`. Tile diambil dengan query:
  ```
  service=WMS, request=GetMap, layers, styles='', format=image/png, transparent=true,
  version=1.1.1, tiled=true, width=256, height=256, srs=EPSG:3857, bbox
  ```
- **`getWeather`** memanggil `GET https://api.open-meteo.com/v1/forecast` dengan:
  ```
  latitude, longitude, elevation = elevasi puncak (downscaling suhu),
  current = temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,
  hourly = precipitation,precipitation_probability,wind_speed_700hPa,wind_direction_700hPa,geopotential_height_700hPa,
  forecast_hours=12, timezone=auto, wind_speed_unit=kmh
  ```
  - Timeout 10 detik. Gagal koneksi: `HttpError(502,'Open-Meteo tidak dapat dihubungi')`. Status bukan ok: 502 `Open-Meteo mengembalikan HTTP {s}`.
  - Data: `{ timezone: timezone_abbreviation || timezone, elevation, current, hourly: [{time, precipitation, precipitation_probability, wind_speed_700hPa, wind_direction_700hPa, geopotential_height_700hPa}] }`.
  - Meta: `{ mode:'LIVE API', source:'Open-Meteo.com (CC BY 4.0)', fetched_at, expires_at, stale }`.
- **`getStatus()`** (tanpa rahasia) mengembalikan:
  ```js
  { source, disclaimer, default_mode, credentials_configured, credentials_problem,
    token: tokenStatus() | null, rekomendasi_engine: 'llm:{model} (fallback heuristik)' | 'heuristik deterministik' }
  ```

---

## 12. Normalisasi (`src/normalize.js`)

### 12.1 Daftar gunung
`buildVolcanoList(list, statusDate)`:
1. Dari `statusDate.latest[].daftar_gunungapi[]`, buat Map dengan kunci `name.toLowerCase()` dan nilai `{ level, label: status, date }`.
2. Setiap item `list` menjadi:
```js
{ code: ga_code, name: ga_nama_gapi, regency: ga_kab_gapi, province: ga_prov_gapi,
  elevation: Number(ga_elev_gapi)||0, lat: Number(ga_lat_gapi), lng: Number(ga_lon_gapi),
  level: official?.level ?? ga_status, level_label: official?.label || LEVEL_LABEL[level] || `Level ${level}`,
  since_date: official?.date || since.date || null,
  tz_offset: Number(since.timezone_type) || 7, tz: {7:'WIB',8:'WITA',9:'WIT'}[tz_offset] || since.timezone || '',
  has_vona: Boolean(has_vona) }
```
   `LEVEL_LABEL = {1:'Level I (Normal)', 2:'Level II (Waspada)', 3:'Level III (Siaga)', 4:'Level IV (Awas)'}`.
3. Buang item dengan code tidak cocok `^[A-Z0-9]{2,6}$` atau lat/lng tidak finite.
4. Urutkan `level` menurun, lalu `name.localeCompare(…, 'id')`.

### 12.2 Waktu VAR
`noticenumber` berformat `YYYYMMDDHHMM`. `HHMM` adalah awal periode 6 jam, atau `2400` untuk laporan 24 jam.
- 24 jam (atau format tidak cocok, sehingga dipakai `tanggal`): label `{date} 00:00–24:00 {tz}`, `end_utc` = tengah malam lokal hari berikutnya, `hours: 24`.
- 6 jam: label `{date} {HH}:00–{HH+6}:00 {tz}`, `end_utc` = `HH+6` lokal, `hours: 6`.
- Konversi lokal ke UTC: `Date.UTC(y, mo-1, d, h − tzOffset, mi)`.

### 12.3 Event
**`normalizeVar(r, volcano)`**, dengan `lap = r.laporan_terakhir`:
```js
{ type:'VAR', id: String(noticenumber), time_utc: period.end_utc,
  time_label: `Laporan ${hours} jam · periode ${label}`, report_date: lap.tanggal,
  level_at_time: LEVEL_LABEL[r.gunung_api.status] || null, author: lap.dibuat_oleh || null,
  visual: lap.visual.deskripsi || '', visual_other: lap.visual.lainnya || '', climatology: lap.klimatologi.deskripsi || '',
  seismic: Array.isArray(lap.gempa.deskripsi) ? … : [], rekomendasi: lap.rekomendasi || '',
  photo: lap.visual.foto || null, photo_kind: 'Foto Visual',
  ash: ashFromIndonesian(lap.visual.deskripsi), ash_source: 'deskripsi visual VAR', share_url: r.share.url || null }
```
**`normalizeVen(v)`**:
```js
{ type:'VEN', id: v.id, time_utc: ISO(v.iso_datetime), time_label: `${local_datetime.slice(0,16)} ${time_zone}`.trim(),
  level_at_time: v.tingkat_aktivitas || null, author: v.pelapor || null,
  visual: v.deskripsi.visual || '', instrumental: v.deskripsi.instrumental || '', rekomendasi: v.rekomendasi || '',
  photo: v.foto || null, photo_kind: 'Foto Letusan',
  ash: ashFromIndonesian(v.deskripsi.visual), ash_source: 'deskripsi visual VEN', share_url }
```
**`normalizeVona(v, volcano)`**:
```js
{ type:'VONA', id: v.uuid, notice_number: v.noticenumber, time_utc: ISO(v.issued_utc),
  time_label: `${issued.slice(0,16)} ${volcano.tz}`.trim(), aviation_color: v.cu_code || null, previous_color: v.prev_code || null,
  summary: v.vas || '', description: v.description || '', ash_note: v.vch_other || '', remarks: v.remarks || '',
  vch_summit: v.vch_summit ?? null, vch_asl: v.vch_asl ?? null,
  ash: ashFromVona(v, volcano.elevation), ash_source: 'description VONA', share_url }
```
`totalOf(body) = Number(body.total ?? body.meta.total ?? body.data.length) || 0`. Laravel flat paginator menaruh `total` di akar, sedangkan respons lain menaruhnya di `meta`.

### 12.4 Kolom abu
Bentuk keluaran: `{ above_summit_m, asl_m|null, directions[], bearings[] }`. Fungsi mengembalikan `null` kalau tidak ada data abu. Fungsi bantu `num(s) = Number(s.replace(',', '.'))`.

**`ashFromIndonesian(text)`** (deskripsi VAR/VEN):
1. Teks harus memuat `/kolom\s+abu/i`.
2. Tinggi di atas puncak, **wajib**: `/tinggi\s+kolom\s+abu[^.]*?±?\s*([\d.,]+)\s*m(?:eter)?\s+di\s+atas\s+puncak/i`.
3. Tinggi dpl, opsional: `/±?\s*([\d.,]+)\s*m(?:eter)?\s+di\s+atas\s+permukaan\s+laut/i`.
4. Arah: `/ke\s+arah\s+([a-z ,\-–]+)/i`, lalu `parseDirections`.

**`ashFromVona(v, elevation)`:**
1. Kalau `description` cocok `/not observed/i` dan tidak memuat `above summit`, kembalikan `null`.
2. **Sumber utama** adalah kalimat resmi di `description`:
   - `/\(\s*([\d.,]+)\s*M\s*\)\s*above\s+summit/i`
   - `/\(\s*([\d.,]+)\s*M\s*\)\s*above\s+sea\s+level/i`
3. **Gotcha data:** pada contoh resmi, `vch_asl` berisi tinggi **di atas puncak** dan `vch_summit = elevasi − vch_asl`. Kalau kalimat di `description` tidak ada:
   - `vAsl > 0` dan `vSummit > 0` dan `|vAsl − elevasi − vSummit| < 50`: semantik terdokumentasi berlaku, jadi `above = vSummit` dan `asl = vAsl`.
   - Selain itu (`vAsl > 0`): `above = vAsl` dan `asl = elevasi + vAsl`.
4. Kalau `above` tidak > 0, kembalikan `null`.
5. Arah: `parseDirections(String(vch_other || description).replace(/^.*?moving/i, ''), { english: true })`.

---

## 13. Ekstraksi Rekomendasi (`src/rekomendasi.js`)

### 13.1 Arah
```js
DIRECTIONS = ['utara','timur laut','timur','tenggara','selatan','barat daya','barat','barat laut']  // indeks × 45° = bearing
DIR_RE    = /(timur\s*laut|barat\s*laut|barat\s*daya|tenggara|utara|selatan|timur|barat)/gi
EN_DIR_RE = /(north\s*-?\s*east|north\s*-?\s*west|south\s*-?\s*east|south\s*-?\s*west|north|south|east|west)/gi
EN_TO_ID  = { north:'utara', northeast:'timur laut', east:'timur', southeast:'tenggara', south:'selatan', southwest:'barat daya', west:'barat', northwest:'barat laut' }
RANGE_GAP = /^\s*(-|–|—|hingga|sampai|s\.?\s?d\.?|to)\s*$/i
LIST_GAP  = /^(\s|,|dan|serta|atau|-|–|—|hingga|sampai|ke|arah|sektor(al)?|and|or|to)*$/i
canonical(token) = DIRECTIONS.find(d => d.replace(' ','') === token.toLowerCase().replace(/\s+/g,''))
bearingOf(dir) = DIRECTIONS.indexOf(dir) * 45
```
**`parseDirections(text, {english})`**:
1. Iterasi semua kecocokan regex arah.
2. Teks di antara kecocokan sebelumnya dan sekarang (gap) harus cocok `LIST_GAP`. Kalau tidak, daftar dianggap selesai (`break`).
3. Kalau gap cocok `RANGE_GAP`, isi arah di antaranya lewat **busur terpendek** (`forward = (to − from + 8) % 8`, maju kalau ≤ 4, mundur kalau > 4). Contoh: "selatan-timur" menghasilkan selatan, tenggara, timur.
4. Hasilnya unik dengan urutan kemunculan dipertahankan.

**`arcsFor(directions)`**:
1. Indeks unik diurutkan. Delapan arah menghasilkan `[{from:0,to:360}]`.
2. Mulai dari indeks pertama yang **sebelumnya kosong**, supaya busur yang melewati utara tidak terpecah.
3. Gabungkan indeks yang berurutan (mod 8) menjadi run.
4. Setiap run menjadi `{ from: a×45 − 22.5, to: b×45 + 22.5 }`. Kalau `to ≤ from`, tambahkan 360.

Contoh: `['utara','barat laut']` menghasilkan `[{292.5, 382.5}]`.

### 13.2 Tag ancaman (urutan tetap)
| Tag | Regex |
|---|---|
| Awan Panas | `/awan\s*panas/i` |
| Guguran Lava | `/guguran\|longsoran\s+lava\|leleran\s+lava\|aliran\s+lava/i` |
| Potensi Lahar | `/lahar/i` |
| Hujan Abu | `/hujan\s+abu\|abu\s+vulkanik\|letusan\s+abu\|abu\s+lebat\|paparan\s+abu/i` |
| Lontaran Batu Pijar | `/lontaran\|batu\s*\(?pijar\|material\s+pijar/i` |
| Gas Beracun | `/gas\s+beracun\|gas[- ]gas\s+vulkanik\|gas\s+vulkanik\|tembusan\s+gas\|\b(co2\|h2s\|so2)\b/i` |
| Letusan Freatik | `/freatik/i` |

`detectHazards(text)` mengembalikan nama tag yang cocok, dengan urutan sesuai tabel.

### 13.3 Parser heuristik
```js
DIST_RE = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|s\.?d\.?|hingga|sampai)\s*(\d+(?:[.,]\d+)?))?\s*(kilometer|kilo\s?meter|km|meter|m)(?![a-z])/gi
KEYWORD_RE = /\b(sektor(?:al)?|arah|bukaan|bagian)\b/gi
SENTENCE_END = /(?<!\b(?:G|Kec|Kab|Ds|Jl|No))[.;](?=\s+[A-Z(])/      // bukan singkatan G./Kec./Kab./Ds./Jl./No.
toKm(v, unit) = unit diawali 'k' ? n : n/1000          // koma desimal → titik
```
**`splitItems(text)`** memecah teks menjadi butir bernomor (`1.`, `(1)`, `1)`, `A.`) tanpa memutus kalimat yang terbungkus baris baru:
```js
String(text).replace(/\r\n?/g,'\n')
  .split(/\n\s*(?=(?:\(\d{1,2}\)|\d{1,2}\s*[.)]+|\(?[A-E][.)])\s*[A-Za-z(])|(?<=[.;])\s+(?=(?:\(\d{1,2}\)|\d{1,2}[.)]+)\s*[A-Z])/)
  .map(p => p.replace(/\s+/g,' ').trim()).filter(Boolean)
```
**`zonesInItem(item)`**, untuk setiap kecocokan jarak `m` (kalau rentang, ambil angka **kedua**):
1. `before` = teks dari akhir jarak sebelumnya sampai jarak ini, dipotong ke **kalimat terakhir** (split `SENTENCE_END`). `after` = teks sampai jarak berikutnya, dipotong di **akhir kalimat pertama**.
2. Lewati kalau `km` di luar 0,05–30.
3. Lewati jarak dari tepi sungai: `after` cocok `/^\s*(dari\s+)?(tepi|sempadan|bantaran|alur)\b/i`.
4. Lewati tinggi atau elevasi: `before` cocok `/\b(tinggi|ketinggian|kolom)\s*(sekitar|±|kurang lebih)?\s*$/i`, atau `after` cocok `/^\s*(di\s+atas|dpl|mdpl)\b/i`.
5. `radiusPreceded = /radius(\s+(radial|sejauh|sekitar|±))*\s*$/i.test(before)`.
6. Cari arah:
   1. `directionsNearKeyword(after, {first: true, maxOffset: radiusPreceded ? 24 : 70})`: ambil kata kunci **pertama** di `after`. Kalau posisinya ≤ maxOffset, parse arah dari 60 karakter setelah kata kunci.
   2. Kalau belum ada arah dan bukan `radiusPreceded`: `directionsNearKeyword(before, {first: false, maxOffset: Infinity})` (kata kunci **terakhir** di `before`).
   3. Kalau masih belum ada, bukan `radiusPreceded`, dan ada `inherited`: pakai arah zona sebelumnya di butir yang sama.
7. `snippet` = `item.slice(start − 70, end + 50).trim()`.
8. Ada arah: zona `{type:'sector', radius_km, directions, snippet}`, lalu `inherited = directions`. Tanpa arah: `{type:'circle', radius_km, snippet}`.

`parseHeuristic(text) = splitItems(text).flatMap(zonesInItem)`.

### 13.4 Finalisasi & ringkasan
- `finalizeZones`:
  - Radius dibulatkan ke 3 desimal.
  - `directions` diurut menurut `DIRECTIONS`.
  - Duplikat dibuang dengan kunci `type|radius|directions`.
  - Sektor diberi `arcs: arcsFor(directions)`.
  - Hasil: `{type, radius_km, directions?, arcs?, snippet|null}`, diurut **radius menurun**.
- `summarize(text, zones, engine)` mengembalikan:
  ```js
  { engine, zones, main_radius_km: max radius lingkaran | null, max_extent_km: max semua radius | null, hazards: detectHazards(text) }
  ```

### 13.5 LLM opsional (OpenAI-compatible)
- Aktif kalau `config.llm.enabled` dan teks tidak kosong.
- Request: `POST {LLM_BASE_URL}/chat/completions`, dengan `Authorization: Bearer {LLM_API_KEY}` hanya kalau key diisi. Body: `{ model, temperature: 0, messages: [system: PROMPT, user: teks] }`. Timeout 20 detik.
- Prompt sistem (salin persis):
```
Anda mengekstrak zona bahaya spasial dari teks rekomendasi gunung api PVMBG.
Jawab HANYA dengan JSON valid, tanpa teks lain, berskema:
{"zones":[{"type":"circle","radius_km":2},{"type":"sector","radius_km":3,"directions":["selatan","tenggara"]}]}
Aturan:
- "radius X km dari kawah/puncak/pusat aktivitas" tanpa arah → type "circle".
- Jarak yang disertai sektor/arah/bukaan kawah → type "sector"; directions hanya dari:
  utara, timur laut, timur, tenggara, selatan, barat daya, barat, barat laut.
  Rentang seperti "selatan-timur" berarti semua arah di antaranya (selatan, tenggara, timur).
- Konversi meter ke km. Abaikan jarak dari tepi sungai/sempadan dan tinggi kolom.
- Jangan mengarang zona yang tidak disebut. Jika tidak ada, {"zones":[]}.
```
- Ambil JSON dari `{` pertama sampai `}` terakhir pada `choices[0].message.content`.
- Validasi. **Satu saja yang gagal, seluruh keluaran ditolak:**
  - `zones` berupa array dengan maksimal 12 item.
  - Setiap `radius_km` finite dan 0,05–30.
  - `type` hanya `circle` atau `sector`.
  - Sektor punya `directions` tidak kosong dan semuanya kanonik.
- LLM gagal: `console.warn('[rekomendasi] LLM gagal, memakai heuristik:', msg)`, lalu pakai heuristik.
- `engine` = `llm:{model}` atau `heuristik`.

### 13.6 Cache hasil
`analyzeRekomendasi(text)`:
1. `hash = sha256(text)`. Kalau ada di Map `results`, kembalikan **objek yang sama**.
2. Hitung analisis, tambahkan `analysis.sha256 = hash`, lalu simpan.
3. Kalau isi Map > 500, buang entri tertua.

---

## 14. API Backend Sendiri (`src/routes.js`)

Rate limit per IP dengan fixed window 60 detik: `/api/wms` 600/menit, `/api/*` lainnya 120/menit. Kalau terlampaui: 429 `{error:'Terlalu banyak permintaan, coba lagi sebentar'}` dengan header `Retry-After`.

IP klien: kalau `TRUST_PROXY=1`, ambil entri **paling kanan** `X-Forwarded-For` (ditambahkan oleh proxy kita sendiri, sehingga tidak bisa dipalsukan). Selain itu pakai `req.socket.remoteAddress`.

Setiap grup path dilewatkan `pathParam` (decode, 400 kalau rusak) sebelum divalidasi.

| Route (GET) | Validasi | Handler | Respons 200 |
|---|---|---|---|
| `/api/status` | — | `getStatus()` | objek status (Bagian 11.2) |
| `/api/volcanoes` | — | `getVolcanoes()` | `{ data: Volcano[], meta }` |
| `/api/volcano/:code` | code | `getVolcanoDetail` | `{ data: {volcano, var_latest, vona_latest, rekomendasi}, meta: {…, parts} }` |
| `/api/history/:code?start_date&end_date` | code, rentang tanggal | `getHistory` | `{ data: {volcano_code, start_date, end_date, counts, events, warnings}, meta }` |
| `/api/visual/:code` | code | `getVisual` | `{ data: {total, cameras}, meta }` |
| `/api/helicorder/:code` | code | `getHelicorder` | `{ data: {total, stations}, meta }` |
| `/api/helicorder-detail/:scnl` | scnl | `getHelicorderDetail` | `{ data: station, meta }` |
| `/api/location?lat&lng` | lat/lng | `getLocation` | `{ data: <data my-location>, meta }` |
| `/api/weather/:code` | code | `getWeather` | `{ data: {timezone, elevation, current, hourly}, meta }` |
| `/api/wms?layers&bbox` | layer, bbox | `getWmsTile` | **biner gambar**, `Cache-Control: public, max-age=3600` |

Pemetaan error:

| Error | Respons |
|---|---|
| `HttpError` | `status` miliknya, `{error}` |
| `MagmaError` `NOT_FOUND` | 404 |
| `MagmaError` `BAD_REQUEST` | 400 |
| `MagmaError` lain | 502 |
| Exception lain | dilempar ke server, menjadi 500 |
| Route tidak dikenal | 404 `{error:'Endpoint tidak ditemukan'}` |

Contoh bentuk `Volcano` (keluaran `buildVolcanoList`). Nilai level, tanggal, dan kabupaten hanya ilustrasi bentuk; nilai sebenarnya mengikuti snapshot atau API:
```json
{"code":"SMR","name":"Semeru","regency":"Malang, Lumajang, Probolinggo, Pasuruan","province":"Jawa Timur","elevation":3676,
 "lat":-8.108,"lng":112.92,"level":3,"level_label":"Level III (Siaga)","since_date":"2026-07-15","tz_offset":7,"tz":"WIB","has_vona":true}
```

Contoh `rekomendasi` untuk Semeru (snapshot). Zona dan radius sesuai tes; `report_date` dan `hazards` ilustrasi:
```json
{"text":"…","report_date":"YYYY-MM-DD","engine":"heuristik","sha256":"…",
 "zones":[{"type":"sector","radius_km":17,"directions":["tenggara"],"arcs":[{"from":112.5,"to":157.5}],"snippet":"…"},
          {"type":"sector","radius_km":13,"directions":["tenggara"],"arcs":[{"from":112.5,"to":157.5}],"snippet":"…"},
          {"type":"circle","radius_km":5,"snippet":"…"}],
 "main_radius_km":5,"max_extent_km":17,"hazards":["Awan Panas","Guguran Lava","Potensi Lahar","Lontaran Batu Pijar"]}
```

---

## 15. Frontend

### 15.1 `public/index.html`

**Head:**
- `lang="id"`, `<meta charset>`, `<meta viewport>`.
- `<title>Gunung Api 3D · Visualisasi Data MAGMA Indonesia</title>` dan meta description.
- `<link rel="icon" href="/favicon.svg">`.
- CSS `/vendor/maplibre/maplibre-gl.css` lalu `/style.css`.
- `<script src="/vendor/maplibre/maplibre-gl-csp.js" defer>` dan `<script type="module" src="/js/app.js">`.

**Body.** ID dan atribut di bawah dipakai JS, jadi harus persis:
```
a.skip-link[href=#side-panel] "Lewati ke panel informasi"
header.topbar
  .brand > span.brand-mark + div(strong "Gunung Api 3D", small "Visualisasi data MAGMA Indonesia")
  .picker > label.sr-only[for=volcano-search] + input#volcano-search[type=search][placeholder="Cari nama, kode, atau provinsi…"][autocomplete=off]
            label.sr-only[for=volcano-select] + select#volcano-select
  div#status-badge.status[aria-live=polite]
  span.spinner[aria-hidden]
  span#mode-badge.mode-badge "…"
  button#panel-toggle.btn.small.ghost[aria-controls=side-panel][aria-expanded=true] "Panel"
main.layout
  section.map-wrap[aria-label="Peta 3D"]
    div#map
    div.map-controls[role=group][aria-label="Kontrol peta 3D"]
      label.ctl > span "Basemap" + select#basemap (option s2 "Citra Sentinel-2 (EOX)", topo "Topografi (OpenTopoMap)", osm "OpenStreetMap")
      label.ctl > span("Skala tinggi 3D " output#exaggeration-value "1.5x") + input#exaggeration[type=range][min=1][max=2.5][step=0.1][value=1.5]
      div.ctl-row > button#btn-spin.btn.small[aria-pressed=false] "⟳ Putar 360°" + button#btn-reset.btn.small.ghost "Reset Kamera"
      small.muted.hint > span "Seret: putar & miringkan" · span "Klik kanan + seret: geser" · span "Scroll: zoom"
      button#btn-gps.btn.small "📍 Lokasi GPS Saya"
      details.ctl.wms > summary "Overlay WMS MAGMA"
        label.inline > input#wms-toggle[type=checkbox] " Tampilkan"
        label.sr-only[for=wms-layer]
        div.ctl-row > input#wms-layer[type=text][value=stakeholder_pvmbg:Jabar_Zonasi][spellcheck=false] + button#wms-apply.btn.small "Terapkan"
        small.muted "Layer contoh mencakup Jawa Barat. Nama layer lain diberikan PVMBG lewat kanal resmi."
        small#wms-note.warn[aria-live=polite]
      p.legend > span.lg-item(span.lg.circle "Radius larangan") span.lg-item(span.lg.sector "Sektor bahaya") span.lg-item(span.lg.ash "Abu")
      p#ash-chip.ash-chip[aria-live=polite][hidden]
    section#timeline.timeline[aria-label="Timeline kejadian"]
      div.tl-modes[role=group] > button.seg[data-mode=live][aria-pressed=true] "Terkini (Live)" + button.seg[data-mode=replay][aria-pressed=false] "Replay Riwayat Asli"
      div#tl-live.tl-body > p#tl-live-info.tl-live-info.muted
      div#tl-replay.tl-body[hidden]
        div.tl-row > label("Dari" input#tl-start[type=date]) label("s/d" input#tl-end[type=date]) button#tl-load.btn.small "Muat" span.muted.small "Kosongkan tanggal untuk riwayat terbaru (UTC)."
        div.tl-row.player > button#tl-prev "◀"[aria-label="Kejadian sebelumnya"] button#tl-play "▶"[aria-label=Putar] button#tl-next "▶▶"[aria-label="Kejadian berikutnya"] label.sr-only input#tl-slider[type=range][min=0][max=0][value=0] span#tl-pos.muted "0 / 0"
        div#tl-counts.tl-counts
        div#tl-banner.tl-banner[aria-live=polite]
  aside#side-panel.side-panel[tabindex=-1]
    section#inspector.card.inspector[hidden][aria-live=polite]
    div.tabs[role=tablist][aria-label="Pantau pos pengamatan"]
      button[role=tab]#t-info[data-tab=info][aria-controls=tab-info][aria-selected=true] "Info"
      button[role=tab]#t-cctv[data-tab=cctv][aria-selected=false][tabindex=-1] "CCTV / Thermal"
      button[role=tab]#t-seismik[data-tab=seismik] "Seismik"
      button[role=tab]#t-cuaca[data-tab=cuaca] "Cuaca Puncak"
    div#tab-info.tab-panel[role=tabpanel] > p.muted "Memuat…"
    div#tab-cctv / #tab-seismik / #tab-cuaca .tab-panel[role=tabpanel][hidden]
footer.attribution
  span "Sumber: " strong "MAGMA Indonesia, PVMBG"
  span#attr-mode
  span "Diperbarui: " span#attr-time "—"
  strong.disclaimer "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG"
dialog#modal[aria-labelledby=modal-title] > div.modal-head(h2#modal-title, button#modal-close.icon-btn[aria-label=Tutup] "✕") div#modal-body
  p.source-line "Sumber: MAGMA Indonesia, PVMBG · Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG"
div#toast.toast-box[aria-live=polite]
```

**`favicon.svg`:**
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#151a21"/><path d="M6 54 L26 22 L32 28 L38 22 L58 54 Z" fill="#f2994a"/><path d="M26 22 L32 28 L38 22 L35 18 L29 18 Z" fill="#e03131"/><circle cx="30" cy="11" r="5" fill="#8d8277"/><circle cx="37" cy="8" r="4" fill="#a39a91"/></svg>
```

### 15.2 `public/style.css` (poin penting)
- Komentar pembuka: *tanpa backdrop-filter*. Panel di atas WebGL memakai latar solid semi-transparan.
- Token warna:

  | Token | Nilai |
  |---|---|
  | `--bg` | `#0f1318` |
  | `--panel` | `#151a21` |
  | `--panel-2` | `#1c232c` |
  | `--overlay` | `rgba(16,20,26,0.92)` |
  | `--line` | `#2a333f` |
  | `--text` | `#e7ecf2` |
  | `--muted` | `#9aa7b6` |
  | `--accent` | `#4dabf7` |
  | `--danger` | `#ff6b6b` |
  | `--warn` | `#ffb347` |
  | `--ok` | `#69db7c` |
  | `--l1` | `#2f9e44` |
  | `--l2` | `#f2c94c` |
  | `--l3` | `#f2994a` |
  | `--l4` | `#e03131` |

  Font `system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`, `color-scheme: dark`, ukuran 14px, line-height 1.45.
- **Layout:**
  - `body`: grid `auto 1fr auto`, tinggi `100dvh`.
  - `.layout`: grid `1fr 390px`. Saat `body.panel-collapsed`: `1fr 0`, dan `.side-panel` disembunyikan.
  - `#map`: `position:absolute; inset:0` di dalam `.map-wrap` (relative).
- **Komponen:**
  - `.map-controls`: absolute di `top:10px; left:10px`, lebar 232px, latar `--overlay`, radius 8, `z-index:2`, scroll vertikal.
  - `.timeline`: absolute di `left:10px; right:10px; bottom:28px`, `max-width:860px`, `margin:0 auto`, `max-height:46%`, `overflow:auto`.
  - `.level-1..4`: warna latar `--l1..--l4`. Teks gelap `#1b1b1b` untuk level 2 dan 3.
  - `.mode-badge`: pil dengan border `currentColor`. `.live` memakai `--ok`, `.snapshot` memakai `--warn`.
  - Spinner hanya terlihat dan berputar saat `body.loading`.
  - `.btn[aria-pressed=true]` dan `.seg[aria-pressed=true]`: latar `--accent`, teks `#04121f`.
  - Badge tipe: VAR `#74c0fc`, VEN `#ff8787`, VONA `#ffd43b`.
  - Chip `.vona-color`: green `#69db7c`, yellow `#ffd43b`, orange `#ff922b`, red `#ff6b6b`, default `#adb5bd`.
  - Vonis inspektor: `.danger` merah, `.warn` oranye, `.ok` hijau, `.neutral` abu-abu, masing-masing dengan border kiri 3px.
  - `.maplibregl-canvas-container.dragging { cursor: grabbing }` dan `.hint span { white-space: nowrap }`.
  - `.maplibregl-ctrl-top-right { max-width: calc(100% - 260px); flex column; align-items: flex-end }`, supaya atribusi tidak menimpa panel kontrol.
- **Embed:** `.brand small` dan `.skip-link` disembunyikan, topbar lebih rapat, `.map-controls` 200px.
- **`@media (max-width: 900px)`:** satu kolom, `.map-wrap` 72dvh, panel di bawah, kontrol 190px, timeline `bottom:22px`.

### 15.3 `api.js` & `ui.js`
- **`api(path, {signal})`:** `fetch` dengan `Accept: application/json`, lalu parse JSON (gagal parse menjadi `{}`). Kalau `!ok`, lempar `Error(body.error || 'Permintaan gagal (HTTP {s})')` dengan properti `status`.
- **`h(tag, attrs, ...children)`:**
  - `class` menjadi `className`, `text` menjadi `textContent`.
  - Atribut `on*` berisi fungsi menjadi `addEventListener`.
  - Properti DOM yang nilainya bukan string di-set langsung. Selain itu `setAttribute` (`true` menjadi `''`).
  - Nilai `null`, `undefined`, atau `false` dilewati.
  - Anak diratakan (flat Infinity). String menjadi **TextNode** (anti-XSS).
- **`fill(el, ...children)`** = `replaceChildren`. **`$(sel, root)`** = `querySelector`.
- **`decodeEntities`:** entitas numerik (desimal dan hex) dan entitas bernama `amp lt gt quot apos nbsp deg plusmn sup2 sup3`. Hanya untuk tampilan teks.
- **Format:**
  - `fmtDateTime`: `Intl.DateTimeFormat('id-ID', {dateStyle:'medium', timeStyle:'short'})`.
  - `fmtTime`: `id-ID` dengan jam, menit, dan detik dua digit.
  - `fmtUtc(iso)` = `'YYYY-MM-DD HH:MM UTC'`.
  - `fmtKm(km)`: `< 1` menjadi `Math.round(km×1000) + ' m'`. Selain itu `(Math.round(km×100)/100).toLocaleString('id-ID') + ' km'`.
- **`timeAgo`:** `baru saja` (< 1 menit), `{n} menit lalu` (< 60), `{n} jam lalu` (< 48 jam, dibulatkan), `{n} hari lalu`.
- **`levelClass(l)`** = `level-{clamp 1..4}`.
- **`sourceLine(meta, extra)`** menghasilkan `p.source-line`. Isinya bagian-bagian berikut yang digabung dengan `' · '`:
  1. `Sumber: {meta.source || 'MAGMA Indonesia, PVMBG'}`
  2. `SNAPSHOT LOKAL (bukan data terkini)` kalau snapshot, atau `diperbarui {fmtDateTime(fetched_at)}`
  3. `⚠ cache kedaluwarsa` kalau stale
  4. `extra`

  Ditambah kelas `warn` kalau stale atau snapshot.
- **`openImageModal({title, src, caption, link})`:** isi `#modal` dengan `img.modal-img[referrerpolicy=no-referrer]`, keterangan, dan tautan `Buka gambar asli ↗` (`target=_blank rel="noopener noreferrer"`). Lalu `showModal()` kalau dialog belum terbuka.

### 15.4 `geo.js` (koordinat selalu `[lng, lat]`, R = 6371.0088 km)
- `DIRECTIONS` sama dengan backend.
- `DIR_SHORT = {utara:'U','timur laut':'TL',timur:'T',tenggara:'TG',selatan:'S','barat daya':'BD',barat:'B','barat laut':'BL'}`.
- `haversineKm(a,b)` dan `bearingDeg(a,b)` (0–360, 0 = utara). `destination(p, km, bearing)` memakai rumus great-circle.
- `compassName(b) = DIRECTIONS[round(norm(b)/45) % 8]`.
- `circleRing(c, km, steps=96)` (tertutup) dan `sectorRing(c, km, from, to, stepDeg=3)` = pusat + busur (minimal 2 langkah) + pusat.
- `inArc(b, {from,to})`: rentang ≥ 360 selalu benar. Selain itu `((b − from) mod 360) ≤ to − from`.
- `boundsAround(c, halfKm)` mengembalikan `[[barat, selatan],[timur, utara]]` dari `destination` ke arah 270/90/0/180.
- `meanBearing(bearings)`: rata-rata vektor yang menghasilkan `{bearing, strength = |Σ| / n}`, atau `null` kalau kosong.

### 15.5 `map3d.js`

**Init:**
- `window.maplibregl.setWorkerUrl('/vendor/maplibre/maplibre-gl-csp-worker.js')`.

**Basemap** (`BASEMAPS`, ekspor):

| id | Tile | maxzoom | Atribusi |
|---|---|---|---|
| `s2` | `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg` | 15 | `<a href="https://s2maps.eu" …>Sentinel-2 cloudless - https://s2maps.eu</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017), CC BY 4.0` |
| `topo` | `https://{a,b,c}.tile.opentopomap.org/{z}/{x}/{y}.png` | 17 | `Peta: © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA) · Data: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM` |
| `osm` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | 19 | `© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (ODbL)` |

Semua tautan atribusi memakai `target="_blank" rel="noopener"`.

**DEM** (`DEM_SOURCE`):
```js
{ type:'raster-dem', tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding:'terrarium',
  tileSize:256, maxzoom:12, attribution:'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/" …>Terrain Tiles (Mapzen/Terrarium, AWS Open Data)</a>' }
```

**State modul:** `map, volcano, exaggeration=1.5, basemap='s2', crop=null ([w,s,e,n]), wmsLayer=null, ashState=null, spinning=false, onSpinChange`.

**`initMap(container, {onPick, onSpinStop})`:**
- **Style awal tanpa source tile dan tanpa terrain.** Sumber tile baru ditambahkan `cropTiles()` setelah gunung dipilih.
- Source GeoJSON kosong: `zones`, `ash-corridor`, `ash-column`, `inspect`, `labels`.
- Urutan layer (`base-*` disisipkan **sebelum `zones-fill`** oleh cropTiles):

| id | type | source | paint/layout |
|---|---|---|---|
| `background` | background | — | `background-color: #1d232b` |
| `zones-fill` | fill | zones | color `match kind circle #e5383b else #f48c06`; opacity `match kind circle 0.2 else 0.24` |
| `zones-line` | line | zones | color sama, width 2.2 |
| `ash-corridor-fill` | fill | ash-corridor | `#5b5049`, opacity 0.38 |
| `ash-corridor-line` | line | ash-corridor | `#3b332e`, width 1.5, dasharray [2,2] |
| `inspect-line` | line | inspect, filter `geometry-type == LineString` | `#ffffff`, width 2, dasharray [1.5,1.5] |
| `ash-column` | fill-extrusion | ash-column | color `get color`, base `get base`, height `get top`, opacity 0.85, vertical-gradient true |
| `labels` | symbol | labels | `ICON_LAYOUT` |
| `inspect-pin` | symbol | inspect, filter `geometry-type == Point` | `ICON_LAYOUT` |

- `sky`:
  ```js
  { 'sky-color':'#7fa3c9', 'horizon-color':'#d9e3ec', 'sky-horizon-blend':0.6, 'fog-color':'#d9e3ec', 'fog-ground-blend':0.95 }
  ```
- Opsi Map:
  ```js
  center:[112.92,-8.108], zoom:12, pitch:60, maxPitch:75, minZoom:10.5, maxZoom:15,
  dragRotate:false, boxZoom:false, attributionControl:false
  ```
- `installMouseControls()`.
- `AttributionControl({compact:true})` di `top-right`, lalu `NavigationControl({visualizePitch:true})` di `top-right`. **Tanpa ScaleControl** (menyesatkan di tampilan miring, dan memanggil `readPixels` setiap frame).
- `map.on('click', e => onPick([lng, lat]))`. Event `dragstart`, `wheel`, dan `touchstart` menghentikan spin.
- Fungsi mengembalikan Promise yang resolve pada **`style.load`**, bukan `load`. Event `load` menunggu semua tile dan bisa menahan panel di jaringan lambat.

**Fungsi lain:**
- **`setBasemap(id)` / `setExaggeration(v)`:** simpan nilainya. Kalau `crop` belum ada, berhenti di situ. Kalau ada, atur `visibility` layer `base-*`, atau panggil `setTerrain({source:'dem', exaggeration})` lalu `refreshAsh()`.
- **`cropTiles(bounds)`:**
  1. Kalau sama dengan crop sekarang, abaikan.
  2. Kalau crop lama ada: `setTerrain(null)`, hapus source `dem`, hapus layer dan source `base-*`. MapLibre tidak bisa mengubah `bounds` source yang sudah ada.
  3. `addSource('dem', {...DEM_SOURCE, bounds})`.
  4. Setiap basemap: `addSource(id, {type:'raster', tiles, tileSize:256, maxzoom, attribution, bounds})`, lalu `addLayer` sebelum `wms` (kalau ada) atau sebelum `zones-fill`, dengan visibility sesuai `basemap`.
  5. `setTerrain`.
  6. Kalau ada `wmsLayer`, panggil `setWms` ulang supaya ikut di-crop.
- **`viewFor(analysis)`:**
  ```js
  extent = max(max_extent_km || 0, 1.5); zoom = min(13.6, max(10.8, 13.6 − log2(extent/2))); pitch 60; bearing 0
  ```
- **`showVolcano(v, analysis)`:**
  1. `stopSpin()`.
  2. `halfKm = min(25, max(18, max_extent_km + 6))`, `box = boundsAround(center, halfKm)`.
  3. `setMaxBounds(null)`, lalu `jumpTo({center, ...viewFor})`, lalu `setMaxBounds(box)`.
  4. `cropTiles(box.flat())`.
  5. `setZones(zones)`.
  6. `clearInspect()`.
- **`resetCamera(analysis)`:** `stopSpin()`, lalu `easeTo({center, ...viewFor, duration: 900})`.
- **`setZones(zones)`:**
  - Lingkaran menjadi poligon `circleRing` dengan `kind: circle`. Labelnya di `destination(center, r, 0)` dengan teks `Radius {fmtKm}`, jenis `circle`.
  - Setiap busur sektor menjadi poligon `sectorRing` dengan `kind: sector`. Satu label per zona di tengah busur pertama, teks `{DIR_SHORT digabung '/'} {fmtKm}`, jenis `sector`.
  - Label kawah: nama gunung, jenis `crater`, anchor `bottom`. Label zona memakai anchor `center`.
  - Label zona hanya ditambahkan selama `labels.length <= 8` (jadi maksimal 9 label termasuk kawah).

**Ikon GPU** (pengganti DOM Marker, yang memanggil `gl.readPixels` setiap kali peta bergerak):
- `ICON_LAYOUT`:
  ```js
  { 'icon-image':['get','icon'], 'icon-anchor':['get','anchor'], 'icon-allow-overlap':true, 'icon-ignore-placement':true,
    'icon-pitch-alignment':'viewport', 'icon-rotation-alignment':'viewport' }
  ```
- `iconPoint(lngLat, icon, anchor)` menghasilkan Feature Point dengan `properties {icon, anchor}`.
- `addIcon(id, w, h, draw)`:
  - Kalau `map.hasImage(id)`, langsung kembalikan id.
  - Kalau belum, buat canvas `ratio = min(3, ceil(devicePixelRatio || 1))`, jalankan `ctx.scale(ratio)`, lalu `draw(ctx)`.
  - `map.addImage(id, ctx.getImageData(...), {pixelRatio: ratio})`.
- `LABEL_STYLES`:
  - `crater`: bg `rgba(0,0,0,0.72)`, weight 600, size 12
  - `circle`: bg `rgba(176,30,33,0.92)`, weight 700, size 11
  - `sector`: bg `rgba(196,105,0,0.94)`, weight 700, size 11

  Font: `system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`.
- `labelIcon(text, kind)`, dengan id `label:{kind}:{text}`:
  - Ukuran: `boxW = lebar teks + 12`, `boxH = size + 7`, `tri = 15` (crater) atau 0, `width = boxW + 6`, `height = boxH + tri + 6`.
  - Bayangan `rgba(0,0,0,0.55)` dengan blur 3, lalu `roundRect(3, 3, boxW, boxH, 4)` berwarna bg.
  - Untuk crater: segitiga putih dengan `base = height − 3` dan titik `(w/2−8, base)`, `(w/2+8, base)`, `(w/2, base−13)`.
  - Teks putih, rata tengah, baseline middle, di `(width/2, 3 + boxH/2 + 0.5)`.
- `pinIcon(kind)`, dengan id `pin:{kind}`, ukuran 24×32:
  - `PIN_COLORS = {click:'#4dabf7', gps:'#be4bdb'}`.
  - Bayangan `rgba(0,0,0,0.7)` dengan blur 4.
  - Path `moveTo(12,30); arc(12,11,9, 0.75π, 0.25π); closePath`, diisi warna pin, garis putih 2px.
  - Titik putih r=3 di (12,11).

**Kolom abu:**
- `setAsh(ash)`: `ashState = ash` kalau `ash.above_summit_m > 0`, selain itu `null`. Lalu `refreshAsh()`. Kalau ada ash, `map.once('idle', refreshAsh)` untuk mengulang setelah DEM termuat.
- `elevationAt(p)` = `queryTerrainElevation`. Hanya nilai finite dan > 0 yang dipakai, selain itu `null`.
- `refreshAsh()`. Kalau tidak ada ash atau gunung, kosongkan source `ash-column` dan `ash-corridor`. Kalau ada:
  - `h = above_summit_m`, `wind = meanBearing(bearings)`, `segments = 7`.
  - `maxDriftM = wind ? min(5000, max(400, h×2.2)) × max(0.35, wind.strength) : 0`.
  - `rBase = 110` m, `rTop = min(1600, max(260, h×0.45))` m.
  - Untuk setiap segmen `i`: `f0 = i/7`, `f1 = (i+1)/7`, `fm = (f0+f1)/2`.
    - Pusat `c = wind ? destination(center, maxDriftM × fm^1.8 / 1000, wind.bearing) : center`.
    - `lift = (elev kawah − elev c)`, dipakai kalau keduanya ada. Ini kompensasi karena MapLibre mengangkat extrusion setinggi terrain di centroid-nya.
    - `shade = round(70 + 120·fm)`, warna `rgb(shade, shade−6, shade−12)`.
    - `base = max(0, h·f0·exaggeration + lift)`, `top = max(1, h·f1·exaggeration + lift)`.
    - Poligon `circleRing(c, (rBase + (rTop − rBase)·fm)/1000, 24)`.
  - Koridor: `corridorKm = min(16, max(3, h/1000 × 6))`. Satu `sectorRing(center, corridorKm, b−15, b+15)` per bearing.

**Inspektor:**
- `setInspect(lngLat, kind)` mengisi source `inspect` dengan LineString (kawah ke titik) dan `iconPoint(lngLat, pinIcon(kind), 'bottom')`.
- `clearInspect()` = `getSource('inspect')?.setData(EMPTY)`.

**WMS:**
- `setWms(layerName, onError)`:
  1. Hapus layer dan source `wms` lama, lalu `off('error')`.
  2. Simpan `wmsLayer`. Kalau `null`, selesai.
  3. `addSource('wms', {type:'raster', tiles:['/api/wms?layers={encodeURIComponent}&bbox={bbox-epsg-3857}'], tileSize:256, attribution:'Layer WMS: MAGMA Indonesia, PVMBG', bounds: crop})`.
  4. `addLayer({id:'wms', type:'raster', paint:{'raster-opacity':0.65}}, 'zones-fill')`.
  5. `map.on('error')`: panggil `onError` kalau `e.sourceId === 'wms'`.

**Kontrol mouse** (bawaan diganti karena rotasi MapLibre memakai sudut kursor terhadap pusat layar bila kursor > 100 px dari tengah, sehingga kepekaannya berubah-ubah dan arahnya terbalik di atas tengah):
```js
ORBIT_DEG_PER_PX = 0.45; TILT_DEG_PER_PX = 0.3; CLICK_TOLERANCE_PX = 3; GLIDE_WINDOW_MS = 160;
ORBIT_DECEL = 1500 /*°/s²*/; PAN_DECEL = 2500 /*px/s²*/; GLIDE_MAX_DEG = 90; GLIDE_MAX_PX = 600;
BUTTON_MASK = [1, 4, 2]  // MouseEvent.button → bit MouseEvent.buttons
easeOutCubic = t => 1 − (1 − t)³
```
- Semua listener dipasang di `map.getCanvasContainer()` dengan **capture**. Ini elemen tempat MapLibre mendengar di fase bubble, sehingga event mouse tidak pernah sampai ke MapLibre. Akibatnya tidak ada event `mousemove` peta, dan event itu memang memicu `unproject → readPixels`.
  - `mousemove`: `stopPropagation`.
  - `contextmenu`: `preventDefault` + `stopPropagation`.
  - `click`: kalau `suppressClick`, reset lalu `stopPropagation`. MapLibre tidak melihat mousedown, jadi klik setelah drag harus disaring di sini.
  - `mousedown`:
    1. `stopPropagation` + `preventDefault`, lalu `canvas.focus({preventScroll: true})` supaya kontrol keyboard tetap jalan.
    2. Kalau sedang drag, abaikan.
    3. `stopSpin()`, `map.stop()`, `suppressClick = false`.
    4. `drag = {mode: button === 0 ? 'orbit' : 'pan', button, x0, y0, x, y, moved: false, samples: [{t, dx: 0, dy: 0}]}`.
    5. Pasang `mousemove` dan `mouseup` di `window` (capture), serta `blur` di `window`.
- `onMove`:
  1. `stopPropagation`. Kalau bit tombol di `e.buttons` sudah hilang (dilepas di luar jendela), `endDrag()`.
  2. Sebelum `moved`: kalau `hypot(dx0, dy0) < 3`, abaikan. Kalau tidak, `moved = true` dan tambahkan kelas `dragging`.
  3. Orbit: `jumpTo({bearing: bearing + dx·0.45, pitch: pitch − dy·0.3})`. Pan: `panBy([−dx, −dy], {duration: 0})`.
  4. Tambah sampel `{t, dx, dy}`. Selama `samples.length > 2` dan `t − samples[1].t > 160`, buang sampel pertama. Dengan begitu sampel dalam jendela tetap tersimpan, plus satu sampel acuan sebelum jendela.
- `onUp`: abaikan kalau tombolnya bukan tombol drag. Kalau cocok: `stopPropagation`, `endDrag`, `suppressClick = moved`, dan kalau `moved`, `glide(mode, samples, e.timeStamp)`.
- `glide`:
  1. `anchor = max(0, indeks terakhir dengan releasedAt − s.t > 160)`, `moves = samples.slice(anchor+1)`.
  2. `dt = max(16, releasedAt − samples[anchor].t)`, `vx = Σdx/dt`, `vy = Σdy/dt` (px/ms).
  3. Jarak meluncur memakai model perlambatan `dist = v²/2a`:
     - Orbit: `speed = vx·0.45·1000` (°/s), `dist = min(90, speed²/(2·1500))`. Kalau `dist > 0.5`: `easeTo({bearing: bearing + sign(speed)·dist, duration: glideMs, easing: easeOutCubic})`.
     - Pan: `speed = hypot(vx, vy)·1000` (px/s), `dist = min(600, speed²/(2·2500))`. Kalau `dist > 2`: `panBy([−vx·1000·dist/speed, −vy·1000·dist/speed], {duration: glideMs, easing: easeOutCubic})`.
  4. `glideMs(dist, speed) = clamp(3000·dist/|speed|, 250, 900)`. Kecepatan awal easeOutCubic adalah 3×jarak/durasi, jadi gerak luncur menyambung mulus dengan kecepatan seret.

**Putar 360°:**
- `spinStep()`: `easeTo({bearing: +60, duration: 5000, easing: linear})`, lalu `once('moveend')` memanggil langkah berikutnya selama `spinning`.
- `toggleSpin()` mengembalikan status baru.
- `stopSpin()`: `spinning = false`, `map.stop()`, lalu `onSpinChange()`.

**Ekspor:** `BASEMAPS, initMap, getMap, setBasemap, setExaggeration, showVolcano, resetCamera, setAsh, setInspect, clearInspect, setWms, toggleSpin`.

### 15.6 `timeline.js`
Konstanta `PLAY_INTERVAL_MS = 2500` dan `LIVE_ASH_MAX_AGE_DAYS = 7`.

`createTimeline(root, {getDetail, onModeChange})`:
- **State:** `{mode:'live', events:[], index:0, timer:null, seq:0}`.
- **Input tanggal:** `max` = hari ini (UTC) dan `min = '2015-05-01'`.
- **`showLive()`:** lihat tabel kondisi VONA di dokumen alur (A-04). Kolom abu hanya digambar kalau VONA ada, umurnya ≤ 7 hari, dan `vona.ash` ada.
- **`loadReplay()`:**
  1. Validasi `end ≥ start` di sisi klien.
  2. `seq++`.
  3. `GET /api/history/{code}?start_date&end_date`. Parameter kosong tidak dikirim. Tombol Muat nonaktif selama memuat.
  4. Render jumlah per jenis (`{type} {shown}[/{total}]`), `sourceLine` (dengan tambahan *"halaman pertama tiap jenis (terbaru)"* kalau ada `total > shown`), dan peringatan.
  5. `slider.max = n − 1`.
  6. **Kalau 0 kejadian, `setAsh(null)` dan chip disembunyikan.**
  7. Respons yang `seq`-nya sudah usang diabaikan.
- **`show(i)`:** clamp `i`, perbarui slider dan posisi, `setAsh(e.ash)` (null kalau tidak ada data abu, sehingga layer dibersihkan), `ashChip(e, 'Replay')`, lalu `renderEvent(e)`.
- **`step(±1)`** dan slider menghentikan timer. **`togglePlay`:** kalau posisi di akhir, mulai dari 0. Interval berhenti sendiri di kejadian terakhir. Teks tombol `⏸` atau `▶`, dengan `aria-label` `Jeda` atau `Putar`.
- **`setMode(mode)`:** stop, perbarui `aria-pressed`, tampilkan atau sembunyikan body, panggil `onModeChange`, lalu `showLive` atau `loadReplay`.
- **`refresh()`:** stop, `seq++`, kosongkan events, lalu muat ulang mode aktif.
- Kontrol pemutar nonaktif sejak awal.
- Mengembalikan `{ setMode, refresh, get mode() }`.
- `renderEvent`: lihat F-10 di dokumen alur.

### 15.7 `panel.js`
- `renderInfo`, `renderVisual(root, result, onRefresh)`, `renderHelicorder(root, result, onFullSize)`, `showHelicorderFull(result)`, dan `renderWeather(root, result, volcano, hazards)` mengikuti isi A-06 sampai A-09 di dokumen alur.
- `cacheBust(url) = url + ('?' atau '&') + '_t=' + floor(now / 180000)`.
- Arah angin ditulis `fromDir(d)` = `'{round(d)}° (dari {compassName(d)})'`. Arah tiup = `compassName(d + 180)`.
- Kamera dianggap lama kalau `captured_at` lebih dari 1 jam.
- Grafik hujan: tinggi batang = `max(2, precip / maxRain × 100)%`, dengan `maxRain = max(0.1, …)`.
- **`compareWithZones(point, volcano, rek)`** mengembalikan:
  ```js
  { distanceKm: haversine(kawah, titik), bearing: bearingDeg(kawah, titik),
    insideMain: main_radius_km != null && distanceKm <= main_radius_km,
    sectors: zona sector dengan distanceKm <= radius_km && arcs.some(a => inArc(bearing, a)) }
  ```
- `renderInspector(root, {point, kind, volcano, rek, location, locationError})`: lihat A-05. Tombol tutup memakai atribut `data-close="inspector"`.

### 15.8 `app.js`
**Konstanta:**
```js
CODE_RE = /^[A-Z0-9]{2,6}$/; LAYER_RE = /^[A-Za-z0-9_-]{2,40}:[A-Za-z0-9_.-]{1,80}$/; COORD_RE = /^-?\d{1,3}(\.\d{1,10})?$/;
TAB_TTL_MS = { cctv: 60_000, seismik: 60_000, cuaca: 600_000 };
LEVEL_GROUPS = { 4:'Level IV (Awas)', 3:'Level III (Siaga)', 2:'Level II (Waspada)', 1:'Level I (Normal)' };
state = { volcanoes:[], detail:null, meta:null, code:null, activeTab:'info', tabs:{}, inspect:null, gps:null, seq:0, inspectSeq:0 }
```
**Parameter URL:**
- `initial = {code, point:[lng,lat]|null, mode:'replay'|'live', embed:boolean}`. Aturan validasi ada di Bagian 6 dokumen alur.
- `updateUrl()` menulis `code`, `lat`/`lng` (**hanya kalau berasal dari URL**), `mode=replay`, dan `embed=1`, lalu `history.replaceState`.

**`main()` (urutan penting):**
1. Kalau `embed`: body diberi kelas `embed panel-collapsed`. Set `aria-expanded` tombol Panel.
2. `timeline = createTimeline(#timeline, {getDetail, onModeChange: updateUrl})`.
3. `wireControls()`.
4. `mapReady = map3d.initMap(#map, {onPick: p => inspect(p,'click'), onSpinStop: () => btn-spin aria-pressed=false})`. Promise ini **belum** di-await.
5. `GET /api/volcanoes`. Kalau gagal: toast lalu `return`.
6. `renderModeAndAttribution(meta)`, lalu `renderPicker()`.
7. Kode awal = `initial.code` kalau ada di daftar, selain itu gunung pertama. Kalau `code` tidak dikenal, tampilkan toast. `state.gps = initial.point`.
8. `await mapReady`. Kalau `mode=replay`, `timeline.setMode('replay')`.
9. `await selectVolcano(code)`.

**`selectVolcano(code)`:**
1. `seq = ++state.seq`, set nilai dropdown, `updateUrl`, tambah kelas `body.loading`.
2. `GET /api/volcano/{code}`. Kalau `seq` sudah usang, abaikan.
3. Simpan `detail` dan `meta`, kosongkan `state.tabs`.
4. Render badge status dan badge mode.
5. `map3d.showVolcano(volcano, rekomendasi)`, lalu `renderInfo`.
6. Kalau tab aktif bukan Info, `loadTab(tab aktif)`.
7. `timeline.refresh()`.
8. Kalau `state.gps` ada, `inspect(gps, 'gps')`. Kalau tidak, `hideInspector()`.
9. Gagal: toast `Gagal memuat {code}: {msg}`. Hapus kelas `loading` di `finally` (hanya kalau `seq` masih terbaru).

**Fungsi lain:**
- **`renderModeAndAttribution(meta)`:** teks dan kelas badge mode, `title` = `meta.reason` atau penjelasan mode, `#attr-mode`, dan `#attr-time` (`fmtDateTime(fetched_at)` atau *"lihat tanggal laporan"*).
- **`loadTab(name, {force})`:**
  - Info: tidak melakukan apa-apa.
  - Cache klien per `{code, at}` dengan TTL dari `TAB_TTL_MS`.
  - Path: `{cctv:'/api/visual/{code}', seismik:'/api/helicorder/{code}', cuaca:'/api/weather/{code}'}`.
  - Respons yang tiba setelah gunung berganti diabaikan.
  - Gagal: pesan dan tombol **Coba lagi** (`force: true`).
- **`refreshCctv()`:** debounce 5 detik. Kalau terlalu cepat, toast.
- **`openHelicorder(scnl)`:** `GET /api/helicorder-detail/{encodeURIComponent(scnl)}`, lalu `showHelicorderFull`.
- **`inspect(point, kind)`:**
  1. Kalau `detail` belum ada, berhenti.
  2. `inspectSeq++`, tampilkan kartu, `map3d.setInspect`.
  3. Render tanpa data lokasi dulu.
  4. `GET /api/location?lat={toFixed(5)}&lng={toFixed(5)}`, lalu render ulang dengan `location` atau `locationError` (abaikan kalau `seq` sudah usang).
- **`locateMe()`:** `navigator.geolocation.getCurrentPosition` dengan `{enableHighAccuracy:true, timeout:10000, maximumAge:60000}`. Tombol nonaktif selama menunggu. Pesan toast ada di F-06 dokumen alur.
- **`wireControls()`:**
  - Basemap `change`.
  - Slider `input`: label diperbarui langsung, `setExaggeration` di-throttle dengan `requestAnimationFrame`.
  - Spin, Reset, GPS.
  - WMS: validasi `LAYER_RE`, penghitung error tile, Terapkan otomatis mencentang.
  - Panel toggle: toggle kelas `panel-collapsed`, perbarui `aria-expanded`, `map.resize()` setelah 50 ms.
  - Tab: klik, dan ArrowLeft/ArrowRight memindahkan fokus dan mengaktifkan tab.
  - Klik `[data-close=inspector]`: kalau inspektor GPS, `state.gps = null`, lalu `hideInspector`.
  - Modal: tombol close dan klik backdrop.
  - Cari: `input` menjalankan `renderPicker`, Enter memilih hasil pertama.
  - Dropdown `change` memanggil `selectVolcano`.
- **`toast(msg, kind)`:** `div.toast.{kind}` dengan `role` `alert` (error) atau `status`, dihapus setelah 6 detik.

---

## 16. Gotcha & Keputusan Penting

| # | Temuan | Keputusan |
|---|---|---|
| G-01 | `volcano/list` dan `volcano/var` berupa **array langsung**. `var/filter` memakai **Laravel flat paginator** (`total` di akar). `var/:code`, `ven/filter`, dan `vona/filter` memakai `{data, links, meta}`. `visual` dan `helicorder` memakai `{success, data:{total,offset,limit,data}}` dengan `page` dimulai dari **0** | Setiap panggilan punya `expect(...)` sesuai bentuknya. `totalOf` menangani kedua letak total |
| G-02 | Riwayat paralel bisa gagal semua dan terlihat sebagai "0 kejadian" | `getBearerToken()` dipanggil dulu. Kalau ketiganya gagal, lempar error sehingga jatuh ke snapshot |
| G-03 | `vch_asl` di VONA contoh berisi tinggi **di atas puncak** | Pakai kalimat `description` sebagai sumber utama (Bagian 12.4) |
| G-04 | `gunung_api.status` di VAR bisa tertinggal | Status resmi hanya dari `list` dan `status-date` |
| G-05 | Contoh `my-location` hanya untuk satu koordinat | Jangan dipakai untuk titik lain. Titik lain mendapat 503 |
| G-06 | DOM Marker dan ScaleControl di atas terrain memanggil `gl.readPixels` setiap kali peta bergerak (GPU stall). Terukur 73–97 kali per 3 detik saat drag | Label dan pin digambar sebagai ikon symbol layer, tanpa ScaleControl. Hasilnya 1 kali per drag |
| G-07 | Rotasi mouse bawaan MapLibre tidak linear dan terbalik di atas tengah. Pitch bercampur dengan gerak vertikal | Kontrol mouse sendiri (Bagian 15.5) |
| G-08 | Tampilan miring memuat tile sampai cakrawala (ratusan km) | `bounds` pada source dan crop per gunung. Semeru: 245 → 78 tile, 7,4 → 1,8 MB |
| G-09 | `map.on('load')` menunggu semua tile | Pakai `style.load` |
| G-10 | `process.loadEnvFile` tidak menimpa env yang sudah di-set | Server uji bisa dijalankan dengan `PORT=3031` lewat env |
| G-11 | Whitelist statis dibangun saat start | File baru di `public/` butuh restart. Edit file lama langsung berlaku |
| G-12 | `chmod 0600` di Windows tidak mengubah ACL NTFS | Arahkan `DATA_DIR` ke folder yang aman di server Windows |
| G-13 | App ID placeholder non-UUID terhitung sebagai login gagal (401) | Ditolak di `config.js` sebelum ada percobaan login |
| G-14 | Citra EOX 2018 ke atas berlisensi CC BY-NC-SA | Pakai `s2cloudless_3857` edisi 2016 (CC BY 4.0) |
| G-15 | Qwen2.5-3B dan 72B bukan Apache-2.0 | Sarankan 7B atau 1.5B |

---

## 17. Tes (`npm test` → 37 tes, semuanya lulus)

Semua tes memakai `node:test` dan `node:assert/strict`. **Tidak ada request ke layanan eksternal sungguhan.** `fetch` di-mock atau server dijalankan tanpa kredensial.

**`test/cache.test.js` (5):**
1. 8 permintaan paralel hanya memanggil loader 1 kali. Panggilan berikutnya yang masih segar tidak memanggil loader.
2. TTL habis membuat loader dipanggil lagi.
3. Upstream gagal (`NETWORK`) mengembalikan nilai lama dengan `stale: true` dan `error.code`.
4. `NOT_FOUND` tidak ditutupi data lama (reject).
5. LRU `maxEntries = 2`: `a`, `b`, `c` lalu `a` lagi menghasilkan 4 panggilan.

**`test/magma-login-fail.test.js` (2).** Env diset sebelum import (`MAGMA_BASE_URL=https://magma.invalid/data`, app id UUID, secret, `DATA_DIR` sementara). `fetch` melempar error yang memuat URL.
1. 6 `getBearerToken()` paralel menghasilkan tepat 1 percobaan, semuanya `NETWORK`, dan pesannya tidak memuat secret.
2. Panggilan berikutnya menghasilkan `LOGIN_COOLDOWN` tanpa request baru. File cache memuat `last_login_at` dan tidak memuat secret.

**`test/magma-token.test.js` (6).** `fetch` di-mock. Login mengembalikan `{token:'tok-abc', expired_at: besok}`.
1. 10 paralel menghasilkan tepat 1 login, dengan `method POST`, `redirect 'error'`, dan protokol `https:`.
2. File token memuat `tok-abc`, tanpa secret, dan mode 0600 (dicek kecuali di win32).
3. `apiV2('/api/v2/volcano/list')` memakai header `Authorization: Bearer tok-abc` tanpa login ulang.
4. `apiV2('/api/v2/admin/users')` menghasilkan `NOT_OFFICIAL` tanpa request.
5. 401 dalam masa cooldown menghasilkan `UNAUTHORIZED`. Panggilan `getBearerToken` berikutnya (termasuk 5 paralel) menghasilkan `LOGIN_COOLDOWN`. Total login tetap 1, dan file tidak lagi memuat `tok-abc`.
6. `tokenStatus()` tanpa token maupun secret, dan `next_login_allowed_at` di masa depan.

**`test/rekomendasi.test.js` (11).** `LLM_*` dikosongkan. Semua teks diambil dari snapshot (`snapshot.varsFor(code)[0].laporan_terakhir.rekomendasi`). Notasi bentuk: `C{r}` untuk lingkaran, `S{r}[arah]` untuk sektor.
1. **SMR:** `['S17[tenggara]','S13[tenggara]','C5']`, main 5, extent 17. Tanpa zona 0,5 km (buffer sungai). Arc `[{112.5,157.5}]`. Hazard memuat Awan Panas dan Potensi Lahar. Engine `heuristik`.
2. **MER:** `['S7[selatan,barat daya]','S5[selatan,barat daya]','S5[tenggara]','S3[tenggara]','C3']`, main 3.
3. **DEM:** `['S2[utara,barat laut]','C1']`, arc `[{292.5,382.5}]`.
4. **KRA:** `['C2','S1[tenggara,barat laut]']`, arc `[{112.5,157.5},{292.5,337.5}]`.
5. **LEW:** `['S3[tenggara,selatan]','C2']`. **IBU:** `['S3.5[utara]','C2']`.
6. **SUN:** `['C0.25']` (meter dikonversi ke km).
7. **SBG:** zona `[]` dan `main_radius_km` `null`.
8. Cache SHA-256: hash 64 hex, dan panggilan kedua mengembalikan **objek yang sama**.
9. `parseDirections`:
   - `'sektor selatan-timur'` → `[selatan, tenggara, timur]`
   - `'ke arah timur laut dan barat'` → `[timur laut, barat]`
   - `'moving from north to northwest'` (english) → `[utara, barat laut]`
10. `arcsFor`:
    - `[utara, barat laut]` → `[{292.5,382.5}]`
    - `[timur, barat]` → `[{67.5,112.5},{247.5,292.5}]`
11. `detectHazards`: `'berpotensi terlanda awan panas guguran dan lahar'` → `[Awan Panas, Guguran Lava, Potensi Lahar]`. Teks tanpa kata kunci → `[]`.

**`test/server.test.js` (7).** Server di-spawn di port bebas dengan env kredensial dan LLM kosong. Server dianggap siap saat stdout memuat `berjalan di` (batas 10 detik).
1. `/api/status`: `default_mode` SNAPSHOT LOKAL, `credentials_configured` false, `token` null, disclaimer cocok. `/api/volcanoes`: 69 item, mode snapshot, level urut menurun.
2. `/api/volcano/SMR`: rekomendasi lebih dari 50 karakter, `main_radius_km` 5, `meta.source` benar, mode snapshot.
3. Header keamanan ada di `/`, `/api/status`, dan `/does-not-exist` (nosniff, SAMEORIGIN, referrer, `camera=()`, `frame-ancestors 'self'`).
4. Path berikut menghasilkan **404**: `/.env`, `/.env.example`, `/data/token-cache.json`, `/src/config.js`, `/../.env`, `/%2e%2e/.env`, `/package.json`.
5. Validasi:

   | Path | Status |
   |---|---|
   | `/api/volcano/smr` | 400 |
   | `/api/volcano/SMR%3B` | 400 |
   | `/api/volcano/ZZZ` | 404 |
   | `/api/history/SMR?start_date=2026-13-01` | 400 |
   | `/api/history/SMR?start_date=2015-01-01` | 400 |
   | `/api/location?lat=-20&lng=110` | 400 |
   | `/api/location?lat=abc&lng=110` | 400 |
   | `/api/helicorder-detail/..%2F..%2Fetc` | 400 |
   | `/api/wms?layers=bad&bbox=0,0,1,1` | 400 |
   | `/api/tidak-ada` | 404 |
   | `POST /api/status` | 405 |

6. HTML dan `/js/app.js` tidak memuat `secret_key`, `MAGMA_SECRET`, atau `Bearer `.
7. **Terakhir:** 125 request dengan `X-Forwarded-For` palsu tetap kena 429 (tanpa `TRUST_PROXY`). `Retry-After` > 0.

**`test/validate.test.js` (6):**
1. code (`SMR` dan `AW1` valid; `smr`, `S`, `TOOLONG7`, `SM R`, `SMR;`, `../x`, `''` ditolak).
2. scnl (`KRAS_HHZ_VG_00` valid; `ab`, `../etc`, `a/b/c`, 41 karakter, dan yang berspasi ditolak).
3. Tanggal (kosong menjadi null; `2026-1-01`, `2026-02-30`, `2015-04-30`, besok, dan end < start ditolak).
4. lat/lng (`-7.542,110.446` valid; −12, 7, lng 94, lng 142, `abc`, `-7.5e1`, kosong ditolak).
5. Layer dan bbox (`stakeholder_pvmbg:Jabar_Zonasi` valid; tanpa `:`, dua `:`, `<script>`, spasi ditolak. bbox `12000000,-900000,12100000,-800000` valid; 3 angka, min ≥ max, `x`, `1e9` ditolak).
6. `pathParam('%E0%A4%A')` menghasilkan 400.

**Verifikasi manual** (Chrome headless lewat CDP, sudah dilakukan pada prototipe asal):
- Semeru, Anak Krakatau, dan Merapi: label ikon tergambar, 0 DOM marker, tanpa scale bar.
- Seret kiri 200 px menghasilkan bearing +90°. Seret ke bawah 100 px menghasilkan pitch −30°.
- Lempar menghasilkan luncuran ±46–69°. Seret lalu diam 300 ms tidak meluncur.
- Seret kanan 120 px: puncak bergeser ±120 px dengan bearing tetap.
- Klik membuat pin dan teks jarak. Drag tidak membuat pin. Kursor `grabbing` saat drag.
- Ganti gunung, basemap, skala tinggi, dan WMS: semua source tile ber-`bounds` sama dan tanpa error peta.
- Mode embed dan replay.

---

## 18. Menjalankan

```bash
npm install          # satu-satunya dependensi: maplibre-gl
cp .env.example .env # Windows: copy .env.example .env  (kosongkan APP_ID/SECRET untuk snapshot)
npm start            # http://127.0.0.1:3030
npm test             # 37 tes
```

- **Mode Live:** isi `MAGMA_APP_ID` (UUID) dan `MAGMA_SECRET_KEY`.
- **Demo HTTPS:** biarkan `HOST=127.0.0.1`, isi `TRUST_PROXY=1`, lalu pasang Caddy:
  ```
  gunungapi3d.example.id {
      reverse_proxy 127.0.0.1:3030
  }
  ```
- **Port bentrok:** muncul pesan Bagian 5. Hentikan proses lama atau ganti `PORT`.

---

## 19. README & Dokumen Pengumpulan

`README.md` wajib memuat bagian-bagian berikut (isi prototipe asal sudah mengikuti urutan ini):
1. Judul dan ringkasan. Blok kutipan: *"Sumber data: MAGMA Indonesia, PVMBG. Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG. …"*
2. Permasalahan yang diselesaikan.
3. Tabel 5 fitur utama dan parameter URL.
4. Cara menjalankan (Snapshot, Live, HTTPS, Embed).
5. Arsitektur (diagram ASCII dan tabel tanggung jawab file).
6. Pemanfaatan API MAGMA: tabel endpoint dengan TTL, plus catatan token, kuota, status resmi, tinggi abu VONA, dan zona ekstraksi.
7. Checklist keamanan dan kepatuhan.
8. Hasil `npm audit`: `found 0 vulnerabilities` (27 paket: 1 langsung dan 26 transitif).
9. Tabel komponen dan lisensi:

   | Komponen | Versi | Lisensi |
   |---|---|---|
   | Node.js | ≥ 20.12 | MIT |
   | MapLibre GL JS | 5.24.1 | BSD-3-Clause |
   | Sentinel-2 cloudless 2016 (EOX) | — | CC BY 4.0 |
   | OpenTopoMap | — | CC-BY-SA 3.0 |
   | OpenStreetMap | — | ODbL |
   | Terrain Tiles (Terrarium) | — | data terbuka gabungan |
   | Open-Meteo | — | data CC BY 4.0, software AGPL-3.0 |
   | API MAGMA | — | — |
   | Snapshot Postman | — | — |

   Ditambah tabel 26 dependensi transitif MapLibre di dalam `<details>`. Jalankan `npm ls --all` untuk mendapatkan versinya.
10. Alternatif LLM open source: Ollama + Qwen2.5-7B, vLLM + Qwen2.5-7B, versi ringan 1.5B. Hindari 3B dan 72B.
11. Penggunaan asisten AI: Claude Code (Anthropic), untuk membaca spesifikasi, menulis kode, tes, dan dokumentasi, serta verifikasi headless. Tim tetap bertanggung jawab penuh.
12. Status pengujian dan keterbatasan:
    - Mode Live belum diuji terhadap server MAGMA sungguhan (host tidak terjangkau dari mesin pengembangan).
    - WMS contoh hanya mencakup Jawa Barat.
    - Citra EOX yang dipakai edisi 2016.
13. Repositori dan hak cipta: hak ekonomi diserahkan ke PVMBG, hak moral tetap pada pencipta.

---

## 20. Kriteria Penerimaan

- [ ] `npm install && npm start` berjalan dengan `.env` kosong (Mode Snapshot). Badge **SNAPSHOT LOKAL** tampil.
- [ ] `npm test` menghasilkan **37/37 lulus**.
- [ ] `GET /api/volcanoes` mengembalikan 69 gunung, urut Level IV → I.
- [ ] Semeru menampilkan lingkaran 5 km dan sektor tenggara 13 km dan 17 km di peta, dengan label `Radius 5 km`, `TG 13 km`, dan `TG 17 km`.
- [ ] Teks rekomendasi original tampil utuh di tab Info.
- [ ] Replay memuat VAR, VEN, dan VONA urut lama → baru. Rentang tanpa kejadian membersihkan kolom abu.
- [ ] Klik lereng menampilkan jarak, arah, vonis, dan sektor. `?lat=-7.542&lng=110.446&code=MER` menampilkan info kawasan dari snapshot.
- [ ] CCTV, Seismik, dan Cuaca termuat. Refresh CCTV di-debounce 5 detik.
- [ ] Seret kiri mengorbit, seret kanan menggeser, ada luncuran halus, dan klik setelah drag tidak memasang pin.
- [ ] Tile hanya dimuat dalam kotak ±18–25 km. Saat ganti gunung kamera melompat (tanpa animasi terbang).
- [ ] Parameter `code`, `lat`, `lng`, `mode=replay`, dan `embed=1` berfungsi.
- [ ] Footer atribusi dan disclaimer selalu terlihat. Setiap blok data punya baris sumber.
- [ ] Tidak ada secret atau token di frontend, log, atau repo. `.env` dan `data/` di-gitignore.
- [ ] Tab Network browser tidak menunjukkan request ke domain MAGMA `/api/v2` (gambar CCTV dan helicorder dari domain MAGMA boleh, karena diizinkan CSP `img-src`).

---

## 21. Di Luar Lingkup

- Akun pengguna, penyimpanan server (database), notifikasi push, dan polling otomatis.
- Prakiraan sebaran abu resmi. Koridor abu hanya indikasi arah.
- Endpoint MAGMA lain di collection yang tidak dipakai: press-release, ground-movement, earthquake-tsunami, geohazard-dashboard, area, CAP, `ven`/`vona` daftar dan latest, `var/:code/:noticenumber`, dan `visual/:id/detail`. Endpoint ini ada di snapshot tetapi **tidak** ada di whitelist klien live.
