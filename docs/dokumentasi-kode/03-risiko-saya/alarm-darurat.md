[Indeks](../README.md) / Risiko Saya

# Alarm dan laporan warga

## Alur dan data

Event masuk diproses parser sebelum `shouldShowFullScreenAlarm` menentukan tampilan. `startEmergencySiren`, `startEmergencyVibration` dan `startEmergencyWakeLock` mengelola efek perangkat. `POST /api/citizen/emergency-response` membawa `incident_ref` dan status ke CitizenEmergencyState.

## Aturan dan batasan

Pisahkan peristiwa latihan dari kejadian sebenarnya. Gunakan identitas insiden untuk membedakan respons lama. Saat alarm dibersihkan atau komponen dilepas, pastikan efek suara, getaran dan wake lock dihentikan.

## Cara memeriksa

Gunakan emergency-alarm.test.ts dengan event sintetis. Periksa event berulang, event selesai dan perangkat tanpa izin suara. Jangan menguji melalui siaran ke warga.

## Fungsi utama

```ts
export async function submitCitizenEmergencyResponse(input: {
  incident_ref: string;
  status: SafetyStatus;
  lat?: number;
  lng?: number;
  accuracy_m?: number;
}): Promise<
  | { ok: true; data: CitizenEmergencyResponseResult }
  | { ok: false; message: string }
>
```

## Lokasi implementasi

- [`apps/web/src/components/radar/CitizenEmergencyAlarmOverlay.tsx`](../../../apps/web/src/components/radar/CitizenEmergencyAlarmOverlay.tsx)
- [`apps/web/src/components/radar/CitizenReconfirmSheet.tsx`](../../../apps/web/src/components/radar/CitizenReconfirmSheet.tsx)
- [`apps/web/src/lib/emergency-alarm.ts`](../../../apps/web/src/lib/emergency-alarm.ts) → [`shouldShowFullScreenAlarm`](../../../apps/web/src/lib/emergency-alarm.ts#L52), [`startEmergencySiren`](../../../apps/web/src/lib/emergency-alarm.ts#L232), [`startEmergencyVibration`](../../../apps/web/src/lib/emergency-alarm.ts#L369), [`startEmergencyWakeLock`](../../../apps/web/src/lib/emergency-alarm.ts#L416)
- [`apps/web/src/lib/citizen-api.ts`](../../../apps/web/src/lib/citizen-api.ts) → [`submitCitizenEmergencyResponse`](../../../apps/web/src/lib/citizen-api.ts#L298)
- [`apps/api/src/routes/citizen/routes.ts`](../../../apps/api/src/routes/citizen/routes.ts)
- [`apps/api/src/routes/citizen/mobility.ts`](../../../apps/api/src/routes/citizen/mobility.ts)

[Spesifikasi terkait](../../radar_evakuasi/radar-evakuasi-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
