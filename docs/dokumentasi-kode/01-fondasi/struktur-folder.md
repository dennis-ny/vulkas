[Indeks](../README.md) / Fondasi aplikasi

# Peta monorepo

## Alur dan data

Mulai dari apps/web/src/pages untuk URL, components untuk layar dan lib untuk klien HTTP. Ikuti prefix di app.ts ke routes, lalu store untuk akses database. Worker memiliki mapper dan storage sendiri.

## Aturan dan batasan

packages/shared menampung kode lintas aplikasi. apps/api/prisma memuat skema dan migrasi. mobile memuat proyek perangkat. docs berisi spesifikasi, sedangkan skrip administrasi API ada di apps/api/src/scripts.

## Cara memeriksa

Telusuri satu aksi melalui pencarian rg -n '`approveOperatorAssignment`' apps/web/src lalu cari '/:id/approve' di apps/api/src/routes/operator/pic.ts. Cocokkan metode dan versi.

## Lokasi implementasi

- [`package.json`](../../../package.json)
- [`apps/api/package.json`](../../../apps/api/package.json)
- [`apps/web/package.json`](../../../apps/web/package.json)
- [`packages/shared/package.json`](../../../packages/shared/package.json)
- [`apps/api/src/db.ts`](../../../apps/api/src/db.ts)

[Spesifikasi terkait](../../brief_ekosistem_aplikasi.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Menjalankan lingkungan lokal](instalasi.md)
