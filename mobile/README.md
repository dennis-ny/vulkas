# VULKAS Android APK (Capacitor + FCM Full-Screen Intent)

Folder `mobile/` adalah wrapper **Capacitor Android** yang terisolasi di luar Bun workspace (`apps/*`, `packages/*`), sehingga tidak mengganggu `bun.lock` maupun Containerfile web/API.

Aplikasi ini memakai mode **Hosted URL** (`https://vulkas.web.id`):
- Cukup **build APK sekali** selama tidak mengubah plugin native atau permission Android.
- Setiap update UI/API yang di-deploy ke `https://vulkas.web.id` otomatis tampil saat APK dibuka tanpa perlu build ulang.

---

## Prasyarat di Laptop

- **Node.js 20+** & `npm`
- **JDK 21** (`JAVA_HOME` sudah diset)
- **Android SDK** (`ANDROID_HOME` / `ANDROID_SDK_ROOT` sudah diset, minimal Platform API 35 & Build-Tools)

---

## Langkah 1 — Setup Firebase Cloud Messaging (FCM) Gratis

### A. Buat Project & Daftarkan Aplikasi Android
1. Buka [Firebase Console](https://console.firebase.google.com/) → klik **Add project** (misal nama: `vulkas-alert`). Google Analytics boleh dimatikan.
2. Di halaman utama project, klik ikon **Android** (**Add app**).
3. Isi **Android package name** persis:
   ```
   id.web.vulkas.app
   ```
4. Isi App nickname: `VULKAS` → klik **Register app**.
5. Klik **Download `google-services.json`** dan simpan file tersebut (jangan pernah commit ke git — sudah di-ignore di `.gitignore`).

### B. Buat Service Account untuk Backend (FCM HTTP v1)
1. Di Firebase Console, klik ikon gerigi **Project settings** → tab **Service accounts**.
2. Klik **Generate new private key** → **Generate key** (akan mengunduh file JSON).
3. Buka file JSON tersebut dan salin 3 nilai berikut ke `.env` di **server produksi** (`~/apps/vulkas/.env`):
   ```env
   FCM_PROJECT_ID="<nilai project_id dari JSON>"
   FCM_CLIENT_EMAIL="<nilai client_email dari JSON>"
   FCM_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   ```
   > **Catatan:** Biarkan `\n` tetap literal di dalam tanda kutip ganda pada `FCM_PRIVATE_KEY` (backend otomatis mengubah `\n` menjadi baris baru).
4. Setelah `.env` server diperbarui, restart container API di server:
   ```bash
   cd ~/apps/vulkas
   docker compose -f compose.prod.yaml -f compose.traefik.yaml --profile vpn up -d api
   ```

---

## Langkah 2 — Generate Project Android & Build APK

Jalankan di laptop (folder `mobile/`):

```bash
cd mobile
npm install
npm run cap:add:android
```

Salin file `google-services.json` hasil unduhan Firebase ke:
```text
mobile/android/app/google-services.json
```

Lalu build APK Debug (siap langsung di-install ke HP Android):
```bash
npm run build:debug
```

Hasil APK berada di:
```text
mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Langkah 3 — Izin Wajib di HP Android (Android 14+)

Setelah meng-install `app-debug.apk` di HP:
1. Buka aplikasi **VULKAS** → setujui izin **Notifikasi** dan **Lokasi GPS**.
2. Aktifkan profil perangkat warga & simpan lokasi GPS agar token FCM native otomatis terdaftar ke backend (`POST /api/citizen/push-subscribe`).
3. Khusus **Android 14+ (API 34+)** agar alarm bisa menyalakan layar dari kondisi terkunci (*Full-Screen Intent*):
   - Buka **Settings → Apps → VULKAS → Notifications → Full-screen notifications** (atau *Manage full-screen intent*) → **Allow**.
4. Uji dengan memicu **Simulasi Latihan (Drill) — Semua Perangkat** dari dashboard operator `/operator` saat layar HP terkunci.

---

## Menguji terhadap URL Staging / Lokal

Secara default `capacitor.config.ts` mengarah ke `https://vulkas.web.id`. Untuk mengetes ke URL lain saat build:
```bash
CAPACITOR_SERVER_URL="https://staging.example.com" npm run build:debug
```
