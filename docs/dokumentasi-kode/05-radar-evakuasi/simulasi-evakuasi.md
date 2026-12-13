[Indeks](../README.md) / Radar Evakuasi

# Latihan evakuasi dan penghentian

## Alur dan data

Admin membuat EvacuationDrill melalui `POST /api/operator/drills` dengan `volcano_code` dan `duration_minutes` 5, 10 atau 15. `POST /api/operator/drills/:id/stop` menghentikan latihan. Periksa kondisi radar setelah latihan berakhir.

## Aturan dan batasan

mode bawaan real. Untuk fixture pilih simulated secara eksplisit, `simulated_count` 4–30 dan `broadcast_all` false. Gunakan transport notifikasi tiruan. Latihan tidak boleh mengubah Volcano.`statusLevel`. Tampilkan “SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA”.

## Cara memeriksa

Jalankan radar-drills.test.ts. Uji operator non-admin, durasi tidak valid, penghentian dan waktu habis. Bandingkan level sebelum dan setelah serta kembalinya kunci privasi. Jangan memulai latihan di lingkungan bersama untuk pengujian ini.

## Fungsi utama

```ts
export async function startOperatorDrill(input: {
  volcano_code: string;
  duration_minutes: 5 | 10 | 15;
  mode?: DrillParticipantMode;
  simulated_count?: number;
  broadcast_all?: boolean;
}): Promise<{ ok: true; drillId: string } | { ok: false; message: string }>
```

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorDrillModal.tsx`](../../../apps/web/src/components/operator/OperatorDrillModal.tsx)
- [`apps/web/src/lib/operator-radar.ts`](../../../apps/web/src/lib/operator-radar.ts) → [`startOperatorDrill`](../../../apps/web/src/lib/operator-radar.ts#L725)
- [`apps/api/src/routes/operator/drills.ts`](../../../apps/api/src/routes/operator/drills.ts)
- [`apps/api/src/routes/operator/radar-store.ts`](../../../apps/api/src/routes/operator/radar-store.ts)
- [`apps/web/src/components/shared/DrillWarningRibbon.tsx`](../../../apps/web/src/components/shared/DrillWarningRibbon.tsx)
- [`apps/web/src/lib/emergency-alarm.ts`](../../../apps/web/src/lib/emergency-alarm.ts)

[Spesifikasi terkait](../../radar_evakuasi/radar-evakuasi-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
