# Brief Utama & Arsitektur Produk — `VULKAS`
**Nama Aplikasi:** **VULKAS** (*Volcanic Unified Location, Knowledge, Alert & Simulation*)  
**Kompetisi:** MAGMA API Hackathon 2026 (PVMBG — Badan Geologi — Kementerian ESDM)  
**Tema:** *Geological Disaster Resilience* (Ketangguhan Masyarakat Menghadapi Bencana Geologi)  
**Periode Pengembangan:** 10–13 Desember 2026 (Pengumpulan sebelum 14 Desember 2026)

---

## 1. Visi Produk & Masalah yang Diselesaikan

Saat aktivitas gunung api meningkat hingga kondisi kritis (**Level III Siaga** atau **Level IV Awas**), terjadi tiga kesenjangan besar di lapangan:
1. **Kesenjangan Peringatan & Pemetaan Warga Rentan:** Warga di lereng gunung membutuhkan peringatan darurat yang langsung terasa dan tanpa friksi buat akun/login, sementara petugas Pusdalops/BPBD kesulitan mengetahui secara *real-time* di mana titik keberadaan warga—khususnya kelompok rentan (**Lansia, Disabilitas, Ibu Hamil**)—yang masih berada di dalam radius bahaya.
2. **Kesenjangan Koordinasi Keluarga:** Anggota keluarga yang terpisah (di rumah, di ladang, di sekolah) tidak tahu apakah anggota keluarganya berada di dalam radius larangan resmi PVMBG atau sudah mengungsi.
3. **Kesenjangan Tindak Lanjut Rekomendasi Teknis:** Laporan rekomendasi resmi MAGMA berbentuk teks panjang lintas domain (VAR, VEN, Gempa Bumi, Gerakan Tanah) yang harus cepat diterjemahkan menjadi pembagian tugas antar-instansi (**PIC**) dan divisualisasikan secara spasial di atas kontur lereng 3D nyata.

**Solusi `VULKAS` (*Volcanic Unified Location, Knowledge, Alert & Simulation*):**  
Satu ekosistem **Web + PWA (Progressive Web App)** terpadu berbasis data resmi **MAGMA Open API v2** yang menghubungkan **Portal Warga (Tanpa Login)** dan **Dashboard Operator Pusdalops (Wajib Login)** dalam satu alur tanggap darurat *end-to-end*.

---

## 2. Arsitektur Navigasi: 1 Web App Terpadu (2 Portal + Modul 3D Fleksibel)

```mermaid
flowchart TB
    subgraph Warga["Portal Warga — Mobile-First PWA (/) · Tanpa Login"]
        W1["1. Risiko Saya & Alarm Darurat\n(Deteksi Gunung, Profil Rentan, Alarm Level IV)"]
        W2["2. Lingkar Aman Keluarga\n(Kode 6 Karakter, Titik Tetap, Cek Keluarga)"]
        W3["3. Simulasi 3D Gunung Api\n(Embed / Buka Fullscreen /3d)"]
        W4["4. Info Rekomendasi Publik\n(Rekomendasi Resmi + PIC Terverifikasi)"]
    end

    subgraph Operator["Dashboard Pusdalops / BPBD — Desktop Web (/operator) · Wajib Login"]
        O1["1. Radar Evakuasi Warga\n(Peta Gunung Level III/IV, Titik Warga & Kelompok Rentan, Statistik)"]
        O2["2. Disposisi Rekomendasi & PIC\n(Parsing Poin Rekomendasi, Usulan AI/Rules, Edit & Approve)"]
        O3["3. Pantauan Lereng 3D\n(Embed /3d: Kontur, Sektor Abu/Lahar, CCTV, Seismik, Cuaca)"]
        O4["4. Kontrol Simulasi Latihan (Drill Mode)\n(Trigger Simulasi Level IV Real-Time untuk Uji & Demo)"]
    end

    subgraph Standalone3D["Modul Halaman 3D (/3d?code=...&embed=1)"]
        M3D["MapLibre GL 3D Terrain + Zona Rekomendasi + Replay VAR/VEN/VONA"]
    end

    W1 -- "Kirim Lokasi & Kategori Rentan\n+ Respons Status Darurat" --> O1
    O4 -- "Trigger Alarm Layar Penuh\n(SSE/WebSocket + Web Push)" --> W1
    O2 -- "Publikasi PIC yang Disetujui" --> W4
    W3 --> M3D
    O3 --> M3D
```

---

## 3. Empat Pilar Fitur Inti (Core Scope — Target 3 Hari)

### Pilar 1: Radar Evakuasi & Peringatan Darurat Level IV (`docs/radar_evakuasi/`)
- **Sisi Warga (PWA Tanpa Login):**
  - Saat pertama membuka aplikasi, perangkat otomatis mendapat sesi anonim (`HttpOnly` cookie). Warga diminta memberikan **izin lokasi (GPS)**, **izin notifikasi**, dan memilih **kategori kerentanan pribadi** secara opsional (1 ketukan: **Umum · Lansia · Disabilitas · Ibu Hamil**).
  - Server mendeteksi warga berada di kawasan gunung api mana, menghitung jarak Haversine ke puncak, mengecek irisan radius/sektor rekomendasi resmi, serta profil kawasan dari `/api/public/geohazard/my-location`.
  - **Alarm Darurat Layar Penuh (*Full-Screen Takeover*):** Ketika gunung terkait berstatus **Level IV (Awas)** (atau saat operator menyalakan **Mode Simulasi Drill Level IV**), aplikasi warga yang terbuka/diketuk dari Web Push langsung menampilkan layar darurat penuh, menahan layar tetap menyala (*Wake Lock*), bergetar, dan membunyikan sirene (*Web Audio API*).
  - Warga menekan satu dari 3 tombol besar: **`Butuh Bantuan Evakuasi`**, **`Sedang Mengungsi Mandiri`**, atau **`Sudah di Tempat Aman`**. Ketukan ini mematikan bunyi sirene sekaligus mengaktifkan pengiriman **Live GPS** berkala.
  - **Mekanisme Anti-Status-Basi (*Auto-Movement & Zone-Exit Detection*):** Untuk mencegah petugas menyambangi titik `Butuh Bantuan` yang ternyata orangnya sudah pindah/mengungsi tapi lupa mengupdate status:
    1. Jika GPS mendeteksi warga **berpindah > 300 meter menjauh dari puncak** sejak melapor `Butuh Bantuan`, sistem otomatis menandai titiknya di Dashboard sebagai **`Bergerak Menjauh (Kemungkinan Mengungsi)`**.
    2. Jika GPS mendeteksi warga **sudah keluar dari radius larangan utama**, prioritas darurat titik otomatis diturunkan menjadi **`Di Luar Radius Larangan (Terdeteksi GPS)`** dan warga mendapat prompt 1-tap konfirmasi aman.
    3. Jika sinyal GPS tidak terbarui **> 15 menit**, titik di Dashboard meredup dengan penanda umur data (`⚠ Sinyal {n} mnt lalu — belum terkonfirmasi`) dan HP warga menerima pengingat konfirmasi ulang saat aktif.
- **Sisi Operator (Tab Radar Evakuasi di Dashboard `/operator`):**
  - **Aturan Privasi Berjenjang:** Lokasi terakhir warga disimpan sejak awal (dengan *consent*), namun pada gunung **Level I–II** Dashboard hanya menampilkan **angka agregat** jumlah pengguna di kawasan gunung tersebut. **Titik koordinat presisi warga baru dibuka** ketika gunung berstatus **Level III (Siaga) / Level IV (Awas)**, terjadi **letusan baru (VEN)**, atau **Mode Simulasi Drill** aktif.
  - Menampilkan notifikasi peringatan gunung kritis/Level IV → klik langsung memfokuskan peta ke gunung tersebut lengkap dengan overlay lingkaran radius & sektor bahaya rekomendasi.
  - Menampilkan **titik-titik warga** dengan pembeda warna berdasarkan kategori kerentanan (**Umum = Biru `#303CEC`**, **Lansia = Merah `#F65A4B`**, **Disabilitas = Oranye `#F2994A`**, **Ibu Hamil = Ungu `#8B5CF6`**) dan ring/badge status keselamatan + kesegaran GPS.
  - Dilengkapi **Filter Cepat** (Kategori Rentan, Status *Butuh Bantuan*, Di Dalam Radius Larangan, Sinyal Live vs Lama) dan **Panel Statistik Jiwa** di zona terdampak (tanpa fitur kompleks plotting posko/penugasan tim lapangan agar fokus & selesai tepat waktu).
  - **Mode Simulasi Latihan (Drill Level IV):** Tombol khusus operator untuk memicu simulasi Level IV pada gunung pilihan selama demo/latihan, berlabel tegas **`SIMULASI LATIHAN / DRILL`** tanpa mengubah status resmi gunung MAGMA.

### Pilar 2: Lingkar Aman Keluarga (`docs/lingkar_keluarga/`)
- Warga membuat atau bergabung ke grup keluarga privat menggunakan **kode 6 karakter** (mis. `K7Q-2XM`) + **nama panggilan** + **angka verifikasi 2 digit** yang disetujui Pengelola Lingkar (mendukung skenario anggota baru maupun ganti HP tanpa akun/password).
- Memantau posisi & jarak setiap anggota keluarga terhadap puncak gunung dan radius larangan resmi, mengelola **Titik Tetap** aset keluarga (*Rumah, Ladang, Sekolah, Kebun*), *check-in* manual bila GPS mati/offline, menandai *"Bersama saya"*, melapor kondisi keselamatan ke keluarga, dan membagikan teks ringkasan ke WhatsApp tanpa membocorkan koordinat mentah.

### Pilar 3: Disposisi Rekomendasi & Pembagian PIC (`docs/rekomendasi/`)
- Mengambil teks rekomendasi resmi lintas domain dari MAGMA (`VAR`, `VEN`, `ground-movement`, `earthquake-tsunami`), memecahnya menjadi butir-butir bernomor yang mudah dibaca **tanpa mengubah satu kata pun dari teks asli**.
- **AI Adapter (Open-Source Ready) + Fallback Aturan Lokal:** Mengusulkan **PIC Utama**, **Instansi Pendukung** (BPBD, Basarnas, Polri, TNI, PVMBG, BMKG, Dinkes, PUPR, Kemenhub/AirNav), serta memetakan **PIC per butir poin rekomendasi**.
- Tampil di **Dashboard Operator Terpadu** untuk ditinjau, diedit manual, dipantau beban kerjanya, dan **disetujui** oleh operator manusia sebelum dipublikasikan ke tab **Info Rekomendasi Publik** di Portal Warga.

### Pilar 4: Simulasi & Visualisasi Gunung Api 3D (`docs/simulasi_3d/`)
- Peta topografi 3D nyata untuk **69 gunung api aktif Indonesia** menggunakan **MapLibre GL JS + AWS Terrarium DEM** (tanpa custom Three.js berat dan tanpa `backdrop-filter` blur agar mulus di laptop standar/mobile).
- Mengekstrak radius lingkaran larangan & sektor mata angin dari teks rekomendasi bebas MAGMA menjadi poligon zona bahaya di atas lereng 3D, berdampingan dengan teks rekomendasi original.
- **Dual Mode Timeline:** Mode `Terkini (Live)` dan `Replay Riwayat Asli` (`VAR`, `VEN`, `VONA`) lengkap dengan visualisasi kolom abu 3D bertingkat (`fill-extrusion`) dan koridor arah abu.
- **Inspektor Titik Lereng & Pin GPS** (`/my-location`) serta **4 Tab Pos Pengamatan**: *Info*, *CCTV/Thermal*, *Seismik Helicorder*, dan *Cuaca Puncak (Open-Meteo)* untuk konteks lahar hujan & angin sebaran abu.
- Dapat diakses sebagai **halaman penuh standalone (`/3d`)** maupun **di-embed (`?embed=1`)** langsung di dalam Portal Warga dan Dashboard Operator.

*(Ide pengembangan lanjutan di luar 4 pilar inti didokumentasikan terpisah di [fitur_tambahan.md](file:///home/dns/Projects/magma/docs/fitur_tambahan.md)).*

---

## 4. Kepatuhan Mutlak Peraturan MAGMA API Hackathon 2026

Seluruh modul wajib mematuhi aturan di [Peraturan_MAGMA_API_Hack_2026.pdf](file:///home/dns/Projects/magma/docs/Peraturan_MAGMA_API_Hack_2026.pdf):

| Kode | Aturan Kompetisi | Standar Implementasi Ekosistem `VULKAS` |
| :--- | :--- | :--- |
| **C-01** | Secret Key & Bearer Token dilarang ada di kode, git history, log, atau client | Hanya disimpan di `.env` server (di-gitignore) + `.env.example` bersih. Token disimpan persisten di DB/file server (`0600`). Error log dilarang mencetak URL login karena memuat query `secret_key`. |
| **C-02** | Semua akses API MAGMA wajib dari backend | Browser/PWA hanya memanggil endpoint `/api/*` milik server kita sendiri. |
| **C-03** | **Login MAGMA dibatasi maks. 1x per jam** per kredensial | Satu modul **Shared MAGMA Auth & Cache Service** di backend: *single-flight login promise*, simpan `token`, `expired_at`, dan `last_login_at`, serta *cooldown* keras 1 jam baik login berhasil maupun gagal. |
| **C-04** | Wajib cache & dilarang polling `< 3 detik` ke MAGMA | Semua pembacaan user/operator dilayani **100% dari database/cache lokal** yang disinkronkan worker terjadwal (jeda antar-request minimal 3–5 detik) + fallback *Snapshot Lokal* dari koleksi Postman. |
| **C-05** | Hormati rate limit & `429 Retry-After` | Budget guard lokal + pembacaan header `Retry-After` tanpa retry loop. |
| **C-06** | Wajib HTTPS & Keamanan Input/Admin (Bobot 7% nilai) | Deploy via HTTPS, validasi ketat seluruh parameter/body, proteksi CSRF (`Origin` check) & cookie `__Host-`, serta **autentikasi wajib untuk seluruh halaman/endpoint Dashboard Operator (`/operator`)**. |
| **C-07** | Akurasi, Atribusi & Larangan Vonis/Ubah Status Resmi | Setiap layar memuat: **`Sumber: MAGMA Indonesia, PVMBG`**, **waktu pembaruan**, dan **`Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG`**. Dilarang memakai logo PVMBG/Badan Geologi/ESDM. Status gunung 100% sesuai API resmi; sistem tidak memberi vonis "Aman/Bahaya" buatan sendiri; simulasi Level IV wajib berlabel **`SIMULASI LATIHAN / DRILL`**. |
| **C-08** | **Komponen Runtime Wajib Open Source** | Peta menggunakan **MapLibre GL / Leaflet + OpenStreetMap / OpenTopoMap / EOX Sentinel-2 (2016 CC-BY 4.0) / AWS Terrarium**. Push memakai **Web Push VAPID** standar. LLM memakai adapter OpenAI-compatible dengan opsi open-source penuh (**Ollama + Qwen 2.5 7B / Gemma 3**) + fallback deterministik tanpa LLM. |
| **C-09** | Kelengkapan Pengumpulan | Lampirkan hasil `npm audit`, daftar lisensi komponen (`license-checker`), deklarasi penggunaan AI assistant saat coding, README instalasi, dan video demo. |

---

## 5. Keselarasan Design System

Seluruh antarmuka diselaraskan ke [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md):
- **Gaya Visual:** *Modern Editorial Utility* — kontras tinggi, bersih, mudah dipindai saat panik/darurat, *map-first* dengan panel/kartu melayang (*floating*).
- **Tipografi:** `Plus Jakarta Sans` (ExtraBold `800` untuk judul/angka metrik, Bold `700` untuk kartu/tombol, Medium `500` untuk isi).
- **Palet Inti:**
  - *Midnight Navy* `#0F0B2C` (teks utama, CTA gelap, navigasi aktif, serta **latar panel gelap solid khusus di atas kanvas WebGL 3D** agar terrain & kolom abu tetap kontras tanpa `backdrop-filter: blur`).
  - *Electric Blue* `#303CEC` (kartu hero sorotan, toggle aktif, pin warga kategori Umum).
  - *Vibrant Yellow* `#FED41E` (aksen CTA utama, highlight metrik, peringatan Waspada).
  - *Canvas & Surface:* `#F6F6FA` & `#FFFFFF`.
- **Warna Semantik Resmi (4 Tingkat Aktivitas Gunung Api):**
  - **Level I (Normal):** `#3C8558` (Hijau)
  - **Level II (Waspada):** `#FED41E` (Kuning, teks `#0F0B2C`)
  - **Level III (Siaga):** `#F2994A` (Oranye, teks `#0F0B2C`)
  - **Level IV (Awas) / Darurat:** `#F65A4B` (Merah, teks `#FFFFFF`)

---

## 6. Tech Stack Terkunci & Arsitektur Container

Seluruh modul dibangun di dalam **1 Monorepo Bun** yang dijalankan dengan container (**Podman** / **Docker**) dan disajikan melalui **Cloudflare Tunnel**:
- **Frontend (`apps/web`):** **Astro 5 (Static Build) + React Islands + `shadcn/ui` (wajib patuh Design System) + Tailwind CSS + MapLibre GL JS (2D & 3D) + PWA (`@vite-pwa/astro`)**.
- **Backend (`apps/api`):** **Bun (`oven/bun:1-slim`) + Hono + Zod + SSE (`streamSSE`) + Background MAGMA Sync Worker**.
- **Database & ORM:** **Prisma ORM + Neon Serverless PostgreSQL** (dengan alternatif open-source drop-in **PostgreSQL 16/17** sesuai Pasal 10.5). Token MAGMA disimpan di database agar tahan terhadap rebuild/restart container.
- **AI Adapter:** **Thin HTTP `fetch` OpenAI-Compatible Adapter** ke Cloud AI API (dengan alternatif open-source drop-in **Ollama + Llama/Qwen/Mistral** serta fallback aturan/heuristik lokal 100%).
- **Container & Gateway:** `compose.yaml` (dev hot-reload) dan `compose.prod.yaml` (Caddy 2 satu origin + Hono API untuk Cloudflare Tunnel).
- **MCP (Khusus Development):** Astro Docs MCP, shadcn MCP, Prisma MCP, Neon MCP, Context7 MCP, dan Playwright MCP.

Detail lengkap arsitektur teknis, variabel lingkungan, dan kepatuhan alternatif open source ada di **[tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md)**.

---

## 7. Peta Dokumen di `/docs`

1. **Brief Utama (dokumen ini):** [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md)
2. **Tech Stack, Container (Podman/Docker), & MCP (Locked):** [tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md)
3. **Kontrak Skema Database Prisma Terpadu:** [unified_database_schema.md](file:///home/dns/Projects/magma/docs/unified_database_schema.md)
4. **Kontrak Endpoint Hono & SSE Terpadu:** [unified_api_contract.md](file:///home/dns/Projects/magma/docs/unified_api_contract.md)
5. **Design System Terpadu:** [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md)
4. **Pilar 1 — Radar Evakuasi & Alarm Level IV:**
   - [radar-evakuasi-alur-aplikasi.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/radar-evakuasi-alur-aplikasi.md)
   - [radar-evakuasi-technical-spec.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/radar-evakuasi-technical-spec.md)
   - [stitch-prompts-radar-evakuasi.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/stitch-prompts-radar-evakuasi.md)
5. **Pilar 2 — Lingkar Aman Keluarga:**
   - [lingkar-aman-keluarga-alur-aplikasi.md](file:///home/dns/Projects/magma/docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md)
   - [lingkar-aman-keluarga-technical-spec.md](file:///home/dns/Projects/magma/docs/lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md)
   - [stitch-prompts-lingkar-aman-keluarga.md](file:///home/dns/Projects/magma/docs/lingkar_keluarga/stitch-prompts-lingkar-aman-keluarga.md)
6. **Pilar 3 — Disposisi Rekomendasi & PIC:**
   - [pic-dispatch-alur-aplikasi.md](file:///home/dns/Projects/magma/docs/rekomendasi/pic-dispatch-alur-aplikasi.md)
   - [pic-dispatch-technical-spec.md](file:///home/dns/Projects/magma/docs/rekomendasi/pic-dispatch-technical-spec.md)
   - [pic-dispatch-stitch-prompts.md](file:///home/dns/Projects/magma/docs/rekomendasi/pic-dispatch-stitch-prompts.md)
7. **Pilar 4 — Simulasi Gunung Api 3D:**
   - [spec-magma-3d.md](file:///home/dns/Projects/magma/docs/simulasi_3d/spec-magma-3d.md)
   - [spec-teknis-gunung-api-3d.md](file:///home/dns/Projects/magma/docs/simulasi_3d/spec-teknis-gunung-api-3d.md)
   - [stitch-prompts-gunung-api-3d.md](file:///home/dns/Projects/magma/docs/simulasi_3d/stitch-prompts-gunung-api-3d.md)
8. **Daftar Ide Pengembangan Tambahan (Stretch Goals):** [fitur_tambahan.md](file:///home/dns/Projects/magma/docs/fitur_tambahan.md)
