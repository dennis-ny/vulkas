[Indeks](../README.md) / Layanan bersama

# Sinkronisasi dan retensi

## Alur dan data

`MAGMA_SYNC_WORKER` mengaktifkan sinkronisasi. `PROPOSAL_WORKER` mengaktifkan pemrosesan usulan di entry point. Periksa kedua flag saat rekomendasi terlihat tetapi belum memiliki PIC. Provider mengambil data, mapper menormalisasi, storage menyimpan dan worker menerbitkan perubahan.

## Aturan dan batasan

`SYNC_INTERVALS_MS` mengatur daftar gunung 15 menit, VAR 60 menit, VEN dan VONA 10 menit, gerakan tanah 30 menit, gempa 10 menit. Jeda bawaan panggilan 3,5 detik. `PIC_INTERVALS_MS` menjadwalkan usulan 1 menit, pembaruan status aktif 1 jam dan pembersihan 24 jam.

## Cara memeriksa

Gunakan sync-worker.test.ts dengan provider tiruan. Ketika daftar gunung kosong, cache lama harus tetap tersedia. Periksa SyncState, waktu `fetchedAt`, jumlah ProposalQueue dan error tersanitasi. Jangan memperpendek jeda MAGMA di bawah 3 detik.

## Fungsi utama

```ts
export function createMagmaSyncWorker(
  options: SyncWorkerOptions = {},
): MagmaSyncWorker
```

## Lokasi implementasi

- [`apps/api/src/index.ts`](../../../apps/api/src/index.ts)
- [`apps/api/src/worker/sync-worker.ts`](../../../apps/api/src/worker/sync-worker.ts) → [`SYNC_INTERVALS_MS`](../../../apps/api/src/worker/sync-worker.ts#L28), [`PIC_INTERVALS_MS`](../../../apps/api/src/worker/sync-worker.ts#L37), [`createMagmaSyncWorker`](../../../apps/api/src/worker/sync-worker.ts#L290)
- [`apps/api/src/worker/mappers.ts`](../../../apps/api/src/worker/mappers.ts)
- [`apps/api/src/worker/storage.ts`](../../../apps/api/src/worker/storage.ts)
- [`apps/api/src/routes/circles/cleanup.ts`](../../../apps/api/src/routes/circles/cleanup.ts)

[Spesifikasi terkait](../../tech_stack_dan_container.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Sesi dan perlindungan endpoint](autentikasi.md)
