# Spesifikasi Pengembangan Modul Halaman 3D Gunung Api — MAGMA API Hackathon 2026

> **Instruksi untuk AI / Developer:**
> Gunakan dokumen ini bersama 2 file referensi berikut yang ada di workspace:
> 1. `Peraturan_MAGMA_API_Hack_2026.pdf` (aturan kompetisi, keamanan, akurasi data, dan kepatuhan lisensi open source).
> 2. `MAGMA - OPEN API v2 (Public).postman_collection.json` (kontrak resmi seluruh endpoint, parameter, dan contoh response API MAGMA v2).
>
> Bangun aplikasi **full-stack (Backend Proxy + Frontend 3D)** secara lengkap, ringan, aman, dan siap dijalankan, **termasuk membuatkan file `.env`, `.env.example`, dan `.gitignore`** agar pengguna tinggal mengisi `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` miliknya sendiri.

---

## 1. Konteks & Tujuan Modul
Aplikasi web terpadu **VULKAS** yang dikembangkan untuk **MAGMA API Hackathon 2026** (*Geological Disaster Resilience*, lihat [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md)) memiliki **4 pilar fitur inti**:
1. **Radar Evakuasi & Peringatan Darurat Level IV** (deteksi kawasan gunung, profil kerentanan warga, alarm darurat layar penuh, dan peta sebaran warga di Dashboard Pusdalops).
2. **Lingkar Aman Keluarga** (pemantauan posisi & titik tetap aset keluarga berbasis kode 6 karakter tanpa akun).
3. **Disposisi Rekomendasi & Pembagian PIC** (pemecahan butir rekomendasi lintas domain & pemetaan PIC instansi terverifikasi operator).
4. **Modul Halaman 3D Gunung Api** *(fokus spesifikasi ini)*.

*(Ide pengembangan lanjutan 3D seperti visualisasi avatar kepatuhan warga di zona bahaya dan overlay desa terdekat dicatat terpisah di [fitur_tambahan.md](file:///home/dns/Projects/magma/docs/fitur_tambahan.md)).*

Modul 3D ini dibangun sebagai **1 halaman/modul mandiri** yang berjalan rapi secara standalone (`/3d`) sekaligus **siap di-embed ke Portal Warga (`/` tab Peta 3D) maupun Dashboard Operator (`/operator` tab Pantauan 3D & pintasan dari Radar Evakuasi)** menggunakan parameter URL standar:
- `/3d?code=SMR` (atau `/?code=SMR` saat dijalankan mandiri) → langsung membuka gunung tertentu (kode PVMBG).
- `/3d?code=SMR&lat=-8.18&lng=112.98` → langsung membuka gunung + memasang pin lokasi GPS pengguna + menghitung jaraknya ke kawah.
- `/3d?code=SMR&mode=replay` → langsung membuka mode Replay Riwayat.
- `/3d?code=SMR&embed=1` → mode tampilan ringkas siap embed di dalam tab Portal Warga & Dashboard Pusdalops.

---

## 2. Kepatuhan Wajib Peraturan Hackathon & Keamanan

Semua ketentuan di `Peraturan_MAGMA_API_Hack_2026.pdf` dan notulen Technical Meeting berikut **wajib dipenuhi sejak awal**:

### A. Autentikasi, Token, dan Batas Penggunaan API
1. **Backend Proxy Wajib:** Seluruh autentikasi (`POST /api/login/stakeholder`) dan permintaan ke `/api/v2/**` **wajib dilakukan di sisi server (backend)**. Dilarang keras menyimpan `MAGMA_SECRET_KEY` atau Bearer `token` di kode frontend, client-side, log, atau repositori git.
2. **Token Persistence & Batas Login Maks. 1x/Jam:**
   - Token MAGMA berlaku sampai `expired_at` (habis pukul 00:00 UTC hari berikutnya).
   - Simpan token + `expired_at` + `last_login_at` secara persisten di file lokal backend (mis. `data/token-cache.json`, permission `0600`, masuk `.gitignore`) agar token dipakai ulang walau server di-restart.
   - Terapkan **single-flight login lock** (`_loginPromise`) + **cooldown 1 jam** sehingga request paralel (mis. `Promise.all` saat cold start) **tidak pernah** menembak endpoint login lebih dari 1 kali.
3. **Cache & Anti-Polling:**
   - Terapkan cache berbasis TTL di backend:
     - Daftar 69 gunung & status-date: 5–10 menit.
     - Detail VAR / riwayat VEN / VONA / VAR filter: 3–5 menit.
     - Visual CCTV & Seismik Helicorder: 60 detik.
     - Geospatial `/my-location` & Open-Meteo: 5–10 menit.
   - Dilarang melakukan polling otomatis dengan interval kurang dari 3 detik.
4. **Hanya Endpoint Resmi:** Dilarang keras mengakses endpoint di luar yang tercantum di `MAGMA - OPEN API v2 (Public).postman_collection.json`.

### B. Keamanan Aplikasi (Bobot 7% Penilaian)
- Wajib sertakan **`.env.example`** (tanpa nilai rahasia) dan **`.gitignore`** yang mengabaikan `.env` & `data/token-cache.json`.
- **Validasi ketat seluruh input query/path:**
  - `code`: regex `^[A-Z0-9]{2,6}$`
  - `start_date`, `end_date`: regex `^\d{4}-\d{2}-\d{2}$`
  - `lat`, `lng`: angka valid dalam rentang Indonesia (`lat: -11.5..6.5`, `lng: 94.5..141.5`)
  - `scnl`: regex `^[A-Za-z0-9_.-]{3,40}$`
- Tambahkan security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`).
- Tidak menyediakan fitur upload berkas atau halaman admin tanpa autentikasi.
- Minimalkan dependensi (atau pastikan hasil `npm audit` / `pip-audit` bebas kerentanan kritis).

### C. Akurasi, Atribusi & Visualisasi Rekomendasi
- Setiap tampilan informasi kebencanaan wajib mencantumkan:
  - Sumber: **`MAGMA Indonesia, PVMBG`**
  - Waktu pembaruan / tanggal laporan (serta indikator mode `LIVE API` vs `SNAPSHOT LOKAL`)
  - Disclaimer: **`Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG`**
- Dilarang menggunakan logo resmi PVMBG / Badan Geologi / Kementerian ESDM.
- Dilarang mengubah, menafsirkan ulang, atau memprakirakan status/tingkat aktivitas gunung api resmi.
- **Visualisasi Rekomendasi:** Boleh memvisualisasikan radius & sektor bahaya dari teks `rekomendasi` ke peta 3D, **namun wajib tetap menampilkan teks rekomendasi original MAGMA secara utuh tanpa diubah**.

### D. Kepatuhan Open Source & Elaborasi Data Luar
- Gunakan library dan sumber peta **100% open source / open data**:
  - **MapLibre GL JS** (BSD-3-Clause)
  - **AWS Open Data Terrain Tiles / Terrarium** (DEM 3D global ~30m, gratis tanpa API key)
  - **EOX Sentinel-2 Cloudless** (CC-BY 4.0), **OpenTopoMap** (CC-BY-SA), **OpenStreetMap** (ODbL) — *hindari Esri World Imagery atau Google Maps sebagai default proprietary*.
  - **Open-Meteo API** (CC-BY 4.0) untuk data curah hujan & angin multi-ketinggian.
- **Jika menggunakan LLM untuk ekstraksi `rekomendasi`:** gunakan interface **OpenAI-compatible** yang dikontrol lewat `.env` (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`) dengan fallback parser heuristik deterministik (tanpa LLM tetap jalan 100%). Jika memakai API cloud saat demo (mis. Groq/OpenRouter), dokumentasikan secara jelas alternatif open-source *drop-in*-nya: **Ollama (MIT) / vLLM (Apache 2.0) + Qwen 2.5 3B/7B Instruct (Apache 2.0)**.

---

## 3. Kebutuhan File Konfigurasi (`.env`, `.env.example`, `.gitignore`)

Generator **wajib membuatkan**:
1. **`.env`** — siap diisi sendiri oleh pengguna:
   ```env
   HOST=127.0.0.1
   PORT=3030

   # MAGMA Open API v2 (PVMBG)
   # Jika dibiarkan kosong, server otomatis berjalan dalam Mode Snapshot Lokal
   MAGMA_BASE_URL=https://vsi.esdm.go.id/data
   MAGMA_APP_ID=
   MAGMA_SECRET_KEY=

   # [OPSIONAL] OpenAI-compatible LLM (Ollama qwen2.5:3b / Groq / OpenRouter)
   # Jika kosong, backend memakai parser heuristik deterministik
   LLM_BASE_URL=
   LLM_MODEL=
   LLM_API_KEY=
   ```
2. **`.env.example`** — versi template dengan placeholder (mis. `your-magma-app-id-uuid`, `your-magma-secret-key`) dan komentar cara pakai alternatif open source (Ollama + Qwen 2.5).
3. **`.gitignore`** — wajib mengabaikan `.env`, `.env.*` (kecuali `!.env.example`), `data/`, `node_modules/`, `*.log`.
4. **Mode Fallback Snapshot Lokal:** Jika `MAGMA_APP_ID`/`MAGMA_SECRET_KEY` belum diisi atau login/endpoint live gagal, backend otomatis membaca data snapshot asli dari `MAGMA - OPEN API v2 (Public).postman_collection.json` (69 gunung, status-date, VAR, VEN, VONA, Visual, Helicorder) dan memberi label mode `SNAPSHOT LOKAL` di UI.

---

## 4. Spesifikasi Lengkap 5 Fitur Halaman 3D

### Fitur 1: Kanvas 3D Topografi Nyata & Pemilih 69 Gunung Api
- **Endpoint MAGMA:** `GET /api/v2/volcano/list`, `GET /api/v2/volcano/list/status-date`, `GET /api/v2/volcano/var`.
- **Fungsionalitas:**
  - Dropdown + kolom pencarian untuk **seluruh 69 gunung api aktif**, diurutkan berdasarkan tingkat aktivitas tertinggi (**Level IV Awas → Level III Siaga → Level II Waspada → Level I Normal**).
  - Menampilkan badge status resmi + **tanggal mulai berlaku status** (`status-date`: *"date this level took effect"*).
  - **Crop area per gunung:** kunci `maxBounds` (±18–25 km di sekitar gunung sesuai radius sektor terjauh) dan `minZoom: 10.5`, `maxZoom: 15` agar ringan dan fokus per gunung. Gunakan `jumpTo` saat pindah gunung (bukan `flyTo` lintas pulau).
  - **3 Pilihan Basemap Open Data:** Sentinel-2 Cloudless (EOX), Topografi (OpenTopoMap), dan OpenStreetMap.
  - Kontrol 3D: slider **Skala Tinggi 3D (`exaggeration` 1.0x–2.5x)**, tombol **Putar 360°**, dan **Reset Kamera**.

### Fitur 2: Visualisasi Zona Bahaya di Atas Lereng 3D
- **Endpoint MAGMA:** `GET /api/v2/volcano/var/:code`, `GET /api/public/geohazard/map-layer/wms`.
- **Fungsionalitas:**
  - Ekstrak otomatis informasi spasial dari teks `rekomendasi` (yang berformat *free-text* tidak baku: penomoran `1.`, `(1)`, `A.`, satuan `km`/`kilometer`/`m`/`meter`, sektor arah mata angin seperti *"sektor tenggara 13 km"*, *"bukaan kawah utara 3.5 km"*):
    - Gambar **lingkaran radius larangan utama** (merah) dan **sektor arah bahaya** (oranye) sebagai GeoJSON di atas kontur 3D lereng.
    - Tampilkan tag jenis ancaman terdeteksi (*Awan Panas, Guguran Lava, Potensi Lahar, Hujan Abu, Lontaran Batu Pijar, Gas Beracun, Letusan Freatik*).
    - Cache hasil ekstraksi berdasarkan hash SHA-256 teks rekomendasi.
  - **Toggle Overlay WMS MAGMA** (`/api/public/geohazard/map-layer/wms?service=WMS&request=GetMap&version=1.1.1&tiled=true&...`) dengan input opsional nama `workspace:layer_name` (default `stakeholder_pvmbg:Jabar_Zonasi`).
  - **Wajib:** tampilkan **teks rekomendasi original MAGMA secara utuh** di panel samping.

### Fitur 3: Dual Mode Timeline — `Terkini (Live)` vs `Replay Riwayat Asli`
- **Endpoint MAGMA:**
  - `GET /api/v2/volcano/var/:code` & `GET /api/v2/volcano/var/filter`
  - `GET /api/v2/volcano/ven/filter`
  - `GET /api/v2/volcano/vona/filter`
- **Fungsionalitas:**
  - **Mode Terkini:** menampilkan kondisi `VAR` terbaru serta visualisasi kolom abu 3D dari `VONA` terbaru gunung tersebut (jika ada).
  - **Mode Replay Riwayat Asli:**
    - Rentang tanggal (`start_date` s/d `end_date`) bersifat **opsional** — secara default dibiarkan kosong agar langsung memuat riwayat terbaru gunung tersebut tanpa gagal validasi tanggal server.
    - Gabungkan & urutkan kejadian `VAR`, `VEN`, dan `VONA` secara kronologis (terlama → terbaru untuk replay).
    - Kontrol pemutar: tombol **Prev (`◀`)**, **Play/Pause (`▶`)**, **Next (`▶`)**, dan slider kejadian.
    - Pada setiap titik kejadian, perbarui:
      - **Kolom abu 3D & koridor arah abu** sesuai tinggi (`vch_asl` / `vch_summit`) dan arah (`vch_other`) asli.
      - **Banner info kejadian:** tipe (`VAR`/`VEN`/`VONA`), tanggal & jam asli, warna penerbangan VONA (`cu_code`), deskripsi visual, data seismik (`instrumental`: amplitudo & durasi), serta tombol **Lihat Foto Letusan** jika `VEN.foto` tersedia.
    - **Penting:** jika rentang tanggal yang dipilih menghasilkan `0` kejadian, **bersihkan layer kolom abu 3D & koridor abu** agar tidak ada visual lama yang tertinggal (*stuck*) di peta.

### Fitur 4: Inspektor Titik Lereng 3D & Integrasi Pin GPS
- **Endpoint MAGMA:** `GET /api/public/geohazard/my-location?lat=...&lng=...` (dipanggil melalui backend proxy dengan cache).
- **Fungsionalitas:**
  - **Klik titik mana saja di lereng 3D** atau klik tombol **📍 Lokasi GPS Saya** (atau lewat query param `?lat=...&lng=...`):
    - Pasang marker di lereng 3D.
    - Hitung **jarak lurus (Haversine, km)** dari titik tersebut ke pusat kawah dan bandingkan otomatis dengan radius larangan utama rekomendasi.
    - Tampilkan hasil `my-location`: **Kab/Kota & Provinsi**, **KRB Gunung Api** (`volcano.namobj` & level `indga` 1–3), **Pemodelan Lahar / Advisory** (`volcano_advisory.remark` — tampilkan sebagai informasi sementara/provisional, bukan level KRB resmi), **Kerentanan Gerakan Tanah** (`ground_movement.unsur`), **KRB Gempa Bumi** (`earthquake.kelas`), dan **Tsunami**.

### Fitur 5: Tab "Pantau Pos Pengamatan" di Panel Samping 3D
Di panel samping kanan, sediakan 4 tab ringkas tanpa meninggalkan halaman 3D:
1. **Tab Info:** status, tanggal berlaku, tag ancaman, ringkasan zona terdeteksi, **teks rekomendasi original MAGMA**, serta deskripsi visual & klimatologi `VAR` terbaru.
2. **Tab CCTV / Thermal:** memanggil `GET /api/v2/volcano/visual?volcano_code={code}&page=0&size=20` → tampilkan daftar kamera (`station`, `sensor`: CCTV/IRCAM/THERMAL, `captured_at`, gambar frame) + tombol **Refresh** (ingat: URL frame CCTV bersifat *immutable*, jadi refresh harus memanggil ulang API) + klik gambar untuk perbesar modal.
3. **Tab Seismik (Helicorder):** memanggil `GET /api/v2/volcano/helicorder?volcano_code={code}&page=0&size=20` → tampilkan daftar stasiun (`scnl`) dengan thumbnail preview + tombol **Full Size** yang memanggil `GET /api/v2/volcano/helicorder/{scnl}/detail` (ingat: gambar helicorder di-render *on-demand* setiap beberapa menit, tambahkan cache-buster query param ringan agar browser tidak men-cache gambar lama terlalu lama).
4. **Tab Cuaca Puncak (Open-Meteo):** memanggil proxy backend ke `https://api.open-meteo.com/v1/forecast` di koordinat gunung → tampilkan suhu, **curah hujan (mm/jam)** sebagai konteks kesiapsiagaan banjir lahar hujan, **angin permukaan**, dan **angin ketinggian ~3 km (`700 hPa`)** sebagai konteks arah sebaran abu.

---

## 5. Catatan Teknis Penting & Anti-Lag (Hasil Pengujian Prototipe)

Terapkan hal-hal berikut agar performa 3D mulus di laptop biasa / GPU terintegrasi dan tidak salah parsing API MAGMA:

### A. Performa WebGL / 3D
1. **Gunakan native MapLibre `fill-extrusion` untuk kolom abu 3D** (bertingkat 6–8 segmen yang naik dari kawah dan melengkung searah angin/VONA) + layer `fill` untuk koridor potensi hujan abu di permukaan. **Hindari custom layer Three.js di atas MapLibre Terrain** karena rawan bentrok depth-buffer/culling dan membebani GPU.
2. **Jangan gunakan `backdrop-filter: blur(...)`** pada panel UI yang mengambang di atas canvas WebGL (sangat menurunkan FPS di Linux/integrated GPU). Gunakan warna background solid semi-transparan.
3. **0% load saat idle:** jangan memanggil `triggerRepaint()` terus-menerus dalam `requestAnimationFrame`. Jalankan interval ringan hanya saat fitur *Play Replay* atau *Putar 360°* aktif.
4. **Satu source DEM saja (`maxzoom: 12`)** tanpa duplikasi source hillshade tambahan agar hemat bandwidth dan GPU.

### B. Gotchas Kontrak API MAGMA v2 (Sesuai Postman Collection)
- **Bentuk response berbeda-beda antar endpoint:**
  - `GET /api/v2/volcano/var` & `GET /api/v2/volcano/list` → **JSON Array langsung** (tanpa wrapper `data`).
  - `GET /api/v2/volcano/var/filter` → **Laravel flat paginator** (`{ data, current_page, last_page, ... }`), bukan `{ data, links, meta }`.
  - `GET /api/v2/volcano/visual` & `GET /api/v2/volcano/helicorder` → parameter `page` **dimulai dari `0`** (bukan `1`), response `{ success, data: { total, offset, limit, data: [...] } }`.
- **Fallback history yang benar:** saat memanggil `ven/filter`, `vona/filter`, dan `var/filter` secara paralel di mode live, pastikan `getBearerToken()` diverifikasi terlebih dahulu dan jika seluruh panggilan live gagal, lempar error agar jatuh bersih ke fallback snapshot (jangan telan semua error menjadi 3 array kosong yang membuat semua gunung tampil `0 kejadian`).

---

## 6. Kriteria Selesai (Acceptance Criteria)
- [ ] Tersedia file `.env`, `.env.example`, dan `.gitignore` yang lengkap dan aman.
- [ ] Server langsung bisa dijalankan (`npm start` atau perintah dokumentasi) baik saat `.env` kosong (**Mode Snapshot Lokal**) maupun setelah `.env` diisi (**Mode Live API MAGMA**).
- [ ] Token MAGMA disimpan di backend secara persisten dengan lock & cooldown 1 jam (tidak pernah terekspos ke browser).
- [ ] Seluruh 5 fitur 3D berjalan mulus, ringan (crop per gunung), dan menampilkan atribusi *"MAGMA Indonesia, PVMBG"*, timestamp, disclaimer, serta teks `rekomendasi` original secara utuh.
- [ ] Mendukung parameter URL (`?code=...&lat=...&lng=...&mode=...&embed=1`) agar siap di-inject ke web utama.
- [ ] Sertakan `README.md` singkat berisi arsitektur, daftar komponen & lisensi open source (termasuk alternatif open source jika memakai LLM cloud), serta cara menjalankan.
