[Indeks](../README.md) / Risiko Saya

# Lokasi, kerentanan dan penghapusan data

## Alur dan data

`shouldSendAdaptiveLocation` membantu menentukan kapan posisi perlu dikirim. `POST /api/citizen/location` menerima lat, lng dan `accuracy_m` opsional. Profil dapat diperbarui lewat /profile. `DELETE /api/citizen/data` digunakan untuk permintaan penghapusan data perangkat.

## Aturan dan batasan

Periksa timestamp lokasi dan akurasi sebelum memakai marker. GPS ditolak, akurasi buruk dan sinyal lama memerlukan penanganan berbeda. Jangan memasukkan posisi pengguna ke log debug atau tangkapan layar dokumentasi.

## Cara memeriksa

Gunakan lokasi sintetis. Uji koordinat di luar batas, GPS mati, perubahan kerentanan dan pemuatan ulang. Uji penghapusan hanya dengan perangkat dan database sekali pakai.

## Fungsi utama

```ts
export async function submitCitizenLocation(input: {
  lat: number;
  lng: number;
  accuracy_m?: number;
}): Promise<
  { ok: true; data: CitizenLocationResponse } | { ok: false; message: string }
>
```

## Lokasi implementasi

- [`apps/web/src/components/radar/CitizenProfileSheet.tsx`](../../../apps/web/src/components/radar/CitizenProfileSheet.tsx)
- [`apps/web/src/components/radar/CitizenReconfirmSheet.tsx`](../../../apps/web/src/components/radar/CitizenReconfirmSheet.tsx)
- [`apps/web/src/lib/radar-map-geo.ts`](../../../apps/web/src/lib/radar-map-geo.ts) → [`shouldSendAdaptiveLocation`](../../../apps/web/src/lib/radar-map-geo.ts#L176)
- [`apps/web/src/lib/citizen-api.ts`](../../../apps/web/src/lib/citizen-api.ts) → [`submitCitizenLocation`](../../../apps/web/src/lib/citizen-api.ts#L262)
- [`apps/api/src/routes/citizen/routes.ts`](../../../apps/api/src/routes/citizen/routes.ts)
- [`apps/api/src/routes/citizen/store.ts`](../../../apps/api/src/routes/citizen/store.ts)

[Spesifikasi terkait](../../radar_evakuasi/radar-evakuasi-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Peta, radius dan informasi sumber](peta-risiko.md)
