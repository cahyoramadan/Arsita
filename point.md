# point.md — Catatan Diskusi ARSITA (BPS Kota Bontang)

> Dicatat otomatis sesuai preferensi: bila token/limit habis, unduh file ini dan lanjutkan di akun lain.
> Terakhir diperbarui: 2026-12-03

## 1. Permintaan awal
Bangun website internal ARSITA (Arsip Sistem Informasi Terpadu dan Akuntabel) untuk BPS Kota Bontang: kelola kegiatan,
kumpulkan dokumen LPJ/tagihan (PDF), pantau kelengkapan, dan gabungkan otomatis jadi satu PDF. Master prompt 20 bagian.
Role: Admin, PIC, dan Operator (RBAC). Admin memiliki semua akses, PIC mengelola kegiatan yang ditugaskan dan dapat membuat kegiatan, Operator menginput dokumen di semua kegiatan. Akun awal: admin / admin (di-hash). Sumber utama: Referensi.docx.

## 2. Keputusan teknis
- Folder proyek: /home/claude/arsita (backend/, frontend/, storage/, data/, tests/, run.py)
- Stack: Flask 3 + SQLite + pypdf (merge) + frontend vanilla JS (SPA, hash-router). Tanpa npm/pip install (jaringan dimatikan).
- Sesi cookie (HttpOnly, SameSite=Lax) + token CSRF di header X-CSRF-Token. Password: werkzeug scrypt. Rate limit login 5x/10 menit.
- File PDF disimpan di storage/ (di luar folder publik) dengan nama acak; hanya diakses lewat endpoint ber-otorisasi.
- Checklist/kategori/kondisi tersimpan di DB (dikelola Admin tanpa ubah kode). Seed dari Referensi.docx di backend/seed_data.py.

## 3. Struktur data referensi (hasil baca Referensi.docx)
10 kategori, 22 subkategori, 191 item checklist. Nama kategori mengikuti docx (kode akun dalam kurung):
Belanja Bahan (521211) | Belanja Barang Persediaan Barang Konsumsi (521811) | Belanja Barang Non Operasional Lainnya (521219) |
Belanja Jasa Sewa (522141) | Belanja Jasa Profesi (522151) | Belanja Jasa Lainnya (522191) | Honor Output Kegiatan (521213) |
Belanja Perjalanan Biasa (524111) | Belanja Perjalanan Dinas Dalam Kota (524113) | Belanja Perjalanan Dinas Paket Meeting Dalam Kota (524114).
Catatan: master prompt menulis "Belanja Perjalanan Dinas" di sidebar, tetapi docx memakai "Belanja Perjalanan Biasa (524111)" -> ikut docx.

## 4. Asumsi yang perlu dikonfirmasi user
1. Screenshot tabel kegiatan TIDAK terlampir (hanya Referensi.docx) -> tabel dibuat dari daftar kolom di master prompt.
2. Website BPS tidak bisa diakses dari sandbox -> palet warna BPS (biru/oranye/hijau) dari pengetahuan umum; logo resmi belum dipakai.
   Taruh logo di frontend/assets/logo-bps.png (otomatis dipakai bila ada).
3. Dokumen dengan opsi "a-e" (Komitmen, Bukti Prestasi) dijadikan SATU slot dokumen; opsi dicantumkan di keterangan.
4. Jenis dokumen: wajib / kondisional (aktif lewat toggle "kondisi" per kegiatan, mis. PPh 22) / opsional ("jika diperlukan").
   Faktur Pajak dijadikan kondisional (mengikuti PPN/PKP) karena tanpa itu rekanan non-PKP tak bisa melengkapi.
5. Admin, PIC, dan Operator memiliki hak akses berbeda; PIC hanya mengakses kegiatan yang ditugaskan, Operator mengakses semua kegiatan untuk input dokumen.
6. Gabungan PDF diberi bookmark per dokumen; nama file ARSITA_<Nama>_<YYYY-MM-DD>.pdf.

## 5. Status pengerjaan (update 2026-12-04)
- [x] Tahap 1: struktur, DB, seed, login, RBAC — 13 tes backend lulus (python -m unittest tests.test_flow)
- [x] Tahap 2-5: frontend (login, sidebar collapsible+submenu, dashboard, kategori, tabel kegiatan, detail)
- [x] Tahap 6-9: upload/ganti/hapus (modal konfirmasi), progress bar, merge PDF otomatis, role Admin/PIC/Operator
- [x] Tahap 10: uji browser (Playwright) alur penuh admin -> buat PIC -> kegiatan -> upload 7 dokumen -> unduh PDF gabungan -> hapus -> login PIC
- Permintaan terbaru user: role Admin/PIC/Operator dengan pembatasan akses dan migrasi akun lama yang sesuai.

## 6. Cara menjalankan
cd /home/claude/arsita && python3 run.py  -> http://127.0.0.1:5000  (admin / admin)
Env: ARSITA_COOKIE_SECURE, ARSITA_PORT, ARSITA_SECRET_KEY. Batas PDF: 10 MB per file.

## 7. Backlog / ide lanjutan
- Logo resmi BPS (taruh di frontend/assets/logo-bps.png) & sesuaikan palet dengan website BPS Bontang.
- Cocokkan tabel kegiatan dengan screenshot (belum terlampir).
- Pratinjau PDF di dalam halaman, drag & drop upload, pagination tabel.
- Jangan gunakan kredensial awal pada deployment; aktifkan ARSITA_COOKIE_SECURE=1 bila memakai HTTPS.
