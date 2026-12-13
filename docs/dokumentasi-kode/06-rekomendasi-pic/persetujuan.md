[Indeks](../README.md) / Rekomendasi dan PIC

# Konfirmasi, konflik versi dan peninjauan ulang

## Alur dan data

Usulan proposed atau `needs_review` pada data aktif dapat disetujui operator. Dialog menampilkan judul, PIC utama, jumlah pendukung dan prioritas. Tombol konfirmasi memanggil `POST /api/operator/assignments/:id/approve` dengan {"version":3} sebagai contoh.

## Aturan dan batasan

Persetujuan massal memakai `POST /api/operator/assignments/approve-bulk` dengan items berisi id dan version, 1–50 item. HTTP 409 menandakan konflik yang perlu ditinjau. Muat ulang dan bandingkan isi sebelum mencoba lagi. Perubahan hash rekomendasi yang sudah approved dapat memicu `needs_review`.

## Cara memeriksa

Dengan API tiruan, klik Batal dan pastikan tidak ada POST. Konfirmasi sekali dan periksa ID serta versi. Simulasikan dua operator pada versi sama. Persetujuan operator belum membuktikan penerimaan oleh instansi.

## Fungsi utama

```ts
export function approveOperatorAssignment(
  recommendationId: string,
  version: number,
): Promise<
  PicApiResult<{
    assignment: PicAssignmentDetail;
    sources: SourcesMetadata & { pic_disclaimer?: string };
  }>
>

export function approveOperatorAssignmentsBulk(
  items: ReadonlyArray<{ id: string; version: number }>,
): Promise<PicApiResult<ApproveBulkResponse>>
```

## Perubahan status

```mermaid
stateDiagram-v2
    [*] --> proposed : Usulan tersedia
    proposed --> approved : Operator menyetujui
    approved --> needs_review : Hash rekomendasi berubah
    needs_review --> approved : Operator meninjau dan menyetujui
```

Diagram hanya menunjukkan jalur persetujuan. Pada persetujuan massal, periksa hasil masing-masing item. Store memeriksa status proposed sehingga item needs_review perlu ditinjau satu per satu.

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorPicDetailView.tsx`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx)
- [`apps/web/src/components/operator/OperatorPicQueueView.tsx`](../../../apps/web/src/components/operator/OperatorPicQueueView.tsx)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`approveOperatorAssignmentsBulk`](../../../apps/web/src/lib/operator-pic.ts#L622), [`approveOperatorAssignment`](../../../apps/web/src/lib/operator-pic.ts#L779)
- [`apps/api/src/routes/operator/pic.ts`](../../../apps/api/src/routes/operator/pic.ts)
- [`apps/api/src/routes/operator/pic-store.ts`](../../../apps/api/src/routes/operator/pic-store.ts)
- [`apps/api/src/worker/storage.ts`](../../../apps/api/src/worker/storage.ts)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Beban aktif dan target waktu tindak lanjut](kapasitas-dan-sla.md)
