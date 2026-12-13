[Indeks](../README.md) / Pemeliharaan

# Build, gateway dan verifikasi rilis

## Alur dan data

Ikuti runbook deployment tim. Pilih konfigurasi gateway sesuai lingkungan. Service api menjalankan backend, gateway menyajikan hasil build web dan meneruskan /api. VPN merupakan opsi infrastruktur. Periksa `APP_DOMAIN`, `APP_ORIGIN` dan `TRUST_PROXY`.

## Aturan dan batasan

Sebelum rilis, siapkan backup database, versi image sebelumnya dan rencana rollback migrasi. Validasi konfigurasi tanpa mencetak rahasia memakai `docker compose -f compose.prod.yaml config --quiet` pada lingkungan yang sudah disiapkan.

## Cara memeriksa

Di staging cek HTTPS, /api/health, halaman /, /operator/masuk dan /3d, koneksi SSE serta cookie. Bandingkan metadata sumber sebelum dan setelah rilis. Jika regresi terjadi, kembalikan versi aplikasi yang kompatibel dengan skema.

## Lokasi implementasi

- [`compose.prod.yaml`](../../../compose.prod.yaml)
- [`compose.traefik.yaml`](../../../compose.traefik.yaml)
- [`Caddyfile`](../../../Caddyfile)
- [`docs/deployment.md`](../../../docs/deployment.md)
- [`.env.example`](../../../.env.example)

[Spesifikasi terkait](../../deployment.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)
