# Aturan Kepatuhan & Keamanan MAGMA API Hackathon 2026

Seluruh kode backend (`apps/api`) dan frontend (`apps/web`) wajib memenuhi aturan ketat berikut:

1. **Kredensial & Token Rahasia (C-01, C-02, C-03):**
   - Hanya `apps/api` yang boleh membaca `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` dari environment.
   - Jangan pernah mencetak URL login `/api/login/stakeholder?app_id=...&secret_key=...` atau isi Bearer token ke log server atau pesan error.
   - Semua akses ke MAGMA wajib melewati satu klien tunggal `apps/api/src/magma/` yang menyimpan token di tabel PostgreSQL `magma_auth` (`id = 1`) dengan *single-flight promise* dan *cooldown* keras **3600 detik (1 jam)** sejak percobaan login terakhir.
   - Jangan pernah memanggil API MAGMA langsung dari route handler pembacaan pengguna; route handler hanya membaca tabel database/cache yang diisi oleh background worker (dengan fallback otomatis ke Snapshot koleksi Postman).

2. **Keamanan Aplikasi — Bobot 7% Nilai Juri (C-06, C-07, C-08):**
   - Validasi seluruh parameter path, query, dan JSON body dengan Zod (`@hono/zod-validator`). Koordinat Indonesia wajib dibatasi `lat: -11.5..6.5` dan `lng: 94.5..141.5`; kode gunung `^[A-Z0-9]{2,6}$`.
   - Tolak seluruh request non-`GET`/`HEAD` yang header `Origin`-nya tidak cocok dengan `APP_ORIGIN` (`403`).
   - Seluruh endpoint `/api/operator/*` (kecuali `/api/operator/auth/login`) wajib menolak akses tanpa sesi operator valid (`401`), dan endpoint khusus Admin (seperti `POST /api/operator/drills`, manajemen instansi, & manajemen akun operator) wajib memeriksa `role === 'admin'` (`403`).
   - Pada endpoint Radar Evakuasi, koordinat titik warga (`pins`) **wajib dikosongkan di sisi server** apabila gunung berstatus Level I atau Level II dan tidak sedang mengalami VEN 24 jam terakhir maupun Simulasi Drill aktif.

3. **Akurasi Kebencanaan, Atribusi, & Open Source (C-09..C-14):**
   - Setiap respons API kebencanaan wajib menyertakan blok `sources`, dan setiap layar UI wajib menampilkan footer: `Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG.`
   - Teks rekomendasi resmi MAGMA wajib selalu tersedia dan ditampilkan **utuh tanpa diubah**.
   - Jangan gunakan peta proprietary (seperti Google Maps atau Esri) maupun layanan push proprietary (seperti Firebase FCM). Gunakan **MapLibre GL JS + OpenStreetMap / OpenTopoMap / EOX Sentinel-2 (2016 CC BY 4.0) / AWS Terrarium** serta **Web Push VAPID** standar.
