<p align="center">
  <img src="apps/web/public/Vulkas-logo.png" alt="VULKAS — Volcanic Unified Location, Knowledge, Alert & Simulation" height="72" />
</p>

<h1 align="center">VULKAS</h1>

<p align="center">
  <strong>Volcanic Unified Location, Knowledge, Alert &amp; Simulation</strong><br />
  Ekosistem Tanggap Darurat Gunung Api Berbasis Data Resmi <strong>MAGMA Indonesia (PVMBG)</strong>
</p>

<p align="center">
  <a href="#bagian-1--panduan-non-teknis--fitur-utama">Fitur Utama (Non-Teknis)</a> •
  <a href="#menjalankan-aplikasi-dengan-container-docker--podman">Cara Menjalankan (Container)</a> •
  <a href="#bagian-2--dokumentasi-teknis">Dokumentasi Teknis</a> •
  <a href="docs/dokumentasi-kode/README.md">Indeks Dokumentasi Kode</a>
</p>

---

> **Catatan Atribusi & Kepatuhan Data Resmi**  
> Seluruh data status aktivitas, radius rekomendasi, laporan letusan (`VEN`), laporan aktivitas (`VAR`), `VONA`, gempa bumi, dan gerakan tanah bersumber dari **MAGMA Indonesia, PVMBG**.  
> **Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG.** Seluruh mode uji/simulasi diberi penanda tegas **SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA** tanpa mengubah status resmi gunung api.

---

## Bagian 1 · Panduan Non-Teknis & Fitur Utama

**VULKAS** menghubungkan **warga di kawasan rawan gunung api** dan **petugas Pusdalops / BPBD** dalam satu alur respons darurat *end-to-end*—tanpa mengharuskan warga membuat akun atau mengingat kata sandi.

Aplikasi tersedia melalui **Web App** (desktop & mobile) serta **Aplikasi Android (`vulkas.apk`)** yang dapat langsung diunduh dari tombol **Download APK** di bagian atas halaman web untuk memperoleh dukungan notifikasi darurat di perangkat mobile.

> **Video Demo Keseluruhan Aplikasi (Mobile & Web)**  
> Tonton 2 video demonstrasi lengkap penggunaan **VULKAS** pada versi **Mobile (Android APK)** dan **Web (Desktop & Portal Operator)** melalui folder Google Drive publik berikut:  
> 👉 **[Buka Folder Video Demo VULKAS (Google Drive)](https://drive.google.com/drive/folders/1-UE4nVSxYAyZQdBohgSJqXZ97KxYpuEg?usp=drive_link)** — berisi **2 video demo (`Mobile` & `Web`)**.

---

### 1. Risiko Saya & Alarm Darurat Level IV

Membantu warga mengenali posisi mereka terhadap kawah dan zona rekomendasi resmi gunung api terdekat secara cepat, termasuk kategori kerentanan prioritas.

- **Masuk Tanpa Akun & 1-Ketuk Kategori Kerentanan:** Warga cukup menyetujui lokasi anonim berjenjang dan memilih kategori (**Umum**, **Lansia**, **Disabilitas**, atau **Ibu Hamil**) agar petugas mengetahui kebutuhan prioritas evakuasi.
- **Peta Risiko Pribadi & Cek Lokasi Mandiri:** Menampilkan jarak faktual (km) dari puncak gunung api terdekat, radius larangan utama, sektor bahaya dari rekomendasi resmi, serta fitur cek risiko suatu titik lokasi tanpa harus bergabung ke grup keluarga.
- **Alarm Darurat Layar Penuh & Notifikasi Persisten Android:** Saat gunung berstatus **Level IV (Awas)** atau **Simulasi Latihan (Drill)** diaktifkan pada zona keberadaan warga, aplikasi memicu alarm layar penuh dengan getar & sirene beserta 3 pilihan respons cepat: **Butuh Bantuan Evakuasi**, **Sedang Mengungsi Mandiri**, atau **Sudah di Tempat Aman**.
- **Pelacakan Keluar Zona Otomatis:** Bagi warga yang melapor *Butuh Bantuan Evakuasi* atau *Sedang Mengungsi Mandiri*, notifikasi status tetap bertahan hingga terdeteksi bergerak menjauh/keluar dari zona bahaya atau warga mengubah statusnya menjadi aman.

> **Media Fitur · Risiko Saya & Alarm Darurat**
>
> ![Tampilan Risiko Saya VULKAS](docs/media/01-risiko-saya.jpg)

---

### 2. Lingkar Aman Keluarga

Memastikan anggota keluarga dapat saling memantau posisi dan keselamatan di sekitar kawasan gunung api tanpa proses daftar akun maupun login.

- **Gabung via Kode 6 Karakter & Verifikasi Pengelola:** Pembuat lingkar cukup membagikan kode pendek (mis. `K7Q-2XM`), sementara anggota baru atau anggota yang berganti HP diverifikasi dengan kode angka 2 digit oleh Pengelola Lingkar.
- **Pantau Posisi Anggota & Titik Tetap Aset Keluarga:** Menampilkan jarak setiap anggota keluarga dan titik tetap penting (*Rumah, Ladang, Sekolah, Kebun*) terhadap radius larangan gunung api.
- **Check-In & Mode Offline:** Mendukung lapor kondisi cepat, penanda *"Bersama saya"*, penyimpanan snapshot offline di perangkat, serta antrean kirim otomatis saat sinyal internet kembali pulih.
- **Ringkasan Aman ke WhatsApp:** Membagikan ringkasan status keselamatan keluarga tanpa memaparkan koordinat mentah ke publik.

> **Media Fitur · Lingkar Aman Keluarga**
>
> ![Tampilan Lingkar Aman Keluarga VULKAS](docs/media/02-lingkar-keluarga.jpg)

---

### 3. Radar Evakuasi & Disposisi Rekomendasi PIC (Dashboard Pusdalops)

Portal kerja khusus petugas Pusdalops / BPBD (`/operator`, wajib login) untuk memantau sebaran warga rentan di zona bahaya dan menindaklanjuti rekomendasi resmi lintas bencana.

- **Radar Evakuasi dengan Privasi Berjenjang:** Pada gunung berstatus **Level I–II** (tanpa kejadian letusan baru atau simulasi aktif), peta hanya menampilkan jumlah agregat demi privasi. Koordinat presisi warga di dalam zona baru dibuka saat status **Level III (Siaga)**, **Level IV (Awas)**, terjadi **VEN baru**, atau **Simulasi Latihan (Drill)** dinyalakan.
- **Filter Prioritas & Kontrol Drill:** Petugas dapat memfilter warga berdasarkan kerentanan (*Lansia, Disabilitas, Ibu Hamil*), status darurat, kesegaran GPS, dan menjalankan simulasi latihan Level IV berlabel tegas tanpa mengubah status asli MAGMA.
- **Disposisi Rekomendasi Resmi ke PIC Instansi:** Memecah teks rekomendasi resmi `VAR`, `VEN`, `Gempa Bumi`, dan `Gerakan Tanah` menjadi butir-butir tindakan tanpa mengubah isi asli, lalu mengusulkan **PIC Utama** dan **Instansi Pendukung** (BPBD, Basarnas, Polri, TNI, Dinkes, PUPR, dll.) untuk ditinjau, disesuaikan kapasitasnya, dan disetujui operator sebelum dipublikasikan.

> **Media Fitur · Dashboard Pusdalops (Radar & PIC)**
>
> ![Tampilan Dashboard Pusdalops VULKAS](docs/media/03-dashboard-operator.jpg)

---

### 4. Peta & Simulasi Gunung Api 3D (`/3d`)

Visualisasi topografi lereng nyata gunung api aktif Indonesia dalam format 3D interaktif, tersedia secara penuh di `/3d` maupun tersemat di dalam Portal Warga dan Dashboard Operator.

- **Kontur 3D & Poligon Zona Resmi:** Memetakan kontur topografi 3D beserta radius larangan dan sektor arah bahaya/lahar yang diekstrak dari teks rekomendasi resmi PVMBG.
- **Inspektor Titik Lereng & Sumber Asli:** Mengetuk titik mana saja di lereng menampilkan jarak & arah dari kawah, KRB gunung api/gempa bumi/gerakan tanah/tsunami yang relevan, serta kutipan sumber laporan aslinya.
- **Timeline Replay & Simulasi Edukasi Evakuasi:** Memutar ulang riwayat laporan `VAR`/`VEN`/`VONA` lengkap dengan visualisasi kolom abu 3D dan koridor arah abu, serta **Simulasi Edukasi 7 Babak (Studi Kasus G. Semeru)** yang menggambarkan dampak kepatuhan evakuasi di lapangan.
- **Panel Pos Pengamatan:** Menampilkan ringkasan pos pengamatan, pantauan CCTV/visual, seismik, dan cuaca puncak.

> **Media Fitur · Peta & Simulasi Gunung Api 3D**
>
> ![Tampilan Peta dan Simulasi Gunung Api 3D VULKAS](docs/media/04-peta-3d.jpg)

---

## Bagian 2 · Dokumentasi Teknis

### Menjalankan Aplikasi dengan Container (Docker / Podman)

Seluruh stack dijalankan di dalam container menggunakan [`compose.yaml`](compose.yaml) (tanpa perlu menginstal `bun` di mesin host). Perintah di bawah memakai `docker compose` — jika memakai Podman, cukup ganti `docker compose` menjadi `podman compose`.

1. **Siapkan berkas environment (`.env`):**

   ```sh
   test -f .env || cp .env.example .env
   ```

   Isi `DATABASE_URL` dan `DIRECT_URL` mengarah ke PostgreSQL pengembangan Anda. Kosongkan `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` jika ingin menjalankan aplikasi secara otomatis dalam **Mode Snapshot Lokal**.

2. **Bangun dan nyalakan container (`api` & `web`):**

   ```sh
   docker compose up -d --build
   docker compose ps
   ```

3. **Inisialisasi database kosong (migrasi, seed, & admin operator):**

   ```sh
   docker compose exec api bunx prisma migrate deploy
   docker compose exec api bun run seed
   docker compose exec api bun run create-admin
   ```

4. **Akses dan verifikasi layanan:**
   - **Portal Warga:** `http://localhost:4321`
   - **Peta 3D:** `http://localhost:4321/3d`
   - **Dashboard Operator:** `http://localhost:4321/operator`
   - **Healthcheck API:** `http://localhost:3000/api/health`
   - **Cek log bila bermasalah:** `docker compose logs --tail 50 api`

5. **Menjalankan pengujian di dalam container & mematikan stack:**

   ```sh
   docker compose exec api bun test
   docker compose exec web sh -c "cd /app/apps/web && bun test"
   docker compose down
   ```

> **Mode Produksi:** Gunakan [`compose.prod.yaml`](compose.prod.yaml) (`docker compose -f compose.prod.yaml up -d --build`, gateway Caddy pada port `8080` atau sesuai `GATEWAY_PORT`). Panduan detail tersedia di [`docs/dokumentasi-kode/01-fondasi/instalasi.md`](docs/dokumentasi-kode/01-fondasi/instalasi.md) dan [`docs/dokumentasi-kode/09-maintenance/deployment.md`](docs/dokumentasi-kode/09-maintenance/deployment.md).

---

### Konfigurasi AI & Database (Kemudahan Development & Alternatif Open-Source)

Untuk mempercepat proses pengembangan dan pengujian fitur tanpa mengorbankan portabilitas ke infrastruktur terbuka (*open-source*), stack **VULKAS** dirancang *modular* dengan konfigurasi lingkungan sebagai berikut:

| Komponen | Dipakai Saat Development | Alasan Pemilihan | Alternatif Open-Source (Drop-In via `.env`) |
| :--- | :--- | :--- | :--- |
| **Layanan AI / LLM** | **Gemini AI** *(proprietary, endpoint OpenAI-compatible)* | Mempermudah dan mempercepat pengembangan serta uji coba ekstraksi zona spasial rekomendasi & usulan PIC tanpa perlu menyiapkan GPU lokal. | Dapat langsung diganti ke LLM lokal *open-source* seperti **Llama** (mis. `llama3.2` atau `qwen2.5:7b` melalui **Ollama / vLLM**) cukup lewat `LLM_BASE_URL` & `LLM_MODEL`, atau berjalan 100% dengan parser heuristik lokal jika `LLM_BASE_URL` dikosongkan. |
| **Basis Data** | **Neon Database** *(serverless PostgreSQL)* | Mempermudah kolaborasi pengembangan antar anggota tim dengan database terkelola yang langsung siap pakai. | Dapat langsung dialternatifkan ke **PostgreSQL** *open-source* mandiri (mis. PostgreSQL 16 lokal/container) karena Prisma memakai `provider = "postgresql"` standar — cukup ubah `DATABASE_URL` & `DIRECT_URL` di `.env` tanpa mengubah skema. |

---

### Indeks Dokumentasi Kode (`docs/dokumentasi-kode`)

Seluruh dokumentasi teknis arsitektur, alur kode, skema basis data, integrasi layanan eksternal, hingga panduan pemeliharaan telah disusun terpusat di direktori **[`docs/dokumentasi-kode/`](docs/dokumentasi-kode/README.md)** yang mencakup **49 topik dalam 10 bagian**.

Silakan buka **[Indeks Utama Dokumentasi Kode (`docs/dokumentasi-kode/README.md`)](docs/dokumentasi-kode/README.md)** untuk navigasi lengkap per kebutuhan, atau telusuri langsung per bagian di bawah ini:

| Bagian | Cakupan Teknis Singkat | Tautan |
| :--- | :--- | :--- |
| **01 · Fondasi Aplikasi** | Arsitektur sistem, struktur monorepo, cara menjalankan container lokal, skema Prisma, dan design system UI | [`01-fondasi`](docs/dokumentasi-kode/README.md#01--fondasi-aplikasi) |
| **02 · Layanan Bersama** | Klien MAGMA API (*single-flight auth* & *cooldown* 1 jam), worker sinkronisasi, autentikasi operator, adaptor AI, SSE *real-time*, dan Web Push / notifikasi Android | [`02-core`](docs/dokumentasi-kode/README.md#02--layanan-bersama) |
| **03 · Risiko Saya** | Alur onboarding anonim, pengelolaan profil kerentanan, peta risiko 2D, alarm darurat warga, dan penghapusan data | [`03-risiko-saya`](docs/dokumentasi-kode/README.md#03--risiko-saya) |
| **04 · Lingkar Keluarga** | Pembuatan lingkar, alur bergabung & verifikasi pengelola, pelacakan anggota/titik tetap, penyimpanan offline IndexedDB, dan check-in | [`04-lingkar-keluarga`](docs/dokumentasi-kode/README.md#04--lingkar-keluarga) |
| **05 · Radar Evakuasi** | Peta radar operator, penguncian koordinat warga pada level aman (privasi berjenjang), serta mekanisme mulai/henti simulasi evakuasi | [`05-radar-evakuasi`](docs/dokumentasi-kode/README.md#05--radar-evakuasi) |
| **06 · Rekomendasi & PIC** | Parsing rekomendasi MAGMA ke antrean PIC, mesin penugasan & fallback aturan lokal, persetujuan/konflik versi, beban SLA, dan jejak audit | [`06-rekomendasi-pic`](docs/dokumentasi-kode/README.md#06--rekomendasi-dan-pic) |
| **07 · Map Gunung Api 3D** | Sumber data 3D, siklus peta MapLibre & terrain AWS Terrarium, visualisasi asap/koridor abu, timeline riwayat, dan optimasi GPU | [`07-map-3d`](docs/dokumentasi-kode/README.md#07--map-gunung-api-3d) |
| **08 · Administrasi Sistem** | Pengelolaan akun operator, matriks hak akses (*role*), dan pemantauan kesehatan API & antrean | [`08-administrasi`](docs/dokumentasi-kode/README.md#08--administrasi-sistem) |
| **09 · Pemeliharaan** | Panduan troubleshooting berdasarkan gejala, pengujian & regresi, modifikasi parameter manual, dan verifikasi deployment | [`09-maintenance`](docs/dokumentasi-kode/README.md#09--pemeliharaan) |
| **10 · Roadmap Pengembangan** | Rancangan lanjutan untuk akun khusus instansi, konfirmasi penerimaan PIC, dan pemantauan progres penyelesaian | [`10-roadmap`](docs/dokumentasi-kode/README.md#10--roadmap-pengembangan) |

### Tautan Cepat Dokumen Pendukung
- **Cara Menjalankan Proyek (Podman / Docker):** [`docs/dokumentasi-kode/01-fondasi/instalasi.md`](docs/dokumentasi-kode/01-fondasi/instalasi.md)
- **Kontrak API Terpadu:** [`docs/unified_api_contract.md`](docs/unified_api_contract.md)
- **Skema Database Terpadu:** [`docs/unified_database_schema.md`](docs/unified_database_schema.md)
