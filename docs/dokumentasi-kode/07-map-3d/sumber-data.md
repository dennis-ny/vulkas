[Indeks](../README.md) / Map Gunung Api 3D

# Daftar, detail dan mode data 3D

## Alur dan data

Di bawah /api/volcano3d, `GET /status` memberi konfigurasi mode, /volcanoes memuat daftar dan /volcano/:code memuat detail. `buildVolcanoList` menyatukan bahan daftar. `normalizeVar`, `normalizeVen` dan `normalizeVona` mengubah bentuk laporan agar dapat dipakai UI.

## Aturan dan batasan

Bandingkan meta.mode, meta.stale, meta.`fetched_at` dan alasan fallback tiap respons. Cache menetapkan `MAX_STALE_MS` 6 jam. Layanan dapat memakai snapshot Postman ketika upstream gagal. stale bernilai false pada snapshot tidak membuktikan sumber live.

## Cara memeriksa

Dengan mock, uji respons live, kegagalan saat cache tersedia dan kegagalan tanpa cache. Periksa sumber detail serta daftar secara terpisah. Untuk laporan PIC gunakan `fetchedAt` dari database PIC.

## Fungsi utama

```ts
export function fetchVolcano3dDetail(code: string, signal?: AbortSignal)
```

## Urutan pemilihan sumber

```mermaid
flowchart TD
    A[fromMagma] --> B{Perlu autentikasi dan kredensial kosong}
    B -->|Ya| S[Snapshot lokal]
    B -->|Tidak| C{Cache masih valid}
    C -->|Ya| R[Data cache]
    C -->|Tidak| L[Ambil data upstream]
    L -->|Sukses| U[Perbarui cache]
    L -->|NOT_FOUND atau BAD_REQUEST| E[Teruskan error]
    L -->|Gangguan lain| D{Cache berumur kurang dari 6 jam}
    D -->|Ya| T[Cache lama dengan stale true]
    D -->|Tidak| S
```

Diagram berlaku untuk helper [fromMagma](../../../apps/api/src/volcano3d/service.ts#L312). Periksa [penanganan error cache](../../../apps/api/src/volcano3d/cache.ts#L57). Respons daftar atau detail yang menggabungkan beberapa panggilan juga memiliki penanganan sendiri. Klien menerima `data` beserta `meta`, termasuk mode `LIVE API` atau `SNAPSHOT LOKAL`.

## Lokasi implementasi

- [`apps/web/src/lib/volcano3d-api.ts`](../../../apps/web/src/lib/volcano3d-api.ts) → [`fetchVolcano3dDetail`](../../../apps/web/src/lib/volcano3d-api.ts#L240)
- [`apps/api/src/volcano3d/routes.ts`](../../../apps/api/src/volcano3d/routes.ts)
- [`apps/api/src/volcano3d/service.ts`](../../../apps/api/src/volcano3d/service.ts)
- [`apps/api/src/volcano3d/cache.ts`](../../../apps/api/src/volcano3d/cache.ts) → [`MAX_STALE_MS`](../../../apps/api/src/volcano3d/cache.ts#L1), [`fetchedAt`](../../../apps/api/src/volcano3d/cache.ts#L54)
- [`apps/api/src/volcano3d/normalize.ts`](../../../apps/api/src/volcano3d/normalize.ts) → [`buildVolcanoList`](../../../apps/api/src/volcano3d/normalize.ts#L69), [`normalizeVar`](../../../apps/api/src/volcano3d/normalize.ts#L380), [`normalizeVen`](../../../apps/api/src/volcano3d/normalize.ts#L428), [`normalizeVona`](../../../apps/api/src/volcano3d/normalize.ts#L454)

[Spesifikasi terkait](../../simulasi_3d/spec-teknis-gunung-api-3d.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Siklus peta, kamera dan pemilihan gunung](rendering-peta.md)
