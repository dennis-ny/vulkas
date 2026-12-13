[Indeks](../README.md) / Map Gunung Api 3D

# Riwayat, visual dan observatorium

## Alur dan data

`fetchVolcano3dHistory` memanggil `GET /api/volcano3d/history/:code` dengan `start_date` dan `end_date`. Panel observasi menggunakan jalur /visual/:code, /helicorder/:code, /helicorder-detail/:scnl dan /weather/:code pada prefix yang sama.

## Aturan dan batasan

Pisahkan periode pengamatan, waktu penerbitan dan waktu pengambilan. Saat berpindah gunung, cek AbortSignal dan identitas permintaan sebelum menerapkan respons. Data historis tidak mengubah level saat ini.

## Cara memeriksa

Uji periode kosong, rentang terbalik, kode salah dan pergantian gunung selama pemuatan. Pastikan panel yang gagal memuat tetap memberi konteks dan tidak menyajikan riwayat gunung sebelumnya.

## Fungsi utama

```ts
export function fetchVolcano3dHistory(
  code: string,
  range: { startDate?: string; endDate?: string } = {},
  signal?: AbortSignal,
)
```

## Lokasi implementasi

- [`apps/web/src/components/volcano3d/Volcano3dTimeline.tsx`](../../../apps/web/src/components/volcano3d/Volcano3dTimeline.tsx)
- [`apps/web/src/components/volcano3d/Volcano3dObservatoryTabs.tsx`](../../../apps/web/src/components/volcano3d/Volcano3dObservatoryTabs.tsx)
- [`apps/web/src/lib/volcano3d-api.ts`](../../../apps/web/src/lib/volcano3d-api.ts) → [`fetchVolcano3dHistory`](../../../apps/web/src/lib/volcano3d-api.ts#L247)
- [`apps/api/src/volcano3d/routes.ts`](../../../apps/api/src/volcano3d/routes.ts)
- [`apps/api/src/volcano3d/validate.ts`](../../../apps/api/src/volcano3d/validate.ts)

[Spesifikasi terkait](../../simulasi_3d/spec-teknis-gunung-api-3d.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Mode hemat GPU dan animasi](optimasi-gpu.md)
