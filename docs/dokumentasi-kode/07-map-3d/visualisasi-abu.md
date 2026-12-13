[Indeks](../README.md) / Map Gunung Api 3D

# Koridor arah abu

## Alur dan data

`refreshAsh` memetakan setiap nilai bearings menjadi sektor sekitar arah tersebut dari b − 15 hingga b + 15 derajat. `corSrc`.`setData` memperbarui sumber ash-corridor. Kolom memakai arah rata-rata sedangkan sektor mengikuti masing-masing arah.

## Aturan dan batasan

Cari ash-corridor-fill untuk fill-color #60646b dan fill-opacity 0.22. Garis tepi berada pada ash-corridor-line. Layer ini adalah ilustrasi arah sebaran. Jangan menyebutnya batas dampak terukur atau menggantikan radius rekomendasi resmi.

## Cara memeriksa

Coba fixture tanpa arah, dua arah dan arah sekitar utara. Periksa sektor sebelumnya dibersihkan, label tetap terbaca dan arah tidak bergeser ketika kamera diputar.

## Fungsi utama

```ts
export function ashFromVona(
  vona: unknown,
  elevation: number,
): AshPlumeData | null
```

## Lokasi implementasi

- [`apps/web/src/components/volcano3d/map3d-engine.ts`](../../../apps/web/src/components/volcano3d/map3d-engine.ts) → [`refreshAsh`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1155), [`corSrc`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1157), [`color`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1235)
- [`apps/api/src/volcano3d/normalize.ts`](../../../apps/api/src/volcano3d/normalize.ts) → [`ashFromVona`](../../../apps/api/src/volcano3d/normalize.ts#L249)
- [`apps/web/src/components/volcano3d/Volcano3dInspector.tsx`](../../../apps/web/src/components/volcano3d/Volcano3dInspector.tsx)

[Spesifikasi terkait](../../simulasi_3d/spec-teknis-gunung-api-3d.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Riwayat, visual dan observatorium](timeline.md)
