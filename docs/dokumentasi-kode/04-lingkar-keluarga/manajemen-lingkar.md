[Indeks](../README.md) / Lingkar Keluarga

# Membuat lingkar dan mengelola undangan

## Alur dan data

`POST /api/circles` membuat lingkar. `GET /api/circles/me` membaca konteks sesi. Pengelola membuka `GET /api/circles/invite` untuk undangan dan `POST /api/circles/rotate-code` untuk mengganti kode.

## Aturan dan batasan

Circle menyimpan kelompok. Member menghubungkan identitas ke kelompok, CircleSession mengikat akses perangkat. `DELETE /membership` mengakhiri keanggotaan dan `DELETE /current` mempunyai dampak pada lingkar. Jaga kerahasiaan tautan undangan.

## Cara memeriksa

Gunakan dua browser uji. Buat kelompok, putar kode lalu coba kode lama dan baru. Pastikan pengguna di luar kelompok tidak bisa membaca undangan. Hindari penghapusan kelompok tim.

## Fungsi utama

```ts
export async function createCircle(input: {
  circle_name: string;
  nickname: string;
  consent: true;
}): Promise<
  | {
      ok: true;
      data: {
        circle: { id: string; name: string; code: string };
        member: { id: string; nickname: string; role: "admin" };
      };
    }
  | { ok: false; error?: string; message: string }
>
```

## Lokasi implementasi

- [`apps/web/src/components/circle/CircleTabApp.tsx`](../../../apps/web/src/components/circle/CircleTabApp.tsx)
- [`apps/web/src/components/circle/CircleOnboardingScreens.tsx`](../../../apps/web/src/components/circle/CircleOnboardingScreens.tsx)
- [`apps/web/src/components/circle/CircleManagerScreens.tsx`](../../../apps/web/src/components/circle/CircleManagerScreens.tsx)
- [`apps/web/src/pages/join.astro`](../../../apps/web/src/pages/join.astro)
- [`apps/web/src/lib/circle-api.ts`](../../../apps/web/src/lib/circle-api.ts) → [`createCircle`](../../../apps/web/src/lib/circle-api.ts#L197)
- [`apps/api/src/routes/circles/routes.ts`](../../../apps/api/src/routes/circles/routes.ts)

[Spesifikasi terkait](../../lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Permintaan bergabung dan wewenang pengelola](manajemen-anggota.md)
