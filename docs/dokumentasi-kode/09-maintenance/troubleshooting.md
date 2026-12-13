[Indeks](../README.md) / Pemeliharaan

# Diagnosis berdasarkan gejala

## Alur dan data

Catat halaman, waktu WIB, kode gunung atau ID rekomendasi, metode HTTP dan status. Periksa /api/health, metadata sumber dan waktu sukses terakhir. Bandingkan hasil browser, router dan penyimpanan dalam urutan tersebut.

## Aturan dan batasan

Gunakan tabel diagnosis di bawah. Reproduksi dengan mock, akun uji atau salinan database. Jangan menghapus cache, mengulang login MAGMA atau mereset database sebagai langkah awal.

## Cara memeriksa

Setelah koreksi, ulangi skenario awal dan satu skenario gagal. Simpan bukti yang sudah menghapus cookie, token, identitas warga dan koordinat. Verifikasi status resmi tidak berubah.

## Urutan pemeriksaan

| Gejala | Periksa dahulu | Langkah berikutnya |
|---|---|---|
| Timeout MAGMA | last_attempt_at dan last_error | Cek koneksi dari container API, konfigurasi proxy dan status cache. |
| Token kedaluwarsa | MAGMA_ALLOW_LOGIN dan waktu login terakhir | Identifikasi instance yang memegang izin login. Tunggu cooldown dan periksa hasil sinkronisasi. |
| Rekomendasi kosong | Worker aktif, job sukses, tanggal terbit | Bandingkan filter arsip dan data tersimpan. |
| Map terisi tetapi PIC kosong | meta.mode pada 3D dan sync_state PIC | Telusuri mapper dan penyimpanan Recommendation. |
| AI tidak merespons | Prioritas, daily_limit dan available | Periksa origin dan hasil validasi batch. Prioritas Rendah memakai rules. |
| PIC kurang sesuai | Teks tiap poin, kata kunci dan beban | Cocokkan skor kandidat dan pointOwners. Gunakan tinjauan operator. |
| Kapasitas penuh | Jumlah primaryAgencyId aktif | Hitung juga usulan yang menunggu persetujuan. |
| Peta kosong | Ukuran container, WebGL dan style | Periksa respons tile, format DEM dan kode gunung. |
| Gerakan tersendat | Mode hemat, jumlah poligon dan timer | Bandingkan dua mode kamera sama dan profilkan saat zoom. |
| GPS gagal | Izin browser, HTTPS dan waktu posisi terakhir | Coba perangkat uji dan bedakan error izin dari validasi server. |
| Push tidak masuk | Izin, service worker dan subscription | Cek konfigurasi VAPID atau FCM sesuai perangkat tanpa mencetak kunci. |
| Prisma gagal | Service API dan koneksi DB uji | Jalankan validasi skema dan periksa riwayat migrasi sebelum tindakan tulis. |
| SSE tertunda | Status koneksi dan sesi | Cek flush_interval pada gateway serta jaringan klien. |
| Persetujuan menghasilkan 409 | Versi yang dikirim dan current_version | Buka ulang detail lalu tinjau perubahan sebelum mengirim keputusan. |

## Lokasi implementasi

- [`apps/api/src/index.ts`](../../../apps/api/src/index.ts)
- [`apps/api/src/worker/sync-worker.ts`](../../../apps/api/src/worker/sync-worker.ts)
- [`apps/api/src/volcano3d/service.ts`](../../../apps/api/src/volcano3d/service.ts)
- [`apps/api/src/pic/assignment-engine.ts`](../../../apps/api/src/pic/assignment-engine.ts) → [`pointOwners`](../../../apps/api/src/pic/assignment-engine.ts#L213)
- [`apps/api/src/app.ts`](../../../apps/api/src/app.ts)

[Spesifikasi terkait](../../deployment.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Pengujian dan pemeriksaan regresi](testing.md)
