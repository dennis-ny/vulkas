# Re-layout Mobile — Tab Lingkar Keluarga (Portal Warga)

**Aplikasi:** **VULKAS** · Portal Warga (`/`), tab **Lingkar Keluarga** · **Versi:** 1.0 (12 Des 2026)
**Untuk:** refactoring layout UI tab Lingkar Keluarga di layar HP (desainer dan coding agent).

Dokumen ini **hanya** mengatur penempatan dan perilaku tampilan. Alur, isi layar, teks baku, dan aturan bisnis tetap mengikuti:

- `lingkar-aman-keluarga-alur-aplikasi.md` dan `lingkar-aman-keluarga-technical-spec.md`
- `radar-evakuasi-alur-aplikasi.md` (layar W-02 Peta Risiko Saya sebagai acuan pola)
- `design_system_magma_geohazard_google_stitch.md` (warna, tipografi, komponen)

Kalau dokumen ini bertentangan dengan dokumen alur atau spesifikasi teknis soal isi atau aturan, dokumen alur dan spesifikasi teknis yang berlaku.

> **Penomoran layar.** Di dokumen ini, **S-xx** merujuk ke layar Lingkar Aman Keluarga (bukan layar S-xx modul Disposisi PIC).

---

## 1. Tujuan

1. **Satu pola di seluruh Portal Warga.** Tab Lingkar memakai kerangka yang sama dengan tab Risiko Saya (W-02): peta layar penuh, top bar mengambang, bottom sheet yang bisa ditarik, dua tombol pill, dan menubar mengambang. Warga dan lansia cukup belajar satu cara.
2. **Isi yang berbeda dari tab Risiko.**
   - Tab **Risiko Saya** menjawab: *di mana saya dan apa risikonya?*
   - Tab **Lingkar Keluarga** menjawab: *keluarga saya di mana dan bagaimana kondisinya?*
3. **Top bar yang ringkas.** Enam tombol di top bar sekarang (Tempat, Ringkasan WA, Cek Titik, Undang, pengaturan, segarkan) dipindah ke tempat yang lebih sesuai, supaya layar utama hanya punya dua aksi utama.

**Uji 3 detik.** Saat tab Lingkar dibuka (sheet di posisi terendah), warga langsung tahu tanpa scroll atau mengetuk:

1. Kondisi setiap anggota keluarga (status keselamatan atau umur lokasi)
2. Gunung terkait dan level resminya
3. Apakah Mode Darurat sedang aktif
4. Di mana tombol **Check-in** dan **Lapor Kondisi**

---

## 2. Batasan

1. **Tidak ada fitur yang dihapus.** Semua layar S-01 sampai S-20 tetap bisa dijangkau. Buktinya ada di Bagian 9.
2. **Hanya layout dan presentasi.** Tidak mengubah endpoint API, model data, aturan bisnis (R-xx, C-xx), jadwal polling, maupun aturan privasi.
3. **Prinsip UX alur Lingkar tetap berlaku:** tanpa istilah akun, ketuk bukan ketik, satu keputusan per layar untuk alur penting, jujur soal umur data, sistem tidak memberi vonis.
4. **Kata "Aman"** hanya muncul sebagai status yang dilaporkan seseorang, **selalu bersama nama pelapor dan waktunya** (R-STATUS).
5. **Atribusi wajib** di setiap layar yang menampilkan status gunung atau risiko (C-09).
6. **Calon anggota tidak pernah melihat daftar nama anggota lingkar.**
7. **Breakpoint:** dokumen ini mengatur layar **< 768 px**. Layar lebar dibahas singkat di Bagian 8.

Viewport acuan pengujian: **360 × 740** (Android umum) dan **390 × 844** (iPhone).

---

## 3. Kerangka Layar

### 3.1 Lapisan tampilan (urutan dari atas ke bawah layar)

| No | Lapisan | Keterangan |
|---|---|---|
| 1 | Top bar mengambang | Sama posisinya dengan tab Risiko (3.3) |
| 2 | Banner | Maksimal satu, urutan prioritas Bagian 6 alur Lingkar |
| 3 | Peta layar penuh | Pin anggota, titik tetap, gunung, radius, sektor |
| 4 | Kontrol peta + legenda + atribusi | Menempel di atas tepi sheet, ikut bergerak saat sheet ditarik |
| 5 | Bottom sheet biru | Komponen yang sama dengan tab Risiko |
| 6 | Menubar mengambang | `Risiko Saya` · `Lingkar Keluarga` · `Peta 3D` · `Rekomendasi` |

Di atas semua lapisan: **layar penuh** (form, Pengaturan, Rekomendasi Resmi, Laporan Kondisi Darurat) dan **sheet kecil** (Check-in, Lapor Kondisi, Bersama Saya).

### 3.2 Wireframe — sheet di posisi terendah

```
(⚙ keluargaku · 4 anggota ▾)  (● Lokasi dibagikan)            (👤)
⚠ Aktivitas G. Semeru meningkat. Laporkan kondisi Anda.        ›
- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
PETA: pin anggota, titik tetap, gunung, radius larangan
                                                       (⟳) (◎)
(● Radius larangan  ● Anggota  ◆ Titik tetap)       (© OSM)
━━━━━━━━━━━━━━━━━━━━━━━━━━━ ═══ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[HERO]  Keluarga Suryo · 4 anggota               [MODE DARURAT]
        G. Semeru · Level III (Siaga) sejak 15 Jul 2026        ›
        (A Ayah · Butuh Bantuan · Ayah 10.40) (I Ibu · Aman · Ibu 10.38)
        (K Kakek · Belum melapor) (R Rina · 12 mnt lalu)  →
( Check-in )                              ( Lapor Kondisi )
     ( Risiko Saya ) ( Lingkar Keluarga ) ( Peta 3D ) ( Rekomendasi )
```

### 3.3 Top bar

| Posisi | Isi | Aksi |
|---|---|---|
| Kiri | Chip nama lingkar: `⚙ keluargaku · 4 anggota ▾` | Membuka **Pengaturan Lingkar** (S-15) |
| Kiri (sebelah chip) | Badge berbagi lokasi: `● Lokasi dibagikan` atau `Lokasi tidak dibagikan` | Membuka petunjuk izin lokasi |
| Kanan | Tombol `User` bundar, sama dengan tab Risiko | Ke Dashboard Operator (`/operator`) |

Tombol segarkan di top bar dipindah ke kontrol peta (3.5).

### 3.4 Banner
- **Hanya satu banner** yang tampil, sesuai urutan prioritas Bagian 6 alur Lingkar: Mode Darurat → Offline → Izin lokasi ditolak → ★ Permintaan bergabung → ★ Tambah pengelola → Pasang aplikasi.
- Banner lain disembunyikan di balik penanda `+n`.
- Banner bisa ditutup, **kecuali** banner Mode Darurat dan Offline.

### 3.5 Peta
- **Pin anggota:** inisial dan nama panggilan, ditambah umur lokasi. Pengelola diberi ★.
  - Lokasi > 15 menit: label waktu relatif.
  - Lokasi > 24 jam: gaya "data lama" (abu-abu, tepi putus-putus).
  - *Bersama anggota lain:* pin menempel di sebelah pin pelapor dengan label `bersama {nama}`.
  - *Lokasi tidak dibagikan:* tidak ada pin. Anggota tetap tampil di chip dan daftar.
- **Pin titik tetap** (Rumah, Ladang, Sekolah) berbentuk ◆.
- **Gunung terkait:** penanda puncak, lingkaran radius larangan, dan sektor bahaya (kalau terbaca dari rekomendasi).
- **Posisi saya** (titik biru), sama dengan tab Risiko.
- **Kontrol peta** (kanan, di atas tepi sheet):
  - ⟳ **Segarkan** (pengganti tombol segarkan di top bar)
  - ◎ **Tampilkan semua keluarga** (mengatur peta agar semua pin anggota dan titik tetap terlihat)
- **Legenda dan atribusi** menempel di atas tepi sheet: legenda ringkas, `© OpenStreetMap contributors`, dan chip atribusi MAGMA (`Sumber: MAGMA Indonesia, PVMBG · {waktu} ⓘ`).

### 3.6 Perilaku bottom sheet
1. Pakai komponen sheet yang sama dengan tab Risiko: posisi **Rendah 34% · Tengah 56% · Tinggi 82%** `dvh`.
2. Isi sheet hanya bisa di-scroll di posisi Tinggi. Di posisi Tengah, daftar menampilkan 3 kartu teratas ditambah tombol **Lihat semua ({n})**.
3. Isi di posisi Rendah harus muat di area (tinggi sheet − tinggi menubar).
4. **Padding bawah isi sheet** = tinggi menubar + `env(safe-area-inset-bottom)` + 16 px, supaya kartu terakhir tidak tertutup menubar.
5. Saat satu anggota dipilih, peta memakai padding bawah setinggi sheet supaya pin anggota itu tidak tertutup.

---

## 4. Isi Sheet

| Posisi sheet | Isi yang terlihat |
|---|---|
| Rendah (34%) | 4.1 Hero card + 4.2 dua tombol aksi |
| Tengah (56%) | + 3 kartu teratas 4.3 Daftar Anggota |
| Tinggi (82%) | Semua: Daftar Anggota, 4.4 Gunung Terkait, 4.5 Menu Lingkar, footer atribusi |

### 4.1 Hero card (Midnight Navy, sama dengan tab Risiko)
- **Baris 1:** nama lingkar · jumlah anggota. Badge `MODE DARURAT` kalau aktif.
- **Baris 2:** gunung terkait dan level resmi: `G. Semeru · Level III (Siaga) sejak 15 Jul 2026 ›`. Ketuk untuk scroll ke kartu Gunung Terkait (4.4).
- **Baris 3: chip anggota** (geser ke samping), satu chip per anggota:
  - Isi chip: inisial · nama panggilan · status singkat.
  - Status singkat (pilih yang berlaku, dari atas):

    | Kondisi | Teks chip |
    |---|---|
    | Ada status keselamatan | `Butuh Bantuan · {pelapor} {jam}` / `Sedang Mengungsi · {pelapor} {jam}` / `Aman · {pelapor} {jam}` |
    | Mode Darurat, belum melapor | `Belum melapor` |
    | Lokasi tidak dibagikan | `Lokasi tidak dibagikan` |
    | Selain itu | umur lokasi: `baru saja` · `12 mnt lalu` · `2 hari lalu` |

  - Status ditandai **ikon + teks**, bukan hanya warna.
  - **Urutan chip:** Butuh Bantuan → Belum melapor → Sedang Mengungsi → Lokasi lama (> 24 jam) atau tidak dibagikan → Aman → lainnya. Diri sendiri selalu paling kiri.
  - Ketuk chip: buka Detail Anggota (S-08) dan peta mengarah ke anggota itu.
- **Kalau baru ada satu anggota:** baris chip diganti kartu *"Belum ada anggota keluarga lain"* dengan tombol **Undang Keluarga** (ke S-03).

### 4.2 Dua tombol aksi (pill 52 px, sama posisinya dengan tab Risiko)
- **Check-in** (Midnight Navy) → sheet kecil S-09.
- **Lapor Kondisi** (kuning `#FED41E`) → sheet kecil S-10.
- Posisi dan warna tombol **tidak berubah** saat Mode Darurat, supaya warga tidak bingung mencari.
- **Bersama Saya** bukan aksi utama. Fitur ini dibuka dari Detail Anggota (sesuai S-08) dan dari Menu Lingkar.

### 4.3 Daftar Anggota Keluarga
Header: `Anggota Keluarga ({n})`. Urutan kartu sama dengan urutan chip di hero card.

Isi kartu (urutan sesuai S-07):
1. Nama panggilan dan ★ kalau pengelola
2. **Status baku**, misalnya *"6,8 km dari puncak G. Semeru, di luar radius larangan 5 km • KRB II • Kerentanan Longsor: Rendah"*
3. Status keselamatan: *"Aman — dilaporkan Ibu, 10.40"*
4. Umur lokasi
5. Peringatan sektor (diawali ⚠), kalau ada

Mode Darurat, untuk yang belum melapor: *"Ayah — belum melapor · lokasi terakhir 2 hari lalu · Tempat biasa: Ladang (di dalam radius larangan 5 km)"*.

Ketuk kartu: buka Detail Anggota (S-08).

### 4.4 Gunung Terkait
- Level resmi dan tanggal "sejak", radius larangan resmi (atau *"Radius larangan: lihat rekomendasi resmi"*), sumber dan tanggal rekomendasi.
- Tombol **Lihat Rekomendasi Resmi** (ke S-17).

### 4.5 Menu Lingkar (grid 2 kolom, tile minimal 72 px tinggi)
Setiap tile berisi **ikon + label teks** (label tidak boleh disembunyikan).

| Tile | Tujuan | Siapa |
|---|---|---|
| Titik Tetap ({n}) | S-12 | Semua anggota |
| Bagikan Ringkasan | S-16 | Semua anggota |
| Bersama Saya | S-11 | Semua anggota |
| Cek Titik | S-19 | Semua anggota |
| Undang Keluarga | S-03 | ★ Pengelola |
| Permintaan Bergabung (badge {n}) | S-14 | ★ Pengelola |
| Pengaturan Lingkar | S-15 | Semua anggota |

Akhir sheet: footer atribusi lengkap.

---

## 5. Layar dan Sheet Turunan

| Layar | Bentuk | Catatan layout |
|---|---|---|
| **S-08 Detail Anggota** | Mengganti isi sheet (dengan ← kembali), sheet pindah ke posisi Tengah | Peta mengarah ke pin anggota. Di bagian atas: nama, peran, status keselamatan, sumber lokasi. Tombol **Tandai bersama saya**, **Laporkan kondisi anggota ini**, **Lihat Rekomendasi Resmi** tepat di bawahnya. Profil risiko lengkap terlihat saat sheet ditarik ke Tinggi. ★ **Jadikan pengelola** dan **Keluarkan** di paling bawah, dengan konfirmasi |
| **S-09 Check-in** | Sheet kecil | Pilihan **Kirim lokasi saya sekarang** di atas, lalu daftar titik tetap. Satu ketukan langsung terkirim |
| **S-10 Lapor Kondisi** | Sheet kecil | Pilihan "untuk siapa" berupa chip (default **Saya sendiri**). Tiga tombol besar: **Butuh Bantuan** (merah `#F65A4B`) · **Sedang Mengungsi** (kuning `#FED41E`) · **Aman** (hijau `#3C8558`), warna sama dengan W-03 |
| **S-11 Tandai Bersama Saya** | Sheet kecil | Daftar centang anggota, tombol **Simpan** menempel di bawah |
| **S-12 Titik Tetap** | Sheet tinggi | Daftar titik dengan status baku singkat. Tombol **+ Tambah titik** di atas daftar |
| **S-13 Tambah / Ubah Titik** | Layar penuh | **Pilih di peta** memakai peta utama: sheet turun, penanda bidik di tengah peta, bilah bawah *"Simpan titik di sini"*. Pratinjau profil risiko muncul sebelum disimpan |
| **S-14 Permintaan Bergabung** ★ | Sheet tinggi | Kartu per permintaan, kode verifikasi ditulis besar. Tombol **Tolak** dan **Setujui** berukuran sama, berjarak jelas |
| **S-15 Pengaturan Lingkar** | Layar penuh | Dikelompokkan: info lingkar dan anggota · info privasi · aksi ★ pengelola · **Keluar dari lingkar** dan ★ **Bubarkan** paling bawah, terpisah dan dengan konfirmasi |
| **S-16 Bagikan Ringkasan** | Sheet tinggi | Pratinjau teks, tombol **Kirim ke WhatsApp** (utama) dan **Salin teks** |
| **S-17 Rekomendasi Resmi** | Layar penuh | Teks rekomendasi utuh, sumber, waktu terbit, tautan MAGMA, atribusi |
| **S-18 Laporan Kondisi Darurat** | Layar penuh (takeover) | Visual sama dengan W-03: pertanyaan besar, tiga tombol besar dengan warna yang sama dengan S-10 |
| **S-19 Cek Titik** | Mode di peta utama | Bilah atas *"Mode Cek Titik — tidak disimpan"* dan tombol **Selesai**. Ketuk peta: kartu profil risiko muncul di sheet |
| **S-03 Undang Keluarga** ★ | Sheet tinggi | Kode keluarga besar (`K7Q-2XM`), tombol **Undang lewat WhatsApp** (utama) dan **Salin tautan** |

### 5.1 Perangkat yang belum terhubung ke lingkar
- **S-01 Beranda Awal:** peta tetap tampil (area sekitar warga). Sheet berisi penjelasan singkat dan tiga tombol: **Buat Lingkar Keluarga**, **Gabung dengan Kode**, **Cek Risiko Suatu Tempat**.
- **S-02 Buat Lingkar, S-04 Gabung Lingkar, S-05 Menunggu Persetujuan, S-20 Perangkat Tidak Terhubung:** layar penuh, satu keputusan per layar.
- **S-06 Izin Lokasi:** dilewati kalau izin lokasi sudah diberikan lewat orientasi Portal Warga (W-01).

---

## 6. Kondisi Khusus

| Kondisi | Perilaku layout |
|---|---|
| **Mode Darurat aktif** | Banner darurat di urutan pertama. Badge `MODE DARURAT` di hero card. Chip dan daftar anggota menonjolkan *Butuh Bantuan* dan *Belum melapor*. Posisi tombol tidak berubah |
| **Offline** | Banner *"Mode offline — data per {waktu}"*. Data dari snapshot terakhir. Check-in dan Lapor Kondisi tetap bisa dipakai dengan konfirmasi *"Disimpan dan akan dikirim saat sinyal kembali."* |
| **Izin lokasi ditolak** | Badge top bar `Lokasi tidak dibagikan`. Banner prioritas 3. Di S-09, pilihan GPS dinonaktifkan dan titik tetap tetap bisa dipilih |
| **Baru satu anggota** | Kartu ajakan **Undang Keluarga** menggantikan chip anggota (4.1) |
| **Memuat** | Tampilkan snapshot terakhir. Skeleton hanya kalau belum ada data sama sekali |
| **Sesi dicabut** | Langsung ke S-20 |

---

## 7. Perubahan di Tab Risiko Saya (W-02)

Supaya daftar anggota tidak muncul di dua tempat:
- **Daftar anggota keluarga di sheet tab Risiko** diganti **satu kartu ringkas**: *"Keluarga Suryo · 4 anggota ›"*. Ketuk kartu untuk pindah ke tab Lingkar Keluarga.
- Kartu ajakan bergabung atau membuat lingkar (untuk yang belum tergabung) tetap ada.
- Pin anggota keluarga di peta tab Risiko tetap ditampilkan.
- Daftar anggota lengkap tidak hilang. Daftar itu sekarang hanya ada di tab Lingkar Keluarga.

---

## 8. Layar Lebar (≥ 768 px)

- Ikuti pola tab Risiko di layar lebar supaya kedua tab tetap konsisten.
- Kalau tab Risiko belum punya pola layar lebar: peta memenuhi layar, sheet diganti **panel samping kiri** (400 px) dengan urutan isi yang sama dengan Bagian 4, dan menubar tetap mengambang di bawah.
- Hindari kolom sempit di tengah dengan margin kosong besar seperti tampilan sekarang.

---

## 9. Pemetaan Fitur Sekarang → Sesudah

| Sekarang | Sesudah |
|---|---|
| Tombol **Tempat (n)** di top bar | Tile **Titik Tetap ({n})** di Menu Lingkar |
| Tombol **Ringkasan WA** di top bar | Tile **Bagikan Ringkasan** di Menu Lingkar |
| Tombol **Cek Titik** di top bar | Tile **Cek Titik** di Menu Lingkar |
| Tombol **Undang** di top bar | Tile **Undang Keluarga** ★ + kartu ajakan saat baru satu anggota |
| Ikon pengaturan di top bar | Chip nama lingkar di top bar + tile **Pengaturan Lingkar** |
| Ikon segarkan di top bar | Tombol ⟳ di kontrol peta |
| Nama lingkar dan "Perangkat Anda: Ayah (Pengelola ★)" | Chip nama lingkar di top bar + hero card (diri sendiri di chip paling kiri) |
| Peta dalam kotak | Peta layar penuh |
| Tiga tombol: Check-in · Lapor Kondisi · Bersama Saya | Dua tombol pill: Check-in · Lapor Kondisi. Bersama Saya ke Detail Anggota dan Menu Lingkar |
| Kartu gunung (level, radius) | Baris 2 hero card + kartu Gunung Terkait (4.4) |
| Kartu "Belum ada anggota keluarga lain" | Menggantikan chip anggota di hero card |
| Daftar Anggota Keluarga | Chip di hero card + daftar lengkap di sheet (4.3) |
| Footer di bawah halaman | Chip atribusi di atas tepi sheet + footer di akhir sheet |
| ★ Permintaan Bergabung | Banner (prioritas 4) + tile dengan badge |

Semua layar S-01 sampai S-20 tetap bisa dijangkau (Bagian 4 dan 5).

---

## 10. Aturan Tampilan untuk Warga

1. **Teks isi minimal 16 px**, informasi pendukung minimal 13 px. Pengguna sasaran termasuk lansia.
2. **Target sentuh minimal 48 × 48 px.** Tombol aksi utama dan tombol S-10 / S-18 minimal 56 px tinggi.
3. **Status = ikon + teks**, tidak hanya warna.
4. **Label teks selalu terlihat**, tidak ada tombol yang hanya berupa ikon kecuali ⟳ dan ◎ di peta (keduanya diberi label aksesibilitas).
5. **Format Indonesia:** angka `6,8 km`, jam `10.42`, tanggal `15 Jul 2026`.
6. **Istilah kebencanaan** (KRB, awan panas, lahar) tetap bisa diketuk untuk membuka glosarium.
7. **Tidak ada vonis sistem.** Jangan memakai warna atau label yang terbaca seperti "aman" atau "bahaya" untuk hasil hitungan.

---

## 11. Temuan di Luar Layout (dikerjakan terpisah)

| ID | Temuan | Perbaikan |
|---|---|---|
| T-01 | Laporan Kondisi Darurat Lingkar (S-18) dan alarm Radar Evakuasi (W-03) bisa terpicu bersamaan. Pilihan jawabannya sama (Butuh Bantuan, Sedang Mengungsi, Aman) | Putuskan di logika: warga hanya menerima **satu** layar darurat, dan satu jawaban dipakai oleh kedua modul |
| T-02 | Tanggal tampil dalam format ISO (`sejak 2026-07-15`, `Rekomendasi 2026-12-05`) | Pakai format Indonesia: `sejak 15 Jul 2026` |
| T-03 | Footer memakai *"Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG."* | Pakai teks baku persis: *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."* |

---

## 12. Kriteria Penerimaan

- **AC-L-01** Uji 3 detik (Bagian 1) terpenuhi di viewport 360 × 740.
- **AC-L-02** Tab Lingkar dan tab Risiko memakai komponen yang sama: top bar, sheet, tombol pill, menubar.
- **AC-L-03** Top bar hanya berisi chip nama lingkar, badge lokasi, dan tombol `User`.
- **AC-L-04** Maksimal satu banner tampil bersamaan.
- **AC-L-05** Setiap kata "Aman" tampil bersama nama pelapor dan waktunya.
- **AC-L-06** Setiap baris di Bagian 9 dan setiap layar S-01 sampai S-20 masih bisa dijangkau.
- **AC-L-07** Tidak ada isi yang tertutup menubar di posisi sheet mana pun.
- **AC-L-08** Atribusi terlihat di semua posisi sheet.
- **AC-L-09** Posisi tombol Check-in dan Lapor Kondisi sama saat Mode Darurat aktif maupun tidak.
- **AC-L-10** Item ★ tidak tampil untuk anggota biasa.
- **AC-L-11** Daftar anggota lengkap hanya ada di tab Lingkar. Tab Risiko menampilkan kartu ringkas.
- **AC-L-12** Mode offline menampilkan snapshot dengan waktunya, dan Check-in serta Lapor Kondisi tetap bisa dipakai.
- **AC-L-13** Request API untuk aksi yang sama tidak berubah.

---

## 13. Urutan Pengerjaan

1. **Kerangka:** pakai ulang komponen tab Risiko (top bar, sheet, tombol pill), perbaikan padding bawah sheet.
2. **Peta:** pin anggota, titik tetap, gunung, kontrol ⟳ dan ◎, legenda, atribusi.
3. **Sheet utama:** hero card dengan chip anggota, dua tombol aksi, Daftar Anggota, Gunung Terkait, Menu Lingkar.
4. **Sheet kecil:** S-09, S-10, S-11.
5. **Layar turunan:** S-08, S-12, S-13, S-14, S-15, S-16, S-17, S-19, S-03.
6. **Layar darurat:** S-18 (setelah keputusan T-01).
7. **Perangkat belum terhubung:** S-01, S-02, S-04, S-05, S-20.
8. **Perubahan tab Risiko** (Bagian 7).
9. **Uji** seluruh kriteria di Bagian 12.
