---
name: task-lifecycle
description: >-
  Prosedur standar mengerjakan task dari TASK.md di proyek MAGMA API Hackathon 2026:
  membuat branch fitur dari dev, menjalankan perintah Bun/Prisma/Astro di dalam container
  Podman atau Docker (tanpa Bun lokal), memperbarui status TASK.md, menyinkronkan GitHub Issues,
  dan menyiapkan merge/PR ke branch dev. Gunakan skill ini setiap kali memulai, menguji, atau
  menyelesaikan task pengembangan.
---

# Prosedur Pengerjaan Task (`TASK.md` + Git Flow + Container)

Ikuti langkah berurutan ini setiap kali Anda diminta mengerjakan task `<ID>` dari `TASK.md`:

## 1. Persiapan & Pembuatan Branch dari `dev`
1. Baca baris task `<ID>` di `TASK.md` beserta dokumen spesifikasi di `docs/` yang dirujuk oleh task tersebut. Pastikan semua task pada `Depends on` sudah berstatus `[x]` di branch `dev`.
2. Deteksi tool container yang tersedia di host:
   - Jalankan `command -v podman` atau `command -v docker`, lalu gunakan `podman compose` atau `docker compose` secara konsisten. **Jangan memanggil `bun` langsung di host.**
3. Pastikan mulai dari branch `dev` terbaru (jika repo git sudah diinisialisasi):
   ```bash
   git checkout dev
   git pull --ff-only origin dev || true
   git checkout -b feat/<ID>-nama-singkat
   ```
   *(Gunakan prefix `fix/<ID>-...` untuk bugfix atau `chore/<ID>-...` untuk setup/audit. Jangan pernah bekerja langsung di `main` atau `dev`!).*
4. Edit `TASK.md`: ubah status `<ID>` dari `- [ ]` menjadi `- [-]` dan isi metadata `Branch: feat/<ID>-nama-singkat`.

## 2. Implementasi & Verifikasi di Dalam Container
1. Pastikan skema tabel mengikuti `docs/unified_database_schema.md`, path endpoint mengikuti `docs/unified_api_contract.md`, dan komponen UI mematuhi `docs/design_system_magma_geohazard_google_stitch.md`.
2. Jalankan perintah instalasi, typecheck, migrasi, atau pengujian lewat container:
   ```bash
   # Contoh dengan podman (ganti ke docker bila host memakai docker):
   podman compose up -d --build
   podman compose exec api bun test
   podman compose exec web bun run build
   ```
3. Periksa daftar checklist anti-diskualifikasi sebelum lanjut:
   - Tidak ada kredensial/secret di kode atau file yang ter-track `git status`.
   - Tidak ada request browser langsung ke domain `esdm.go.id` (semua lewat `/api/*`).
   - Blok `sources` dan footer atribusi resmi MAGMA + disclaimer tampil dengan benar.

## 3. Penyelesaian Task, Update `TASK.md`, & PR ke `dev`
1. Edit `TASK.md`: ubah status `<ID>` dari `- [-]` menjadi `- [x]` dan centang sub-kriteria jika semuanya lulus.
2. Periksa `git diff` untuk memastikan tidak ada file sampah atau rahasia yang ikut masuk.
3. Commit perubahan (termasuk `TASK.md`) dengan merujuk ID task dan nomor GitHub Issue (jika tercatat di `TASK.md`):
   ```bash
   git add -A
   git commit -m "feat(<ID>): ringkasan perubahan (Closes #NOMOR_ISSUE)"
   ```
4. Push branch fitur ke remote dan arahkan Pull Request / merge **ke branch `dev`** (JANGAN ke `main`).
5. Bila diminta membuat/menyinkronkan daftar task ke GitHub Issues secara manual dari host, jalankan:
   ```bash
   node scripts/sync-issues.mjs --dry-run
   # Dengan GITHUB_TOKEN terisi:
   node scripts/sync-issues.mjs --apply
   ```
