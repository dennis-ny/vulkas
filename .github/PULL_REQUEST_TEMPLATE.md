## Ringkasan Perubahan
- **Task ID (`TASK.md`):** `RADAR-03`
- **GitHub Issue:** Closes #
- **Target Branch:** `dev` *(Jangan buka PR fitur langsung ke `main`!)*

### Apa yang dikerjakan?
- 

---

## Checklist Wajib Sebelum Merge ke `dev`
- [ ] **Sinkronisasi `TASK.md`:** Baris task `<ID>` di `TASK.md` sudah diperbarui menjadi `- [x]` pada branch ini.
- [ ] **Container Test:** Sudah diuji berjalan di dalam container (`podman compose` / `docker compose`) tanpa mengasumsikan `bun` lokal di host.
- [ ] **Zero Secret Leak (C-01):** Tidak ada `MAGMA_SECRET_KEY`, token Bearer, URL database asli, atau API key AI di kode maupun `.env.example`.
- [ ] **Kepatuhan MAGMA API (C-02..C-04):** Tidak ada panggilan langsung dari browser ke domain MAGMA; semua melalui backend cache & satu klien token 1x/jam.
- [ ] **Atribusi & Akurasi (C-09..C-10):** Setiap layar kebencanaan memuat sumber *"MAGMA Indonesia, PVMBG"*, waktu pembaruan, dan disclaimer resmi; tanpa logo pemerintah; tanpa vonis *"Zona Aman"* buatan sistem.
- [ ] **Design System (`shadcn/ui`):** Mengikuti palet `#0F0B2C` / `#303CEC` / `#FED41E` / `#F65A4B`, font `Plus Jakarta Sans`, radius pill `rounded-full` & kartu `rounded-[24px]` (dan tanpa `backdrop-filter: blur` di kanvas `/3d`).
