# Aturan Workflow: Git Flow, Container Execution, & Sinkronisasi `TASK.md`

Aturan ini wajib dipatuhi oleh seluruh agent di setiap sesi pengerjaan:

## 1. Aturan Branching Git (`main` vs `dev` vs `feat/*`)
- **`main`**: Branch rilis/deployment produksi. **DILARANG** melakukan commit langsung, push langsung, atau merge branch fitur langsung ke `main`. Merge `dev -> main` hanya boleh dilakukan jika diminta secara eksplisit oleh pengguna untuk rilis produksi.
- **`dev`**: Branch integrasi utama tim. Pastikan selalu membuat branch baru dari `dev` yang terbaru.
- **Branch Fitur / Perbaikan**:
  - Setiap task di `TASK.md` **wajib** memiliki branch sendiri dengan pola:
    - `feat/<ID>-deskripsi-singkat` (contoh: `feat/RADAR-03-operator-radar-api`)
    - `fix/<ID>-deskripsi-singkat` (untuk perbaikan bug)
    - `chore/<ID>-deskripsi-singkat` (untuk setup/dokumen/audit)
  - Setelah selesai dan teruji, branch fitur di-merge / dibuatkan Pull Request **ke `dev`** (bukan ke `main`).

## 2. Kewajiban Menjaga Sinkronisasi `TASK.md` & GitHub Issue
- `TASK.md` adalah pusat koordinasi 4 anggota tim dan terhubung langsung ke GitHub Issues.
- **Langkah Awal Task:** Saat mengambil sebuah task `<ID>`, segera perbarui baris statusnya di `TASK.md` menjadi `- [-]` (sedang dikerjakan) dan catat nama branch-nya.
- **Langkah Akhir Task:** Sebuah task **belum dianggap selesai** apabila `TASK.md` belum diperbarui menjadi `- [x]`. Perubahan `TASK.md` wajib ikut di-commit di branch fitur tersebut sebelum di-merge/PR ke `dev`.
- Sertakan nomor GitHub Issue (bila sudah ada di `TASK.md`, misal `Issue: #12`) pada pesan commit: `feat(SETUP-07): implementasi radar evakuasi & kunci privasi (Closes #12)`.

## 3. Eksekusi Perintah Tanpa Bun Lokal (Container-Only Runtime)
- Jangan mengasumsikan `bun` terpasang di host OS.
- Untuk menjalankan `bun`, `bunx`, `prisma`, `astro`, atau `bun test`, selalu jalankan melalui container Podman atau Docker (`podman compose exec <service> ...` atau `docker compose exec <service> ...`).
- Untuk menjalankan script sinkronisasi GitHub Issue di host, gunakan Node.js bawaan host: `node scripts/sync-issues.mjs --dry-run` (tanpa dependensi eksternal).
