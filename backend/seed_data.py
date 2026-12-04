"""Data awal ARSITA: kategori, subkategori, dan checklist "Kelengkapan Tagihan Pembayaran".

Sumber: Referensi.docx (urutan, nama, dan ketentuan dokumen mengikuti file tersebut).
Data ini hanya dipakai sekali saat database kosong; setelah itu semuanya dikelola
oleh Admin lewat aplikasi (tanpa mengubah kode).

Jenis dokumen:
  wajib        -> selalu dihitung dalam kelengkapan
  kondisional  -> dihitung hanya bila kondisi (condition_key) diaktifkan pada kegiatan
  opsional     -> tidak dihitung ("opsional" / "jika diperlukan"), tetap digabung bila diunggah
"""

# ---------------------------------------------------------------- kondisi
# (key, label, description)
CONDITIONS = [
    ("pkp_ppn", "Dikenakan PPN (rekanan PKP)",
     "Transaksi dengan Pengusaha Kena Pajak (PKP) di atas Rp2.000.000,00."),
    ("pph21", "Dikenakan PPh Pasal 21",
     "Disesuaikan dengan peraturan perpajakan yang berlaku."),
    ("pph22", "Dikenakan PPh Pasal 22 (1,5%)",
     "Pengadaan/pembelian di atas Rp2 juta dan tidak dikecualikan (mis. bukan pembayaran dengan KKP)."),
    ("pph23", "Dikenakan PPh Pasal 23 (2%)",
     "Dikenakan tanpa minimal pembelian (jasa katering/sewa/jasa lainnya)."),
    ("pph4_2", "Dikenakan PPh Pasal 4 ayat (2) Final (10%)",
     "Sewa bangunan/ruangan selain hotel atau penginapan."),
    ("sewa_kendaraan", "Sewa kendaraan perorangan",
     "Berlaku bila menyewa kendaraan dari perorangan."),
    ("lumpsum_transport", "Transpor bersifat lumpsum",
     "Pembayaran transpor secara lumpsum."),
    ("pengeluaran_riil", "Bukti pengeluaran tidak ada",
     "Pertanggungjawaban menggunakan Daftar Pengeluaran Riil (selain lumpsum)."),
    ("sosialisasi", "Kegiatan berupa penyelenggaraan sosialisasi",
     "Undangan dan daftar hadir diperlukan untuk kegiatan sosialisasi."),
    ("fullboard", "Paket meeting fullboard",
     "Berlaku untuk kegiatan paket meeting fullboard."),
]

W, K, O = "wajib", "kondisional", "opsional"


def item(name, desc="", kind=W, cond=None):
    return {"name": name, "description": desc, "kind": kind, "condition_key": cond}


# ---------------------------------------------------------------- dokumen umum
def KAK():
    return item("Kerangka Acuan Kegiatan (KAK)",
                "Diajukan oleh Penanggung Jawab kegiatan dan diketahui oleh PPK.")


def FORM():
    return item("Form Permintaan",
                "Dari Penanggung Jawab Kegiatan kepada PPK (dari aplikasi BOS).")


def KOMITMEN(batas_atas=True):
    d = ("Komitmen dalam bentuk kontrak, dapat berupa: "
         "a. Bukti Pembelian/Pembayaran (nilai pengadaan paling banyak Rp10.000.000,00); "
         "b. Kuitansi (nilai pengadaan paling banyak Rp50.000.000,00)")
    if batas_atas:
        d += ("; c. Surat Perintah Kerja (nilai pengadaan di atas Rp50.000.000,00 sampai dengan Rp200.000.000,00); "
              "d. Surat Perjanjian (nilai pengadaan di atas Rp200.000.000,00); dan/atau "
              "e. Surat/Bukti Pesanan (jika menggunakan E-Purchasing)")
    d += ". Sesuai dengan ketentuan peraturan perundang-undangan mengenai pengadaan barang/jasa pemerintah."
    return item("Dokumen Komitmen Pengadaan Barang/Jasa", d)


def PRESTASI():
    return item("Bukti Prestasi Pekerjaan",
                "Dapat berbentuk: a. Berita Acara Penyelesaian Pekerjaan; "
                "b. Berita Acara Serah Terima Pekerjaan/Barang; c. Berita Acara Pembayaran; "
                "d. Berita Acara Kemajuan Pekerjaan; dan/atau e. Bukti Penyelesaian Pekerjaan lainnya. "
                "Sesuai dengan ketentuan peraturan perundang-undangan mengenai pengadaan barang dan jasa pemerintah.")


def FAKTUR():
    return item("Faktur Pajak", "Diterbitkan oleh rekanan Pengusaha Kena Pajak (PKP).", K, "pkp_ppn")


def SSP_PPN(extra=""):
    return item("SSP PPN",
                "Sesuai aturan yang berlaku (dikenakan atas Pengusaha Kena Pajak (PKP), untuk transaksi di atas "
                "Rp2.000.000,00)." + extra, K, "pkp_ppn")


PPH22_RULE = ("PPh 22 dikenakan untuk pengadaan/pembelian di atas 2 juta. PPh 22 dikecualikan untuk: "
              "a) pembayaran menggunakan Kartu Kredit Pemerintah (KKP); b) BBM, Benda Pos, Air, Telepon dan Listrik. "
              "NPWP yang digunakan adalah NPWP rekanan. Jika rekanan tidak memiliki NPWP, maka menggunakan NIK pemilik usaha.")

PPH23_RULE = ("PPh 23 dikenakan tanpa minimal pembelian. NPWP yang digunakan adalah NPWP usaha rekanan. "
              "Jika rekanan tidak memiliki NPWP usaha, maka menggunakan NIK pemilik usaha dengan tarif "
              "PPh 21 sebesar 50% x 5% dari nilai tagihan.")


def SSP_PPH22(prefix=""):
    return item("Surat Setoran Pajak (SSP) PPh 22 sebesar 1,5%", (prefix + " " + PPH22_RULE).strip(), K, "pph22")


def SSP_PPH23(prefix=""):
    return item("SSP PPh 23 sebesar 2%", (prefix + " " + PPH23_RULE).strip(), K, "pph23")


def SSP_PPH21():
    return item("SSP PPh Pasal 21", "Disesuaikan dengan peraturan perpajakan yang berlaku.", K, "pph21")


def NPWP_REK(nama="Fotokopi NPWP dan rekening koran"):
    return item(nama, "Jika diperlukan.", O)


NOTE_PIHAK_LAIN = ("*Pihak lain adalah pihak selain pejabat negara/pegawai Aparatur Sipil Negara/"
                   "prajurit TNI/anggota POLRI.")


# ---------------------------------------------------------------- kategori
# Urutan dan nama mengikuti Referensi.docx. Kategori tanpa heading subkategori di
# Referensi dibuat dengan satu subkategori bawaan (is_default) bernama sama.
CATEGORIES = [
    {
        "code": "521211", "name": "Belanja Bahan",
        "subs": [
            ("Biaya Konsumsi", [
                KAK(), FORM(),
                item("Undangan"),
                item("Daftar Hadir"),
                item("Notula"),
                KOMITMEN(), PRESTASI(),
                SSP_PPH22("Jika membeli konsumsi di warung/toko."
                          " Jika menggunakan jasa katering dengan penyajian dalam kemasan, ketentuan ini berlaku."),
                SSP_PPH23("Jika membeli konsumsi melalui jasa katering dengan peralatan dan perlengkapan untuk "
                          "proses pembuatan, penyimpanan sampai penyajian."),
            ]),
            ("Biaya Paket Data", [
                KAK(), FORM(),
                KOMITMEN(batas_atas=False),
                item("Daftar nama dan nomor HP penerima paket data/pulsa"),
                item("Bukti tanda terima paket data/pulsa",
                     "Screenshot bukti transfer paket data/pulsa. Jika tidak ada, maka dilengkapi surat pernyataan "
                     "dari yang bersangkutan diketahui PPK."),
                item("SSP PPh 22 sebesar 1,5%",
                     "Dikenakan PPh 22 sebesar 1,5% untuk transaksi di atas Rp2.000.000,00 (dua juta rupiah).",
                     K, "pph22"),
            ]),
            ("Biaya Pengadaan Perlengkapan", [
                KAK(), FORM(), KOMITMEN(),
                item("Daftar Alokasi", "Tanda terima barang diserahkan."),
                PRESTASI(), FAKTUR(), SSP_PPN(), SSP_PPH22(),
            ]),
        ],
    },
    {
        "code": "521811", "name": "Belanja Barang Persediaan Barang Konsumsi",
        "subs": [
            (None, [KAK(), FORM(), KOMITMEN(), PRESTASI(), FAKTUR(), SSP_PPN(), SSP_PPH22()]),
        ],
    },
    {
        "code": "521219", "name": "Belanja Barang Non Operasional Lainnya",
        "subs": [
            ("Asuransi Petugas", [
                KAK(), FORM(), KOMITMEN(),
                item("Premi sesuai peserta"),
                item("Polis asuransi"),
                item("Kartu tanda kepesertaan atau sertifikat kepesertaan asuransi",
                     "Tanggal sertifikat harus sesuai dengan tanggal mulai penugasan."),
            ]),
            ("Biaya Pengiriman", [
                KAK(), FORM(),
                item("Invoice/Resi pengiriman/Surat Tanda Terima Barang (STT)", "Opsional.", O),
                KOMITMEN(), PRESTASI(), NPWP_REK(), FAKTUR(),
                item("SSP PPN Pengiriman sebesar 1,1%", "Dan/atau SSP PPh 23 sesuai ketentuan.", K, "pkp_ppn"),
                SSP_PPH23(),
            ]),
        ],
    },
    {
        "code": "522141", "name": "Belanja Jasa Sewa",
        "subs": [
            (nama, [
                KAK(), FORM(), KOMITMEN(), PRESTASI(),
                NPWP_REK("Fotokopi NPWP dan fotokopi rekening koran"),
                item("Invoice"),
                item("Fotokopi SIM/KTP dan STNK", "Untuk sewa kendaraan perorangan.", K, "sewa_kendaraan"),
                FAKTUR(), SSP_PPN(),
                item("SSP PPh Pasal 4 ayat 2 Final sebesar 10%",
                     "Untuk sewa bangunan/ruangan selain hotel atau penginapan.", K, "pph4_2"),
                SSP_PPH23(),
            ]) for nama in ("Dekorasi Stan Pameran", "Sewa Stan Pameran")
        ],
    },
    {
        "code": "522151", "name": "Belanja Jasa Profesi",
        "subs": [
            ("Honor Moderator (Kab/Kota)", [
                KAK(), FORM(),
                item("SK KPA tentang belanja jasa profesi",
                     "Berisi nama moderator, golongan, dan rate."),
                item("Undangan moderator"),
                item("Undangan peserta"),
                item("Jadwal kegiatan", "Sesuai panduan penyelenggaraan."),
                item("Daftar hadir moderator"),
                item("CV (Curriculum Vitae)"),
                item("Kuitansi", "Dari aplikasi BOS."),
                item("Salinan/fotokopi NPWP dan nomor rekening", "Jika diperlukan.", O),
                SSP_PPH21(),
            ]),
            ("Honor Narasumber", [
                KAK(), FORM(),
                item("SK KPA tentang belanja jasa profesi",
                     "Berisi nama narasumber, golongan, dan rate."),
                item("Undangan narasumber"),
                item("Undangan peserta"),
                item("Jadwal kegiatan", "Sesuai panduan penyelenggaraan."),
                item("Daftar hadir narasumber"),
                item("CV (Curriculum Vitae)"),
                item("Bahan paparan narasumber/notulis"),
                item("Kuitansi", "Dari aplikasi BOS."),
                item("Salinan/fotokopi NPWP dan nomor rekening", "Jika diperlukan.", O),
                SSP_PPH21(),
            ]),
        ],
    },
    {
        "code": "522191", "name": "Belanja Jasa Lainnya",
        "subs": [
            ("Penayangan ILM Di Media Cetak, Online, Sosial, Elektronik Kab/Kota/Provinsi", [
                KAK(), FORM(), KOMITMEN(), PRESTASI(),
                item("Laporan pelaksanaan kegiatan disertai dokumentasi kegiatan"),
                FAKTUR(), SSP_PPN(), SSP_PPH23(),
            ]),
            ("Penyelenggaraan Pencanangan (Kabkota/prov)", [
                KAK(), FORM(),
                item("Undangan dan daftar hadir", "Untuk kegiatan berupa penyelenggaraan sosialisasi.",
                     K, "sosialisasi"),
                KOMITMEN(), PRESTASI(),
                item("Laporan pelaksanaan kegiatan disertai dokumentasi kegiatan"),
                FAKTUR(), SSP_PPN(), SSP_PPH23(),
            ]),
        ],
    },
    {
        "code": "521213", "name": "Honor Output Kegiatan",
        "subs": [
            ("Honor Tim Pelaksana Kegiatan Di Kabupaten/Kota/Provinsi", [
                KAK(), FORM(),
                item("SK KPA/SK KBPS",
                     "Mencakup tugas dan fungsi, besaran rate, dan kedudukan dalam Pokja sesuai dengan ketetapan SBM."),
                item("Laporan tim/output pekerjaan"),
                item("Daftar rekap kuitansi/kuitansi", "Dari aplikasi BOS."),
                SSP_PPH21(),
            ]),
            ("Honor Pengajar Innas/Honor Pengajar Inda/Honor Pengajar Petugas", [
                KAK(), FORM(),
                item("SK KPA",
                     "Mencakup nama, tugas dan fungsi serta besaran rate yang sesuai dengan ketetapan Standar Biaya "
                     "Kegiatan Statistik (SBKS)."),
                item("Jadwal kegiatan",
                     "Mengikuti jadwal pada pedoman penyelenggaraan pelatihan, 1 jamlat = 45 menit."),
                item("Daftar hadir", "Panitia, pengajar, dan peserta."),
                item("Daftar rekap kuitansi/kuitansi", "Dari aplikasi BOS."),
                item("Laporan pengajar Innas/pengajar Inda/pengajar petugas"),
                SSP_PPH21(),
            ]),
            ("Honor Petugas Mitra (Non PNS Atau PNS Non BPS)", [
                KAK(), FORM(),
                item("SK KPA",
                     "Mencakup nama, tugas dan fungsi serta besaran rate yang sesuai dengan ketetapan Standar Biaya "
                     "Kegiatan Statistik (SBKS)."),
                item("Surat kontrak/surat perjanjian kerja"),
                item("Daftar rekap kuitansi/kuitansi", "Dari aplikasi BOS."),
                item("Bukti Prestasi Pekerjaan (BAPP dan/atau BAST)",
                     "Dalam bentuk Berita Acara Pemeriksaan Pekerjaan (BAPP) dan/atau Berita Acara Serah Terima "
                     "Pekerjaan/Barang (BAST) sesuai dengan perjanjian kerja."),
                SSP_PPH21(),
            ]),
            ("Honor Petugas (PNS BPS)", [
                KAK(), FORM(),
                item("SK KPA",
                     "Mencakup nama, tugas dan fungsi serta besaran rate yang sesuai dengan ketetapan Standar Biaya "
                     "Kegiatan Statistik (SBKS)."),
                item("Daftar rekap kuitansi/kuitansi", "Dari aplikasi BOS."),
                SSP_PPH21(),
            ]),
        ],
    },
    {
        "code": "524111", "name": "Belanja Perjalanan Biasa",
        "subs": [
            (nama, [
                FORM(),
                item("Surat Tugas"),
                item("SPD dan Visum",
                     "Telah ditandatangani oleh PPK dan pejabat di tempat pelaksanaan Perjalanan Dinas biasa atau "
                     "pihak terkait yang menjadi Tempat Tujuan Perjalanan Dinas biasa. Penandatangan Visum SPD adalah "
                     "pejabat yang ditunjuk/berwenang/PLT/PLH (BPS setempat/instansi yang mengundang/tempat kegiatan). "
                     "Diutamakan dilengkapi dengan cap dan diwajibkan terdapat nama serta jabatan."),
                item("Rincian Biaya Perjalanan Dinas Biasa atau DOP", "Dari aplikasi BOS."),
                item("Tiket dan boarding pass",
                     "Untuk pesawat dan kereta api, tiket bus, atau tiket moda transportasi lainnya."),
                item("Kuitansi Pembayaran Bukti Penginapan",
                     "Jika membeli melalui agen travel, bukti pembelian harus dilengkapi dengan stempel/cap hotel atau "
                     "surat pernyataan menginap di hotel tersebut. Jika tidak menginap di hotel/penginapan harus "
                     "menyertakan Surat Pernyataan Tidak Menginap di Hotel."),
                item("Bukti pembayaran hotel atau tempat menginap lainnya",
                     "Atau surat pernyataan jika tidak menginap."),
                item("Daftar Pengeluaran Riil",
                     "Dalam hal bukti pengeluaran transportasi dan/atau bukti pembayaran hotel atau tempat menginap "
                     "lainnya tidak ada, pertanggungjawaban biaya Perjalanan Dinas biasa dapat menggunakan Daftar "
                     "Pengeluaran Riil yang telah ditandatangani oleh yang bersangkutan dan disetujui oleh PPK "
                     "(selain lumpsum).", K, "pengeluaran_riil"),
                item("Surat pernyataan tidak menggunakan kendaraan dinas",
                     "Kecuali pihak lain*, untuk pembayaran transpor yang bersifat lumpsum. " + NOTE_PIHAK_LAIN,
                     K, "lumpsum_transport"),
                item("Laporan perjalanan dinas dan dokumentasi kegiatan"),
                item("Kuitansi perjalanan dinas", "Dari aplikasi BOS."),
            ]) for nama in ("Perjalanan Dinas BPS Provinsi", "Perjalanan Dinas BPS Pusat")
        ],
    },
    {
        "code": "524113", "name": "Belanja Perjalanan Dinas Dalam Kota",
        "subs": [
            ("Belanja Perjalanan Dinas Dalam Kota Sampai dengan 8 (delapan) Jam", [
                FORM(),
                item("Surat Tugas"),
                item("Visum",
                     "Ditandatangani oleh pejabat di tempat pelaksanaan atau pihak terkait yang menjadi Tempat Tujuan. "
                     "Penandatangan Visum adalah pejabat yang ditunjuk/berwenang/PLT/PLH (BPS setempat/instansi yang "
                     "mengundang/tempat kegiatan). Diutamakan dilengkapi dengan cap dan diwajibkan terdapat nama serta "
                     "jabatan."),
                item("Kwitansi Transpor/Daftar Biaya Transport lokal", "Dari aplikasi BOS."),
                item("Daftar Pengeluaran Riil untuk transpor",
                     "Untuk transpor yang tidak ada tanda bukti (selain lumpsum).", K, "pengeluaran_riil"),
                item("Surat pernyataan tidak menggunakan kendaraan dinas",
                     "Kecuali pihak lain*, untuk pembayaran transpor yang bersifat lumpsum. " + NOTE_PIHAK_LAIN,
                     K, "lumpsum_transport"),
                item("Laporan Perjalanan Dinas dan dokumentasi kegiatan"),
            ]),
            ("Belanja Perjalanan Dinas Dalam Kota lebih dari 8 (delapan) Jam", [
                FORM(),
                item("Surat Tugas"),
                item("SPD dan Visum",
                     "Telah ditandatangani oleh PPK dan pejabat di tempat pelaksanaan Perjalanan Dinas biasa atau "
                     "pihak terkait yang menjadi Tempat Tujuan Perjalanan Dinas biasa. Penandatangan Visum SPD adalah "
                     "pejabat yang ditunjuk/berwenang/PLT/PLH (BPS setempat/instansi yang mengundang/tempat kegiatan). "
                     "Diutamakan dilengkapi dengan cap dan diwajibkan terdapat nama serta jabatan."),
                item("Kuitansi transpor", "Dari aplikasi BOS."),
                item("Daftar Pengeluaran Riil untuk transpor",
                     "Untuk transpor yang tidak ada tanda bukti (selain lumpsum).", K, "pengeluaran_riil"),
                item("Rincian Biaya Perjalanan Dinas", "Dari aplikasi BOS."),
                item("Jadwal Kegiatan (lebih dari 8 jam) atau dokumen pendukung lainnya"),
                item("Surat pernyataan tidak menggunakan kendaraan dinas",
                     "Kecuali pihak lain*. " + NOTE_PIHAK_LAIN, K, "lumpsum_transport"),
                item("Laporan Perjalanan Dinas dan Dokumentasi Kegiatan"),
            ]),
        ],
    },
    {
        "code": "524114", "name": "Belanja Perjalanan Dinas Paket Meeting Dalam Kota",
        "subs": [
            ("Penyelenggaraan Paket Meeting Dalam Kota", [
                KAK(), FORM(),
                item("Surat Undangan",
                     "Ditandatangani paling rendah oleh pejabat setingkat eselon II/kepala satuan kerja penyelenggara."),
                item("Surat Pernyataan Penanggung Jawab Kegiatan"),
                item("Surat Tugas"),
                item("Surat Perjalanan Dinas (SPD) kolektif",
                     "Dibuat secara kolektif yang ditandatangani dan distempel oleh hotel. Dalam hal penyelenggara "
                     "hanya menyediakan akomodasi dan/atau konsumsi maka SPD ditandatangani oleh penyelenggara kegiatan "
                     "(panitia/penanggung jawab kegiatan)."),
                item("Daftar Hadir"),
                item("Jadwal Kegiatan"),
                item("Notulensi dan Dokumentasi rapat dan/atau laporan"),
                item("List Kamar Hotel",
                     "Dilegalisasi oleh Pihak Hotel (untuk kegiatan paket meeting fullboard).", K, "fullboard"),
                item("Tagihan Hotel"),
                item("Kelengkapan berkas pengadaan dan tata cara pembayarannya",
                     "Mengacu pada Peraturan Presiden mengenai Pengadaan Barang/Jasa Pemerintah dan Peraturan Menteri "
                     "Keuangan mengenai Tata Cara Pembayaran Dalam Rangka Pelaksanaan Anggaran Pendapatan dan Belanja "
                     "Negara."),
            ]),
            ("Perjalanan Dalam Rangka Paket Meeting Dalam Kota", [
                FORM(),
                item("Surat Undangan",
                     "Ditandatangani paling rendah oleh pejabat setingkat eselon II/kepala satuan kerja penyelenggara."),
                item("Surat Tugas"),
                item("Surat Perjalanan Dinas (SPD) kolektif",
                     "Dibuat secara kolektif yang ditandatangani dan distempel oleh hotel. Dalam hal penyelenggara "
                     "hanya menyediakan akomodasi dan/atau konsumsi maka SPD ditandatangani oleh penyelenggara kegiatan "
                     "(panitia/penanggung jawab kegiatan)."),
                item("Daftar Hadir"),
                item("Surat Pernyataan tidak menggunakan kendaraan dinas",
                     "Kecuali pihak lain* (untuk kegiatan di dalam kota). " + NOTE_PIHAK_LAIN),
                item("Notulensi dan Dokumentasi rapat dan/atau laporan"),
                item("Daftar Rincian Perhitungan Pembayaran Perjalanan Dinas"),
            ]),
        ],
    },
]
