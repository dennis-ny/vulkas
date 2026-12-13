[Indeks](../README.md) / Lingkar Keluarga

# Check-in dan laporan kondisi

## Alur dan data

`POST /api/circles/checkin` membedakan type gps dan pin. Jalur pertama memakai koordinat dan jalur kedua merujuk titik tetap. `POST /api/circles/safety-status` menerima `member_id` dan status. `GET /state` memuat hasil untuk tampilan anggota.

## Aturan dan batasan

Pisahkan waktu laporan kondisi dari waktu lokasi. SafetyStatus merupakan laporan manusia. Telusuri layar detail dan simulasi sebelum mengubah tampilan latihan. Jangan mengubah level resmi dari aksi anggota.

## Cara memeriksa

Uji check-in GPS, titik yang sudah dihapus dan `member_id` dari kelompok lain. Pastikan input yang tidak berhak ditolak dan status lama tidak ditampilkan sebagai laporan terkini.

## Fungsi utama

```ts
export async function submitCircleCheckin(
  payload: CircleCheckinPayload,
): Promise<{ ok: true; queued?: boolean } | { ok: false; message: string }>

export async function submitCircleSafetyStatus(input: {
  member_id: string;
  status: "safe" | "evacuating" | "need_help";
}): Promise<
  | {
      ok: true;
      queued?: boolean;
      data: {
        member_id: string;
        status: "safe" | "evacuating" | "need_help";
        label: string;
        reported_by: string;
        created_at: string;
      };
    }
  | { ok: false; message: string }
>
```

## Bentuk data masuk

Contoh menggunakan ID pin fiktif milik lingkar uji

```json
{"type":"pin","pin_id":"pin-contoh"}
```

Untuk `type: gps`, kirim `lat`, `lng`, `recorded_at` dalam ISO 8601 dengan zona waktu, serta `accuracy_m` bila tersedia. Field waktu juga dibutuhkan pada jalur pembaruan lokasi lingkar. Periksa `validateRecordedAt` jika pengiriman tertunda saat offline.

## Lokasi implementasi

- [`apps/web/src/components/circle/CircleCheckinAndStatusScreens.tsx`](../../../apps/web/src/components/circle/CircleCheckinAndStatusScreens.tsx)
- [`apps/web/src/components/circle/CircleDetailAndSimScreens.tsx`](../../../apps/web/src/components/circle/CircleDetailAndSimScreens.tsx)
- [`apps/web/src/lib/circle-api.ts`](../../../apps/web/src/lib/circle-api.ts) → [`submitCircleCheckin`](../../../apps/web/src/lib/circle-api.ts#L741), [`submitCircleSafetyStatus`](../../../apps/web/src/lib/circle-api.ts#L776)
- [`apps/api/src/routes/circles/state-routes.ts`](../../../apps/api/src/routes/circles/state-routes.ts)
- [`apps/api/src/routes/circles/state-store.ts`](../../../apps/api/src/routes/circles/state-store.ts)

[Spesifikasi terkait](../../lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
