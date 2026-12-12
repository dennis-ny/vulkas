# Kontrak API Hono & SSE Terpadu (`apps/api`)

**Aplikasi:** **VULKAS** · **Backend:** Bun + Hono (`apps/api`)  
**Tujuan:** Menjadi satu-satunya peta namespace endpoint `/api/*` agar 4 anggota tim tidak membuat path yang saling bentrok dan seluruh respons mematuhi aturan atribusi serta keamanan MAGMA API Hackathon 2026.

---

## 1. Standar Global Seluruh Endpoint

### 1.1 Tiga Cookie Sesi Terpisah (First-Party, 1 Origin)
Agar warga yang juga anggota Lingkar Keluarga (atau operator yang sedang menguji di browser yang sama) tidak saling menimpa sesi:
| Cookie (Prod HTTPS / Dev HTTP) | Dipakai Oleh | Tabel Sesi | Atribut Prod |
| :--- | :--- | :--- | :--- |
| `__Host-citizen` / `dev_citizen` | Radar Evakuasi & Risiko Saya Warga | `citizen_devices` | `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=15552000` |
| `__Host-circle` / `dev_circle` | Lingkar Aman Keluarga | `circle_sessions` | `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=15552000` |
| `__Host-operator` / `dev_operator` | Dashboard Pusdalops (`/operator`) | `operator_sessions` | `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800` |

### 1.2 Proteksi CSRF & Keamanan
- Setiap request non-`GET`/`HEAD` **wajib** memiliki header `Origin` yang cocok persis dengan `APP_ORIGIN` (`403 ORIGIN_FORBIDDEN` bila gagal).
- Seluruh body & query divalidasi dengan `@hono/zod-validator` (tolak field asing & batasi ukuran JSON).
- Format error seragam:
  ```json
  { "error": "ERROR_CODE", "message": "Pesan bahasa Indonesia yang jelas untuk pengguna." }
  ```

### 1.3 Blok `sources` Wajib (Atribusi Pasal 8)
Setiap respons JSON yang memuat status gunung, rekomendasi, atau profil risiko kebencanaan **wajib** menyertakan objek `sources`:
```json
"sources": {
  "provider": "MAGMA Indonesia, PVMBG",
  "mode": "LIVE API",
  "updated_at": "2026-12-11T13:42:00.000Z",
  "stale": false,
  "stale_sources": [],
  "disclaimer": "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG."
}
```
*(Bila menggunakan data contoh dari koleksi Postman karena kredensial kosong/upstream gagal, `mode` bernilai `"SNAPSHOT LOKAL"`).*

---

## 2. Peta Namespace Route Hono

### A. Health & Public Feed (`/api/health`, `/api/public/*`) — Tanpa Sesi
| Method & Path | Modul | Fungsi |
| :--- | :--- | :--- |
| `GET /api/health` | Core | Healthcheck container (`{ ok: true, mode, db: true }`), tanpa rahasia. |
| `GET /api/public/risk?lat&lng` | Shared Risk | Simulasi cek profil risiko titik mana pun tanpa bergabung/consent. |
| `GET /api/public/recommendations` | Rekomendasi | Daftar rekomendasi aktif + PIC yang **sudah disetujui** operator (`P-01`). |
| `GET /api/public/recommendations/:id` | Rekomendasi | Detail rekomendasi publik + tindak lanjut PIC yang disetujui (`P-02`). |

### B. Pilar 1 — Warga & Radar Evakuasi (`/api/citizen/*`) — Cookie `citizen`
| Method & Path | Fungsi |
| :--- | :--- |
| `GET /api/citizen/me` | Ambil profil kerentanan perangkat, status izin, & status alarm darurat aktif di kawasannya. |
| `POST /api/citizen/profile` | Buat/ubah persetujuan lokasi & kategori kerentanan (`general`/`elderly`/`disability`/`pregnant`). |
| `POST /api/citizen/location` | Kirim koordinat GPS warga → hitung risiko gunung terdekat & evaluasi `evaluateEmergencyMobility`. |
| `POST /api/citizen/emergency-response` | Kirim respons layar darurat (`need_help`/`evacuating`/`safe`) + catat titik jangkar. |
| `POST /api/citizen/push-subscribe` | Simpan endpoint Web Push VAPID perangkat. |
| `DELETE /api/citizen/data` | Cabut persetujuan & hapus data lokasi perangkat warga dari server. |

### C. Pilar 2 — Lingkar Aman Keluarga (`/api/circles/*`) — Cookie `circle`
| Method & Path | Akses | Fungsi |
| :--- | :--- | :--- |
| `GET /api/circles/me` | Semua | Cek status perangkat terhadap lingkar (`anonymous` / `pending` / `active` / `revoked`). |
| `POST /api/circles/me/clear` | Semua | Bersihkan cookie sesi lingkar yang ditolak/dicabut. |
| `POST /api/circles` | Anonim/Semua | Buat lingkar baru (`circle_name`, `nickname`, `consent: true`) → pembuat jadi `admin`. |
| `POST /api/circles/join` | Anonim/Semua | Ajukan bergabung (`type: 'new' | 'device_change'`) → hasilkan kode verifikasi 2 digit. |
| `GET /api/circles/state` | Anggota | State lengkap peta lingkar, daftar anggota + status baku risiko, banner darurat, & `pending_requests` (admin). |
| `POST /api/circles/location` | Anggota | Kirim lokasi GPS otomatis saat tab Lingkar Keluarga terbuka. |
| `POST /api/circles/checkin` | Anggota | Check-in manual (`gps`, `pin`, atau `with_member`). |
| `POST /api/circles/safety-status` | Anggota | Lapor kondisi keselamatan (`safe`, `evacuating`, `need_help`) untuk diri sendiri/anggota lain. |
| `GET/POST /api/circles/pins` | Anggota | Daftar & tambah titik tetap keluarga (*Rumah, Ladang, Sekolah*, maks. 10). |
| `PATCH/DELETE /api/circles/pins/:id` | Anggota | Ubah atau hapus titik tetap keluarga. |
| `GET /api/circles/share-text` | Anggota | Teks ringkasan WhatsApp tanpa koordinat mentah. |
| `DELETE /api/circles/membership` | Anggota | Keluar dari lingkar (ditolak `409 LAST_ADMIN` bila pengelola terakhir dan masih ada anggota lain). |
| `GET /api/circles/invite` | Pengelola ★ | Ambil kode keluarga `K7Q-2XM` & tautan undangan `/j/K7Q2XM`. |
| `POST /api/circles/join-requests/:id/approve` | Pengelola ★ | Setujui anggota baru atau pindah HP (cabut sesi HP lama). |
| `POST /api/circles/join-requests/:id/reject` | Pengelola ★ | Tolak permintaan bergabung. |
| `POST /api/circles/members/:id/promote` | Pengelola ★ | Jadikan anggota sebagai Pengelola Lingkar. |
| `POST /api/circles/members/:id/remove` | Pengelola ★ | Keluarkan anggota dari lingkar. |
| `POST /api/circles/rotate-code` | Pengelola ★ | Ganti kode 6 karakter lingkar. |
| `DELETE /api/circles/current` | Pengelola ★ | Bubarkan lingkar beserta seluruh datanya. |

### D. Pilar 4 — Simulasi Gunung Api 3D (`/api/volcano3d/*`) — Publik Cache-Only
| Method & Path | Fungsi |
| :--- | :--- |
| `GET /api/volcano3d/status` | Info mode (`LIVE API` / `SNAPSHOT LOKAL`) & engine ekstraksi rekomendasi (tanpa rahasia). |
| `GET /api/volcano3d/volcanoes` | Daftar 69 gunung api aktif diurutkan Level IV → I beserta `since_date`. |
| `GET /api/volcano3d/volcano/:code` | Detail gunung, `var_latest`, `vona_latest`, teks rekomendasi utuh, & poligon zona/ancaman. |
| `GET /api/volcano3d/history/:code` | Riwayat kronologis `VAR`, `VEN`, dan `VONA` (`?start_date&end_date` opsional) + parameter kolom abu 3D. |
| `GET /api/volcano3d/visual/:code` | Daftar kamera CCTV / Thermal pos pengamatan (cache 60 dtk). |
| `GET /api/volcano3d/helicorder/:code` | Daftar stasiun seismik helicorder gunung tersebut. |
| `GET /api/volcano3d/helicorder-detail/:scnl` | Gambar detail helicorder stasiun tertentu. |
| `GET /api/volcano3d/location?lat&lng` | Proxy ber-cache `/api/public/geohazard/my-location` untuk Inspektor Titik Lereng 3D. |
| `GET /api/volcano3d/weather/:code` | Cuaca puncak, curah hujan 12 jam, & angin `700 hPa` dari Open-Meteo (cache 10 mnt). |
| `GET /api/volcano3d/wms?layers&bbox` | Proxy tile gambar PNG dari GeoServer WMS MAGMA. |

### E. Dashboard Pusdalops Terpadu (`/api/operator/*`) — Wajib Cookie `operator`
| Method & Path | Peran | Modul | Fungsi |
| :--- | :--- | :--- | :--- |
| `POST /api/operator/auth/login` | Publik | Auth | Login operator (`username`, `password`) → set cookie `operator`. |
| `POST /api/operator/auth/logout` | Operator | Auth | Cabut sesi & hapus cookie. |
| `GET /api/operator/auth/me` | Operator | Auth | Info profil & role operator aktif. |
| `GET /api/operator/radar/overview` | Operator | Radar | Ringkasan gunung kritis/Level IV, drill aktif, & agregat warga per gunung. |
| `GET /api/operator/radar/:volcanoCode` | Operator | Radar | Titik warga berwarna + bucket mobilitas (atau `privacy_locked: true` pada Level I–II). |
| `POST /api/operator/drills` | Admin ★ | Radar | Mulai Simulasi Latihan Level IV (`5`/`10`/`15` menit; opsional `mode: "real" \| "simulated"`, `simulated_count`, `broadcast_all`) + broadcast SSE & Web Push. |
| `POST /api/operator/drills/:id/stop` | Admin ★ | Radar | Hentikan Simulasi Latihan Level IV, bersihkan perangkat simulasi `SIM-*`, & siarkan `emergency_cleared`. |
| `GET /api/operator/recommendations` | Operator | PIC | Daftar antrean rekomendasi, filter, pencarian, & ringkasan hitungan antrean. |
| `GET /api/operator/recommendations/:id` | Operator | PIC | Detail rekomendasi utuh, usulan/penugasan PIC per poin, beban kerja, & audit log. |
| `POST /api/operator/assignments/:id/approve` | Operator | PIC | Setujui penugasan PIC (optimistic lock `version`). |
| `POST /api/operator/assignments/approve-bulk` | Operator | PIC | Setujui massal item berstatus `proposed`. |
| `PUT /api/operator/assignments/:id` | Operator | PIC | Ubah manual & setujui penugasan PIC + poin tindak lanjut. |
| `POST /api/operator/proposals` | Operator | PIC | Masukkan rekomendasi terpilih ke `proposal_queue` untuk dibuatkan usulan ulang. |
| `GET /api/operator/workload` | Operator | PIC | Beban tugas aktif per instansi dibandingkan kapasitas maksimal. |
| `GET /api/operator/export.csv` & `.json` | Operator | PIC | Unduh laporan disposisi PIC (anti CSV formula injection). |
| `GET /api/operator/share-text` | Operator | PIC | Ringkasan teks disposisi PIC siap salin ke WhatsApp. |
| `GET /api/operator/system-status` | Operator | Core | Status kesegaran job sinkronisasi MAGMA & kuota harian AI (tanpa kunci rahasia). |
| `GET /api/operator/agencies` | Operator | PIC | Daftar seluruh instansi PIC. |
| `POST / PATCH /api/operator/agencies*` | Admin ★ | PIC | Tambah atau ubah/nonaktifkan instansi PIC. |
| `GET / POST / PATCH /api/operator/users*` | Admin ★ | Auth | Kelola akun operator & admin Pusdalops. |

### F. Real-Time Server-Sent Events (`/api/events/*`) — Heartbeat 20 Detik
| Method & Path | Akses | Event yang Dikirim |
| :--- | :--- | :--- |
| `GET /api/events/citizen` | Cookie `citizen` | `emergency_alert` (gunung kawasan warga naik Level IV atau Drill dimulai), `emergency_cleared` |
| `GET /api/events/operator` | Cookie `operator` | `pin_updated`, `drill_changed`, `volcano_level_changed`, `proposal_ready` |
