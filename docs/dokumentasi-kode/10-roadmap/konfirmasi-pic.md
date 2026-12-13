[Indeks](../README.md) / Roadmap pengembangan

# Konfirmasi penerimaan oleh instansi

> Rancangan awal sebelum implementasi. Lihat [portal instansi](../06-rekomendasi-pic/portal-instansi.md) untuk perilaku setelah migrasi.

## Kondisi awal

Persetujuan awal merekam keputusan operator. Belum ada bukti penerimaan oleh instansi dari status approved. Ringkasan yang disalin juga tidak membuktikan pesan telah dibaca.

## Keputusan yang perlu dibahas

Diskusikan pemisahan pengusulan, persetujuan operator dan penerimaan instansi. Tentukan siapa boleh mengembalikan tugas, bagaimana perubahan rekomendasi membatalkan konfirmasi lama dan apakah setiap pendukung perlu mengonfirmasi.

## Skenario evaluasi

Sebelum implementasi, sepakati perilaku dua petugas yang merespons bersamaan, perubahan versi sebelum penerimaan dan pergantian PIC. Pastikan riwayat dapat membedakan aktor pada tiap keputusan.

## Kode yang perlu ditinjau

- [`apps/api/src/routes/operator/pic.ts`](../../../apps/api/src/routes/operator/pic.ts)
- [`apps/api/src/routes/operator/pic-store.ts`](../../../apps/api/src/routes/operator/pic-store.ts)
- [`apps/web/src/components/operator/OperatorPicDetailView.tsx`](../../../apps/web/src/components/operator/OperatorPicDetailView.tsx)

[Spesifikasi terkait](../../fitur_tambahan.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Progres, penyelesaian dan dampak pada kuota](monitoring-progres.md)
