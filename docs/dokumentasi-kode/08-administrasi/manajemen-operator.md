[Indeks](../README.md) / Administrasi sistem

# Sesi dan pengelolaan akun

## Alur dan data

`POST /api/operator/auth/login` menerima username dan password. Nama pengguna dinormalisasi, kata sandi diverifikasi dan OperatorSession dibuat. `GET /api/operator/auth/me` memeriksa sesi. `POST /api/operator/auth/logout` mengakhiri akses.

## Aturan dan batasan

Admin memakai GET dan `POST /api/operator/users` serta `PATCH /api/operator/users/:id`. Role yang tersedia adalah admin, operator dan [instansi](../06-rekomendasi-pic/portal-instansi.md). Saat membuat akun instansi, admin wajib memilih satu instansi aktif. Skrip create-admin juga dapat mereset sandi akun yang ada dan mencabut sesi. Jangan memakainya sebagai pemeriksaan akun.

## Cara memeriksa

Uji akun nonaktif, logout, perubahan peran sendiri dan penonaktifan admin terakhir dengan operator-auth.test.ts. Pastikan hash maupun kata sandi tidak ikut pada respons.

## Fungsi utama

```ts
export function updateOperatorUser(
  userId: string,
  payload: UpdateOperatorUserPayload,
): Promise<PicApiResult<{ user: OperatorAccountItem }>>
```

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorLoginScreen.tsx`](../../../apps/web/src/components/operator/OperatorLoginScreen.tsx)
- [`apps/web/src/components/operator/OperatorPicUsersView.tsx`](../../../apps/web/src/components/operator/OperatorPicUsersView.tsx)
- [`apps/api/src/routes/operator/auth.ts`](../../../apps/api/src/routes/operator/auth.ts)
- [`apps/api/src/routes/operator/users.ts`](../../../apps/api/src/routes/operator/users.ts)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`updateOperatorUser`](../../../apps/web/src/lib/operator-pic.ts#L1324)
- [`apps/api/src/routes/operator/password.ts`](../../../apps/api/src/routes/operator/password.ts)
- [`apps/api/src/scripts/create-admin.ts`](../../../apps/api/src/scripts/create-admin.ts)

[Spesifikasi terkait](../../unified_api_contract.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Matriks otorisasi](hak-akses.md)
