# Daftar Fitur Tambahan (Stretch Goals & Pengembangan Lanjutan)

**Aplikasi:** **VULKAS** · **Kompetisi:** MAGMA API Hackathon 2026  
**Status:** Backlog opsional — **hanya dikerjakan apabila keempat pilar fitur inti di [brief_ekosistem_aplikasi.md](file:///home/dns/Projects/magma/docs/brief_ekosistem_aplikasi.md) sudah 100% selesai, stabil, dan lulus semua kriteria kepatuhan lomba.**

Dokumen ini juga berfungsi sebagai bahan bagian **"Keberlanjutan dan Potensi Pengembangan Aplikasi (Bobot 15%)"** saat presentasi di hadapan dewan juri PVMBG.

---

## 1. Visualisasi 3D Lanjutan: Avatar Kepatuhan Warga & Desa Terdekat

### A. Konsep Fitur
Menghubungkan data posisi warga dari modul **Radar Evakuasi** langsung ke atas kontur lereng di modul **Simulasi Gunung Api 3D (`/3d`)** khusus untuk tampilan Operator Pusdalops:
1. **Avatar / Pin Warga Patuh vs Masih Bertahan ("Ngeyel") di Zona Bahaya:**
   - Menampilkan marker 3D/ikon warga di atas lereng gunung Level III/IV:
     - **Warga Patuh / Sedang Mengungsi:** warga yang bergerak menjauh dari kawah atau sudah keluar dari poligon radius/sektor larangan resmi.
     - **Warga Masih Bertahan di Zona Larangan:** warga yang tetap diam di dalam radius larangan utama atau sektor awan panas/lahar meskipun peringatan darurat Level IV sudah dikirim, sehingga tim lapangan dapat memprioritaskan penjangkauan & sosialisasi langsung ke titik tersebut.
2. **Overlay Desa-Desa Terdekat di Sekitar Lereng:**
   - Menampilkan titik & label desa/kelurahan terdekat di sekeliling lereng gunung (dari dataset terbuka wilayah administratif / OpenStreetMap), lengkap dengan jarak lurus desa ke kawah dan keterpaparannya terhadap sektor bahaya yang disebut di rekomendasi resmi.

### B. Catatan Teknis & Kepatuhan
- Hanya boleh dirender pada sesi **Operator terautentikasi** (bukan di tampilan `/3d` publik) demi perlindungan data lokasi warga.
- Gunakan *symbol layer* GPU native di MapLibre (bukan DOM Marker HTML) agar performa WebGL tetap ringan tanpa *frame drop*.
- Hindari label menghakimi di UI resmi; gunakan istilah operasional seperti **`Masih di Dalam Radius Larangan (Diam)`** vs **`Bergerak Keluar Radius / Mengungsi`**.

---

## 2. Perwakilan Kelompok Rentan Tanpa HP dari Lingkar Keluarga ke Radar Evakuasi

### A. Konsep Fitur
Pada fitur inti saat ini, kategori kerentanan (**Lansia, Disabilitas, Ibu Hamil**) hanya melekat pada pemilik perangkat (HP) masing-masing agar alur tetap sederhana dan bebas duplikasi data.

Jika waktu memungkinkan, fitur ini memperluas jangkauan ke warga rentan yang **tidak memiliki smartphone**:
1. Di dalam **Lingkar Aman Keluarga**, Pengelola Lingkar dapat menandai profil kerentanan anggota keluarganya (mis. *"Kakek — Lansia, tidak membawa HP"*).
2. Saat gunung masuk **Level IV / Mode Darurat**, anggota keluarga dapat melaporkan posisi anggota rentan tersebut (*"Kakek berada di Titik Tetap: Rumah — Butuh Bantuan Evakuasi"* atau *"Kakek bersama saya"*), disertai **persetujuan eksplisit** untuk meneruskan titik tersebut ke Dashboard Radar Evakuasi Pusdalops.
3. Di Dashboard Operator, titik perwakilan ini diberi penanda khusus **`Dilaporkan Keluarga (Tanpa Perangkat)`** agar dibedakan dari titik GPS perangkat langsung dan mencegah penghitungan ganda bila orang tersebut ternyata juga membawa HP.

---

## 3. Aksi Plotting Posko & Penugasan Tim Lapangan di Peta Radar Evakuasi

### A. Konsep Fitur
Menambahkan kemampuan komando taktis di atas peta **Radar Evakuasi** bagi Operator Pusdalops:
1. **Pin Posko Pengungsian & Titik Kumpul:** Operator dapat menaruh pin lokasi Posko Darurat / Titik Kumpul resmi di luar radius bahaya yang opsional dapat ditampilkan ke peta warga sekitar.
2. **Plotting / Penugasan Tim PIC ke Klaster Warga Rentan:** Menghubungkan modul *Disposisi PIC* dengan peta *Radar Evakuasi* — misalnya menandai klaster 5 titik Lansia/Butuh Bantuan di sektor tenggara sebagai area evakuasi tim **Basarnas / BPBD**, lengkap dengan ekspor daftar koordinat penyelamatan (CSV / pesan terformat untuk tim SAR lapangan).

---

## 4. Ide Keberlanjutan Pasca-Hackathon (Untuk Slide Pitching Juri — Bobot 15%)

1. **Integrasi Sirine Komunitas & Gateway Pesan Darurat (WhatsApp/SMS Gateway Resmi):** Menjangkau warga dengan ponsel 2G/tanpa kuota internet ketika status gunung naik ke Level IV.
2. **Dukungan Bahasa Daerah Lereng Gunung (Jawa, Sunda, Bali, Minang, Halmahera, Flores):** Memudahkan lansia memahami instruksi rekomendasi dan peringatan suara (Text-to-Speech lokal) pada layar darurat.
3. **Mode Offline Peta Vektor Lereng (PMTiles di IndexedDB):** Menyimpan potongan peta lereng gunung terdekat (±20 km) di penyimpanan lokal PWA agar peta evakuasi tetap tampil penuh walau jaringan seluler lumpuh total saat erupsi besar.
