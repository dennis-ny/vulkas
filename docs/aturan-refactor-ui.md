# Aturan Refactor UI (Styling Only)

**Prinsip:** refactor UI = ubah *tampilan*, bukan *perilaku*.
Kalau diff-nya menyentuh data, logic, atau backend → berhenti, itu bukan scope.

---

## 🎨 Wajib ikut Design System

Sumber kebenaran: `docs/design_system_magma_geohazard_google_stitch.md`

- Baca dulu sebelum mulai. Warna, tipografi, spacing, radius, shadow, dan pola komponen **harus** diambil dari dokumen itu.
- Dilarang hardcode nilai sendiri (hex, px, font) kalau token/ketentuannya sudah ada di design system.
- Komponen baru atau hasil pecahan harus mengikuti pola komponen di dokumen.
- Kebutuhan visual yang tidak tercakup → jangan karang sendiri. Tambahkan dulu ke design system, baru dipakai.
- Tampilan lama vs design system bentrok → design system menang.
- Warna status/level bahaya (kalau didefinisikan di dokumen) jangan diubah demi estetika.

---

## ✅ Boleh disentuh

- `className`, Tailwind, CSS/SCSS, styled-components
- Layout: flex, grid, spacing, breakpoint responsive
- Warna, tipografi, border, radius, shadow, animasi/transisi
- Struktur JSX yang murni visual (wrapper `div`, urutan elemen tampilan)
- Pecah komponen besar jadi komponen presentasional (props masuk, JSX keluar)
- State lokal murni UI (modal open/close, tab aktif, toggle sidebar)

## ⛔ Jangan disentuh

- Pemanggilan API: URL, endpoint, method, header, payload, query params
- Service layer, `fetch`/`axios`, hooks data (`useQuery`, dsb.)
- Parsing/mapping/transformasi data response
- State global/store/context yang menyimpan data bisnis
- Validasi, auth, route guard, env, config
- Tipe/interface response API
- Nama prop yang jadi kontrak antar komponen
- Seluruh kode backend (controller, route, migration, dll.)

---

## Aturan main

1. Kerjakan di branch khusus (`refactor/ui`), commit kecil per komponen/halaman.
2. Sebelum mulai, pastikan app jalan normal dan catat/screenshot kondisi awal.
3. Memindahkan komponen = **cut-paste apa adanya**, jangan sambil "merapikan" logic.
4. Isi handler (`onClick`, `onSubmit`, `onChange`) jangan diubah. Elemen pembungkusnya boleh.
5. Jangan hapus atribut non-visual: `id`, `name`, `key`, `ref`, `type`, `data-*`, `aria-*`.
6. Jangan ubah urutan hooks dan kondisi conditional rendering (loading / error / empty state tetap ada).
7. Jangan tambah dependency kecuali library UI murni. Hindari mendekati deadline.
8. Minimalkan rename/pindah file, import berantai gampang rusak.

## Cek sebelum commit

- [ ] `git diff --stat` → ada file di luar folder UI/styling? Curigai.
- [ ] Cari di diff: `fetch|axios|api|endpoint|useQuery` → tidak boleh ada baris berubah.
- [ ] `npm run build` dan `tsc --noEmit` lolos.
- [ ] Alur utama dites manual: data tampil sama, form submit sama.
- [ ] Cek responsive: mobile, tablet, desktop.
- [ ] Semua warna/font/spacing sesuai design system, tidak ada nilai hardcode baru.
- [ ] Cari hex di file yang berubah: `git diff -U0 | grep -E "^\+.*#[0-9a-fA-F]{3,8}"` → harus kosong atau terdaftar di design system.

---

## Prompt untuk AI (copy-paste)

```
Baca docs/design_system_magma_geohazard_google_stitch.md dulu. Semua
styling wajib mengikuti design system itu, jangan hardcode warna/font/spacing.
Refactor UI saja. Jangan ubah logic, pemanggilan API, state, tipe data,
nama prop, atau backend. Hanya styling, layout, className, dan struktur
JSX yang presentasional. Kalau ada perubahan yang butuh menyentuh logic,
berhenti dan tanya dulu.
```
