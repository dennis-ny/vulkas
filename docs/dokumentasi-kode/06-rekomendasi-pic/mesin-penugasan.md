[Indeks](../README.md) / Rekomendasi dan PIC

# Pemilihan PIC dan pemilik tiap poin

## Alur dan data

`assignSingleLocally` memakai `rankAgenciesForItem` untuk mengurutkan instansi aktif. Skor akhir = match − 6 × load / max(1, capacity) − 0,4 × load. Saat sama, skor kecocokan lalu ID menjadi pembeda. Peringkat pertama menjadi PIC utama.

## Aturan dan batasan

Ambil maksimal dua pendukung dengan kecocokan positif. Bila tidak ada dan tersedia kandidat lain, ambil peringkat kedua. Untuk setiap poin, `computePointKeywordScore` menilai kata kunci semua kandidat. Jika tidak cocok, PIC utama menjadi pilihan awal. Pemilik poin bisa berbeda dari PIC utama.

## Cara memeriksa

Gunakan assignment-engine.test.ts. Untuk match 10, load 5 dan kapasitas 10, skor akhir 5. Uji pula dua instansi dengan skor seri dan satu poin tanpa kata kunci. Periksa urutan `pointOwners` terhadap `recommendationPts`.

## Fungsi utama

```ts
export function assignSingleLocally(
  item: PicAssignmentCandidate,
  activeAgencies: readonly PicAgency[],
  loads: Map<string, number>,
): PicProposalResult | null
```

## Lokasi implementasi

- [`apps/api/src/pic/assignment-engine.ts`](../../../apps/api/src/pic/assignment-engine.ts) → [`computePointKeywordScore`](../../../apps/api/src/pic/assignment-engine.ts#L112), [`rankAgenciesForItem`](../../../apps/api/src/pic/assignment-engine.ts#L152), [`assignSingleLocally`](../../../apps/api/src/pic/assignment-engine.ts#L185), [`pointOwners`](../../../apps/api/src/pic/assignment-engine.ts#L213)
- [`apps/api/src/worker/mappers.ts`](../../../apps/api/src/worker/mappers.ts) → [`recommendationPts`](../../../apps/api/src/worker/mappers.ts#L308)
- [`apps/api/src/worker/storage.ts`](../../../apps/api/src/worker/storage.ts)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Usulan AI, aturan lokal dan permintaan ulang](ai-dan-fallback.md)
