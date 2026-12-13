# Alur Aplikasi — Fitur Radar Evakuasi & Peringatan Darurat Level IV

**Aplikasi:** **VULKAS** (Web + PWA Terpadu) · **Versi:** 1.0 (11 Des 2026)  
**Untuk:** perancangan UI/UX Portal Warga & Dashboard Pusdalops. Dokumen ini mengatur **alur, isi layar, aksi, aturan anti-status-basi, dan kondisi**. Tata letak dan komponen visual mengacu pada [design_system_magma_geohazard_google_stitch.md](file:///home/dns/Projects/magma/docs/design_system_magma_geohazard_google_stitch.md).

Detail teknis ada di [radar-evakuasi-technical-spec.md](file:///home/dns/Projects/magma/docs/radar_evakuasi/radar-evakuasi-technical-spec.md) dan konteks ekosistem ada di [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md).

---

## 1. Prinsip UX

1. **Warga Tanpa Login, Operator Wajib Login.** Warga lereng gunung tidak pernah diminta membuat akun, email, atau kata sandi. Perangkat otomatis terhubung secara anonim begitu warga menyetujui izin lokasi. Sebaliknya, seluruh layar Dashboard Radar Evakuasi wajib login operator demi keamanan dan perlindungan privasi lokasi warga.
2. **Privasi Berjenjang Berbasis Tingkat Aktivitas.** Lokasi terakhir perangkat disimpan untuk mendeteksi kawasan gunung warga, tetapi titik koordinat presisi **hanya dibuka di Dashboard Operator** saat gunung berstatus **Level III (Siaga)**, **Level IV (Awas)**, terjadi **letusan baru (VEN)**, atau **Simulasi Latihan (Drill)** aktif. Pada Level I–II, operator hanya melihat angka agregat jumlah perangkat per kawasan gunung.
3. **Kategori Kerentanan Pribadi 1-Ketukan.** Warga dapat memilih profil kerentanan dirinya sendiri (**Umum · Lansia · Disabilitas · Ibu Hamil**) hanya dengan mengetuk chip pilihan (tanpa mengetik, tanpa fitur melaporkan keluarga lain agar tidak terjadi data ganda). Di peta operator, kategori ini langsung dibedakan lewat warna titik yang kontras.
4. **Anti-Status-Basi Otomatis.** Warga yang sedang panik sering menekan *"Butuh Bantuan"* lalu ikut mengungsi tanpa sempat memperbarui statusnya. Sistem memanfaatkan perubahan posisi GPS secara otomatis untuk mendeteksi apakah warga **sedang bergerak menjauh** atau **sudah keluar dari radius larangan**, serta meredupkan sinyal yang tidak terbarui lebih dari 15 menit.
5. **Simulasi Latihan Tidak Pernah Mengubah Data Resmi.** Saat operator menyalakan *Simulasi Latihan Level IV (Drill Mode)* untuk uji coba atau demonstrasi, baik layar warga maupun dashboard operator wajib menampilkan label tegas bahwa alarm tersebut adalah **Simulasi Latihan**, sementara status resmi gunung dari MAGMA tetap ditampilkan apa adanya.
6. **Atribusi Wajib & Tanpa Vonis Sistem.** Sistem tidak pernah memberi label vonis buatan sendiri (*"Zona Aman"* / *"Zona Merah"*), melainkan fakta terukur (jarak ke puncak, posisi terhadap radius rekomendasi resmi, dan level KRB). Setiap layar wajib memuat: *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."*

---

## 2. Peran Pengguna

| Peran | Siapa | Bisa apa |
| :--- | :--- | :--- |
| **Warga (Tanpa Akun)** | Masyarakat di sekitar gunung api yang membuka PWA di ponsel | Memberi izin lokasi & notifikasi, memilih kategori kerentanan pribadi, melihat jarak & profil risiko gunung terdekat, menerima alarm darurat layar penuh saat Level IV / Simulasi Drill, mengirim status kondisi + Live GPS |
| **Operator Pusdalops** | Petugas BPBD / Pusdalops yang masuk ke `/operator` | Melihat peringatan gunung kritis/Level IV, memantau peta sebaran titik warga berdasarkan warna kategori kerentanan & kesegaran GPS, menyaring titik prioritas, melihat statistik jiwa di zona bahaya, berpindah ke tab Disposisi PIC & Pantauan 3D |
| **Admin Pusdalops** (★) | Operator dengan wewenang penuh | Semua kemampuan operator, ditambah mengaktifkan/menghentikan **Mode Simulasi Latihan (Drill Level IV)** pada gunung tertentu |

---

## 3. Peta Navigasi

```mermaid
flowchart TD
    subgraph Warga["Portal Warga (PWA Mobile — /)"]
        WStart([Buka Aplikasi]) --> WCek{Sudah pernah\norientasi izin?}
        WCek -- Belum --> W01[W-01 Izin Lokasi & Kategori Kerentanan]
        WCek -- Sudah --> WAlarm{Gunung kawasan ini\nLevel IV / Drill aktif?}
        W01 --> WAlarm

        WAlarm -- Ya & belum konfirmasi --> W03[W-03 Alarm Darurat Layar Penuh]
        WAlarm -- Tidak / sudah konfirmasi --> W02[W-02 Peta Risiko Saya]

        W03 -- "Pilih Kondisi\n(Otomatis Live GPS)" --> W02
        W02 -- "Terdeteksi keluar radius /\nsinyal > 15 mnt" --> W04[W-04 Kartu Konfirmasi Ulang Kondisi]
        W04 --> W02
        W02 --> W05[W-05 Ubah Kategori Kerentanan & Izin]
    end

    subgraph Operator["Dashboard Pusdalops (Desktop Web — /operator)"]
        OStart([Buka /operator]) --> OLogin{Sudah masuk?}
        OLogin -- Belum --> O01[S-01 Masuk Operator]
        OLogin -- Ya --> O02[R-01 Radar Evakuasi Peta Utama]
        O01 --> O02

        O02 -- "Klik Titik Warga" --> O03[R-02 Kartu Detail Titik Warga]
        O02 -- "Klik Simulasi Latihan ★" --> O04[R-03 Modal Kontrol Simulasi Drill Level IV]
        O02 -- "Buka 3D Gunung Ini" --> O3D[Pantauan Lereng 3D /3d?embed=1]
        O02 -- "Tab Navigasi Atas" --> OPIC[Disposisi Rekomendasi & PIC]
    end
```

---

## 4. Daftar Layar — Sisi Warga (PWA)

### W-01 Orientasi Awal: Izin Lokasi & Kategori Kerentanan
- **Tujuan:** satu layar pengantar ramah-lansia saat warga pertama kali membuka aplikasi (tanpa registrasi akun).
- **Isi:**
  1. Judul singkat: *"Deteksi Risiko Gunung Api di Sekitar Anda"*
  2. Pilihan 1-ketukan **Kategori Saya (opsional, default: Umum):**
     - **Umum** · **Lansia** · **Disabilitas** · **Ibu Hamil**
     - Keterangan singkat: *"Membantu petugas mengenali kebutuhan prioritas bila terjadi evakuasi darurat."*
  3. Kotak centang persetujuan (*consent*): teks baku di Bagian 7.
- **Aksi:**
  - **Aktifkan Lokasi & Mulai** (meminta dialog izin GPS browser + izin notifikasi Web Push, lalu masuk ke W-02)
  - **Masuk Tanpa Lokasi** (tetap bisa melihat daftar gunung, rekomendasi publik, simulasi 3D, dan check-in titik tetap di Lingkar Keluarga)
- **Kondisi:** kalau warga menolak dialog GPS browser, aplikasi tidak memblokir dan lanjut ke W-02 dengan banner pengingat izin lokasi.

### W-02 Peta Risiko Saya (Tab Utama Portal Warga)
- **Isi di atas peta layar penuh (*Full-Screen Map-First*, tanpa header atas `CitizenPortalShell`):**
  1. **Floating Top Bar di atas peta:**
     - **Kiri:** Tombol ikon **`Settings`** bundar (`#FFFFFF`, menuju panel profil `W-05`) + badge status GPS (*"GPS Aktif • ..."* / *"Lokasi Belum Aktif"*).
     - **Kanan:** Tombol ikon **`User`** bundar (`#303CEC` Primary Brand) menuju Dashboard Operator Pusdalops (`/operator`).
  2. **Notifikasi izin/error GPS (non-blocking):** muncul di atas peta dengan tombol tutup `X` di pojok kanan atas dan otomatis tertutup setelah **5 detik**.
  3. **Peta interaktif layar penuh (`100dvh`):** titik posisi saya, penanda puncak gunung terdekat, lingkaran radius larangan utama, poligon sektor bahaya dari rekomendasi resmi, serta **pin posisi anggota Lingkar Keluarga** (bila tergabung).
  4. **Legenda ringkas, atribusi OpenStreetMap, & tombol segarkan GPS:** selalu menempel dinamis tepat di atas tepi atas bottom sheet saat sheet ditarik naik atau turun.
  5. **Draggable Blue Bottom Sheet (`#303CEC`, `rounded-t-[28px]`):** dapat ditarik naik-turun atau diketuk pada handle dengan 3 titik snap (`34% / 56% / 82% dvh`); scroll isi di dalam sheet hanya aktif saat sheet terbuka penuh (`≥ 75% dvh`):
     - **Hero Card Midnight Navy (`#0F0B2C`):** nama gunung kawasan & badge status resmi (mis. *"G. Semeru · Level III (Siaga) · sejak 15 Jul 2026"*), tanggal rekomendasi VAR, fakta jarak & arah faktual (*"6,2 km arah tenggara dari puncak · Di luar radius larangan utama 5 km"*), peringatan sektor, serta mini pill `KRB`, `Kerentanan Longsor`, dan profil aktif.
     - **Dua Tombol Aksi Utama (`52px` pill):** **`Perbarui GPS`** (`#FED41E`) dan **`Kelola Keluarga` / `Lingkar Keluarga`** (`#0F0B2C`, berpindah ke tab Lingkar Keluarga).
     - **Daftar Anggota Keluarga:** memuat kartu anggota keluarga dari `GET /api/circles/state` (dengan fallback snapshot offline IndexedDB) lengkap dengan inisial, umur lokasi, laporan keselamatan manusia, dan fakta posisi terukur — atau kartu ajakan bergabung/membuat Lingkar Keluarga bila belum bergabung.
  6. **Floating Pill Bottom Navigation:** *Risiko Saya* (aktif) · *Lingkar Keluarga* · *Peta 3D* · *Rekomendasi*
  7. **Footer atribusi wajib.**
- **Kondisi:**
  - Selama layar ini terbuka, lokasi diperbarui ke server setiap berpindah ≥ 200 m atau setiap 5 menit (pada kondisi normal), dan setiap 30–60 detik saat Mode Darurat Level IV / Drill aktif.

### W-03 Alarm Darurat Layar Penuh (*Full-Screen Emergency Takeover*)
- **Kapan muncul:** otomatis menutup seluruh layar saat gunung tempat warga berada (`≤ 40 km` dari puncak) berstatus **Level IV (Awas)** — atau saat **Simulasi Drill Level IV** dipicu operator (termasuk mode siaran ke semua perangkat) — dan warga belum mengirim konfirmasi kondisi untuk kejadian tersebut.
- **Perilaku perangkat:**
  - Layar dikunci tetap menyala (*Screen Wake Lock*).
  - Ponsel bergetar berpola darurat dan membunyikan **sirene peringatan** (*Web Audio API*). Tersedia tombol kecil **"Bisukan Suara"** di pojok kanan atas agar warga lansia tidak panik, tetapi layar konfirmasi tetap terbuka.
- **Isi:**
  1. *(Khusus bila dipicu Drill)* Pita kuning-hitam mencolok di paling atas: **"SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA (Status resmi G. Semeru tetap Level III Siaga)"**.
  2. Header peringatan kontras tinggi: **"PERINGATAN DARURAT: G. {Nama} LEVEL IV (AWAS)"** beserta waktu pembaruan resmi.
  3. Fakta posisi warga saat ini: *"Jarak terakhir Anda: 4,1 km dari puncak (di dalam radius larangan 5 km) · Kategori: Lansia."*
  4. Pertanyaan tunggal berukuran besar: **"Bagaimana kondisi Anda sekarang?"**
- **Aksi Utama (3 tombol raksasa, 1 ketukan langsung menghentikan sirene + mengaktifkan Live GPS + mengirim status):**
  1. **`BUTUH BANTUAN EVAKUASI`** (Merah `#F65A4B`) — untuk warga yang kesulitan mengungsi sendiri di lokasi tersebut.
  2. **`SEDANG MENGUNGSI MANDIRI`** (Kuning `#FED41E`) — untuk warga yang sedang bergerak keluar kawasan bahaya.
  3. **`SUDAH DI TEMPAT AMAN`** (Hijau `#3C8558`) — untuk warga yang sudah berada di pengungsian/luar area terdampak.
- **Kondisi izin lokasi mati:** bila izin GPS belum aktif saat warga menekan salah satu tombol, browser langsung memunculkan dialog izin lokasi disertai petunjuk singkat *"Izinkan lokasi agar petugas mengetahui titik Anda."*

### W-04 Kartu Konfirmasi Ulang Kondisi (Anti-Status-Basi)
- **Kapan muncul (sebagai *bottom sheet* ringan di W-02):**
  - **Kondisi A — Terdeteksi Keluar Radius Larangan:** warga sebelumnya menekan `Butuh Bantuan Evakuasi`, lalu Live GPS mendeteksi posisinya sekarang sudah berada **di luar radius larangan utama** (dan di luar sektor bahaya).
    - Teks: *"GPS mendeteksi Anda kini berjarak {jarak} km (di luar radius larangan {r} km). Apakah Anda sudah aman atau sedang mengungsi?"*
    - Tombol 1-ketukan: **[Sudah di Tempat Aman]** · **[Sedang Mengungsi]** · **[Masih Butuh Bantuan]**
  - **Kondisi B — Pengingat Berkala (> 15 Menit):** warga berstatus `Butuh Bantuan Evakuasi` membuka kembali layar setelah > 15 menit tanpa pembaruan.
    - Teks: *"Konfirmasi cepat: apakah Anda masih membutuhkan bantuan evakuasi di titik ini?"*
    - Tombol 1-ketukan: **[Ya, Masih di Sini]** · **[Sudah Mengungsi / Aman]**

### W-05 Pengaturan Profil Kerentanan & Privasi Perangkat
- **Isi:**
  - Ubah chip kategori kerentanan pribadi: **Umum · Lansia · Disabilitas · Ibu Hamil**
  - Status izin lokasi & izin notifikasi darurat
  - Tombol **Hapus Data Lokasi Perangkat Saya** (mencabut persetujuan dan menghapus titik perangkat dari server)

---

## 5. Daftar Layar — Sisi Operator (Dashboard Pusdalops `/operator`)

Header navigasi atas Dashboard Pusdalops Terpadu selalu menampilkan:
- Brand `VULKAS · Pusdalops`
- Menu utama: **`Radar Evakuasi`** · **`Disposisi Rekomendasi & PIC`** · **`Pantauan 3D`**
- Kanan: Tombol **`★ Simulasi Drill`** (khusus Admin), indikator status sinkronisasi MAGMA, nama operator, dan tombol **`Keluar`**.

### R-01 Radar Evakuasi Peta Utama
- **1. Banner Peringatan Gunung Kritis (atas layar):**
  - Muncul otomatis saat ada gunung **Level IV (Awas)**, letusan baru (**VEN**), atau **Simulasi Drill** aktif.
  - Di desktop, ikon berada tepat di atas navigasi samping dan mengembang ke atas menjadi panel peringatan. Ikon berubah menjadi tombol silang dan dapat dipilih kembali untuk menutup panel.
  - Di seluler, ikon membuka dialog berisi daftar peringatan. Pilih area di luar dialog atau tekan Esc untuk menutupnya.
  - Contoh: *"PERINGATAN AKTIF: G. Semeru — Level IV (Awas) · 48 perangkat warga terdeteksi (14 di dalam radius larangan, 5 Butuh Bantuan)"* dengan tombol **`Fokus ke Gunung Ini`**.
  - Bila Mode Simulasi Drill aktif, banner kedua berwarna kuning tegas tampil terus-menerus: *"MODE SIMULASI LATIHAN AKTIF di G. Semeru (sisa 08:42) — Status resmi MAGMA: Level III (Siaga)"* dengan tombol **`Hentikan Simulasi`**.
- **2. Pemilih Gunung Api (kiri atas peta):**
  - Dropdown pencarian 69 gunung api (diurutkan Level IV → Level I, gunung dengan Drill aktif dinaikkan ke paling atas dengan tag `[DRILL]`).
  - Tombol pintas **`Buka Kontur 3D Gunung Ini`** (membuka tampilan `/3d?code={code}&embed=1`).
- **3. Empat Kartu Statistik Ringkas Kawasan Gunung Terpilih:**
  - **Total Perangkat Terdeteksi** (dalam radius pantau 40 km, aktif ≤ 24 jam)
  - **Di Dalam Radius Larangan Resmi**
  - **Kelompok Rentan** (jumlah Lansia + Disabilitas + Ibu Hamil di kawasan tersebut)
  - **Butuh Bantuan Aktif** (hanya menghitung yang masih di lokasi / belum keluar radius)
- **4. Baris Filter Cepat (1-klik, bisa dikombinasikan):**
  - **Kategori:** `Semua` · `Lansia` (Merah) · `Disabilitas` (Oranye) · `Ibu Hamil` (Ungu) · `Umum` (Biru)
  - **Status:** `Semua` · `Butuh Bantuan (Diam)` · `Bergerak / Mengungsi` · `Belum Merespons` · `Sudah Aman / Keluar Radius`
  - **Zona:** `Semua Kawasan` · `Hanya Di Dalam Radius/Sektor Larangan`
  - **Kesegaran GPS:** `Semua` · `Live (< 15 mnt)` · `Sinyal Lama (> 15 mnt)`
- **5. Kanvas Peta Radar Evakuasi:**
  - **Jika Gunung Berstatus Level I / II (dan tidak ada VEN baru / Drill):**
    - Titik koordinat individu **tidak ditampilkan**. Di tengah/samping peta tampil kartu privasi: *"Mode Privasi Aktif — G. {Nama} berstatus {Level}. Tercatat {N} perangkat warga aktif (24 jam terakhir). Titik lokasi presisi hanya dibuka pada Level III (Siaga), Level IV (Awas), kejadian letusan baru, atau Simulasi Latihan."*
  - **Jika Gunung Berstatus Level III / IV, VEN Baru, atau Drill Aktif:**
    - Menggambar penanda kawah, lingkaran **Radius Larangan Utama**, dan poligon **Sektor Bahaya** dari rekomendasi resmi.
    - Menggambar **titik-titik warga** dengan kode warna kategori kerentanan yang konsisten:
      - **Biru (`#303CEC`):** Umum
      - **Merah (`#F65A4B`):** Lansia
      - **Oranye (`#F2994A`):** Disabilitas
      - **Ungu (`#8B5CF6`):** Ibu Hamil
    - **Penanda visual kondisi pada titik:**
      - **Lingkaran berdenyut (*pulse*) tebal:** berstatus `Butuh Bantuan Evakuasi` dan masih diam di lokasi (`< 15 menit`).
      - **Indikator panah gerak:** warga `Sedang Mengungsi Mandiri` **atau** warga `Butuh Bantuan` yang terdeteksi GPS sudah berpindah `≥ 300 m` menjauh dari titik lapor awalnya.
      - **Titik meredup (opacity 45%, tepi putus-putus):** sinyal GPS berusia `> 15 menit` (*belum terkonfirmasi terkini*) atau warga belum merespons alarm.
      - **Tanda centang hijau kecil:** `Sudah di Tempat Aman` atau otomatis terdeteksi `Sudah Keluar Radius Larangan`.
- **6. Legenda Peta & Footer Atribusi Wajib.**

### R-02 Kartu Detail Titik Warga (Panel Mengambang Saat Titik Diklik)
- **Isi (tanpa identitas pribadi karena anonim):**
  1. Kode penanda singkat perangkat (mis. `Warga #A4F2`) + badge kategori kerentanan (**Lansia** / **Disabilitas** / **Ibu Hamil** / **Umum**)
  2. **Status Keselamatan & Evaluasi Pergerakan Otomatis:**
     - Contoh diam: *"Butuh Bantuan Evakuasi (dilaporkan 4 menit lalu · posisi tetap)"*
     - Contoh bergerak: *"Butuh Bantuan → ⚠ Terdeteksi bergerak 650 m menjauh dari kawah (kemungkinan sedang mengungsi)"*
     - Contoh keluar zona: *"Butuh Bantuan → ✔ Otomatis: sudah keluar radius larangan 5 km via GPS"*
     - Contoh sinyal lama: *"⚠ Butuh Bantuan (dilaporkan 28 menit lalu · sinyal GPS terakhir 22 menit lalu, belum terkonfirmasi ulang)"*
  3. **Fakta Spasial:**
     - Koordinat (`-8.13420, 112.94110`) dengan tombol **Salin Koordinat**
     - Jarak & arah dari kawah (mis. *"3,8 km arah tenggara · Di dalam radius larangan 5 km"*)
     - Info kawasan `/my-location`: KRB Gunung Api dan Kerentanan Gerakan Tanah
  4. Umur sinyal GPS & akurasi (`±18 m · diperbarui 45 detik lalu`).

### R-03 Simulasi Gunung Meletus (Latihan Level IV) ★
- **Tujuan:** memungkinkan Admin Pusdalops memicu uji coba alarm darurat Level IV secara *real-time* ke perangkat warga di kawasan gunung pilihan (sekaligus untuk demonstrasi live penilaian hackathon).
- **Input:**
  1. Buka pemilih gunung api sasaran latihan dan cari berdasarkan nama, kode, kabupaten, atau provinsi. Daftar memuat label status resmi MAGMA dan diurutkan dari Level IV ke Level I, lalu menurut nama.
  2. Pilih Durasi Simulasi Otomatis: **5 menit** · **10 menit** (default) · **15 menit**
  3. Kotak konfirmasi: *"Simulasi ini akan mengirim alarm berlabel 'SIMULASI LATIHAN' ke perangkat di kawasan gunung terpilih dan tidak mengubah status resmi MAGMA."*
- **Aksi:** **Mulai Simulasi**, **Batal**, dan **Hentikan Simulasi Sekarang** saat latihan berjalan. Tombol aksi tetap terlihat saat isi form digulir.

---

## 6. Ringkasan Alur Penanganan "Status Butuh Bantuan Basi"

```mermaid
flowchart LR
    A["Warga tekan\n'Butuh Bantuan Evakuasi'"] --> B["Server catat titik awal\n& aktifkan Live GPS 30-60 dtk"]
    B --> C{Evaluasi setiap\nupdate lokasi baru}

    C -- "Jarak kini > radius larangan\n& di luar sektor bahaya" --> D["Dashboard: turunkan ke\n'Sudah Keluar Radius (GPS)'\n+ HP warga muncul prompt W-04"]
    C -- "Masih di dalam zona,\ntapi pindah ≥ 300 m menjauh" --> E["Dashboard: beri penanda\n'Bergerak Menjauh (Mengungsi?)'"]
    C -- "Tidak ada sinyal GPS\nbaru > 15 menit" --> F["Dashboard: titik meredup\n'Sinyal Lama / Belum Terkonfirmasi'\n+ pengingat W-04 saat HP dibuka"]
    C -- "Tetap di lokasi (< 300 m)\n& sinyal < 15 menit" --> G["Dashboard: Prioritas Utama\n'Butuh Bantuan (Aktif & Diam)'"]
```

---

## 7. Teks Baku

| Konteks | Teks |
| :--- | :--- |
| Persetujuan lokasi warga (W-01) | *"Lokasi perangkat saya disimpan secara anonim untuk menghitung jarak ke gunung api. Demi keselamatan darurat, titik lokasi dan kategori kerentanan saya hanya ditampilkan ke petugas Pusdalops saat gunung berstatus Siaga (Level III), Awas (Level IV), terjadi letusan, atau selama simulasi latihan evakuasi."* |
| Footer atribusi wajib | *"Sumber: MAGMA Indonesia, PVMBG · Diperbarui {waktu} · Aplikasi ini bukan kanal peringatan resmi PVMBG."* |
| Pita Simulasi Latihan (Warga & Operator) | *"SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA. Status resmi MAGMA untuk G. {Nama} saat ini adalah {Status Resmi}."* |
| Kartu Mode Privasi (Level I–II di R-01) | *"Mode Privasi Aktif — G. {Nama} berstatus {Status Resmi}. Tercatat {N} perangkat warga aktif dalam 24 jam terakhir. Titik koordinat presisi baru dibuka saat Level III/IV, letusan baru, atau Simulasi Latihan."* |
| Label sub-status gerak otomatis | *"Bergerak menjauh {jarak_pindah} m sejak melapor (kemungkinan sedang mengungsi)"* |
| Label sub-status keluar zona otomatis | *"Terdeteksi GPS sudah keluar dari radius larangan {r} km"* |
| Label sinyal lama | *"⚠ Sinyal GPS terakhir {waktu_relatif} lalu — belum terkonfirmasi terkini"* |
