[Indeks](../README.md) / Fondasi aplikasi

# Arsitektur dan aliran data

## Alur dan data

Pengunjung membuka /, /operator atau /3d. Astro memuat komponen React. Klien web menggunakan /api, Hono memilih router dan middleware, lalu layanan membaca Prisma atau cache khusus. Worker berjalan di proses API dan dapat memperbarui data tanpa permintaan browser.

## Aturan dan batasan

Pisahkan jalur baca pengguna dari sinkronisasi. Antrean PIC membaca Recommendation dan Assignment. Peta 3D memanggil layanan volcano3d. Keduanya tidak harus mempunyai waktu pembaruan yang sama.

## Cara memeriksa

Buka Network pada masing-masing halaman. Pastikan panggilan MAGMA melewati backend dan permintaan operator tanpa sesi ditolak. Bandingkan waktu sumber sebelum menyimpulkan ada data hilang.

## Dua jalur pembaruan

```mermaid
flowchart LR
  W[Browser] --> H[Hono]
  H --> P[Router rekomendasi]
  P --> D[(PostgreSQL)]
  H --> V[Layanan 3D]
  V --> C[Cache 3D]
  C --> M[Klien MAGMA]
  S[Worker] --> M
  S --> D
  S --> E[Hub SSE]
  E --> W
  M --> A[API MAGMA]
  J[Snapshot Postman] -.-> V
  J -.-> S
```

Garis putus-putus menandai sumber cadangan. Periksa kondisi pemilihannya di [klien MAGMA](../02-core/api-magma.md).

## Lokasi implementasi

- [`apps/web/src/pages/index.astro`](../../../apps/web/src/pages/index.astro)
- [`apps/web/src/pages/operator.astro`](../../../apps/web/src/pages/operator.astro)
- [`apps/web/src/pages/3d.astro`](../../../apps/web/src/pages/3d.astro)
- [`apps/api/src/app.ts`](../../../apps/api/src/app.ts)
- [`apps/api/src/index.ts`](../../../apps/api/src/index.ts)

[Spesifikasi terkait](../../brief_ekosistem_aplikasi.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Peta monorepo](struktur-folder.md)
