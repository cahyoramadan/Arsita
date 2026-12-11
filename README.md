# ARSITA — BPS Kota Bontang

ARSITA (Arsip Sistem Informasi Terpadu dan Akuntabel) adalah aplikasi web internal untuk mengelola kegiatan dan dokumen pertanggungjawaban/tagihan pembayaran. Aplikasi membantu pengguna memeriksa kelengkapan dokumen berdasarkan kategori belanja, memantau progres, serta menggabungkan dokumen menjadi satu PDF.

Frontend menggunakan HTML, CSS, dan JavaScript. Backend menggunakan Python, Flask, dan PostgreSQL untuk login, hak akses, data kegiatan, dan metadata dokumen. SQLite tetap didukung untuk pengujian dan instalasi lokal tanpa `ARSITA_DATABASE_URL`. Aplikasi disajikan oleh Waitress, web server yang sesuai untuk penggunaan internal pada Windows.

## Akses dari perangkat

ARSITA dibuka melalui browser web, tanpa memasang aplikasi khusus pada perangkat pengguna. Antarmukanya dirancang responsif untuk ponsel, iPad/tablet, laptop, dan komputer desktop.

- **PC Windows yang menjadi host** menjalankan backend ARSITA.
- **Perangkat lain** seperti iPhone, iPad, Mac, atau PC Windows cukup membuka Safari, Chrome, Edge, atau browser modern lain.
- Untuk akses dari perangkat lain, perangkat harus berada pada jaringan Wi-Fi/LAN kantor yang sama. Gunakan alamat jaringan yang ditampilkan saat server dinyalakan, misalnya `http://192.168.1.20:5000`.
- Jangan gunakan `http://127.0.0.1:5000` dari iPhone atau perangkat lain. Alamat tersebut hanya menunjuk ke perangkat yang sedang dipakai; gunakan IP PC host.

Perangkat pengguna tidak perlu memasang Python atau menjalankan script. Python hanya dibutuhkan pada PC host untuk menjalankan backend.

## Fitur utama

- Ringkasan jumlah kegiatan dan status kelengkapan dokumen.
- Menu Seluruh Kegiatan untuk mencari dan memfilter kegiatan berdasarkan tanggal, PIC, dan status dokumen serta langsung membuka halaman detail/unggah dokumen.
- Pengelompokan kegiatan berdasarkan kategori dan subkategori belanja.
- Checklist dokumen wajib dan opsional; syarat khusus dicatat di keterangan/ketentuan.
- Katalog dokumen terpusat yang dapat dipakai ulang pada checklist beberapa subkategori; definisi yang diedit berlaku ke semua pemakaian.
- Pencatatan kegiatan, PIC, serta riwayat unggahan.
- Pencatatan tanggal mulai dan tanggal selesai untuk setiap kegiatan.
- Unggah dan unduh dokumen, **Ambil dari Arsip** (menggunakan ulang berkas PDF yang sudah tersimpan pada kegiatan/subkategori lain tanpa menduplikasi file di R2, lengkap dengan pencarian, filter, preview, keterangan `Salinan dari`, dan log Admin), serta penggabungan dokumen kegiatan menjadi PDF.
- Checklist dapat memakai format PDF, Teks Editor (dengan gambar maks. 25 MB, tabel, layout margin/kertas/orientasi, dan aliran otomatis ke halaman berikutnya), atau format campuran **PDF / Teks Editor** (seperti pada Notula) sehingga pengguna dapat memilih unggah `.pdf` langsung atau menulis di editor; isi editor otomatis dibuat menjadi PDF.
- Pilihan mode terang/gelap, Edit Profil (khusus Operator: ubah nama lengkap & password), dan Keluar terpadu pada menu Profil di pojok kanan atas.
- Pengelolaan akun Operator, kontak PIC (bukan akun login), ikon kategori, katalog dokumen, dan checklist subkategori.
- Batas ukuran PDF tetap **10 MB per file**.
- Tampilan responsif dan animasi ringan.

## Persyaratan PC host

- Windows 10 atau lebih baru.
- Python 3 terpasang pada PC host dan dapat dijalankan dengan perintah `python`.
- Akses Administrator Windows hanya diperlukan jika ingin menambahkan aturan firewall otomatis.
- Koneksi internet diperlukan saat pertama kali mengunduh dependensi.

## Penyiapan pertama kali

Buka PowerShell pada folder utama proyek (folder yang berisi `README.md`). Buat virtual environment jika belum ada, lalu pasang dependensi:

```powershell
if (-not (Test-Path ".\.venv\Scripts\python.exe")) {
    python -m venv .venv
}
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Perintah ini hanya untuk menyiapkan PC host. Virtual environment tidak perlu diaktifkan. Pengguna iPhone/iPad/PC lain tidak perlu mengikuti langkah ini.

## Menyalakan dan mengelola server

Jalankan perintah berikut dari PowerShell pada folder utama proyek:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 start
```

Jika pesan error menyebut `.venv\Scripts\python.exe` diblokir oleh kebijakan Windows
("Application Control"), launcher secara otomatis mencoba Python sistem sebagai
fallback. Pastikan dependensi terpasang untuk Python sistem:

```powershell
python -m pip install -r backend\requirements.txt
```

Launcher menyalakan server sebagai proses latar, sehingga tetap berjalan setelah jendela PowerShell ditutup. Tunggu sampai pesan alamat jaringan muncul. Buka alamat tersebut dari browser perangkat lain yang terhubung ke jaringan kantor yang sama.

Perintah pengelolaan:

| Aksi | Perintah PowerShell |
| --- | --- |
| Pasang dependensi Python | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 setup` |
| Cek kesiapan lingkungan (Python, DB, R2, port) | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 check` |
| Menyalakan server | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 start` |
| Menghentikan server | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 stop` |
| Memuat ulang server | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 restart` |

Bundel frontend produksi sudah siap di folder `frontend\dist\`, sehingga PC host tidak perlu memasang Node.js kecuali ingin mengubah kode sumber React di `frontend\`. Pada Windows dengan Application Control aktif, launcher otomatis memakai `libpq.dll` resmi (pgAdmin 4 / PostgreSQL) dengan mode pure-Python `psycopg` jika DLL `psycopg-binary` diblokir.

Server memakai Waitress dan dikelola melalui PowerShell; file batch tidak diperlukan. Setelah PC host dimatikan atau dinyalakan ulang, jalankan perintah `start` lagi. Server tidak didaftarkan untuk mulai otomatis saat Windows dinyalakan.

### Akses melalui firewall Windows

Jika perangkat lain tidak bisa membuka alamat jaringan, pastikan:

1. PC host dan perangkat pengguna berada pada Wi-Fi/LAN yang sama; Wi-Fi tamu mungkin memblokir koneksi antarperangkat.
2. Windows Firewall mengizinkan koneksi masuk TCP port `5000` dari jaringan lokal.

Profil jaringan Windows boleh tetap **Public**. Untuk membuat aturan firewall pada profil Public, buka PowerShell **Run as administrator**, pindah ke folder proyek, lalu jalankan:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 firewall
```

Aturan ini berlaku pada profil **Public**, tetapi hanya mengizinkan perangkat pada subnet lokal (Wi-Fi/LAN yang sama), bukan koneksi dari internet. Karena jaringan Public dapat berisi perangkat yang tidak dikenal, jalankan hanya pada jaringan kantor/rumah yang dipercaya; perangkat lain di subnet yang sama tetap dapat mencoba mengakses ARSITA. Untuk menghapus aturan, buka **Windows Defender Firewall with Advanced Security → Inbound Rules**, lalu hapus **ARSITA web (LAN, TCP 5000)**.

Server tersedia di jaringan lokal selama PC host menyala dan proses ARSITA berjalan. Gunakan hanya pada jaringan yang dipercaya; launcher ini tidak menyiapkan HTTPS atau akses publik melalui internet.

## Login dan peran

Pada inisialisasi database yang benar-benar baru, ARSITA membuat akun awal:

| Username | Password awal |
| --- | --- |
| `admin` | `admin` |

Pada database baru, akun awal dibuat hanya jika belum ada pengguna. Operator dapat mengubah nama lengkap dan password sendiri melalui menu **Edit Profil** (wajib memasukkan password saat ini), dan Admin juga dapat mengatur ulang password Operator. Akun Admin tidak diubah melalui menu Edit Profil maupun Manajemen Akun. Jangan gunakan kredensial awal pada jaringan yang tidak tepercaya.

- **Admin** memiliki akses ke semua kegiatan, log/riwayat aktivitas (siapa yang membuat/mengubah kegiatan serta mengunggah/mengganti/menghapus dokumen), dan fitur pengelolaan. Admin dapat mengelola akun Operator, kontak PIC, kategori, katalog dokumen, checklist, serta mengedit/menghapus kegiatan. Akun Admin tidak dapat dibuat atau diubah dari menu Manajemen Akun.
- **Operator** adalah pengguna operasional aplikasi yang dapat melihat dan mengelola seluruh kegiatan (membuat kegiatan baru, mengunggah, mengganti, dan menghapus dokumen, serta mengunduh PDF gabungan). Operator tidak perlu dipilih saat pembuatan kegiatan dan tidak dapat melihat log riwayat pelaku, mengedit/menghapus kegiatan, maupun mengelola akun, kontak PIC, kategori, atau checklist.
- **PIC** adalah nama kontak yang dipilih untuk satu kegiatan; PIC bukan pengguna login dan tidak memiliki hak akses aplikasi. Satu kontak PIC dapat digunakan pada banyak kegiatan. Setiap kegiatan memiliki tepat satu PIC.

Saat migrasi database SQLite lama, akun PIC diubah menjadi kontak PIC dan tidak lagi dapat login; akun Admin serta hash password-nya dipertahankan. Penugasan PIC/Operator lama yang tidak tunggal atau tidak jelas tidak ditebak otomatis. Aplikasi menghentikan migrasi SQLite lokal dengan daftar kegiatan yang perlu dipetakan; migrasi PostgreSQL dijelaskan pada bagian berikutnya.

Admin mengelola definisi dokumen melalui menu **Kelola Dokumen**, kemudian memilih dokumen tersebut pada checklist setiap subkategori. Setiap entri checklist lama dipindahkan ke katalog sebagai definisi tersendiri dan pemakaian lamanya dipertahankan; entri yang namanya sama tidak digabung otomatis. Definisi yang diedit berlaku untuk semua subkategori yang menggunakannya. Dokumen katalog tidak dapat dihapus selama masih dipakai, dan dokumen tidak dapat dilepas dari checklist selama masih memiliki unggahan pada kegiatan.

## Data dan file

Data tetap tersimpan saat server dihentikan atau dimulai ulang.

| Lokasi | Isi |
| --- | --- |
| PostgreSQL (`ARSITA_DATABASE_URL`) | Akun, kegiatan, kategori, checklist, kontak PIC, dan metadata dokumen. |
| `data\arsita.db` | Database SQLite lokal bila `ARSITA_DATABASE_URL` tidak diatur, serta sumber migrasi. |
| `data\secret.key` | Kunci rahasia sesi aplikasi. Jangan bagikan atau hapus saat aplikasi digunakan. |
| `storage\uploads\` | Dokumen PDF yang diunggah (hanya saat penyimpanan lokal/fallback). |
| `storage\merged\` | PDF hasil penggabungan dokumen (hanya saat penyimpanan lokal/fallback). |
| `asset\logo-bps.png` | Logo BPS yang digunakan aplikasi dan favicon. |
| `%LOCALAPPDATA%\ARSITA\logs\` | Log standar dan log error server. |
| `%LOCALAPPDATA%\ARSITA\service\` | Catatan PID untuk mengelola proses server. |

Dokumen PDF, gambar editor, dan PDF gabungan disimpan di **Cloudflare R2** saat kredensial R2 tersedia. Folder `storage\` hanya dipakai sebagai cadangan lokal, untuk pengujian, dan sebagai sumber migrasi file lama.

### Migrasi SQLite ke PostgreSQL

Siapkan database PostgreSQL kosong, salin `.env.example` menjadi `.env`, lalu atur `ARSITA_DATABASE_URL`. Hentikan server dan cadangkan database SQLite terlebih dahulu. Migrasi tidak mengubah file SQLite sumber.

```powershell
.\.venv\Scripts\python.exe -m backend.pg_migrate --sqlite-path data\arsita.db
```

Jika skrip melaporkan kegiatan yang belum memiliki tepat satu PIC atau Operator, sediakan `--mapping-file` berisi keputusan manual untuk kegiatan tersebut. PIC tunggal yang sudah tersimpan dan satu Operator yang sudah ditetapkan akan terdeteksi otomatis. Contoh pemetaan:

```json
{
  "activities": {
    "12": { "pic_user_id": 4, "operator_id": 7 },
    "13": { "pic_name": "Nama PIC", "operator_id": 8 }
  }
}
```

`pic_user_id` merujuk ke akun PIC lama yang memang ditautkan pada kegiatan tersebut; `pic_name` digunakan jika nama PIC lama belum tercatat sebagai akun. `operator_id` merujuk ke ID akun Operator lama. Skrip menolak target PostgreSQL yang sudah berisi data dan mempertahankan Admin tanpa mengubah hash password-nya. Setelah migrasi berhasil, jalankan server seperti biasa; aplikasi akan menggunakan PostgreSQL dari `ARSITA_DATABASE_URL`. SQLite tetap tidak dihapus sebagai cadangan.

Saat aplikasi diperbarui, tanggal selesai ditambahkan otomatis. Kegiatan lama tetap memakai tanggal sebelumnya sebagai tanggal mulai sekaligus tanggal selesai.

Untuk membuat cadangan, hentikan server terlebih dahulu. Jika memakai PostgreSQL, buat cadangan dengan `pg_dump`; jika memakai SQLite, salin `data\arsita.db`. Simpan `data\secret.key` secara aman dan jangan menghapusnya saat aplikasi masih digunakan. Bila memakai R2, unduh/ekspor bucket `arsita-storage` sebagai cadangan berkas; folder `storage\` hanya perlu disalin bila masih dipakai.

## Penyimpanan Cloudflare R2

### Membuat bucket dan token

1. Masuk ke **Cloudflare Dashboard → R2 Object Storage**, lalu buat bucket `arsita-storage` dengan **Public Access dimatikan**.
2. Catat **Account ID** pada halaman R2 Overview.
3. Buat token lewat **Manage R2 API Tokens → Create API Token**:
   - Permission: **Object Read & Write**
   - Scope: **hanya bucket `arsita-storage`**
   - Simpan **Access Key ID** dan **Secret Access Key** (secret hanya tampil sekali).
4. Tidak perlu CORS, custom domain, atau public URL: browser selalu mengakses berkas lewat backend.

### Mengisi konfigurasi

Salin `.env.example` menjadi `.env`, lalu isi:

```env
ARSITA_STORAGE_BACKEND=r2
R2_ACCOUNT_ID=<account-id>
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
R2_BUCKET=arsita-storage
R2_ACCESS_KEY_ID=<access-key>
R2_SECRET_ACCESS_KEY=<secret-key>
```

`R2_ENDPOINT` **tidak** memuat nama bucket. File `.env` berisi rahasia dan tidak boleh di-commit. Jika `ARSITA_STORAGE_BACKEND=r2` tetapi kredensial belum lengkap, server sengaja gagal start agar tidak diam-diam menulis ke disk.

### Susunan object

```text
arsita-storage/
├── editor-teks/<YYYY>/<MM>/<uuid>.<jpg|png>
├── dokumen-pendukung/<folder>/<YYYY-unggah>/<MM-unggah>/<DD-MM-YYYY>-<nama-kegiatan>/<item>_<uuid>_<nama-asli>.pdf
└── pdf-gabungan/<kode-kegiatan>/<uuid>.pdf
```

Folder tahun/bulan pada dokumen pendukung berdasarkan waktu unggah. Nama folder kegiatan memakai tanggal mulai kegiatan dengan format `DD-MM-YYYY`, diikuti nama kegiatan yang telah diamankan sebagai nama folder, misalnya `05-03-2026-Kegiatan_Sintuk`. Untuk kegiatan beberapa hari, yang dipakai adalah tanggal mulainya. `<folder>` ditentukan otomatis dari nama dokumen: folder standar seperti `kak`, `form-permintaan`, atau `notula` untuk dokumen baku, serta slug aman dari nama dokumen untuk lampiran lain (misalnya lampiran `Anu` memakai folder `anu`).

Setiap object juga diberi metadata `original-name`, `activity-id`, `activity-code`, `item-id`, `item-name`, `storage-folder`, `uploaded-by`, dan `uploaded-at`.

### Memindahkan file lama

Hentikan server, isi `.env`, lalu jalankan dari folder proyek:

```powershell
.\.venv\Scripts\python.exe -m backend.r2_migrate --dry-run
.\.venv\Scripts\python.exe -m backend.r2_migrate
```

Script mengunggah dokumen dan PDF gabungan lama, mengganti `stored_name` menjadi key R2, serta mengekstrak gambar base64 lama menjadi objek `editor-teks/...`. Script bersifat idempotent dan **tidak menghapus file lokal**. Setelah unduhan dari R2 diverifikasi, arsipkan atau hapus folder `storage\`.

### Pemeriksaan

Buka `http://127.0.0.1:5000/api/health`; nilai `storage.backend` harus `r2`. Lalu unggah, ganti, unduh, dan hapus satu dokumen, muat PDF gabungan, dan sisipkan gambar di editor. Object harus muncul/hilang di dashboard R2 sesuai tindakan tersebut.

## Konfigurasi teknis

- Batas unggahan PDF adalah **10 MB per file** dan tidak dapat diubah dari aplikasi.
- Gambar editor (PNG/JPEG) dibatasi **25 MB** per gambar.
- Sesi menggunakan cookie sementara: refresh halaman tidak mengeluarkan pengguna dan sesi biasanya berakhir saat browser ditutup sepenuhnya (tergantung fitur pemulihan sesi browser). Menutup satu tab/window saat browser masih berjalan tidak selalu mengakhiri sesi.
- Pengaturan dasar dapat dikonfigurasi melalui environment variable, misalnya `ARSITA_DATABASE_URL`, `ARSITA_DB`, `ARSITA_DATA_DIR`, `ARSITA_STORAGE_DIR`, `ARSITA_STORAGE_BACKEND`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT`, dan `R2_PREFIX`.
- Opsi `ARSITA_COOKIE_SECURE` perlu diaktifkan hanya saat aplikasi disajikan melalui HTTPS.


Nilai konfigurasi bawaan dapat dilihat di `backend\config.py`.

## Menjalankan pengujian

Dari PowerShell pada folder utama proyek, jalankan:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_flow -v
```

Pengujian menggunakan database dan penyimpanan sementara; data aplikasi utama tidak digunakan sebagai data uji.

## Pemecahan masalah

### Halaman tidak dapat dibuka dari PC host

Pastikan server sudah menyatakan bahwa proses berjalan, lalu buka `http://127.0.0.1:5000` pada PC host. Jika proses terhenti atau halaman tidak merespons, jalankan perintah `restart`.

### Halaman tidak dapat dibuka dari iPhone, iPad, atau PC lain

Gunakan alamat IP jaringan yang ditampilkan launcher—bukan `127.0.0.1`. Pastikan semua perangkat memakai Wi-Fi/LAN yang sama, aturan firewall untuk profil **Public** sudah dibuat, dan Wi-Fi tersebut tidak mengaktifkan isolasi antarperangkat.

### Port 5000 sudah digunakan

ARSITA menggunakan port `5000`. Jika port itu dipakai aplikasi lain, server tidak dapat mulai. Hentikan aplikasi yang menggunakan port tersebut sebelum mencoba kembali. Pesan kesalahan tambahan tersedia pada log error di `%LOCALAPPDATA%\ARSITA\logs\`.

### Python atau dependensi tidak ditemukan

Pastikan Python tersedia di PC host dan penyiapan pertama kali sudah selesai. Jika paket belum terpasang, ulangi perintah pemasangan dependensi.

### Gagal terhubung ke Cloudflare R2

- Pastikan `R2_ENDPOINT` berformat `https://<account-id>.r2.cloudflarestorage.com` tanpa nama bucket.
- Pastikan token R2 berizin **Object Read & Write** dan scope-nya mencakup bucket `arsita-storage`.
- Bila server menolak start dengan pesan konfigurasi R2 belum lengkap, isi `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, dan `R2_BUCKET` di `.env`.
- `/api/health` menampilkan backend penyimpanan yang sedang aktif tanpa membocorkan kredensial.

### Tidak dapat login

Periksa username dan password. `admin` / `admin` hanya berlaku untuk database baru yang belum memiliki akun. Jika database sudah pernah digunakan, gunakan kredensial yang terdaftar atau minta bantuan Admin.

## Struktur proyek

```text
backend\       Flask API, autentikasi, database, penyimpanan (R2/lokal), dan konfigurasi
frontend\      Halaman HTML, stylesheet, dan modul JavaScript
asset\         Logo aplikasi
data\          Database SQLite lokal/sumber migrasi dan kunci sesi
storage\       Cadangan lokal/pengujian berkas (sumber migrasi R2)
tests\         Pengujian alur aplikasi
arsita-service.ps1  Pengelola proses start, stop, restart, dan aturan firewall
```
