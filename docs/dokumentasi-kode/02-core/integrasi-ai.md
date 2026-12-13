[Indeks](../README.md) / Layanan bersama

# Klien AI dan validasi keluaran

## Alur dan data

Ada dua tujuan pemrosesan. `REKOMENDASI_SYSTEM_PROMPT` membantu ekstraksi zona dari teks. `PIC_ASSIGNMENT_SYSTEM_PROMPT` mengusulkan pembagian instansi. `getLlmClient` menyediakan klien dan `validatePicProposals` memeriksa struktur usulan.

## Aturan dan batasan

Periksa `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`, `LLM_API_KEY` dan `LLM_DAILY_REQUEST_LIMIT` di backend. Default klien 200 permintaan per hari dan timeout umum 20 detik. Jalur PIC mempunyai batas waktunya sendiri. LlmUsage memakai tanggal WIB.

## Cara memeriksa

Uji JSON rusak, instansi tidak valid dan kuota habis dengan llm.test.ts. Cocokkan hasil dengan data sumber. AI tidak boleh menetapkan atau mengubah status resmi.

## Fungsi utama

```ts
export function validatePicProposals(
  batch: readonly PicBatchItem[],
  agencies: readonly PicAgencyOption[],
  raw: unknown,
): Map<string, ValidatedPicProposal>
```

## Lokasi implementasi

- [`apps/api/src/llm/client.ts`](../../../apps/api/src/llm/client.ts) → [`REKOMENDASI_SYSTEM_PROMPT`](../../../apps/api/src/llm/client.ts#L16), [`validatePicProposals`](../../../apps/api/src/llm/client.ts#L196), [`getLlmClient`](../../../apps/api/src/llm/client.ts#L528)
- [`apps/api/src/llm/rekomendasi.ts`](../../../apps/api/src/llm/rekomendasi.ts)
- [`apps/api/src/pic/assignment-engine.ts`](../../../apps/api/src/pic/assignment-engine.ts) → [`PIC_ASSIGNMENT_SYSTEM_PROMPT`](../../../apps/api/src/pic/assignment-engine.ts#L13)

[Spesifikasi terkait](../../tech_stack_dan_container.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Pembaruan melalui SSE](realtime-sse.md)
