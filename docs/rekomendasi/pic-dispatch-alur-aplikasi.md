# Alur Aplikasi — Fitur Disposisi Rekomendasi & Pembagian PIC

**Aplikasi:** **VULKAS** (Dashboard Pusdalops `/operator` & Tab Rekomendasi Portal Warga) · **Versi:** 1.1 (Sinkron Ekosistem, 11 Des 2026)
**Untuk:** perancangan UI/UX. Dokumen ini mengatur **alur, isi layar, aksi, dan kondisi** modul Disposisi Rekomendasi & PIC yang tergabung dalam **Dashboard Operator Terpadu** (bersama tab **Radar Evakuasi**, **Pantauan 3D**, dan kontrol **★ Simulasi Drill**) serta tampilan publiknya di tab **Rekomendasi** Portal Warga sesuai [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md). Tata letak, warna, tipografi, dan komponen visual mengikuti [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md).

Rujukan: nomor use case (UC-xx) dari Bagian 4 [pic-dispatch-technical-spec.md](file:///home/dns/Projects/magma/docs/rekomendasi/pic-dispatch-technical-spec.md). Detail teknis ada di dokumen tersebut.

---

## 1. Prinsip UX

1. **Teks resmi adalah sumber utama.** Rekomendasi PVMBG selalu tampil utuh dan tidak diubah. Hasil pembagian PIC hanya *menunjuk* poin rekomendasi mana yang ditangani instansi mana. Hasil itu tidak menulis instruksi baru.
2. **Manusia yang memutuskan.** Hasil dari AI atau aturan lokal selalu berlabel **"Usulan"**. Penugasan baru dianggap final setelah operator menekan **Setujui**. Masyarakat hanya melihat penugasan yang sudah disetujui.
3. **Asal usulan selalu terlihat.** Setiap penugasan menampilkan asalnya: *"Usulan AI"*, *"Usulan aturan lokal"*, atau *"Diubah operator"*, beserta nama operator dan waktunya.
4. **Bahasa sesuai pembaca.** Operator Pusdalops boleh melihat istilah teknis (VAR, VEN, SLA). Halaman publik memakai kalimat pendek dan bahasa sehari-hari.
5. **Selalu jujur soal umur data.** Setiap rekomendasi menampilkan waktu terbit dan kapan data terakhir diambil. Data yang tidak lagi diperbarui diberi tanda jelas.
6. **Sistem tidak memberi vonis bahaya.** Status bahaya yang tampil hanya status resmi dari sumber (Level gunung api, magnitudo, potensi tsunami). **"Prioritas penanganan"** adalah label internal untuk mengurutkan pekerjaan operator. Label itu tidak boleh tampil sebagai tingkat bahaya dan tidak tampil di halaman publik.
7. **Bukan perintah resmi.** Setiap layar yang menampilkan PIC memuat: *"Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."*
8. **Atribusi wajib.** Setiap layar yang menampilkan rekomendasi atau status gunung memuat: *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."* Ini syarat lomba.

---

## 2. Peran Pengguna

| Peran | Siapa | Bisa apa |
|---|---|---|
| **Masyarakat** | Siapa pun, tanpa masuk | Melihat rekomendasi resmi dan penanggung jawab yang **sudah disetujui** operator |
| **Operator** | Petugas Pusdalops yang punya akun | Melihat semua rekomendasi dan usulan, menyetujui, mengubah penugasan, meminta usulan ulang, melihat beban kerja instansi, mengekspor dan membagikan ringkasan |
| **Admin** (★) | Operator yang diberi wewenang tambahan | Semua kemampuan operator, ditambah mengelola daftar instansi PIC dan akun operator |

---

## 3. Peta Navigasi

```mermaid
flowchart TD
    Start([Buka aplikasi]) --> Rute{Portal yang dibuka}

    Rute -- "/ (Tab Rekomendasi Warga)" --> P01[P-01 Halaman Publik Rekomendasi]
    P01 --> P02[P-02 Detail Publik]

    Rute -- "/operator" --> Sesi{Operator sudah masuk?}
    Sesi -- Tidak --> S01[S-01 Masuk Operator]
    S01 --> S02
    Sesi -- Ya --> S02["S-02 Dasbor Rekomendasi\n(Tab di Dashboard Pusdalops Terpadu)"]

    S02 --> S03[S-03 Detail Rekomendasi & Penugasan]
    S02 --> S04[S-04 Minta Usulan Ulang]
    S02 --> S06[S-06 Beban Kerja Instansi]
    S02 --> S09[S-09 Ekspor & Bagikan]
    S02 --> S10[S-10 Status Sistem]
    S02 --> S07[S-07 Daftar Instansi PIC]
    S02 --> S11[S-11 Kelola Operator ★]

    S03 --> S05[S-05 Ubah Penugasan]
    S03 --> S04
    S06 --> S02
    S07 --> S08[S-08 Tambah / Ubah Instansi ★]
```

---

## 4. Daftar Layar

Format tiap layar: **Tujuan · Isi · Aksi · Kondisi khusus**. Urutan isi menunjukkan prioritas informasi, bukan tata letak.

### S-01 Masuk (UC-01)
- **Tujuan:** pintu masuk dasbor operator.
- **Input:** nama pengguna, kata sandi.
- **Aksi:** **Masuk**. Tautan sekunder: **Lihat halaman publik** (ke P-01).
- **Error inline:**

| Kondisi | Pesan |
|---|---|
| Nama pengguna atau kata sandi salah | *"Nama pengguna atau kata sandi salah."* (tidak membedakan mana yang salah) |
| Akun dinonaktifkan | Pesan sama dengan di atas |
| Terlalu banyak percobaan | *"Terlalu banyak percobaan. Coba lagi dalam 15 menit."* |

- **Kondisi:** kalau sesi masih aktif, layar ini dilewati dan langsung ke S-02. Kalau sesi habis saat bekerja, operator dibawa ke sini lalu dikembalikan ke layar terakhir setelah masuk.

### S-02 Dasbor Rekomendasi (layar utama, UC-04)
- **Area banner** di atas. Bisa lebih dari satu, urutan prioritas di Bagian 6.
- **Ringkasan antrean** (angka yang bisa diketuk untuk menyaring):
  - **Perlu disetujui**: usulan yang belum disetujui
  - **Perlu ditinjau ulang**: penugasan disetujui, tetapi rekomendasi resminya sudah berubah
  - **Disetujui**
  - Jumlah per kategori: Gunung Api (VAR), Letusan (VEN), Gempa Bumi, Gerakan Tanah
- **Filter:** antrean, kategori, prioritas penanganan, instansi PIC utama, dan kotak cari (gunung api, lokasi, isi rekomendasi). Pilihan **Tampilkan arsip** (default mati).
- **Daftar rekomendasi.** Urutan default: *Perlu ditinjau ulang*, lalu *Perlu disetujui*, lalu prioritas penanganan, lalu waktu terbit terbaru. Isi per kartu:
  1. Judul dan lokasi, misalnya *"Erupsi G. Semeru — G. Semeru (SMR)"*
  2. **Status resmi**, misalnya *"Level III (Siaga) sejak 15 Jul 2026"* atau *"M 5,6 · kedalaman 10 km · Tidak berpotensi tsunami"*
  3. Kategori dan waktu terbit
  4. Prioritas penanganan (internal) dan SLA, misalnya *"Prioritas Kritis · Segera (< 1 jam)"*
  5. Status penugasan: *"Usulan AI"*, *"Usulan aturan lokal"*, *"Disetujui — Budi, 10.03"*, atau *"Perlu ditinjau ulang"*
  6. PIC utama dan jumlah instansi pendukung, misalnya *"PVMBG / Badan Geologi + 3 pendukung"*
  7. Cuplikan rekomendasi (maksimal 2 baris)
- **Aksi:**
  - Ketuk kartu untuk ke S-03
  - Centang beberapa kartu, lalu:
    - **Minta usulan ulang**, ke S-04
    - **Setujui yang dipilih** (hanya untuk kartu berstatus *Perlu disetujui*), dengan konfirmasi: *"Anda akan menyetujui {n} usulan tanpa membuka detailnya. Lanjutkan?"*
  - Menu lain di dalam modul PIC & header terpadu: Tab **Radar Evakuasi** (`/operator`), Tab **Pantauan 3D**, **★ Simulasi Drill** (Admin), serta sub-menu modul PIC: Beban Kerja (S-06), Ekspor & Bagikan (S-09), Status Sistem (S-10), Daftar Instansi (S-07), ★ Kelola Operator (S-11), **Keluar**
- **Footer:** atribusi dan disclaimer PIC (wajib).
- **Kondisi:**
  - Memuat: tampilkan data terakhir yang sudah ada sambil memuat. Hindari layar kosong.
  - Tidak ada hasil filter: *"Tidak ada rekomendasi yang cocok dengan filter ini."* dengan tombol **Hapus filter**.
  - Rekomendasi tanpa penugasan sama sekali (usulan belum dibuat): *"Usulan sedang disiapkan…"*.
  - Daftar diperbarui otomatis tiap 60 detik selama layar terlihat. Kartu yang sedang dicentang tidak boleh hilang atau berpindah posisi saat diperbarui.

### S-03 Detail Rekomendasi & Penugasan (UC-06, UC-07)
- **Bagian A — Data resmi** (selalu di atas):
  1. Judul, kategori, lokasi (dan provinsi kalau ada)
  2. Status resmi beserta tanggal berlaku
  3. Waktu terbit dan pelapor, misalnya *"Terbit 11 Des 2026, 09.30 WIB · Pos Pengamatan PVMBG"*
  4. **Teks rekomendasi utuh**, dipecah per poin bernomor apa adanya
  5. Tautan **Lihat di MAGMA Indonesia**
  6. Atribusi
- **Bagian B — Penugasan:**
  1. Status penugasan dan asal usulan, misalnya *"Usulan AI (gemma3) · 09.40"*
  2. Prioritas penanganan (internal) dan target SLA
  3. **PIC utama**: nama instansi dan mandatnya
  4. **Instansi pendukung** (0–3)
  5. **Tindak lanjut per poin rekomendasi**: setiap poin bernomor diikuti instansi yang menanganinya, misalnya *"[Polri] Masyarakat tidak beraktivitas dalam radius 5 km dari kawah/puncak."* Poin tanpa instansi tampil *"Belum ada instansi"*
  6. Tindak lanjut tambahan dari operator, kalau ada, dengan label *"ditambahkan Budi"*
  7. Alasan usulan (dari AI atau aturan), dengan label *"Alasan usulan"*
  8. Riwayat singkat, misalnya *"Diusulkan AI 09.40 · Diubah Budi 10.02 · Disetujui Budi 10.03"*
- **Aksi:**
  - **Setujui** (kalau statusnya *Perlu disetujui* atau *Perlu ditinjau ulang*)
  - **Ubah**, ke S-05
  - **Minta usulan ulang**, ke S-04 dengan item ini terpilih
  - **Salin ringkasan** item ini untuk WhatsApp
- **Kondisi:**
  - *Perlu ditinjau ulang*: tampilkan di atas Bagian B *"Rekomendasi resmi berubah pada {waktu}. Periksa apakah penugasan masih sesuai."* Teks rekomendasi versi saat disetujui bisa dibuka untuk dibandingkan.
  - PIC utama melebihi kapasitas: *"⚠ Basarnas sudah menangani 21 dari 20 tugas aktif."* Ini peringatan, bukan larangan.
  - Instansi yang sudah dinonaktifkan tetap tampil dengan label *"(nonaktif)"*.
  - Rekomendasi arsip hanya bisa dibaca, tanpa aksi Setujui, Ubah, atau usulan ulang.

### S-04 Minta Usulan Ulang (UC-05)
- **Tujuan:** meminta sistem membuat usulan baru untuk item terpilih, misalnya setelah daftar instansi berubah.
- **Isi:**
  - Jumlah item terpilih (maksimal 30)
  - Kalau ada item yang sudah disetujui: *"{n} item sudah disetujui. Usulan ulang akan mengubah statusnya menjadi 'Perlu disetujui'."* dengan pilihan:
    - (•) **Lewati yang sudah disetujui** (default)
    - ( ) **Sertakan juga**
  - Cara usulan dibuat: *"AI"* atau *"Aturan lokal"* (hanya informasi, mengikuti pengaturan server)
- **Aksi:** **Minta Usulan**, lalu kembali ke S-02 dengan banner *"Usulan ulang diminta untuk {n} rekomendasi. Biasanya selesai dalam 1–2 menit."* Kartu terkait berlabel *"Usulan sedang disiapkan…"* sampai selesai.
- **Kondisi:**
  - Lebih dari 30 item: tombol nonaktif dengan keterangan *"Pilih maksimal 30 item sekaligus."*
  - Batas permintaan tercapai: *"Terlalu banyak permintaan usulan. Coba lagi beberapa menit lagi."*
  - Kalau AI gagal atau kuotanya habis, sistem otomatis memakai aturan lokal. Kartu hasilnya berlabel *"Usulan aturan lokal"*. Ini bukan error.

### S-05 Ubah Penugasan (UC-06)
- **Input:**
  - **PIC utama**: pilih satu dari instansi aktif. Tampilkan beban saat ini, misalnya *"Basarnas (12/20)"*
  - **Instansi pendukung**: centang, maksimal 3, tidak boleh sama dengan PIC utama
  - **Prioritas penanganan**: Kritis · Tinggi · Sedang · Rendah
  - **Target SLA**: pilihan **Segera (< 1 jam) · Cepat (< 4 jam) · Terjadwal (< 24 jam) · Pemantauan rutin · Lainnya** ("Lainnya" diisi bebas, maksimal 40 karakter)
  - **Tindak lanjut per poin**: untuk setiap poin rekomendasi, pilih instansi atau *"Belum ada instansi"*. Teks poin tidak bisa diubah
  - **Tindak lanjut tambahan** (opsional, maksimal 5): pilih instansi dan tulis teks (maksimal 200 karakter)
  - **Catatan** (opsional, maksimal 500 karakter)
- **Aksi:** **Simpan dan Setujui**, **Batal**.
- **Hasil:** kembali ke S-03 dengan pesan *"Penugasan disimpan dan disetujui, 10.03."* Status menjadi *"Disetujui — {operator}"* dan asal menjadi *"Diubah operator"*.
- **Kondisi:**
  - Konflik (operator lain menyimpan lebih dulu): *"Penugasan ini baru saja diubah oleh Sari pada 10.41. Muat ulang untuk melihat perubahan."* Isian form tidak hilang.
  - Gagal jaringan: pesan singkat dan tombol coba lagi. Isian form tidak hilang. Status **tidak boleh** tampil tersimpan sebelum server mengonfirmasi.

### S-06 Beban Kerja Instansi
- **Isi:** kartu per instansi aktif:
  - Nama instansi dan mandat singkat
  - Tugas aktif sebagai PIC utama / kapasitas maksimal, misalnya *"12 / 20"*
  - Jumlah tugas prioritas Kritis dan Tinggi
  - Penanda kalau melebihi kapasitas
- **Aksi:** ketuk kartu untuk membuka S-02 dengan filter instansi tersebut.
- **Catatan:** "tugas aktif" dihitung dari rekomendasi yang tidak diarsip, baik berstatus usulan maupun disetujui.

### S-07 Daftar Instansi PIC (UC-08)
- **Isi:** daftar instansi dengan nama, mandat, bidang, wilayah kerja, kapasitas maksimal, status aktif, dan kata kunci mandat.
- **Aksi:**
  - Operator: hanya melihat
  - ★ Admin: **Tambah instansi** (ke S-08), ketuk instansi untuk mengubah (ke S-08), sakelar **Aktif/Nonaktif**
- **Kondisi:**
  - Menonaktifkan instansi yang masih punya tugas aktif: konfirmasi *"{Instansi} masih menangani {n} tugas aktif. Instansi nonaktif tidak dipakai di usulan baru, tetapi penugasan yang ada tidak berubah."*
  - Instansi tidak bisa dihapus, hanya dinonaktifkan, supaya riwayat penugasan tetap utuh.
  - Minimal harus ada 1 instansi aktif. Menonaktifkan instansi aktif terakhir ditolak dengan pesan *"Minimal harus ada 1 instansi aktif."*

### S-08 Tambah / Ubah Instansi ★
- **Input:**
  - Nama instansi (wajib, maksimal 60 karakter, unik)
  - Mandat atau peran utama (wajib, maksimal 120 karakter)
  - Bidang (opsional)
  - Wilayah kerja (opsional)
  - Kata kunci mandat (1–20 kata kunci, masing-masing maksimal 40 karakter). Dipakai aturan lokal dan AI untuk mencocokkan poin rekomendasi
  - Kapasitas maksimal tugas aktif (1–100)
- **Aksi:** **Simpan**, **Batal**.
- **Error:** nama sudah dipakai: *"Nama instansi '{nama}' sudah ada."*

### S-09 Ekspor & Bagikan (UC-09)
- **Isi:**
  - Cakupan: **Sesuai filter dasbor saat ini** (default) atau **Hanya yang dicentang**
  - Status yang disertakan: **Hanya yang disetujui** (default) atau **Semua, termasuk usulan**
  - Pratinjau ringkasan WhatsApp (contoh di Bagian 7)
- **Aksi:** **Salin ringkasan WhatsApp**, **Unduh CSV**, **Unduh JSON**.
- **Catatan:** ringkasan yang memuat usulan menandai setiap item yang belum disetujui dengan *"(usulan, belum disetujui)"*.

### S-10 Status Sistem (UC-12)
- **Isi:**
  - Per sumber data (Gunung Api, VAR, VEN, Gerakan Tanah, Gempa Bumi): waktu sinkronisasi berhasil terakhir dan pesan error terakhir dalam bahasa sederhana
  - Pembuat usulan: *"AI ({penyedia}, {model})"* atau *"Aturan lokal (AI tidak aktif)"*
  - Pemakaian AI hari ini: *"{n} dari {batas} permintaan"*
  - Jumlah antrean usulan yang sedang menunggu
- **Aksi:** tidak ada. Layar ini hanya informasi. Kredensial dan kunci API **tidak pernah** tampil atau bisa diisi dari layar mana pun.

### S-11 Kelola Operator ★ (UC-10)
- **Isi:** daftar operator: nama tampilan, nama pengguna, peran (Operator/Admin), status aktif, terakhir aktif.
- **Aksi:**
  - **Tambah operator**: nama tampilan, nama pengguna, peran, kata sandi awal (minimal 12 karakter)
  - **Atur ulang kata sandi** (dengan konfirmasi). Semua sesi operator tersebut ikut keluar
  - **Nonaktifkan / Aktifkan** (dengan konfirmasi). Menonaktifkan langsung mengeluarkan semua sesinya
  - **Jadikan Admin / Jadikan Operator**
- **Kondisi:**
  - Admin tidak bisa menonaktifkan atau menurunkan dirinya sendiri: *"Minta admin lain melakukan ini."*
  - Admin aktif terakhir tidak bisa diturunkan atau dinonaktifkan: *"Minimal harus ada 1 admin aktif."*

### P-01 Halaman Publik (UC-11)
- **Tujuan:** masyarakat melihat rekomendasi resmi dan siapa penanggung jawab tindak lanjutnya.
- **Isi:**
  - Judul dan penjelasan singkat, misalnya *"Rekomendasi resmi kebencanaan geologi dan instansi penanggung jawab tindak lanjutnya."*
  - Filter: kotak cari (lokasi, gunung, isi rekomendasi) dan kategori: **Semua · Gunung Api · Gempa Bumi · Gerakan Tanah**
  - Kartu per rekomendasi (hanya yang tidak diarsip):
    1. Judul dan lokasi
    2. Status resmi, misalnya *"Level III (Siaga) sejak 15 Jul 2026"*
    3. Waktu terbit
    4. Cuplikan rekomendasi (3 baris) dan tautan **Baca selengkapnya** (ke P-02)
    5. Kalau sudah disetujui: **Penanggung jawab:** PIC utama dan pendukung, beserta 3 tindak lanjut pertama. Kalau belum: *"Penanggung jawab sedang ditetapkan."*
  - Disclaimer PIC dan footer atribusi
- **Kondisi:**
  - Prioritas penanganan, alasan usulan, nama operator, dan usulan yang belum disetujui **tidak pernah** tampil di halaman publik.
  - Penugasan berstatus *Perlu ditinjau ulang* tetap tampil dengan catatan *"Rekomendasi resmi baru diperbarui. Penanggung jawab sedang ditinjau ulang."*
  - Tautan **Ke Dasbor Operator** hanya berupa tautan ke S-01, tanpa info apa pun tentang akun.

### P-02 Detail Publik
- **Isi:** Bagian A dari S-03 (data resmi utuh), lalu penanggung jawab dan semua tindak lanjut yang disetujui, disclaimer PIC, dan atribusi.
- **Aksi:** **Lihat di MAGMA Indonesia**, **Kembali**.

---

## 5. Alur Pengguna

### F-01 Sistem menyiapkan usulan otomatis (UC-02, UC-03)
1. Server mengambil data terbaru dari MAGMA secara berkala (lihat jadwal di spesifikasi teknis).
2. Untuk rekomendasi baru, atau usulan yang isi rekomendasinya berubah, server membuat usulan PIC dengan AI. Kalau AI tidak aktif atau gagal, server memakai aturan lokal.
3. Usulan muncul di S-02 dengan status *Perlu disetujui*. Tidak ada aksi operator yang diperlukan untuk langkah 1–3.

### F-02 Operator meninjau dan menyetujui usulan (UC-06)
1. S-01: operator masuk.
2. S-02: banner *"3 usulan prioritas Kritis/Tinggi menunggu persetujuan"*. Operator mengetuk banner, dan daftar tersaring.
3. S-03: operator membaca teks resmi dan pembagian tindak lanjut per poin.
4. Kalau sesuai: **Setujui**. Kalau tidak: **Ubah** (S-05), sesuaikan, lalu **Simpan dan Setujui**.
5. Penugasan langsung terlihat di halaman publik (P-01).

```mermaid
sequenceDiagram
    participant W as Server (jadwal)
    participant M as API MAGMA
    participant AI as Penyedia AI
    actor O as Operator
    actor P as Masyarakat
    W->>M: Ambil VAR / VEN / Gempa / Gerakan Tanah
    W->>AI: Usulkan PIC untuk item baru
    AI-->>W: Usulan (divalidasi server)
    O->>W: S-02 → S-03 baca usulan
    O->>W: Setujui / Ubah lalu Setujui
    P->>W: P-01 lihat penanggung jawab yang disetujui
```

### F-03 Rekomendasi resmi berubah (UC-07)
1. VAR baru terbit untuk G. Semeru dengan isi rekomendasi yang berbeda dari sebelumnya.
2. Kalau penugasan lama masih *Usulan*, sistem membuat usulan baru secara otomatis.
3. Kalau penugasan lama sudah *Disetujui*, sistem **tidak** mengubahnya. Statusnya menjadi *Perlu ditinjau ulang*, dan S-02 menampilkan banner.
4. Operator membuka S-03, membandingkan teks lama dan baru, lalu **Setujui** apa adanya, **Ubah**, atau **Minta usulan ulang**.
5. Selama ditinjau ulang, halaman publik tetap menampilkan penanggung jawab lama dengan catatan peninjauan.
6. Kalau VAR baru terbit tetapi isi rekomendasi dan levelnya sama persis, tidak ada yang berubah dan tidak ada permintaan baru ke AI.

### F-04 Operator meminta usulan ulang (UC-05)
1. S-02: centang beberapa item, lalu **Minta usulan ulang**.
2. S-04: pilih apakah item yang sudah disetujui disertakan, lalu **Minta Usulan**.
3. Kembali ke S-02. Kartu berlabel *"Usulan sedang disiapkan…"* lalu berubah menjadi *Perlu disetujui* setelah selesai.

### F-05 Admin mengelola instansi PIC (UC-08)
1. S-07: **Tambah instansi**, lalu S-08, misalnya "PMI / Tagana Kemensos" dengan kata kunci "dapur umum, pengungsian, logistik".
2. **Simpan**. Instansi baru langsung dipakai untuk usulan berikutnya.
3. Usulan yang sudah ada tidak berubah. Kalau perlu, operator meminta usulan ulang (F-04).

### F-06 Ekspor dan bagikan ke grup koordinasi (UC-09)
1. S-02: atur filter, misalnya kategori Gunung Api dan antrean Disetujui.
2. S-09: periksa pratinjau, lalu **Salin ringkasan WhatsApp**, atau **Unduh CSV** untuk rapat.

### F-07 Masyarakat melihat penanggung jawab (UC-11)
1. Buka `/masyarakat` (P-01) tanpa masuk.
2. Cari "Semeru", lalu baca status resmi, rekomendasi, dan penanggung jawabnya.
3. Buka **Baca selengkapnya** (P-02) atau **Lihat di MAGMA Indonesia**.

### F-08 Data MAGMA atau AI bermasalah
1. Sinkronisasi gagal: data lama tetap tampil dengan waktu aslinya. Setelah 2 siklus gagal berturut-turut, S-02 menampilkan banner *"Data belum diperbarui sejak {waktu}"*, dan P-01 menampilkan *"Data per {waktu}"*.
2. AI gagal atau kuotanya habis: usulan tetap dibuat dengan aturan lokal dan berlabel *"Usulan aturan lokal"*. Operator tetap bisa bekerja seperti biasa.
3. Setelah layanan pulih, data dan usulan diperbarui otomatis.

---

## 6. Banner di S-02

Kalau lebih dari satu kondisi berlaku, tampilkan sesuai urutan prioritas ini. Desain boleh menampilkan satu banner utama dan menyembunyikan sisanya di balik penanda.

| Prioritas | Kondisi | Teks | Aksi |
|---|---|---|---|
| 1 | Sinkronisasi sumber data gagal ≥ 2 siklus berturut-turut | *"Data {sumber} belum diperbarui sejak {waktu}. Informasi bisa sudah tidak terkini."* | Status Sistem (S-10) |
| 2 | Ada penugasan *Perlu ditinjau ulang* | *"{n} penugasan perlu ditinjau ulang karena rekomendasi resmi berubah."* | Saring antrean |
| 3 | Ada usulan Kritis/Tinggi yang belum disetujui | *"{n} usulan prioritas Kritis/Tinggi menunggu persetujuan."* | Saring antrean |
| 4 | Instansi melebihi kapasitas | *"{Instansi} menangani {n} dari {maks} tugas aktif."* | Beban Kerja (S-06) |
| 5 | AI tidak aktif atau kuota habis | *"Usulan AI tidak tersedia ({alasan}). Usulan dibuat dengan aturan lokal."* | — |

---

## 7. Teks Baku

| Konteks | Teks |
|---|---|
| Footer atribusi | *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."* |
| Disclaimer PIC | *"Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut."* |
| Status resmi gunung api | *"Level {I/II/III/IV} ({Normal/Waspada/Siaga/Awas}) sejak {tanggal}"* |
| Status resmi letusan | *"{tingkat_aktivitas dari sumber} · Letusan {tanggal}, {jam} {zona}"* |
| Status resmi gempa | *"M {5,6} · kedalaman {10} km · {Berpotensi tsunami / Tidak berpotensi tsunami}"* |
| Status resmi gerakan tanah | *"Tanggapan Gerakan Tanah · {kab/kota}, {provinsi}"* |
| Status penugasan | *"Usulan AI ({model})"* · *"Usulan aturan lokal"* · *"Disetujui — {operator}, {jam}"* · *"Perlu ditinjau ulang — rekomendasi berubah {waktu}"* · *"Usulan sedang disiapkan…"* |
| Prioritas penanganan | *"Prioritas {Kritis/Tinggi/Sedang/Rendah}"*, hanya di layar operator |
| SLA bawaan | Kritis: *"Segera (< 1 jam)"* · Tinggi: *"Cepat (< 4 jam)"* · Sedang: *"Terjadwal (< 24 jam)"* · Rendah: *"Pemantauan rutin"* |
| Tindak lanjut per poin | *"[{Instansi}] {teks poin rekomendasi apa adanya}"* |
| Tindak lanjut tambahan | *"[{Instansi}] {teks} (ditambahkan {operator})"* |
| Poin tanpa instansi | *"Belum ada instansi"* |
| Publik, belum disetujui | *"Penanggung jawab sedang ditetapkan."* |
| Publik, sedang ditinjau | *"Rekomendasi resmi baru diperbarui. Penanggung jawab sedang ditinjau ulang."* |
| Kelebihan kapasitas | *"⚠ {Instansi} sudah menangani {n} dari {maks} tugas aktif."* |
| Data tidak terkini | *"Data {sumber} belum diperbarui sejak {waktu}."* |

**Ringkasan WhatsApp (S-09, S-03):**
```
*Pembagian PIC — VULKAS* (per 11 Des 2026, 10.55 WIB)
1. [Kritis] Erupsi G. Semeru — G. Semeru (SMR) · Level III (Siaga)
   • PIC utama: PVMBG / Badan Geologi
   • Pendukung: Basarnas, BNPB / BPBD, TNI · SLA: Segera (< 1 jam)
   • Disetujui — Budi, 10.03
2. [Tinggi] Gempa Bumi Kab. Cianjur — M 5,6 · Tidak berpotensi tsunami
   • PIC utama: BMKG (usulan, belum disetujui)
Sumber: MAGMA Indonesia, PVMBG · Diperbarui 11 Des 2026, 10.50 WIB.
Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut. Aplikasi ini bukan kanal peringatan resmi PVMBG.
```

Format angka Indonesia: `5,6`, jam `10.42`, tanggal `11 Des 2026`. Zona waktu selalu ditulis (WIB/WITA/WIT).

**Kata yang tidak boleh dipakai sistem** sebagai hasil hitungan: "Aman", "Bahaya", "Zona merah", "Harus mengungsi", dan label bahaya buatan sendiri seperti "Bahaya KRITIS". Kata "Kritis/Tinggi/Sedang/Rendah" hanya boleh muncul sebagai **prioritas penanganan** di layar operator.

---

## 8. Kondisi Umum di Semua Layar

| Kondisi | Perilaku |
|---|---|
| Memuat | Tampilkan data terakhir (kalau ada) sambil memuat. Hindari layar kosong |
| Gagal jaringan | Pesan singkat dan tombol coba lagi. Input pengguna tidak hilang. Jangan menampilkan "tersimpan" sebelum server mengonfirmasi |
| Data lama | Setiap rekomendasi menampilkan waktu terbit. Sumber yang gagal diperbarui ≥ 2 siklus diberi tanda "data tidak terkini" |
| Sesi habis | Ke S-01, lalu kembali ke layar terakhir setelah masuk. Isian form yang belum tersimpan boleh hilang, tetapi beri peringatan sebelumnya kalau bisa |
| Tidak berwenang | Operator yang membuka layar ★: *"Hanya admin yang bisa membuka halaman ini."* |
| Aksi berisiko (setujui massal, nonaktifkan instansi/operator, atur ulang kata sandi, usulan ulang untuk item disetujui) | Selalu ada konfirmasi |
| Aksesibilitas | Status tidak hanya dibedakan lewat warna, tetapi juga lewat teks. Semua aksi bisa dijalankan dengan keyboard |

---

## 9. Pemetaan Layar ke Use Case

| Layar | Use case |
|---|---|
| S-01 | UC-01 |
| S-02 | UC-04 |
| S-03 | UC-06, UC-07 |
| S-04 | UC-05 |
| S-05 | UC-06 |
| S-06 | UC-04 (beban kerja) |
| S-07, S-08 | UC-08 |
| S-09 | UC-09 |
| S-10 | UC-12 |
| S-11 | UC-10 |
| P-01, P-02 | UC-11 |
| Tanpa layar (server) | UC-02, UC-03 |
