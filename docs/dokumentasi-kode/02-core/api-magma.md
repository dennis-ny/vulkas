[Indeks](../README.md) / Layanan bersama

# Klien MAGMA dan sumber cadangan

## Alur dan data

Klien backend memeriksa konfigurasi `MAGMA_BASE_URL`, `MAGMA_APP_ID`, `MAGMA_SECRET_KEY` dan izin `MAGMA_ALLOW_LOGIN`. `apiV2` menangani jalur terautentikasi. `publicJson` melayani jalur publik. MagmaAuth menyimpan status autentikasi lintas permintaan.

## Aturan dan batasan

`LOGIN_COOLDOWN_MS` membatasi login satu kali per jam. `REQUEST_TIMEOUT_MS` bernilai 12 detik dan `LOGIN_TIMEOUT_MS` 15 detik. Jangan memaksa login ulang. Untuk worker, `fetchLiveOrFallback` membaca contoh koleksi Postman saat kredensial tidak ada. Dengan kredensial, fungsi meneruskan hasil `apiV2` atau error. Layanan 3D punya cabang snapshot terpisah.

## Cara memeriksa

Uji klien dengan mock pada client.test.ts dan snapshot.test.ts. Simulasikan kredensial kosong, timeout dan hasil kosong secara terpisah. Cek metadata sumber dan waktu, jangan menganggap cache yang berhasil dibaca selalu data live.

## Fungsi utama

```ts
export function createMagmaClient(options: MagmaClientOptions = {}): MagmaClient
```

## Indeks endpoint aplikasi

Jalur di bawah milik VULKAS. Browser memakai origin aplikasi. Rute eksternal dibatasi oleh whitelist backend. Nama parameter setelah tanda titik dua diisi dengan ID atau kode yang valid. Buka handler untuk validator dan bentuk respons, lalu cocokkan dengan [kontrak HTTP dan SSE](../../unified_api_contract.md).

| Metode | Jalur aplikasi | Handler |
|---|---|---|
| POST | `/api/operator/auth/login` | [auth.ts](../../../apps/api/src/routes/operator/auth.ts#L111) |
| POST | `/api/operator/auth/logout` | [auth.ts](../../../apps/api/src/routes/operator/auth.ts#L226) |
| GET | `/api/operator/auth/me` | [auth.ts](../../../apps/api/src/routes/operator/auth.ts#L246) |
| GET | `/api/operator/users` | [users.ts](../../../apps/api/src/routes/operator/users.ts#L97) |
| POST | `/api/operator/users` | [users.ts](../../../apps/api/src/routes/operator/users.ts#L104) |
| PATCH | `/api/operator/users/:id` | [users.ts](../../../apps/api/src/routes/operator/users.ts#L152) |
| POST | `/api/operator/drills` | [drills.ts](../../../apps/api/src/routes/operator/drills.ts#L114) |
| POST | `/api/operator/drills/:id/stop` | [drills.ts](../../../apps/api/src/routes/operator/drills.ts#L228) |
| GET | `/api/operator/radar/overview` | [radar.ts](../../../apps/api/src/routes/operator/radar.ts#L139) |
| GET | `/api/operator/radar/:volcanoCode` | [radar.ts](../../../apps/api/src/routes/operator/radar.ts#L214) |
| GET | `/api/operator/recommendations` | [pic.ts](../../../apps/api/src/routes/operator/pic.ts#L294) |
| GET | `/api/operator/recommendations/:id` | [pic.ts](../../../apps/api/src/routes/operator/pic.ts#L310) |
| POST | `/api/operator/assignments/approve-bulk` | [pic.ts](../../../apps/api/src/routes/operator/pic.ts#L351) |
| POST | `/api/operator/assignments/:id/approve` | [pic.ts](../../../apps/api/src/routes/operator/pic.ts#L379) |
| PUT | `/api/operator/assignments/:id` | [pic.ts](../../../apps/api/src/routes/operator/pic.ts#L436) |
| POST | `/api/operator/proposals` | [pic.ts](../../../apps/api/src/routes/operator/pic.ts#L518) |
| GET | `/api/operator/workload` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L333) |
| GET | `/api/operator/agencies` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L379) |
| POST | `/api/operator/agencies` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L384) |
| PATCH | `/api/operator/agencies/:id` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L423) |
| DELETE | `/api/operator/agencies/:id` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L476) |
| GET | `/api/operator/system-status` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L514) |
| GET | `/api/operator/export.csv` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L538) |
| GET | `/api/operator/export.json` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L561) |
| GET | `/api/operator/share-text` | [pic-ops.ts](../../../apps/api/src/routes/operator/pic-ops.ts#L585) |
| GET | `/api/citizen/push-key` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L210) |
| GET | `/api/citizen/me` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L218) |
| POST | `/api/citizen/profile` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L261) |
| POST | `/api/citizen/location` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L315) |
| POST | `/api/citizen/emergency-response` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L482) |
| POST | `/api/citizen/push-subscribe` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L597) |
| DELETE | `/api/citizen/push-subscribe` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L660) |
| DELETE | `/api/citizen/data` | [routes.ts](../../../apps/api/src/routes/citizen/routes.ts#L682) |
| POST | `/api/circles` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L253) |
| POST | `/api/circles/join` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L318) |
| GET | `/api/circles/me` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L453) |
| POST | `/api/circles/me/clear` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L533) |
| GET | `/api/circles/invite` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L601) |
| POST | `/api/circles/join-requests/:id/approve` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L625) |
| POST | `/api/circles/join-requests/:id/reject` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L693) |
| POST | `/api/circles/members/:id/promote` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L726) |
| POST | `/api/circles/members/:id/remove` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L759) |
| DELETE | `/api/circles/membership` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L799) |
| POST | `/api/circles/rotate-code` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L828) |
| DELETE | `/api/circles/current` | [routes.ts](../../../apps/api/src/routes/circles/routes.ts#L863) |
| POST | `/api/circles/location` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L494) |
| POST | `/api/circles/checkin` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L543) |
| POST | `/api/circles/safety-status` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L622) |
| GET | `/api/circles/pins` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L657) |
| POST | `/api/circles/pins` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L674) |
| PATCH | `/api/circles/pins/:id` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L719) |
| DELETE | `/api/circles/pins/:id` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L768) |
| GET | `/api/circles/state` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L795) |
| GET | `/api/circles/share-text` | [state-routes.ts](../../../apps/api/src/routes/circles/state-routes.ts#L817) |
| GET | `/api/public/risk` | [risk.ts](../../../apps/api/src/routes/public/risk.ts#L137) |
| GET | `/api/public/recommendations` | [recommendations.ts](../../../apps/api/src/routes/public/recommendations.ts#L46) |
| GET | `/api/public/recommendations/:id` | [recommendations.ts](../../../apps/api/src/routes/public/recommendations.ts#L99) |
| GET | `/api/events/citizen` | [routes.ts](../../../apps/api/src/events/routes.ts#L56) |
| GET | `/api/events/operator` | [routes.ts](../../../apps/api/src/events/routes.ts#L143) |
| GET | `/api/volcano3d/status` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L44) |
| GET | `/api/volcano3d/volcanoes` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L49) |
| GET | `/api/volcano3d/volcano/:code` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L54) |
| GET | `/api/volcano3d/history/:code` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L60) |
| GET | `/api/volcano3d/visual/:code` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L70) |
| GET | `/api/volcano3d/helicorder/:code` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L76) |
| GET | `/api/volcano3d/helicorder-detail/:scnl` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L82) |
| GET | `/api/volcano3d/location` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L88) |
| GET | `/api/volcano3d/weather/:code` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L94) |
| GET | `/api/volcano3d/dem/:z/:x/:yFile` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L100) |
| GET | `/api/volcano3d/wms` | [routes.ts](../../../apps/api/src/volcano3d/routes.ts#L115) |
| GET | `/api/health` | [app.ts](../../../apps/api/src/app.ts#L45) |

## Lokasi implementasi

- [`apps/api/src/magma/client.ts`](../../../apps/api/src/magma/client.ts) → [`LOGIN_COOLDOWN_MS`](../../../apps/api/src/magma/client.ts#L9), [`REQUEST_TIMEOUT_MS`](../../../apps/api/src/magma/client.ts#L10), [`LOGIN_TIMEOUT_MS`](../../../apps/api/src/magma/client.ts#L11), [`createMagmaClient`](../../../apps/api/src/magma/client.ts#L181), [`apiV2`](../../../apps/api/src/magma/client.ts#L630), [`publicJson`](../../../apps/api/src/magma/client.ts#L661)
- [`apps/api/src/magma/store.ts`](../../../apps/api/src/magma/store.ts)
- [`apps/api/src/magma/whitelist.ts`](../../../apps/api/src/magma/whitelist.ts)
- [`apps/api/src/magma/snapshot.ts`](../../../apps/api/src/magma/snapshot.ts)
- [`apps/api/src/magma/sources.ts`](../../../apps/api/src/magma/sources.ts)
- [`apps/api/src/worker/sync-worker.ts`](../../../apps/api/src/worker/sync-worker.ts) → [`fetchLiveOrFallback`](../../../apps/api/src/worker/sync-worker.ts#L226)
- [`apps/api/src/volcano3d/service.ts`](../../../apps/api/src/volcano3d/service.ts)

[Spesifikasi terkait](../../tech_stack_dan_container.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Sinkronisasi dan retensi](background-worker.md)
