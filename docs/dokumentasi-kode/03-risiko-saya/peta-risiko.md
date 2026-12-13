[Indeks](../README.md) / Risiko Saya

# Peta, radius dan informasi sumber

## Alur dan data

`POST /api/citizen/location` menggunakan `buildCitizenRiskProfile` untuk menghasilkan `risk_profile` dan informasi darurat. Jalur publik `GET /api/public/risk?lat=…&lng=…` memiliki pembentuk profil tersendiri, `buildRiskProfile`. `buildPrimaryRadiusGeoJson` serta `buildSectorZonesGeoJson` mengubah radius dan sektor menjadi geometri peta. `fetchVolcanoMapDetail` membaca `GET /api/volcano3d/volcano/:code` untuk detail peta.

## Aturan dan batasan

Cache geohazard berbasis grid memiliki TTL 24 jam dan umur pembersihan 7 hari. Ambang label lokasi lama 15 menit. Pertahankan satuan km dan urutan GeoJSON [lng, lat]. Ketiadaan radius tidak membuktikan kondisi wilayah.

## Cara memeriksa

Uji titik di dua sisi radius dan kasus sektor kosong melalui radar-map-geo.test.ts serta risk-engine.test.ts. Periksa label waktu, sumber dan disclaimer. Jangan menyimpulkan status keselamatan dari warna.

## Fungsi utama

```ts
export function buildCitizenRiskProfile(input: {
  lat: number;
  lng: number;
  volcanoes: readonly VolcanoCacheRecord[];
  geohazardPayload: Record<string, unknown> | null;
}): CitizenRiskProfile

export function buildPrimaryRadiusGeoJson(
  summitLng: number,
  summitLat: number,
  primaryRadiusKm: number | null,
): GeoJsonFeatureCollection
```

## Permintaan dari perangkat uji

```mermaid
flowchart TD
    A[Profil dengan persetujuan] --> B[Lokasi perangkat]
    B --> C[POST /api/citizen/location]
    C --> D[Profil risiko dan keadaan darurat]
    D --> E[Gunung terpilih]
    E --> F[Detail gunung dari layanan 3D]
    F --> G[Radius dan sektor pada peta]
```

Contoh badan permintaan lokasi sintetis setelah sesi perangkat terbentuk

```json
{"lat":-7.5,"lng":110.4,"accuracy_m":25}
```

Klien membaca `risk_profile` dan `active_emergency`. Jika server menjawab 401, periksa sesi dan persetujuan perangkat. Jika 400, validasi koordinat dan satuan akurasi.

## Lokasi implementasi

- [`apps/web/src/components/radar/CitizenMyRiskMap.tsx`](../../../apps/web/src/components/radar/CitizenMyRiskMap.tsx)
- [`apps/web/src/components/radar/CitizenMyRiskView.tsx`](../../../apps/web/src/components/radar/CitizenMyRiskView.tsx)
- [`apps/web/src/lib/radar-map-geo.ts`](../../../apps/web/src/lib/radar-map-geo.ts) → [`buildPrimaryRadiusGeoJson`](../../../apps/web/src/lib/radar-map-geo.ts#L61), [`buildSectorZonesGeoJson`](../../../apps/web/src/lib/radar-map-geo.ts#L89), [`fetchVolcanoMapDetail`](../../../apps/web/src/lib/radar-map-geo.ts#L227)
- [`apps/api/src/routes/citizen/risk.ts`](../../../apps/api/src/routes/citizen/risk.ts) → [`buildCitizenRiskProfile`](../../../apps/api/src/routes/citizen/risk.ts#L143)
- [`apps/api/src/routes/citizen/routes.ts`](../../../apps/api/src/routes/citizen/routes.ts)
- [`apps/api/src/risk/risk-engine.ts`](../../../apps/api/src/risk/risk-engine.ts) → [`buildRiskProfile`](../../../apps/api/src/risk/risk-engine.ts#L429)
- [`apps/api/src/risk/geohazard-cache.ts`](../../../apps/api/src/risk/geohazard-cache.ts)
- [`apps/api/src/routes/public/risk.ts`](../../../apps/api/src/routes/public/risk.ts)

[Spesifikasi terkait](../../radar_evakuasi/radar-evakuasi-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Alarm dan laporan warga](alarm-darurat.md)
