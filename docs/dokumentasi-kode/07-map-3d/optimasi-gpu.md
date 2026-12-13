[Indeks](../README.md) / Map Gunung Api 3D

# Mode hemat GPU dan animasi

## Alur dan data

`setLowGpuMode` mengubah kualitas rendering. `ASH_LEVELS` 26 dikali `ASH_PUFFS` 84 menghasilkan 2.184 calon butir. `ASH_PUFFS_LOW_GPU` 36 menghasilkan 936. Satu butir bisa terdiri atas beberapa poligon.

## Aturan dan batasan

`startAshAnim` memakai `ASH_ANIM_INTERVAL_MS` 180. Pembaruan dilewati ketika `lowGpu`, dokumen tersembunyi, data kosong atau pembaruan sebelumnya masih berjalan. Pertahankan asap statis dalam mode hemat. Jumlah butiran dan jumlah frame adalah parameter berbeda.

## Cara memeriksa

Bandingkan mode normal dan hemat pada data yang sama. Periksa gerakan kolom, penggunaan CPU, kelancaran zoom dan jumlah timer setelah berpindah halaman. Ubah satu konstanta per percobaan agar dampaknya terukur.

## Fungsi utama

```ts
function setLowGpuMode(enabled: boolean)
```

## Lokasi implementasi

- [`apps/web/src/components/volcano3d/map3d-engine.ts`](../../../apps/web/src/components/volcano3d/map3d-engine.ts) → [`ASH_LEVELS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L63), [`ASH_PUFFS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L64), [`ASH_PUFFS_LOW_GPU`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L65), [`ASH_ANIM_INTERVAL_MS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L78), [`setLowGpuMode`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1105), [`startAshAnim`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1132)
- [`apps/web/src/components/volcano3d/Volcano3dPage.tsx`](../../../apps/web/src/components/volcano3d/Volcano3dPage.tsx)

[Spesifikasi terkait](../../simulasi_3d/spec-teknis-gunung-api-3d.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
