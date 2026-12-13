[Indeks](../README.md) / Layanan bersama

# Pembaruan melalui SSE

## Alur dan data

Worker atau aksi aplikasi menerbitkan event ke hub. `GET /api/events/citizen` dan `GET /api/events/operator` membuka aliran sesuai konteks. Parser klien membaca tipe dan isi event sebelum memperbarui layar.

## Aturan dan batasan

Bedakan aliran peristiwa dari pemuatan data awal. Periksa pemilihan penerima di routes.ts dan pembersihan pelanggan saat koneksi ditutup. Jangan menyertakan lokasi pribadi pada aliran yang tidak berwenang.

## Cara memeriksa

Jalankan sse.test.ts. Buka koneksi uji, kirim event sintetis dan tutup tab. Periksa penerima, jumlah event dan pembersihan koneksi. Bila pesan tertunda, periksa buffering proxy.

## Fungsi utama

```ts
export function createSseBroadcastHub(): SseBroadcastHub
```

## Lokasi implementasi

- [`apps/api/src/events/hub.ts`](../../../apps/api/src/events/hub.ts) → [`createSseBroadcastHub`](../../../apps/api/src/events/hub.ts#L77)
- [`apps/api/src/events/routes.ts`](../../../apps/api/src/events/routes.ts)
- [`apps/api/src/worker/sync-worker.ts`](../../../apps/api/src/worker/sync-worker.ts)
- [`apps/api/src/routes/circles/cleanup.ts`](../../../apps/api/src/routes/circles/cleanup.ts)
- [`apps/web/src/lib/emergency-alarm.ts`](../../../apps/web/src/lib/emergency-alarm.ts)

[Spesifikasi terkait](../../tech_stack_dan_container.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Notifikasi web dan perangkat](push-notification.md)
