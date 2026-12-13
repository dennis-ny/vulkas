[Indeks](../README.md) / Rekomendasi dan PIC

# Daftar, filter dan ekspor

## Alur dan data

`GET /api/operator/recommendations` melewati `parseListQuery`. Filter antrean, pencarian, kategori, prioritas, instansi dan halaman menentukan hasil. archived=1 meminta arsip. Kartu membedakan `pending_in_queue`, status penugasan dan asal usulan.

## Aturan dan batasan

`formatAssignmentStatusText` mengatur status. `formatAssignmentOriginText` mengatur asal. Periksa ID terpilih ketika daftar diperbarui. `GET /api/operator/export.csv`, /export.json dan /share-text pada prefix operator menyediakan keluaran berbagi. Periksa filter sebelum mengekspor.

## Cara memeriksa

Gunakan operator-pic.test.ts dan pic-ops.test.ts. Centang satu item, ubah filter lalu pulihkan. Pastikan ID yang dikirim saat aksi massal sesuai pilihan. Cek hasil kosong, arsip serta teks rekomendasi panjang.

## Fungsi utama

```ts
export function fetchOperatorRecommendations(
  filters: PicQueueFilters,
  page = 1,
): Promise<PicApiResult<PicRecommendationListResponse>>
```

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorPicView.tsx`](../../../apps/web/src/components/operator/OperatorPicView.tsx)
- [`apps/web/src/components/operator/OperatorPicQueueView.tsx`](../../../apps/web/src/components/operator/OperatorPicQueueView.tsx)
- [`apps/web/src/components/operator/OperatorPicExportModal.tsx`](../../../apps/web/src/components/operator/OperatorPicExportModal.tsx)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`formatAssignmentStatusText`](../../../apps/web/src/lib/operator-pic.ts#L500), [`fetchOperatorRecommendations`](../../../apps/web/src/lib/operator-pic.ts#L575), [`formatAssignmentOriginText`](../../../apps/web/src/lib/operator-pic.ts#L814)
- [`apps/api/src/routes/operator/pic.ts`](../../../apps/api/src/routes/operator/pic.ts) → [`parseListQuery`](../../../apps/api/src/routes/operator/pic.ts#L200)
- [`apps/api/src/routes/operator/pic-ops.ts`](../../../apps/api/src/routes/operator/pic-ops.ts)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Detail dan penyuntingan penugasan](detail-penugasan.md)
