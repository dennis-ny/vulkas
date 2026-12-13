[Indeks](../README.md) / Roadmap pengembangan

# Progres, penyelesaian dan dampak pada kuota

> Rancangan awal sebelum implementasi. Lihat [portal instansi](../06-rekomendasi-pic/portal-instansi.md) untuk perilaku setelah migrasi.

## Kondisi awal

Beban awal berasal dari penugasan utama untuk rekomendasi aktif. Pengarsipan sumber mengurangi hitungan. Belum ada siklus pelaporan progres atau penyelesaian oleh instansi.

## Keputusan yang perlu dibahas

Bandingkan dua ukuran untuk rancangan mendatang, yaitu usulan menunggu konfirmasi dan tugas yang diterima tetapi belum selesai. Tentukan awal pengukuran target waktu, penanggung jawab verifikasi dan kebijakan ketika laporan VAR diperbarui.

## Skenario evaluasi

Evaluasi contoh satu tugas diterima, dua menunggu dan satu selesai. Tentukan hasil yang disepakati untuk kapasitas dan penugasan lintas instansi sebelum mengubah perhitungan atau membuat migrasi.

## Kode yang perlu ditinjau

- [`apps/api/src/routes/operator/pic-ops-store.ts`](../../../apps/api/src/routes/operator/pic-ops-store.ts)
- [`apps/api/src/worker/storage.ts`](../../../apps/api/src/worker/storage.ts)
- [`apps/web/src/components/operator/OperatorPicWorkloadView.tsx`](../../../apps/web/src/components/operator/OperatorPicWorkloadView.tsx)

[Spesifikasi terkait](../../fitur_tambahan.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
