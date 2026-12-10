# Fitur: Kelola Dokumen Terpusat

## Requirements

- Saat Admin membuka Kelola Dokumen, sistem menampilkan katalog dokumen yang dapat dibuat, ditinjau, dan diedit.
- Saat Admin memilih dokumen katalog pada checklist subkategori, sistem menambahkan dokumen itu sebagai item checklist pada subkategori tersebut.
- Saat Admin mengedit dokumen katalog, sistem memperbarui definisinya pada semua subkategori yang menggunakannya.
- Saat Admin melepas dokumen dari subkategori, sistem menolak perubahan jika item checklist itu masih memiliki unggahan.
- Saat aplikasi memigrasikan checklist lama, sistem mempertahankan tiap entri dan pemetaannya secara terpisah tanpa penggabungan otomatis.

## Architecture

### Frontend

- Tambahkan rute dan navigasi Admin `Kelola Dokumen` untuk CRUD katalog.
- Tampilkan katalog dalam dropdown multi-pilih pada halaman checklist subkategori; checkbox menunjukkan apakah dokumen dipakai.
- Pertahankan urutan dokumen per subkategori dan tampilkan metadata definisi bersama.
- Render data dinamis melalui helper DOM `h()` agar teks pengguna tidak dimasukkan sebagai HTML.

### Backend

- Tambahkan tabel `document_catalog` untuk definisi bersama, dan kolom nullable `checklist_items.catalog_document_id` untuk penautan.
- Migrasikan setiap item checklist yang ada menjadi satu definisi katalog tersendiri, tanpa menggabungkan entri.
- Tambahkan endpoint Admin untuk membaca, membuat, mengubah, dan menghapus definisi katalog.
- Pemilihan dokumen menambah item checklist lokal dengan urutan subkategori; pelepasan menghapus pemetaan lokal hanya jika belum ada unggahan.
- Perubahan format katalog ditolak jika salah satu pemetaan memiliki unggahan. Perubahan metadata lainnya disinkronkan ke semua pemetaan dan PDF gabungan pada kegiatan terkait dibangun ulang.
- Tetap dukung pembuatan checklist lama dengan membuat entri katalog tersendiri sebagai kompatibilitas API.

### Security

- Semua endpoint katalog dan checklist dibatasi ke Admin serta tetap tunduk pada sesi dan CSRF yang sudah diterapkan.
- Validasi nama, deskripsi, jenis, format, folder, serta ID dilakukan pada server; query menggunakan parameter.
- Penghapusan definisi katalog ditolak selama masih ada pemetaan; pelepasan item ditolak selama masih ada unggahan agar file dan riwayat tidak hilang tanpa sengaja.
- Teks katalog pada UI ditampilkan sebagai teks, bukan HTML; operasi katalog dicatat pada log aplikasi.

## Verifikasi

- Tes migrasi memastikan setiap item lama ditautkan ke entri katalog tersendiri dan tidak berubah urutan.
- Tes API memastikan Admin dapat membuat dan memilih definisi, pembaruan berlaku ke semua pemetaan, dan pelepasan yang memiliki unggahan ditolak.
- Jalankan suite `tests.test_flow`, pemeriksaan sintaks JavaScript, kompilasi Python, dan `git diff --check`.
