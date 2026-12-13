[Indeks](../README.md) / Lingkar Keluarga

# Permintaan bergabung dan wewenang pengelola

## Alur dan data

`POST /api/circles/join` mengirim permintaan. `GET /me` pada prefix yang sama membedakan anonymous, pending, active, rejected, expired dan revoked. Pengelola memakai `POST /join-requests/:id/approve` atau /reject.

## Aturan dan batasan

Periksa JoinRequest.`expiresAt`, sesi pemohon dan lingkar pengelola. `POST /members/:id/promote` dan /remove mengatur keanggotaan. Pembersihan permintaan terjadwal setiap 15 menit. Melewati waktu kedaluwarsa dapat terlihat sebelum pembersihan.

## Cara memeriksa

Jalankan approval-admin.test.ts. Uji dua lingkar berbeda, persetujuan ganda, penolakan dan pencabutan. Pastikan anggota biasa tidak dapat memakai tindakan pengelola.

## Fungsi utama

```ts
export async function joinCircle(input: {
  code: string;
  nickname: string;
  type: "new" | "device_change";
  consent: true;
}): Promise<
  | {
      ok: true;
      circle: { id: string; name: string };
      member: { id: string; nickname: string; role: "admin" | "member" };
    }
  | { ok: false; error?: string; message: string }
>
```

## Jalur anggota baru

```mermaid
flowchart LR
    A[Undangan] --> B[Permintaan bergabung]
    B --> C[Menunggu pengelola]
    C --> D[Disetujui]
    C --> E[Ditolak]
    C --> F[Kedaluwarsa]
    D --> G[Sesi anggota aktif]
```

Kirim `code`, `nickname`, `type` dan `consent: true`. Jenis `new` dipakai untuk pemohon baru, sedangkan `device_change` untuk perpindahan perangkat. Periksa `state` dari sesi setelah tindakan pengelola. Jangan menyimpan kode undangan nyata pada fixture.

## Lokasi implementasi

- [`apps/web/src/components/circle/CircleJoinAndWaitingScreens.tsx`](../../../apps/web/src/components/circle/CircleJoinAndWaitingScreens.tsx)
- [`apps/web/src/components/circle/CircleManagerScreens.tsx`](../../../apps/web/src/components/circle/CircleManagerScreens.tsx)
- [`apps/web/src/components/circle/NicknamePresetPicker.tsx`](../../../apps/web/src/components/circle/NicknamePresetPicker.tsx)
- [`apps/web/src/lib/circle-api.ts`](../../../apps/web/src/lib/circle-api.ts) → [`joinCircle`](../../../apps/web/src/lib/circle-api.ts#L251)
- [`apps/api/src/routes/circles/routes.ts`](../../../apps/api/src/routes/circles/routes.ts)
- [`apps/api/src/routes/circles/store.ts`](../../../apps/api/src/routes/circles/store.ts)
- [`apps/api/src/routes/circles/cleanup.ts`](../../../apps/api/src/routes/circles/cleanup.ts)

[Spesifikasi terkait](../../lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Peta anggota, titik tetap dan penyimpanan offline](pelacakan-lokasi.md)
