[Indeks](../README.md) / Rekomendasi dan PIC

# Beban aktif dan target waktu tindak lanjut

## Alur dan data

`GET /api/operator/workload` memakai [activeLoads](../../../apps/api/src/pic/agency-tasks.ts). Setelah migrasi, setiap instansi yang menerima atau memproses tugas memperoleh satu beban untuk versi aktif. Beberapa akun instansi berbagi hitungan yang sama. Rekomendasi harus aktif, penugasan disetujui dan hash sumber masih sesuai. Jika `uses_agency_tasks` bernilai false, sistem masih memakai hitungan lama dari seluruh penugasan utama aktif.

## Aturan dan batasan

Contoh kapasitas 10 dengan 6 tugas diterima dan 5 diproses menghasilkan `active_count` 11 dan `over_capacity` true. Tepat 10 belum melebihi. `SLA_TARGET_BY_PRIORITY` menetapkan Kritis kurang dari 1 jam, Tinggi kurang dari 4 jam, Sedang kurang dari 24 jam dan Rendah pemantauan rutin. Ini target internal.

## Cara memeriksa

Uji beban 9, 10 dan 11. Terima tugas pendukung, perbarui progres lalu tandai selesai. Hitungan bertambah satu, tetap sama lalu berkurang satu. Lihat [portal instansi](portal-instansi.md).

## Fungsi utama

```ts
function buildWorkloadList(
  agencies: readonly PicOpsAgencyRecord[],
  activeAssignments: ReadonlyArray<{
    primaryAgencyId: string;
    priority: WorkPriority;
  }>,
): AgencyWorkloadItem[]

export function computeSlaTarget(priority: WorkPriority): string
```

## Lokasi implementasi

- [`apps/web/src/components/operator/OperatorPicWorkloadView.tsx`](../../../apps/web/src/components/operator/OperatorPicWorkloadView.tsx)
- [`apps/api/src/routes/operator/pic-ops-store.ts`](../../../apps/api/src/routes/operator/pic-ops-store.ts) → [`buildWorkloadList`](../../../apps/api/src/routes/operator/pic-ops-store.ts#L925)
- [`apps/api/src/routes/operator/pic-store.ts`](../../../apps/api/src/routes/operator/pic-store.ts)
- [`apps/web/src/lib/operator-pic.ts`](../../../apps/web/src/lib/operator-pic.ts)
- [`apps/api/src/worker/mappers.ts`](../../../apps/api/src/worker/mappers.ts) → [`SLA_TARGET_BY_PRIORITY`](../../../apps/api/src/worker/mappers.ts#L178), [`computeSlaTarget`](../../../apps/api/src/worker/mappers.ts#L185)

[Spesifikasi terkait](../../rekomendasi/pic-dispatch-technical-spec.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Daftar instansi dan kapasitas](manajemen-instansi.md)
