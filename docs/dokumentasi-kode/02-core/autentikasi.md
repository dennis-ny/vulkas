[Indeks](../README.md) / Layanan bersama

# Sesi dan perlindungan endpoint

## Alur dan data

Permintaan melewati pemeriksaan origin dan resolusi sesi sesuai jenis pengguna. Cookie warga, lingkar dan operator memiliki konteks berbeda. Router operator memakai `requireOperator` atau `requireAdmin`. Login menjadi pintu pembentukan sesi.

## Aturan dan batasan

Saat menambah endpoint tulis, gunakan guard server, validasi input dan pembatasan laju yang sesuai. Jangan menyimpan kredensial atau token MAGMA di browser. Cek `APP_ORIGIN` dan `TRUST_PROXY` saat berada di belakang gateway.

## Cara memeriksa

Uji akses anonim, operator, admin serta origin yang tidak diizinkan melalui security.test.ts dan operator-auth.test.ts. Harapkan 401 untuk akses tanpa sesi dan 403 untuk operator pada aksi khusus admin.

## Fungsi utama

```ts
export function createOperatorSessionMiddleware(
  options: OperatorRoutesOptions = {},
): MiddlewareHandler<{
  Variables: Partial<VulkasSessionVariables> & {
    operatorTokenHash?: Buffer | null;
  };
}>
```

## Lokasi implementasi

- [`apps/api/src/app.ts`](../../../apps/api/src/app.ts)
- [`apps/api/src/middleware/cookies.ts`](../../../apps/api/src/middleware/cookies.ts)
- [`apps/api/src/middleware/sessions.ts`](../../../apps/api/src/middleware/sessions.ts) → [`requireOperator`](../../../apps/api/src/middleware/sessions.ts#L319), [`requireAdmin`](../../../apps/api/src/middleware/sessions.ts#L337)
- [`apps/api/src/middleware/security.ts`](../../../apps/api/src/middleware/security.ts)
- [`apps/api/src/routes/operator/auth.ts`](../../../apps/api/src/routes/operator/auth.ts) → [`createOperatorSessionMiddleware`](../../../apps/api/src/routes/operator/auth.ts#L42)

[Spesifikasi terkait](../../tech_stack_dan_container.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Klien AI dan validasi keluaran](integrasi-ai.md)
