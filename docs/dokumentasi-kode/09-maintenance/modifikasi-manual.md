[Indeks](../README.md) / Pemeliharaan

# Panduan menemukan pengaturan

## Alur dan data

Cari simbol menggunakan pencarian editor atau rg -n dari root. Ikuti pembacaan variabel sampai titik render atau penyimpanan. Nomor baris pada tautan merupakan posisi pada revisi dokumentasi.

## Aturan dan batasan

Ubah satu parameter dalam satu percobaan. Bedakan konstanta tampilan, konfigurasi server, aturan bisnis dan data resmi. Nilai yang tersimpan di database tidak otomatis dihitung ulang saat kode mapper berubah.

## Cara memeriksa

Bandingkan sebelum dan sesudah memakai fixture sama. Periksa git diff dan git diff --check. Jalankan tes modul yang terpengaruh. Jangan memasukkan .env, output build atau rahasia ke commit.

## Titik perubahan

| Kebutuhan | Cari di kode | Efek yang perlu dicek |
|---|---|---|
| Warna asap | [map3d-engine.ts](../../../apps/web/src/components/volcano3d/map3d-engine.ts) → `const g = Math.round`, `shade`, `const color` | Kontras pada basemap terang dan gelap |
| Jumlah butir | `ASH_LEVELS`, `ASH_PUFFS`, `ASH_PUFFS_LOW_GPU` di engine yang sama | Jumlah geometri dan waktu render |
| Animasi asap | `ASH_RISE_SECONDS`, `ASH_ANIM_INTERVAL_MS` | Durasi naik dan frekuensi pembaruan |
| Transparansi abu | `ash-corridor-fill` → `fill-opacity` | Keterbacaan batas rekomendasi |
| Peta dasar | [map3d-config.ts](../../../apps/web/src/components/volcano3d/map3d-config.ts) → `BASEMAPS` | Atribusi, ketersediaan tile, konsumsi GPU |
| Interval sinkronisasi | `SYNC_INTERVALS_MS`, `PIC_INTERVALS_MS` | Jadwal pengambilan dan antrean |
| Prompt PIC | `PIC_ASSIGNMENT_SYSTEM_PROMPT` | Validasi JSON dan pemilik per poin |
| Prompt ekstraksi | [client.ts](../../../apps/api/src/llm/client.ts) → `REKOMENDASI_SYSTEM_PROMPT` | Kesesuaian zona dengan teks sumber |
| Aturan lokal | `rankAgenciesForItem` dan `computePointKeywordScore` | Perubahan peringkat dan pembagian per poin |
| Kapasitas | Menu instansi admin → `max_capacity` | Beban dan urutan kandidat. Hindari mengedit seed untuk konfigurasi berjalan. |
| Target waktu | `SLA_TARGET_BY_PRIORITY` | Usulan baru dan konsistensi teks ekspor |
| Riwayat PIC | `HISTORY_PREVIEW_SIZE` | Jumlah entri awal dan tombol perluasan |
| Label penugasan | [operator-pic.ts](../../../apps/web/src/lib/operator-pic.ts) → `formatAssignmentStatusText`, `formatAssignmentOriginText` | Status, asal dan terjemahan audit |
| Tema | [global.css](../../../apps/web/src/styles/global.css) | Kontras dan konsistensi antarlayar |

Contoh pencarian dari root

```sh
rg -n 'ASH_PUFFS|ash-corridor-fill|const shade' apps/web/src/components/volcano3d
rg -n 'HISTORY_PREVIEW_SIZE|formatAssignmentStatusText' apps/web/src
rg -n 'PIC_ASSIGNMENT_SYSTEM_PROMPT|SLA_TARGET_BY_PRIORITY' apps/api/src
```

## Lokasi implementasi

- [`apps/web/src/components/volcano3d/map3d-engine.ts`](../../../apps/web/src/components/volcano3d/map3d-engine.ts) → [`ASH_LEVELS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L63), [`ASH_PUFFS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L64), [`ASH_PUFFS_LOW_GPU`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L65), [`ASH_ANIM_INTERVAL_MS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L78), [`ASH_RISE_SECONDS`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L79), [`shade`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1234), [`color`](../../../apps/web/src/components/volcano3d/map3d-engine.ts#L1235)
- [`apps/web/src/components/operator/OperatorPicDetailView.tsx`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx) → [`HISTORY_PREVIEW_SIZE`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx#L56)
- [`apps/api/src/worker/mappers.ts`](../../../apps/api/src/worker/mappers.ts) → [`SLA_TARGET_BY_PRIORITY`](../../../apps/api/src/worker/mappers.ts#L178)
- [`apps/api/src/worker/sync-worker.ts`](../../../apps/api/src/worker/sync-worker.ts) → [`SYNC_INTERVALS_MS`](../../../apps/api/src/worker/sync-worker.ts#L28), [`PIC_INTERVALS_MS`](../../../apps/api/src/worker/sync-worker.ts#L37)
- [`apps/api/src/pic/assignment-engine.ts`](../../../apps/api/src/pic/assignment-engine.ts) → [`PIC_ASSIGNMENT_SYSTEM_PROMPT`](../../../apps/api/src/pic/assignment-engine.ts#L13), [`computePointKeywordScore`](../../../apps/api/src/pic/assignment-engine.ts#L112), [`rankAgenciesForItem`](../../../apps/api/src/pic/assignment-engine.ts#L152)

[Spesifikasi terkait](../../deployment.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Build, gateway dan verifikasi rilis](deployment.md)
