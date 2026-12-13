[Indeks](../README.md) / Lingkar Keluarga

# Peta anggota, titik tetap dan penyimpanan offline

## Alur dan data

`POST /api/circles/location` mengirim posisi anggota. `GET /api/circles/state` memuat keadaan kelompok. GET dan `POST /pins` membaca atau membuat titik berlabel. PATCH dan `DELETE /pins/:id` memperbarui atau menghapus titik. `GET /share-text` menyiapkan teks berbagi.

## Aturan dan batasan

Bedakan LastLocation, LocationHistory dan FixedPin. IndexedDB vulkas-circle-offline menyimpan snapshot latest dan lokasi keluar latest-location. `flushCircleOutbox` membedakan sent, retry dan drop. Jangan tampilkan salinan offline sebagai posisi baru.

## Cara memeriksa

Uji circle-offline-store.test.ts dan state-pins.test.ts. Putuskan jaringan pada sesi uji, perbarui lokasi dua kali, sambungkan kembali dan cocokkan posisi terbaru. Periksa bahwa pin lingkar lain tidak terlihat.

## Fungsi utama

```ts
export async function submitCircleLocation(input: {
  lat: number;
  lng: number;
  accuracy_m?: number;
  recorded_at: string;
}): Promise<boolean>

export async function flushCircleOutbox(
  store: CircleOfflineStorageAdapter,
  sendItem: (item: CircleOutboxItem) => Promise<OutboxSendOutcome>,
): Promise<OutboxFlushResult>
```

## Lokasi implementasi

- [`apps/web/src/components/circle/CircleMainMapScreen.tsx`](../../../apps/web/src/components/circle/CircleMainMapScreen.tsx)
- [`apps/web/src/components/circle/CircleMapCanvas.tsx`](../../../apps/web/src/components/circle/CircleMapCanvas.tsx)
- [`apps/web/src/components/circle/CirclePointPickerMap.tsx`](../../../apps/web/src/components/circle/CirclePointPickerMap.tsx)
- [`apps/web/src/components/circle/CircleFixedPinsAndShareScreens.tsx`](../../../apps/web/src/components/circle/CircleFixedPinsAndShareScreens.tsx)
- [`apps/web/src/lib/circle-api.ts`](../../../apps/web/src/lib/circle-api.ts) → [`submitCircleLocation`](../../../apps/web/src/lib/circle-api.ts#L315)
- [`apps/web/src/lib/circle-offline-store.ts`](../../../apps/web/src/lib/circle-offline-store.ts) → [`flushCircleOutbox`](../../../apps/web/src/lib/circle-offline-store.ts#L300)
- [`apps/api/src/routes/circles/state-routes.ts`](../../../apps/api/src/routes/circles/state-routes.ts)
- [`apps/api/src/routes/circles/state-store.ts`](../../../apps/api/src/routes/circles/state-store.ts)

[Spesifikasi terkait](../../lingkar_keluarga/lingkar-aman-keluarga-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Check-in dan laporan kondisi](check-in.md)
