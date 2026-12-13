[Indeks](../README.md) / Radar Evakuasi

# Pemilihan gunung, filter dan detail warga

## Alur dan data

`GET /api/operator/radar/overview` memuat daftar gunung. `GET /api/operator/radar/:volcanoCode` mengembalikan detail sesuai akses. `mergeVolcanoSelectorList` menggabungkan pilihan, `filterOperatorPins` menerapkan filter. Peta merender label wilayah dan pin. Panel membuka detail pin terpilih.

## Aturan dan batasan

`evaluateEmergencyMobility` memeriksa perpindahan minimal 300 m dan pertambahan jarak radial minimal 150 m pada cabang bergerak menjauh. `classifySignalFreshness` memakai batas 900 detik. Klasifikasi pergerakan bukan bukti evakuasi selesai.

## Cara memeriksa

Uji mobility.test.ts dan operator-radar.test.ts dengan umur sinyal 900 dan 901 detik. Ubah pilihan gunung lalu filter kerentanan. Pastikan panel tidak terus menampilkan pin dari pilihan lama.

## Fungsi utama

```ts
export function evaluateEmergencyMobility(
  input: EvaluateMobilityInput,
): EvaluateMobilityResult

export async function fetchOperatorRadarVolcano(volcanoCode: string): Promise<
  | { ok: true; data: OperatorVolcanoRadarResponse }
  | { ok: false; status: number; message: string }
>
```

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorRadarView.tsx`](../../../apps/web/src/components/operator/OperatorRadarView.tsx)
- [`apps/web/src/components/operator/OperatorRadarMap.tsx`](../../../apps/web/src/components/operator/OperatorRadarMap.tsx)
- [`apps/web/src/components/operator/OperatorPinDetailPanel.tsx`](../../../apps/web/src/components/operator/OperatorPinDetailPanel.tsx)
- [`apps/web/src/lib/operator-radar.ts`](../../../apps/web/src/lib/operator-radar.ts) → [`mergeVolcanoSelectorList`](../../../apps/web/src/lib/operator-radar.ts#L206), [`filterOperatorPins`](../../../apps/web/src/lib/operator-radar.ts#L271), [`volcanoCode`](../../../apps/web/src/lib/operator-radar.ts#L456), [`fetchOperatorRadarVolcano`](../../../apps/web/src/lib/operator-radar.ts#L658)
- [`apps/web/src/lib/operator-villages.ts`](../../../apps/web/src/lib/operator-villages.ts)
- [`apps/api/src/routes/operator/radar.ts`](../../../apps/api/src/routes/operator/radar.ts)
- [`apps/api/src/routes/citizen/mobility.ts`](../../../apps/api/src/routes/citizen/mobility.ts) → [`evaluateEmergencyMobility`](../../../apps/api/src/routes/citizen/mobility.ts#L45), [`classifySignalFreshness`](../../../apps/api/src/routes/citizen/mobility.ts#L111)

[Spesifikasi terkait](../../radar_evakuasi/radar-evakuasi-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Kunci privasi radar](akses-koordinat.md)
