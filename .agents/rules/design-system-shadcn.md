# Aturan Design System & Kustomisasi `shadcn/ui`

Seluruh antarmuka di `apps/web` wajib mematuhi `docs/design_system_magma_geohazard_google_stitch.md` (*Modern Editorial Utility*). Dilarang membiarkan komponen `shadcn/ui` tampil dengan tema bawaan (abu-abu kotak standar).

1. **Tipografi & Hierarki:**
   - Font utama: `Plus Jakarta Sans` (fallback `Inter`, sans-serif).
   - Judul utama & angka metrik memakai `font-extrabold` (`800`) dengan tracking rapat (`tracking-tight`).
   - Seluruh teks yang tampil ke pengguna wajib menggunakan **Bahasa Indonesia** yang jelas dan ramah warga. Warga tidak pernah melihat istilah teknis seperti *"login"*, *"akun"*, *"token"*, atau *"session"*.

2. **Palet Warna Wajib:**
   - **Ink / Dark Primary:** `#0F0B2C` (*Deep Midnight Navy*) — teks utama, tombol CTA gelap, header Dashboard Operator, backdrop modal.
   - **Primary Brand:** `#303CEC` (*Electric Blue*) — kartu hero highlight, toggle aktif, pin warga kategori *Umum*.
   - **Secondary Accent:** `#FED41E` (*Vibrant Yellow*) — tombol CTA sorotan, tab aktif di header gelap, pita *Mode Simulasi Latihan (Drill)*.
   - **Canvas & Surface:** `#F6F6FA` (latar halaman) & `#FFFFFF` (kartu, bottom sheet, floating dock).
   - **Muted Text & Soft Tint:** `#6E6B85` & `#D8DBFD`.
   - **4 Badge Tingkat Aktivitas Resmi Gunung Api (Pill Solid):**
     - Level I (Normal): `#3C8558` (teks putih)
     - Level II (Waspada): `#FED41E` (teks `#0F0B2C`)
     - Level III (Siaga): `#F2994A` (teks `#0F0B2C`)
     - Level IV (Awas): `#F65A4B` (teks putih)
   - **4 Warna Pin Kategori Kerentanan Warga di Peta Radar Evakuasi:**
     - Umum: `#303CEC` · Lansia: `#F65A4B` · Disabilitas: `#F2994A` · Ibu Hamil: `#8B5CF6`.

3. **Radius & Varian Kanvas 3D (`/3d`):**
   - Tombol, chip, badge, segmented tabs, dan *Floating Bottom Nav* wajib berbentuk kapsul penuh (`rounded-full` / `9999px`).
   - Kartu utama & dialog memakai `rounded-[24px]`; bottom sheet memakai `rounded-t-[28px]`.
   - Khusus di atas kanvas WebGL Simulasi 3D (`/3d`), gunakan tema gelap turunan Midnight Navy (`#0F0B2C`, `#18133D`, overlay solid `rgba(15, 11, 44, 0.92)`) dan **JANGAN gunakan `backdrop-filter: blur(...)`** agar performa FPS WebGL tidak turun di GPU terintegrasi.
