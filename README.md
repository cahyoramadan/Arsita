# ARSITA — BPS Kota Bontang

ARSITA (Arsip Sistem Informasi Terpadu dan Akuntabel) adalah aplikasi web internal untuk mengelola kegiatan dan dokumen pertanggungjawaban/tagihan pembayaran. Aplikasi membantu pengguna memeriksa kelengkapan dokumen berdasarkan kategori belanja, memantau progres, serta menggabungkan dokumen menjadi satu PDF.

Frontend menggunakan HTML, CSS, dan JavaScript. Backend menggunakan Python, Flask, dan SQLite untuk login, hak akses, data kegiatan, dan pengelolaan dokumen. Aplikasi disajikan oleh Waitress, web server yang sesuai untuk penggunaan internal pada Windows.

## Akses dari perangkat

ARSITA dibuka melalui browser web, tanpa memasang aplikasi khusus pada perangkat pengguna. Antarmukanya dirancang responsif untuk ponsel, iPad/tablet, laptop, dan komputer desktop.

- **PC Windows yang menjadi host** menjalankan backend ARSITA.
- **Perangkat lain** seperti iPhone, iPad, Mac, atau PC Windows cukup membuka Safari, Chrome, Edge, atau browser modern lain.
- Untuk akses dari perangkat lain, perangkat harus berada pada jaringan Wi-Fi/LAN kantor yang sama. Gunakan alamat jaringan yang ditampilkan saat server dinyalakan, misalnya `http://192.168.1.20:5000`.
- Jangan gunakan `http://127.0.0.1:5000` dari iPhone atau perangkat lain. Alamat tersebut hanya menunjuk ke perangkat yang sedang dipakai; gunakan IP PC host.

Perangkat pengguna tidak perlu memasang Python atau menjalankan script. Python hanya dibutuhkan pada PC host untuk menjalankan backend.

## Fitur utama

- Ringkasan jumlah kegiatan dan status kelengkapan dokumen.
- Menu Seluruh Kegiatan untuk mencari dan memfilter kegiatan berdasarkan tanggal, PIC, dan status dokumen (hanya untuk melihat).
- Pengelompokan kegiatan berdasarkan kategori dan subkategori belanja.
- Checklist dokumen wajib dan opsional; syarat khusus dicatat di keterangan/ketentuan.
- Pencatatan kegiatan, PIC, serta riwayat unggahan.
- Pencatatan tanggal mulai dan tanggal selesai untuk setiap kegiatan.
- Unggah dan unduh dokumen serta penggabungan dokumen kegiatan menjadi PDF.
- Checklist dapat memakai format PDF atau Editor Teks dengan gambar (maks. 25 MB), tabel, layout margin/kertas/orientasi, dan aliran otomatis ke halaman berikutnya; isi editor otomatis dibuat menjadi PDF.
- Pilihan mode terang/gelap melalui ikon tema di bilah atas.
- Pengelolaan akun PIC/Operator, ikon kategori, dan checklist.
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
| Menyalakan server | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 start` |
| Menghentikan server | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 stop` |
| Memuat ulang server | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\arsita-service.ps1 restart` |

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

Akun awal hanya dibuat jika database belum memiliki pengguna. ARSITA tidak menyediakan fitur ubah password mandiri; Admin dapat mengatur ulang password PIC dan Operator. Jangan gunakan kredensial awal pada jaringan yang tidak tepercaya.

- **Admin** adalah peran khusus dengan akses ke semua fitur dan semua kegiatan. Admin dapat mengelola akun PIC/Operator, kategori, ikon, checklist, dan kegiatan. Akun Admin tidak dapat dibuat dari menu Manajemen Akun.
- **PIC** hanya mengakses kegiatan yang menjadi tanggung jawabnya. PIC dapat menginput dokumen dan menambah kegiatan.
- **Operator** dapat mengakses semua kegiatan untuk menginput atau mengganti dokumen serta melihat progres dan mengunduh PDF gabungan. Operator tidak dapat menghapus dokumen, mengubah ketentuan kegiatan, membuat kegiatan, atau membuka fitur pengelolaan.

Akun lama ber-role **User** akan dimigrasikan menjadi **Operator** dan mendapat akses input ke semua kegiatan. Bila database lama masih memiliki akun pada role **Operator** legacy, aplikasi akan berhenti saat startup agar Admin dapat menentukan role setiap akun secara manual, bukan mengubah hak aksesnya otomatis. Setelah database dicadangkan dan akun legacy dipindahkan ke role yang dipilih, tandai keputusan migrasi secara eksplisit dengan SQL `INSERT INTO app_settings(key,value) VALUES ('role_model_version','2');`, lalu jalankan ulang server.

## Data dan file

Data tetap tersimpan saat server dihentikan atau dimulai ulang.

| Lokasi | Isi |
| --- | --- |
| `data\arsita.db` | Database SQLite: akun, kegiatan, kategori, checklist, dan metadata dokumen. |
| `data\secret.key` | Kunci rahasia sesi aplikasi. Jangan bagikan atau hapus saat aplikasi digunakan. |
| `storage\uploads\` | Dokumen PDF yang diunggah. |
| `storage\merged\` | PDF hasil penggabungan dokumen. |
| `asset\logo-bps.png` | Logo BPS yang digunakan aplikasi dan favicon. |
| `%LOCALAPPDATA%\ARSITA\logs\` | Log standar dan log error server. |
| `%LOCALAPPDATA%\ARSITA\service\` | Catatan PID untuk mengelola proses server. |

Saat aplikasi diperbarui, tanggal selesai ditambahkan otomatis. Kegiatan lama tetap memakai tanggal sebelumnya sebagai tanggal mulai sekaligus tanggal selesai.

Untuk membuat cadangan, hentikan server terlebih dahulu, lalu salin folder `data\` dan `storage\` ke lokasi cadangan yang aman. Jangan menghapus `data\secret.key` atau file database untuk sekadar memuat ulang server.

## Konfigurasi teknis

- Batas unggahan PDF adalah **10 MB per file** dan tidak dapat diubah dari aplikasi.
- Sesi menggunakan cookie sementara: refresh halaman tidak mengeluarkan pengguna dan sesi biasanya berakhir saat browser ditutup sepenuhnya (tergantung fitur pemulihan sesi browser). Menutup satu tab/window saat browser masih berjalan tidak selalu mengakhiri sesi.
- Pengaturan dasar dapat dikonfigurasi melalui environment variable, misalnya `ARSITA_DB`, `ARSITA_DATA_DIR`, dan `ARSITA_STORAGE_DIR`.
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

### Tidak dapat login

Periksa username dan password. `admin` / `admin` hanya berlaku untuk database baru yang belum memiliki akun. Jika database sudah pernah digunakan, gunakan kredensial yang terdaftar atau minta bantuan Admin.

## Struktur proyek

```text
backend\       Flask API, autentikasi, database, dan konfigurasi
frontend\      Halaman HTML, stylesheet, dan modul JavaScript
asset\         Logo aplikasi
data\          Database SQLite dan kunci sesi
storage\       Dokumen unggahan dan hasil PDF gabungan
tests\         Pengujian alur aplikasi
arsita-service.ps1  Pengelola proses start, stop, restart, dan aturan firewall
```
