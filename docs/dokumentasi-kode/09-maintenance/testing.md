[Indeks](../README.md) / Pemeliharaan

# Pengujian dan pemeriksaan regresi

## Alur dan data

Mulai dari tes modul, lanjut integrasi lintas lapisan dan build web. Di root gunakan `docker compose ps` untuk memeriksa service. Ganti docker compose dengan podman compose bila memakai Podman. Semua perintah Bun dijalankan di container.

## Aturan dan batasan

Gunakan lingkungan terisolasi dan kredensial tiruan. Jangan kirim push nyata, memicu drill bersama atau menyetujui data operator produksi. Catat commit dan hasil setiap perintah secara terpisah.

## Cara memeriksa

Periksa exit code, jumlah tes gagal dan peringatan build. Uji layar kecil dan desktop. Pastikan navigasi keyboard, status kosong, loading, error, akses tanpa sesi dan pergantian data berfungsi.

## Perintah dari root

```sh
docker compose exec -T api bun test src/magma src/worker src/llm src/pic
docker compose exec -T api bun test src/risk src/routes/citizen src/routes/circles
docker compose exec -T api bun test src/routes/operator src/middleware src/events src/push
docker compose exec -T api bun test src/volcano3d
docker compose exec -T api bun run typecheck
docker compose exec -T web bun test src/lib
docker compose exec -T web bun run build
```

Ini daftar perintah pengujian. Hasil lulus atau gagal perlu dicatat untuk revisi yang diuji. Gunakan database khusus pengujian dan nonaktifkan pengiriman keluar selama pengujian lokal.

## Lokasi implementasi

- [`compose.yaml`](../../../compose.yaml)
- [`apps/api/package.json`](../../../apps/api/package.json)
- [`apps/web/package.json`](../../../apps/web/package.json)
- [`apps/api/src/app.test.ts`](../../../apps/api/src/app.test.ts)

[Spesifikasi terkait](../../deployment.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Panduan menemukan pengaturan](modifikasi-manual.md)
