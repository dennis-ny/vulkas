[Indeks](../README.md) / Map Gunung Api 3D

# Terrain, DEM dan cache tile

## Alur dan data

`GET /api/volcano3d/dem/:z/:x/:yFile` menerima berkas PNG. `validateDemParams` memeriksa bilangan bulat, zoom 0–12 serta indeks x dan y. `isDemTileInIndonesia` membatasi area. `getDemTile` menangani akses tile dan cache.

## Aturan dan batasan

`DEM_CACHE_DIR` mengatur direktori cache, bawaan ./cache/dem relatif terhadap proses API. Cek izin tulis dan format elevasi ketika permukaan tampak datar. Pengali tampilan terrain memengaruhi geometri visual.

## Cara memeriksa

Jalankan dem.test.ts. Uji ekstensi salah dan zoom di luar rentang untuk 400 serta tile di luar Indonesia untuk 404. Periksa cache dengan permintaan fixture berulang, tanpa mengunduh wilayah besar.

## Fungsi utama

```ts
export function validateDemParams(
  rawZ: string,
  rawX: string,
  rawYFile: string,
): { z: number; x: number; y: number }
```

## Lokasi implementasi

- [`apps/web/src/components/volcano3d/map3d-engine.ts`](../../../apps/web/src/components/volcano3d/map3d-engine.ts)
- [`apps/api/src/volcano3d/dem.ts`](../../../apps/api/src/volcano3d/dem.ts) → [`isDemTileInIndonesia`](../../../apps/api/src/volcano3d/dem.ts#L34), [`validateDemParams`](../../../apps/api/src/volcano3d/dem.ts#L49), [`getDemTile`](../../../apps/api/src/volcano3d/dem.ts#L79)
- [`apps/api/src/volcano3d/routes.ts`](../../../apps/api/src/volcano3d/routes.ts)

[Spesifikasi terkait](../../simulasi_3d/spec-teknis-gunung-api-3d.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Pembentukan butiran asap](visualisasi-asap.md)
