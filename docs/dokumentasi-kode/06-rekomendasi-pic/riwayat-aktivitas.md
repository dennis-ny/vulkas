[Indeks](../README.md) / Rekomendasi dan PIC

# Riwayat tindakan dan jejak audit

## Alur dan data

Detail menerima history. `formatAuditActionLabel` mengubah action, detail.origin, `operator_name` dan at menjadi keterangan. `HISTORY_PREVIEW_SIZE` bernilai 2. `visibleHistory` mengambil dua entri pertama dari hasil yang diterima sampai pengguna memperluas daftar.

## Aturan dan batasan

Mengubah batas tampilan tidak menghapus AuditLog. Tombol perluasan hanya muncul jika tersedia lebih banyak entri. `purgeRetention` memiliki ambang audit 365 hari. Bedakan waktu pembuatan usulan, waktu persetujuan dan waktu pembaruan sumber.

## Cara memeriksa

Gunakan fixture 0, 1, 2 dan 5 entri. Untuk 5 entri pastikan ada 3 lainnya, buka lalu tutup daftar dan pindah rekomendasi. Pastikan nama model tidak dibutuhkan untuk memahami asal usulan.

## Fungsi utama

```ts
export function formatAuditActionLabel(item: PicAuditHistoryItem): string
```

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorPicDetailView.tsx`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx) → [`HISTORY_PREVIEW_SIZE`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx#L56), [`visibleHistory`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx#L229)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`formatAuditActionLabel`](../../../apps/web/src/lib/operator-pic.ts#L831)
- [`apps/api/src/routes/operator/pic-store.ts`](../../../apps/api/src/routes/operator/pic-store.ts)
- [`apps/api/src/worker/storage.ts`](../../../apps/api/src/worker/storage.ts)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
