[Indeks](../README.md) / Map Gunung Api 3D

# Pembentukan butiran asap

## Alur dan data

`ashFromIndonesian` dan `ashFromVona` menyiapkan AshPlumeData. `setAsh` hanya mempertahankan kolom jika `above_summit_m` positif. `refreshAsh` menghitung irisan, posisi, radius dan penampang. GeoJSON ash-column memuat base, top dan color untuk fill-extrusion.

## Aturan dan batasan

Untuk mengubah rona cari const g = Math.round(46 + 76 * fm), lalu shade dan const color. Layer membaca properti color. `ASH_RING` membentuk penampang, `ASH_BANDS` menghaluskan tepi dan `ASH_CORE_BANDS` menyederhanakan inti. `ASH_RISE_SECONDS` 14 adalah durasi visual.

## Cara memeriksa

Gunakan fixture tanpa tinggi, tinggi nol lalu positif. Bandingkan pangkal dan ujung kolom pada kamera sama. Ganti gunung dan pastikan kolom lama hilang. Jangan menafsirkan kecepatan animasi sebagai laju erupsi.

## Fungsi utama

```ts
function setAsh(ash: AshPlumeData | null)

function refreshAsh(animationFrame = false)
```

## Lokasi implementasi

- [`apps/web/src/components/volcano3d/map3d-engine.ts`](../../../apps/web/src/components/volcano3d/map3d-engine.ts) → [`ASH_RING`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L66), [`ASH_BANDS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L71), [`ASH_CORE_BANDS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L77), [`ASH_RISE_SECONDS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L79), [`refreshAsh`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1155), [`shade`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1234), [`color`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1235), [`setAsh`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1273)
- [`apps/api/src/volcano3d/normalize.ts`](../../../apps/api/src/volcano3d/normalize.ts) → [`ashFromIndonesian`](../../../apps/api/src/volcano3d/normalize.ts#L222), [`ashFromVona`](../../../apps/api/src/volcano3d/normalize.ts#L249)

[Spesifikasi terkait](../../simulasi_3d/spec-teknis-gunung-api-3d.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Koridor arah abu](visualisasi-abu.md)
