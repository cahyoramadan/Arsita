"""Klasifikasi folder dokumen pendukung untuk penyimpanan R2.

Folder standar mengikuti ketentuan "Preview Modification Storage". Nama checklist
lainnya dibuat menjadi slug folder yang aman.
"""
import re
import unicodedata

FOLDER_LABELS = {
    "kak": "Kerangka Acuan Kegiatan (KAK)",
    "form-permintaan": "Form Permintaan",
    "undangan": "Undangan",
    "daftar-hadir": "Daftar Hadir",
    "notula": "Notula",
    "komitmen-pengadaan": "Dokumen Komitmen Pengadaan Barang/Jasa",
    "bukti-prestasi": "Bukti Prestasi Pekerjaan",
    "ssp-pph-22": "SSP PPh 22 sebesar 1,5%",
    "ssp-pph-23": "SSP PPh 23 sebesar 2%",
    "lainnya": "Dokumen Lainnya",
}

DEFAULT_FOLDER = "lainnya"

# Urutan penting: pola paling spesifik diperiksa lebih dulu.
_KEYWORDS = (
    ("ssp-pph-22", ("pph 22", "pph22", "pph pasal 22")),
    ("ssp-pph-23", ("pph 23", "pph23", "pph pasal 23")),
    ("komitmen-pengadaan", ("komitmen",)),
    ("bukti-prestasi", ("bukti prestasi",)),
    ("kak", ("kerangka acuan", "kak")),
    ("form-permintaan", ("form permintaan", "permintaan")),
    ("notula", ("notula",)),
    ("undangan", ("undangan",)),
    ("daftar-hadir", ("daftar hadir",)),
)


def is_valid_folder(value):
    return value in FOLDER_LABELS


def classify_storage_folder(name):
    """Tentukan folder R2 dari nama dokumen checklist."""
    text = " ".join(str(name or "").casefold().split())
    for folder, keywords in _KEYWORDS:
        if any(keyword in text for keyword in keywords):
            return folder
    slug = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^A-Za-z0-9]+", "-", slug.casefold()).strip("-")[:80].strip("-")
    return slug or DEFAULT_FOLDER
