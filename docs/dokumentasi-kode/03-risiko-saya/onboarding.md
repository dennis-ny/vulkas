[Indeks](../README.md) / Risiko Saya

# Persetujuan dan profil awal

## Alur dan data

`GET /api/citizen/me` memuat keadaan perangkat. Layar awal meminta persetujuan dan pilihan kerentanan. `POST /api/citizen/profile` memvalidasi consent dan vulnerability sebelum menyimpan CitizenDevice.

## Aturan dan batasan

`profileBodySchema` mewajibkan consent bernilai true. Kategori bawaan general. Persetujuan profil dan izin GPS browser adalah dua keputusan terpisah. Sesuaikan pilihan dengan validator bersama.

## Cara memeriksa

Dalam profil browser baru, tolak persetujuan lalu coba lagi memakai profil uji. Permintaan tanpa persetujuan harus gagal. Muat ulang untuk memeriksa pemulihan sesi.

## Fungsi utama

```ts
export async function saveCitizenProfile(input: {
  consent: true;
  vulnerability: VulnerabilityCategory;
}): Promise<{ ok: true; data: CitizenProfileResponse } | { ok: false; message: string }>
```

## Lokasi implementasi

- [`apps/web/src/components/radar/CitizenPortalApp.tsx`](../../../apps/web/src/components/radar/CitizenPortalApp.tsx)
- [`apps/web/src/components/radar/CitizenOnboardingScreen.tsx`](../../../apps/web/src/components/radar/CitizenOnboardingScreen.tsx)
- [`apps/web/src/components/radar/VulnerabilityPicker.tsx`](../../../apps/web/src/components/radar/VulnerabilityPicker.tsx)
- [`apps/web/src/lib/citizen-api.ts`](../../../apps/web/src/lib/citizen-api.ts) → [`saveCitizenProfile`](../../../apps/web/src/lib/citizen-api.ts#L227)
- [`apps/api/src/routes/citizen/routes.ts`](../../../apps/api/src/routes/citizen/routes.ts) → [`profileBodySchema`](../../../apps/api/src/routes/citizen/routes.ts#L40)

[Spesifikasi terkait](../../radar_evakuasi/radar-evakuasi-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Lokasi, kerentanan dan penghapusan data](lokasi-dan-profil.md)
