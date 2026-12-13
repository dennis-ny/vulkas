[Indeks](../README.md) / Rekomendasi dan PIC

# Detail dan penyuntingan penugasan

## Alur dan data

`GET /api/operator/recommendations/:id` mengembalikan recommendation, assignment, `primary_workload`, history dan sources. Periksa `recommendation_points` berdampingan dengan `point_owners_resolved`, alasan usulan dan instansi pendukung. Ubah penugasan membuka formulir.

## Aturan dan batasan

`validateEditAssignmentDraft` memeriksa isian sebelum `PUT /api/operator/assignments/:id`. Server memvalidasi ulang versi serta isi. Pisahkan tindakan tambahan operator dari teks asli MAGMA. `buildSingleItemShareText` menghasilkan ringkasan dengan konteks penugasan.

## Cara memeriksa

Coba PIC utama merangkap pendukung, teks dengan markup dan target melebihi 40 karakter pada fixture. Arsip tidak boleh menawarkan pengubahan. Periksa ringkasan dan nomor poin ketika ada poin tanpa pemilik.

## Fungsi utama

```ts
export function fetchOperatorRecommendationDetail(
  recommendationId: string,
): Promise<PicApiResult<PicRecommendationDetailResponse>>

export function updateOperatorAssignment(
  recommendationId: string,
  payload: UpdateAssignmentPayload,
): Promise<PicApiResult<{ assignment: PicAssignmentDetail }>>
```

## Batas masukan

Formulir manual menerima paling banyak tiga instansi pendukung yang berbeda. Jalur aturan otomatis memilih maksimal dua pendukung. `sla_target` wajib sepanjang 1–40 karakter. `extra_actions` dibatasi lima item dengan teks masing-masing 1–200 karakter tanpa tag HTML. Pertahankan urutan `point_owners` agar indeksnya tetap menunjuk poin sumber yang sama.

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorPicDetailView.tsx`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx)
- [`apps/web/src/components/operator/OperatorPicEditAssignmentForm.tsx`](../../../apps/web/src/components/operator/OperatorPicEditAssignmentForm.tsx)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`fetchOperatorRecommendationDetail`](../../../apps/web/src/lib/operator-pic.ts#L769), [`buildSingleItemShareText`](../../../apps/web/src/lib/operator-pic.ts#L904), [`validateEditAssignmentDraft`](../../../apps/web/src/lib/operator-pic.ts#L989), [`updateOperatorAssignment`](../../../apps/web/src/lib/operator-pic.ts#L1033)
- [`apps/api/src/routes/operator/pic.ts`](../../../apps/api/src/routes/operator/pic.ts)
- [`apps/api/src/routes/operator/pic-store.ts`](../../../apps/api/src/routes/operator/pic-store.ts)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Konfirmasi, konflik versi dan peninjauan ulang](persetujuan.md)
