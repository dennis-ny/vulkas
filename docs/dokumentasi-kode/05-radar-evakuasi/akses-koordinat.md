[Indeks](../README.md) / Radar Evakuasi

# Kunci privasi radar

## Alur dan data

`isRadarPrivacyLocked` menerima `statusLevel`, `hasVen24h` dan `activeDrill`. Ketika level paling tinggi II, tidak ada VEN 24 jam dan tidak ada latihan aktif, server mengembalikan `privacy_locked` bernilai true serta pins kosong.

## Aturan dan batasan

Pengecekan wajib terjadi sebelum serialisasi koordinat. Filter visual tidak melindungi isi respons. Ketika salah satu syarat berubah, evaluasi ulang otorisasi dan keadaan radar sebelum membaca pin.

## Cara memeriksa

Uji empat fixture dengan sesi operator tiruan. Level II tanpa VEN atau latihan harus kosong. Ulangi dengan VEN, latihan atau level III. Pada kondisi terbuka jumlah pin tetap tergantung data. Pastikan akses anonim ditolak.

## Fungsi utama

```ts
export function isRadarPrivacyLocked(volcano: {
  statusLevel: number;
  hasVen24h: boolean;
  activeDrill: EvacuationDrillRecord | null;
}): boolean
```

## Keputusan server

```mermaid
flowchart TD
    A[Sesi operator valid] --> B{Level I atau II}
    B -->|Tidak| P[Evaluasi pin menurut data tersedia]
    B -->|Ya| C{Ada VEN 24 jam}
    C -->|Ya| P
    C -->|Tidak| D{Latihan aktif}
    D -->|Ya| P
    D -->|Tidak| K[Koordinat dikunci]
```

Potongan respons yang harus diperiksa pada keadaan terkunci

```json
{"privacy_locked":true,"pins":[]}
```

## Lokasi implementasi

- [`apps/api/src/routes/operator/radar-store.ts`](../../../apps/api/src/routes/operator/radar-store.ts) → [`isRadarPrivacyLocked`](../../../apps/api/src/routes/operator/radar-store.ts#L218)
- [`apps/api/src/routes/operator/radar.ts`](../../../apps/api/src/routes/operator/radar.ts)
- [`apps/web/src/components/operator/OperatorRadarView.tsx`](../../../apps/web/src/components/operator/OperatorRadarView.tsx)
- [`apps/web/src/components/operator/OperatorRadarMap.tsx`](../../../apps/web/src/components/operator/OperatorRadarMap.tsx)

[Spesifikasi terkait](../../radar_evakuasi/radar-evakuasi-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Latihan evakuasi dan penghentian](simulasi-evakuasi.md)
