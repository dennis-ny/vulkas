[Indeks](../README.md) / Administrasi sistem

# Matriks otorisasi

## Alur dan data

Publik dapat membaca informasi publik. Sesi perangkat mengikat profil warga. Sesi lingkar membatasi data anggota dan aksi pengelola pada kelompok yang sama. Operator mengakses radar dan PIC. Admin mengelola akun, menulis konfigurasi instansi dan mengendalikan latihan.

## Aturan dan batasan

Cek guard di setiap router sebelum menambah tombol. Izin admin lingkar tidak memberikan sesi operator. Hak akses radar juga tunduk pada privasi per gunung. Agency yang terdaftar tidak otomatis memiliki kredensial. Akun instansi dapat membaca sesi, keluar dan mengelola tugas instansinya. Akses radar, SSE operator, antrean lintas instansi, ekspor dan pengelolaan akun ditolak.

## Cara memeriksa

Buat matriks pengujian tanpa sesi, anggota lingkar, operator dan admin. Panggil endpoint pada lingkungan uji melalui HTTP tanpa mengandalkan visibilitas tombol. Periksa 401, 403 dan penolakan akses lintas kelompok.

## Akses operator

| Tindakan | Operator | Admin |
|---|---|---|
| Melihat radar | Dengan kunci privasi | Dengan kunci privasi |
| Membaca dan meninjau PIC | Ya | Ya |
| Melihat daftar instansi | Ya | Ya |
| Mengubah instansi | Tidak | Ya |
| Mengelola akun | Tidak | Ya |
| Memulai dan menghentikan latihan | Tidak | Ya |

Rujuk middleware server saat mengaudit akses. Tabel ini membahas peran operator aplikasi, terpisah dari pengelola lingkar keluarga.

## Lokasi implementasi

- [`apps/api/src/middleware/security.ts`](../../../apps/api/src/middleware/security.ts)
- [`apps/api/src/middleware/sessions.ts`](../../../apps/api/src/middleware/sessions.ts)
- [`apps/api/src/routes/operator/auth.ts`](../../../apps/api/src/routes/operator/auth.ts)
- [`apps/api/src/routes/operator/users.ts`](../../../apps/api/src/routes/operator/users.ts)
- [`apps/api/src/routes/operator/drills.ts`](../../../apps/api/src/routes/operator/drills.ts)
- [`apps/api/src/routes/operator/pic-ops.ts`](../../../apps/api/src/routes/operator/pic-ops.ts)
- [`apps/api/src/routes/circles/routes.ts`](../../../apps/api/src/routes/circles/routes.ts)

[Spesifikasi terkait](../../unified_api_contract.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Kesehatan API dan antrean](monitoring-sistem.md)
