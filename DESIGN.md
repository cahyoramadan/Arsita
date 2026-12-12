# DESIGN.md - ARSITA (BPS Kota Bontang)

Dokumen acuan desain antarmuka untuk **ARSITA (Arsip Sistem Informasi Terpadu dan Akuntabel)**, aplikasi internal **BPS Kota Bontang**, mengadaptasi gaya visual modern yang bersih dan lega dari referensi **Workload Admin Dashboard** ke identitas resmi BPS Kota Bontang.

## 1. Identitas & Arah Desain
- **Karakter:** Bersih, lega (*airy*), *soft elevation*, presisi data, dan nyaman digunakan berjam-jam di Mode Terang maupun Mode Gelap.
- **Dial Antislop:** `ENERGY 2` (ringan, modern, terarah) / `RHYTHM 2` (komposisi asimetris berbasis prioritas kerja) / `MOTION 1` (transisi GPU-only `140ms`, tanpa blur/3D stutter).
- **Ciri Khas Struktural:** Sidebar terang/arang yang menyatu lembut dengan kanvas, item aktif berbentuk kapsul bertint Biru BPS (`rounded-full`), topbar dengan judul halaman tegas + bilah pencarian kapsul fungsional, serta kartu `rounded-2xl` dengan bayangan sangat halus.
- **Disiplin Non-Slop:** Seluruh angka, kategori, progres, dan tombol 100% bersumber dari data nyata ARSITA. Tidak ada widget fiktif, gradient dekoratif acak, glassmorphism berlebihan, maupun garis warna dekoratif kiri pada stat card.

## 2. Palet Warna & Kontras (WCAG 2.2 Level AA)

### Mode Terang (`:root` - adaptasi Workload Light + Biru BPS)
| Token | Nilai | Fungsi |
| --- | --- | --- |
| `--background` | `#f6f7f9` | Kanvas halaman lembut |
| `--card` | `#ffffff` | Permukaan kartu utama dengan *soft shadow* |
| `--sidebar` | `#ffffff` | Sidebar terang bersih dengan border hairline |
| `--sidebar-accent` | `#e8f1fc` | Kapsul aktif sidebar bertint Biru BPS |
| `--sidebar-accent-foreground` | `#0b5cad` | Teks & ikon item aktif sidebar |
| `--foreground` | `#111827` | Teks utama (kontras > 17:1) |
| `--muted` | `#eef1f5` | Bilah pencarian kapsul & chip netral |
| `--muted-foreground` | `#526071` | Teks sekunder, tanggal, metadata (kontras > 6:1) |
| `--border` | `#e8edf3` | Garis pemisah tipis |
| `--primary` | `#0b5cad` | Biru BPS utama & fokus keyboard (`--ring`) |
| `--bps-navy` | `#08336a` | Biru tua BPS untuk kartu sorotan ringkasan |
| `--status-green` / `-bg` | `#136f3c` / `#e4f5ec` | Dokumen lengkap & siap unduh PDF |
| `--status-orange` / `-bg` | `#9a5204` / `#fdf0dc` | Dokumen wajib belum lengkap |
| `--status-red` / `-bg` | `#b42323` / `#fdeaea` | Aksi destruktif & pesan error |

### Mode Gelap (`.dark` - adaptasi Workload Dark Neutral Charcoal + Biru BPS)
| Token | Nilai | Fungsi |
| --- | --- | --- |
| `--background` | `#141618` | Kanvas arang gelap netral |
| `--card` | `#1d2024` | Permukaan kartu gelap terangkat |
| `--sidebar` | `#16181b` | Sidebar arang gelap |
| `--sidebar-accent` | `rgba(92, 168, 246, 0.16)` | Kapsul aktif sidebar gelap |
| `--sidebar-accent-foreground` | `#7cc0ff` | Teks & ikon item aktif gelap |
| `--foreground` | `#f1f5f9` | Teks utama gelap |
| `--muted` | `#262a30` | Bilah pencarian kapsul gelap |
| `--muted-foreground` | `#9ca3af` | Teks sekunder gelap |
| `--border` | `#2a2e35` | Garis pemisah gelap |
| `--primary` | `#5ca8f6` | Biru BPS terang untuk aksi & fokus gelap |

## 3. Tipografi Resmi (Acuan Audit Tipografi Web BPS)
Seluruh webfont berlisensi **SIL OFL 1.1** dan **di-self-host** dalam bundel Vite (tanpa CDN eksternal):
- **Display, Heading (`H1`, `H2`), & Angka KPI (`--font-display`):** `Plus Jakarta Sans Variable` (`600`, `700`).
- **Antarmuka, Body, Form, & Tabel (`--font-sans`):** `Source Sans 3 Variable` (`400`-`700` + `true italic`).
- **Kode Kegiatan, ID, & Log (`--font-mono`):** `IBM Plex Mono` (`400`, `500`, `slashed zero`, tanpa ligatur).
- **Lockup Logo BPS & Sidebar:** Logo BPS di pojok kiri atas sidebar tanpa efek `shadow`, `stroke`, gradasi, atau rotasi; `SidebarHeader` dan `SidebarFooter` terkunci tetap di atas dan bawah, sedangkan hanya area daftar menu di tengah (`SidebarContent`) yang menggulir dengan `scrollbar-gutter: stable` dan scrollbar tipis auto-fade agar lebar item menu tidak pernah bergeser saat subkategori dibuka.
- **Mikro-Tipografi:** `tabular-nums lining-nums` untuk KPI/tabel, minimum metadata `12px`, En Dash (`–`) untuk rentang tanggal, `min-height` pada tombol/navigasi agar tahan zoom `200%`.

## 4. Layout & Elevasi
- **Kartu:** `rounded-2xl` (16px) dengan border tipis dan bayangan halus (`--card-shadow`); tombol aksi utama & bilah pencarian memakai kapsul `rounded-full` atau `rounded-xl`; badge memakai `rounded-md`.
- **HomePage (Adaptasi Workload Analytics):**
  - Baris atas: Donut progres kelengkapan 2D nyata (`lg:col-span-4`) + Banner sambutan gradasi Biru BPS ke Putih dengan latar geometris reaktif kursor (tanpa loop tak berujung), logo 3D BPS *pop-out*, serta 4 KPI card (`lg:col-span-8`).
  - Baris tengah: Grid kartu **Kegiatan yang Belum Lengkap** (gaya *Important Projects* dengan ikon kategori, progress bar, dan tenggat tanggal).
  - Baris bawah: Split asimetris `5:7` berisi **Sebaran Kategori Belanja** (data nyata `nav`) dan **Kegiatan Sudah Selesai (Siap Unduh PDF)**.
