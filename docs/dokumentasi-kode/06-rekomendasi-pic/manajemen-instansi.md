[Indeks](../README.md) / Rekomendasi dan PIC

# Daftar instansi dan kapasitas

## Alur dan data

`GET /api/operator/agencies` membaca konfigurasi Agency. Admin menggunakan POST pada koleksi, `PATCH /:id` untuk perubahan dan `DELETE /:id` untuk jalur penonaktifan. Telusuri pemeriksaan instansi aktif terakhir dan referensi penugasan di store.

## Aturan dan batasan

Nama dan mandat membantu operator memahami peran. Kata kunci memengaruhi skor lokal. `max_capacity` memengaruhi penalti beban dan tampilan `over_capacity`. Mengubah kapasitas tidak mengubah status resmi rekomendasi.

## Cara memeriksa

Uji izin baca dan tulis, nilai kapasitas tidak valid, penonaktifan instansi yang punya tugas dan upaya menonaktifkan kandidat terakhir. Periksa respons API sebelum memperbarui daftar lokal.

## Fungsi utama

```ts
export function createOperatorAgency(
  payload: CreateAgencyPayload,
): Promise<PicApiResult<{ agency: PicAgencyItem }>>
```

## Batas konfigurasi

Validator pembuatan instansi menerima `max_capacity` berupa bilangan bulat 1–100 dan maksimal 20 kata kunci tanpa duplikasi. Bedakan kapasitas ini dari batas permintaan harian AI. Memperbarui kapasitas tidak menambah kuota provider.

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorPicAgenciesView.tsx`](../../../apps/web/src/components/operator/OperatorPicAgenciesView.tsx)
- [`apps/api/src/routes/operator/pic-ops.ts`](../../../apps/api/src/routes/operator/pic-ops.ts)
- [`apps/api/src/routes/operator/pic-ops-store.ts`](../../../apps/api/src/routes/operator/pic-ops-store.ts)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts) → [`createOperatorAgency`](../../../apps/web/src/lib/operator-pic.ts#L1259)
- [`apps/api/src/scripts/seed.ts`](../../../apps/api/src/scripts/seed.ts)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Riwayat tindakan dan jejak audit](riwayat-aktivitas.md)
