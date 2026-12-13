[Indeks](../README.md) / Administrasi sistem

# Kesehatan API dan antrean

## Alur dan data

`GET /api/health` memeriksa respons proses. `GET /api/operator/system-status` memberikan `sync_state`, llm dan `queue_length`. Bandingkan job terakhir dengan intervalnya untuk membedakan data lama dari jadwal yang belum berjalan.

## Aturan dan batasan

Periksa jumlah usulan yang menunggu, penggunaan harian dan ketersediaan klien AI. Layanan HTTP bisa aktif sekalipun worker nonaktif. Pantau perubahan beberapa sampel sebelum memutuskan antrean macet.

## Cara memeriksa

Dengan data uji, matikan provider tiruan lalu masukkan satu kandidat. Periksa waktu sukses terakhir, pesan error tersanitasi dan perubahan panjang antrean setelah pemrosesan. Jangan menampilkan rahasia koneksi.

## Fungsi utama

```ts
export function fetchOperatorSystemStatus(): Promise<
  PicApiResult<PicSystemStatusResponse>
>
```

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorPicSystemStatusView.tsx`](../../../apps/web/src/components/operator/OperatorPicSystemStatusView.tsx)
- [`apps/api/src/routes/operator/pic-ops.ts`](../../../apps/api/src/routes/operator/pic-ops.ts)
- [`apps/api/src/routes/operator/pic-ops-store.ts`](../../../apps/api/src/routes/operator/pic-ops-store.ts)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`fetchOperatorSystemStatus`](../../../apps/web/src/lib/operator-pic.ts#L607)
- [`apps/api/src/app.ts`](../../../apps/api/src/app.ts)
- [`apps/api/src/worker/sync-worker.ts`](../../../apps/api/src/worker/sync-worker.ts)

[Spesifikasi terkait](../../unified_api_contract.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
