[Indeks](../README.md) / Map Gunung Api 3D

# Siklus peta, kamera dan pemilihan gunung

## Alur dan data

Halaman mengatur pilihan gunung dan data. BASEMAPS menyediakan opsi peta dasar. Engine MapLibre mengelola camera, source GeoJSON dan layer. `setInspect` memperbarui titik inspeksi. Panel desktop dan sheet mobile memakai konteks gunung terpilih.

## Aturan dan batasan

Jika mengubah gaya, pastikan source dibuat sebelum layer yang merujuknya. Periksa urutan label, radius dan kolom abu. Perubahan zoom, pitch atau bearing memengaruhi kamera. Jangan menurunkan status resmi dari bentuk medan.

## Cara memeriksa

Pilih dua kode gunung secara cepat, ubah peta dasar dan ukuran layar. Verifikasi marker, panel dan judul mengikuti kode terakhir. Bila layar kosong, periksa WebGL, ukuran container dan error pemuatan style.

## Fungsi utama

```ts
export function createMap3dEngine(
  container: HTMLElement,
  callbacks: Map3dCallbacks = {},
): Map3dEngine
```

## Lokasi implementasi

- [`apps/web/src/components/volcano3d/Volcano3dPage.tsx`](../../../apps/web/src/components/volcano3d/Volcano3dPage.tsx)
- [`apps/web/src/components/volcano3d/map3d-config.ts`](../../../apps/web/src/components/volcano3d/map3d-config.ts) → [`BASEMAPS`](../../../apps/web/src/components/volcano3d/map3d-config.ts#L12)
- [`apps/web/src/components/volcano3d/map3d-engine.ts`](../../../apps/web/src/components/volcano3d/map3d-engine.ts) → [`createMap3dEngine`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L285), [`setInspect`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1283)
- [`apps/web/src/components/volcano3d/Volcano3dInspector.tsx`](../../../apps/web/src/components/volcano3d/Volcano3dInspector.tsx)
- [`apps/web/src/components/volcano3d/Volcano3dMobileSheet.tsx`](../../../apps/web/src/components/volcano3d/Volcano3dMobileSheet.tsx)

[Spesifikasi terkait](../../simulasi_3d/spec-teknis-gunung-api-3d.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Terrain, DEM dan cache tile](terrain-dan-elevasi.md)
