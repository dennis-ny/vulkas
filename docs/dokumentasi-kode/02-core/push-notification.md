[Indeks](../README.md) / Layanan bersama

# Notifikasi web dan perangkat

## Alur dan data

Browser memperoleh kunci publik melalui `GET /api/citizen/push-key`. `POST /api/citizen/push-subscribe` mendaftarkan perangkat. DELETE pada jalur yang sama melepaskan langganan. Periksa sw.js untuk penanganan push browser dan jembatan Capacitor untuk perangkat.

## Aturan dan batasan

Konfigurasi VAPID untuk web terpisah dari kredensial FCM. Rahasia privat tetap di backend. Saat izin ditolak, jangan memaksa prompt berulang. Periksa izin OS dan konteks aman browser.

## Cara memeriksa

Jalankan vapid.test.ts memakai data uji. Uji izin ditolak dan unsubscribe dengan perangkat pengembangan. Jangan memicu pengiriman darurat ke pelanggan produksi.

## Fungsi utama

```ts
export function buildEmergencyPushPayload(
  input: EmergencyPushInput,
): EmergencyPushPayload
```

## Lokasi implementasi

- [`apps/api/src/push/vapid.ts`](../../../apps/api/src/push/vapid.ts) → [`buildEmergencyPushPayload`](../../../apps/api/src/push/vapid.ts#L171)
- [`apps/api/src/push/fcm.ts`](../../../apps/api/src/push/fcm.ts)
- [`apps/api/src/routes/citizen/routes.ts`](../../../apps/api/src/routes/citizen/routes.ts)
- [`apps/web/public/sw.js`](../../../apps/web/public/sw.js)
- [`apps/web/src/lib/capacitor-bridge.ts`](../../../apps/web/src/lib/capacitor-bridge.ts)
- [`apps/web/src/lib/pwa.ts`](../../../apps/web/src/lib/pwa.ts)

[Spesifikasi terkait](../../tech_stack_dan_container.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
