[Indeks](../README.md) / Roadmap pengembangan

# Akun khusus instansi

> Rancangan awal sebelum implementasi. Lihat [portal instansi](../06-rekomendasi-pic/portal-instansi.md) untuk perilaku setelah migrasi.

## Kondisi awal

Sebelum migrasi, skema permintaan pengguna hanya menerima admin dan operator. Agency menyimpan instansi yang dapat ditugaskan. TNI, Polri atau instansi lain belum memperoleh akun dari pemilihan PIC.

## Keputusan yang perlu dibahas

Usulan diskusi tim adalah akses berbasis instansi dengan pemisahan lingkup data. Putuskan siapa memverifikasi identitas, bagaimana satu instansi mengelola beberapa petugas dan cara mencabut akses saat mutasi. Jangan memakai label instansi sebagai bukti identitas.

## Skenario evaluasi

Kriteria usulan untuk evaluasi desain meliputi pembatasan lintas instansi, pencabutan sesi dan audit pelaku. Skema, nama role dan API baru memerlukan keputusan tim.

## Kode yang perlu ditinjau

- [`apps/api/src/routes/operator/users.ts`](../../../apps/api/src/routes/operator/users.ts)
- [`apps/api/src/routes/operator/auth.ts`](../../../apps/api/src/routes/operator/auth.ts)
- [`apps/api/src/routes/operator/pic-ops.ts`](../../../apps/api/src/routes/operator/pic-ops.ts)
- [`apps/api/prisma/schema.prisma`](../../../apps/api/prisma/schema.prisma)

[Spesifikasi terkait](../../fitur_tambahan.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Konfirmasi penerimaan oleh instansi](konfirmasi-pic.md)
