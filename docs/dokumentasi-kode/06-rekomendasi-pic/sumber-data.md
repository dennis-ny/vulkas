[Indeks](../README.md) / Rekomendasi dan PIC

# Dari MAGMA ke antrean PIC

## Alur dan data

Provider membaca /api/v2/volcano/var, /api/v2/volcano/ven, /api/v2/ground-movement dan /api/v2/earthquake-tsunami. Mapper membentuk ID VAR-{kode}, VEN-{id}, GT-{id} dan GEMPA-{id}. Penyimpanan memeriksa `contentHash` terhadap `basedOnHash` untuk mendeteksi perubahan.

## Aturan dan batasan

VAR untuk gunung yang sama memakai ID tetap. `refreshCurrentFlags` mempertahankan VAR aktif dan mengarsipkan kategori lain setelah lebih dari 30 hari dari `publishedAt`. `purgeRetention` menghapus rekomendasi nonaktif yang terbit lebih dari 180 hari lalu. Hilang dari satu respons tidak langsung menghapus baris atau menulis ke MAGMA.

## Cara memeriksa

Bandingkan `GET /api/public/recommendations` dengan `GET /api/operator/recommendations` memakai sesi uji dan filter sepadan. Periksa `isCurrent`, tanggal terbit, hash dan ProposalQueue. Respons Map 3D tidak menunjukkan isi tabel PIC.

## Fungsi utama

```ts
export function computeRecommendationHash(parts: {
  category: string;
  officialStatus: string;
  title: string;
  location: string;
  recommendationText: string;
}): string

export function computeVarPriority(statusLevel: number): WorkPriority
```

## Menelusuri satu laporan VAR

```mermaid
flowchart TD
    A[Job VAR] --> B{Kredensial tersedia}
    B -->|Ya| C[API MAGMA]
    B -->|Tidak| D[Contoh koleksi Postman]
    C --> E{Ada baris}
    D --> E
    E -->|Tidak| F[Job gagal dan cache lama dipertahankan]
    E -->|Ya| G[mapVarToRecommendation]
    G --> H[Penyimpanan dan perbandingan hash]
    H --> I[Evaluasi usulan atau tinjau ulang]
```

Lihat [pemeriksaan respons kosong](../../../apps/api/src/worker/sync-worker.ts#L491). Jika daftar VAR kosong, worker tidak langsung memuat snapshot sebagai pengganti. Bila belum ada data lama, antrean dapat tetap kosong. Status resmi Level I, II, III dan IV dipetakan oleh `computeVarPriority` ke prioritas internal Rendah, Sedang, Tinggi dan Kritis.

## Lokasi implementasi

- [`apps/api/src/worker/sync-worker.ts`](../../../apps/api/src/worker/sync-worker.ts) → [`refreshCurrentFlags`](../../../apps/api/src/worker/sync-worker.ts#L735), [`purgeRetention`](../../../apps/api/src/worker/sync-worker.ts#L752)
- [`apps/api/src/worker/mappers.ts`](../../../apps/api/src/worker/mappers.ts) → [`computeRecommendationHash`](../../../apps/api/src/worker/mappers.ts#L161), [`computeVarPriority`](../../../apps/api/src/worker/mappers.ts#L189), [`publishedAt`](../../../apps/api/src/worker/mappers.ts#L309)
- [`apps/api/src/worker/storage.ts`](../../../apps/api/src/worker/storage.ts)
- [`apps/api/src/routes/public/recommendations.ts`](../../../apps/api/src/routes/public/recommendations.ts)
- [`apps/api/src/routes/operator/pic-store.ts`](../../../apps/api/src/routes/operator/pic-store.ts)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Pemilihan PIC dan pemilik tiap poin](mesin-penugasan.md)
