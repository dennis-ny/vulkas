[Indeks](../README.md) / Rekomendasi dan PIC

# Usulan AI, aturan lokal dan permintaan ulang

## Alur dan data

`proposeAssignments` memisahkan prioritas Rendah untuk aturan lokal. Usulan lain dapat masuk batch AI maksimal 10 item dengan timeout bawaan PIC 30 detik. `buildLlmUserPayload` memasukkan kandidat, instansi aktif dan beban. `validatePicProposals` memeriksa keluaran.

## Aturan dan batasan

Jika klien tidak aktif atau hasil tidak dapat digunakan, jalur lokal mengisi usulan. origin llm menunjukkan AI, rules menunjukkan aturan dan operator menunjukkan perubahan manusia. `POST /api/operator/proposals` meminta pemrosesan ulang. Permintaan ulang tidak menjamin AI yang dipilih.

## Cara memeriksa

Uji Rendah dengan AI aktif, respons parsial, model timeout dan instansi nonaktif. Cocokkan origin tiap rekomendasi. Jangan menyimpulkan MAGMA bermasalah hanya karena asal penugasan rules.

## Fungsi utama

```ts
export async function proposeAssignments(
  items: readonly PicAssignmentCandidate[],
  agencies: readonly PicAgency[],
  initialLoads?: ReadonlyMap<string, number> | Record<string, number>,
  options: ProposeAssignmentsOptions = {},
): Promise<PicProposalResult[]>

export function requestOperatorProposals(
  recommendationIds: readonly string[],
  includeApproved = false,
): Promise<PicApiResult<RequestProposalsResponse>>
```

## Contoh permintaan ulang

```json
{"recommendation_ids":["VAR-SMR"],"include_approved":false}
```

Gunakan API tiruan untuk contoh tersebut. Nilai bawaan `include_approved` adalah false. Periksa jumlah yang masuk antrean dan yang dilewati sebelum memuat ulang detail. Hasil akhir perlu diperiksa pada penugasan setelah pemrosesan.

## Lokasi implementasi

- [`apps/api/src/pic/assignment-engine.ts`](../../../apps/api/src/pic/assignment-engine.ts) → [`buildLlmUserPayload`](../../../apps/api/src/pic/assignment-engine.ts#L272), [`proposeAssignments`](../../../apps/api/src/pic/assignment-engine.ts#L303)
- [`apps/api/src/llm/client.ts`](../../../apps/api/src/llm/client.ts) → [`validatePicProposals`](../../../apps/api/src/llm/client.ts#L196)
- [`apps/api/src/routes/operator/pic.ts`](../../../apps/api/src/routes/operator/pic.ts)
- [`apps/web/src/components/operator/OperatorPicReproposeModal.tsx`](../../../apps/web/src/components/operator/OperatorPicReproposeModal.tsx)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`requestOperatorProposals`](../../../apps/web/src/lib/operator-pic.ts#L641)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Daftar, filter dan ekspor](antrean-pic.md)
