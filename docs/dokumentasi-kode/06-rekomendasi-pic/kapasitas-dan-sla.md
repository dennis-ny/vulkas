[Indeks](../README.md) / Rekomendasi dan PIC

# Beban aktif dan target waktu tindak lanjut

## Alur dan data

`GET /api/operator/workload` menghitung Assignment yang rekomendasinya `isCurrent`. `buildWorkloadList` mengelompokkan menurut `primaryAgencyId`. Status proposed, approved dan `needs_review` ikut dihitung. Pendukung dan data tanpa Assignment tidak menambah hitungan tersebut.

## Aturan dan batasan

Contoh kapasitas 10 dengan 6 usulan, 3 disetujui dan 2 perlu ditinjau menghasilkan `active_count` 11 dan `over_capacity` true. Tepat 10 belum melebihi. `SLA_TARGET_BY_PRIORITY` menetapkan Kritis kurang dari 1 jam, Tinggi kurang dari 4 jam, Sedang kurang dari 24 jam dan Rendah pemantauan rutin. Ini target internal.

## Cara memeriksa

Uji beban 9, 10 dan 11. Pindahkan satu PIC utama atau arsipkan fixture non-VAR dan hitung ulang. Persetujuan saja tidak mengurangi beban. Belum tersedia konfirmasi instansi atau status selesai yang membebaskan kuota.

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
