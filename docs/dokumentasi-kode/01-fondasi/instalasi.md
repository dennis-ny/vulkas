[Indeks](../README.md) / Fondasi aplikasi

# Menjalankan lingkungan lokal

## Alur dan data

Siapkan Docker Compose atau Podman Compose. Jika .env belum ada, salin .env.example. Isi `DATABASE_URL` dan `DIRECT_URL` untuk database pengembangan terpisah serta `APP_ORIGIN` sesuai alamat web. Jangan menimpa konfigurasi tim.

## Aturan dan batasan

Dari root jalankan `docker compose up -d --build` lalu `docker compose ps`. Untuk database pengembangan kosong, jalankan `docker compose exec api bunx prisma migrate deploy`, lalu `docker compose exec api bun run seed`. Periksa opsi CLI create-admin sebelum membuat akun. Jangan menjalankan migrasi pada database bersama tanpa koordinasi.

## Cara memeriksa

Buka http://localhost:4321 dan cek http://localhost:3000/api/health. Bila API tidak aktif, periksa `docker compose logs --tail 50 api` secara lokal. Jangan bagikan isi .env atau log yang mengandung identitas.

## Urutan awal

```sh
test -f .env || cp .env.example .env
# Lengkapi konfigurasi lokal sebelum menyalakan layanan.
docker compose up -d --build
docker compose ps
docker compose exec api bun run prisma:validate
```

Gunakan database pengembangan sendiri. Saat memakai snapshot, periksa apakah koleksi Postman tersedia bagi proses di container. Untuk alur produksi ikuti [panduan deployment](../09-maintenance/deployment.md).

## Lokasi implementasi

- [`compose.yaml`](../../../compose.yaml)
- [`.env.example`](../../../.env.example)
- [`apps/api/package.json`](../../../apps/api/package.json)
- [`apps/api/src/scripts/seed.ts`](../../../apps/api/src/scripts/seed.ts)
- [`apps/api/src/scripts/create-admin.ts`](../../../apps/api/src/scripts/create-admin.ts)

[Spesifikasi terkait](../../brief_ekosistem_aplikasi.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Model dan relasi Prisma](database.md)
