[Indeks](../README.md) / Fondasi aplikasi

# Komponen dan tampilan

## Alur dan data

Gunakan token tema dari global.css dan varian komponen UI. Plus Jakarta Sans, tombol dan badge rounded-full serta kartu 24 px menjadi acuan. Palet utama memakai #0F0B2C, #303CEC, #FED41E, #F65A4B dan #3C8558.

## Aturan dan batasan

Tampilkan Sumber: MAGMA Indonesia, PVMBG, waktu pembaruan dan “Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG”. Pisahkan level resmi dari prioritas internal. Pada /3d hindari backdrop-filter blur.

## Cara memeriksa

Periksa layar 360 px dan desktop, navigasi keyboard, fokus dialog, kontras dan teks panjang. Pastikan atribusi tetap terbaca saat panel terbuka dan status tidak hanya dibedakan lewat warna.

## Lokasi implementasi

- [`apps/web/src/styles/global.css`](../../../apps/web/src/styles/global.css)
- [`apps/web/src/components/ui/button.tsx`](../../../apps/web/src/components/ui/button.tsx)
- [`apps/web/src/components/ui/card.tsx`](../../../apps/web/src/components/ui/card.tsx)
- [`apps/web/src/components/shared/AttributionFooter.tsx`](../../../apps/web/src/components/shared/AttributionFooter.tsx)
- [`apps/web/src/components/shared/VolcanoLevelBadge.tsx`](../../../apps/web/src/components/shared/VolcanoLevelBadge.tsx)
- [`apps/web/src/components/shared/DrillWarningRibbon.tsx`](../../../apps/web/src/components/shared/DrillWarningRibbon.tsx)

[Spesifikasi terkait](../../brief_ekosistem_aplikasi.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
