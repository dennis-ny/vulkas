# AGENTS.md — Panduan Utama AI Coding Agent (**VULKAS**)

Proyek ini dikembangkan oleh **4 anggota tim menggunakan Antigravity** untuk **MAGMA API Hackathon 2026** (PVMBG — Kementerian ESDM). Seluruh keputusan produk, skema database, endpoint API, design system, dan kepatuhan peraturan lomba sudah dikunci di folder `docs/`. **Jangan mengarang fitur, skema tabel, warna UI, atau endpoint di luar spesifikasi.**

---

## 1. Peta Sumber Kebenaran (Wajib Baca Sesuai Task)

Sebelum menyentuh kode, baca dokumen yang relevan dengan task Anda di [TASK.md](file:///home/dns/Projects/magma/TASK.md):
- **Visi & 4 Pilar Fitur:** [docs/brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md)
- **Tech Stack, Container Podman/Docker, & Cloudflare Tunnel:** [docs/tech_stack_dan_container.md](file:///home/dns/Projects/magma/docs/tech_stack_dan_container.md)
- **Skema Prisma Terpadu (`schema.prisma`):** [docs/unified_database_schema.md](file:///home/dns/Projects/magma/docs/unified_database_schema.md)
- **Kontrak Endpoint Hono & SSE Terpadu:** [docs/unified_api_contract.md](file:///home/dns/Projects/magma/docs/unified_api_contract.md)
- **Design System Wajib (`shadcn/ui` Override):** [docs/design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md)
- **Spesifikasi Detail per Pilar:**
  1. **Radar Evakuasi & Alarm Level IV:** `docs/radar_evakuasi/`
  2. **Lingkar Aman Keluarga:** `docs/lingkar_keluarga/`
  3. **Disposisi Rekomendasi & PIC:** `docs/rekomendasi/`
  4. **Simulasi Gunung Api 3D (`/3d`):** `docs/simulasi_3d/`
- **Stretch Goals (Hanya dikerjakan setelah seluruh task inti selesai):** [docs/fitur_tambahan.md](file:///home/dns/Projects/magma/docs/fitur_tambahan.md)

---

## 2. Lingkungan Eksekusi: Container-First (TANPA Bun di Mesin Host!)

> **PERINGATAN KRITIS:** Mesin PC anggota tim **TIDAK memiliki `bun` terpasang secara lokal di host** (host menggunakan Linux + `podman` atau `docker`, serta `git` dan `node`/`npx`).

1. **Jangan pernah menjalankan `bun ...` langsung di shell host.**
2. Deteksi runtime container yang tersedia di mesin (`podman compose` atau `docker compose`):
   - Jika `podman` tersedia: gunakan `podman compose ...`
   - Jika `docker` tersedia: gunakan `docker compose ...`
3. Jalankan instalasi paket, migrasi Prisma, build Astro, maupun unit test **di dalam container**:
   - Menyalakan dev stack: `podman compose up -d --build` (atau `docker compose up -d --build`)
   - Menjalankan perintah backend/Prisma/test: `podman compose exec api bun test` / `podman compose exec api bunx prisma migrate dev` (atau `podman compose run --rm api bun ...` bila container belum jalan)
   - Menjalankan perintah frontend/Astro: `podman compose exec web bun run build`
4. Di dalam `Containerfile` dan `compose*.yaml`, selalu tulis **nama image registry lengkap** (`docker.io/oven/bun:1-slim`, `docker.io/library/caddy:2-alpine`) agar kompatibel penuh dengan Podman maupun Docker.

---

## 3. Aturan Git Branching & Sinkronisasi Wajib `TASK.md`

Aktifkan skill `task-lifecycle` setiap kali memulai atau menyelesaikan pekerjaan. Ringkasan aturannya:

1. **Struktur Branch:**
   - `main` → **KHUSUS DEPLOY / PRODUCTION.** Dilarang keras commit atau merge langsung dari branch fitur ke `main`. Hanya `dev` yang sudah stabil yang boleh di-merge ke `main` atas instruksi eksplisit user.
   - `dev` → **BRANCH INTEGRASI DEVELOPMENT.** Seluruh pekerjaan harian berawal dari dan bermuara ke `dev`.
   - `feat/<ID>-slug` atau `fix/<ID>-slug` → **WAJIB UNTUK SETIAP TASK/FITUR.** Setiap task dari `TASK.md` wajib dikerjakan di branch terpisah yang dibuat dari `dev` terbaru (contoh: `feat/CORE-01-magma-client`, `feat/RADAR-06-citizen-emergency-alarm`).
2. **Kewajiban Update `TASK.md` & Referensi GitHub Issue:**
   - **Saat mulai mengerjakan task:** ubah checkbox task tersebut di `TASK.md` dari `- [ ]` menjadi `- [-]` (*In Progress*) dan isi nama branch aktifnya.
   - **Sebelum selesai / PR ke `dev`:** pastikan seluruh *Acceptance Criteria* task terpenuhi dan tes lulus di dalam container → ubah checkbox di `TASK.md` menjadi `- [x]` → sertakan perubahan `TASK.md` di dalam commit branch fitur tersebut.
   - **Format pesan commit:** `<tipe>(<ID>): <ringkasan singkat> (Refs #<nomor_issue>)` atau `(Closes #<nomor_issue>)`.

---

## 4. Batasan Mutlak Anti-Diskualifikasi Hackathon (`Peraturan_MAGMA_API_Hack_2026.pdf`)

Pelanggaran satu poin pun di bawah ini dapat mendiskualifikasi tim:
1. **Zero Secret Leak:** Dilarang menulis `MAGMA_SECRET_KEY`, Bearer token, `DATABASE_URL` asli, atau API key AI di kode sumber, frontend, log error, maupun riwayat git. Selalu jaga `.env` di `.gitignore` dan perbarui `.env.example` tanpa nilai rahasia.
2. **100% Backend-Only MAGMA Calls & Batas Login Maks. 1x/Jam:**
   - Frontend/browser **haram** memanggil domain API MAGMA secara langsung.
   - Endpoint `/api/login/stakeholder` dibatasi **maksimal 1 kali login per jam per kredensial**. Wajib gunakan modul terpusat `apps/api/src/magma/` yang menyimpan token + `lastLoginAt` di tabel database `magma_auth` dengan *single-flight lock* & *cooldown* 1 jam.
   - Wajib gunakan cache database & dilarang polling ke MAGMA dengan interval `< 3 detik`. Hanya panggil endpoint yang terdaftar di `docs/MAGMA - OPEN API v2 (Public).postman_collection.json`.
3. **Atribusi Resmi, Larangan Logo, & Larangan Vonis Sistem:**
   - Setiap tampilan informasi kebencanaan wajib menampilkan: **`Sumber: MAGMA Indonesia, PVMBG`**, **waktu pembaruan**, dan **`Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG`**.
   - Dilarang memakai logo PVMBG, Badan Geologi, Kementerian ESDM, atau instansi pemerintah lainnya.
   - Dilarang mengubah/memprakirakan status resmi gunung api. Mode Simulasi Latihan Level IV (Drill) **dilarang** mengubah `volcanoes.status_level` dan wajib menampilkan pita peringatan **`SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA`**.
   - Sistem dilarang memberi vonis buatan sendiri seperti *"Zona Aman"* / *"Zona Merah"*; tampilkan fakta terukur (jarak km, radius rekomendasi resmi, level KRB). Kata *"Aman"* hanya boleh muncul sebagai status laporan manusia.
4. **Kepatuhan Design System pada `shadcn/ui`:**
   - Seluruh komponen `shadcn/ui` wajib menerapkan palet `#0F0B2C` (Midnight Navy), `#303CEC` (Electric Blue), `#FED41E` (Vibrant Yellow), `#F65A4B` (Danger), `#3C8558` (Safe), font `Plus Jakarta Sans`, tombol/badge `rounded-full`, dan kartu `rounded-[24px]`. Di halaman WebGL `/3d`, gunakan tema Dark Midnight Navy **tanpa `backdrop-filter: blur`**.
5. **Keamanan Aplikasi (Bobot 7% Nilai):**
   - Seluruh endpoint `/api/operator/*` wajib memeriksa sesi login operator (`401` jika belum login, `403` jika bukan admin pada aksi admin). Koordinat warga di Radar Evakuasi wajib dikunci di server (`pins: []`) saat gunung Level I–II tanpa VEN baru / tanpa Drill aktif.
