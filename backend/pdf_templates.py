"""Generator halaman sampul (cover) dan pemisah dokumen untuk PDF gabungan ARSITA.

Aset visual (latar pita anyaman BPS, Logo BPS, Logo BerAKHLAK) dibaca langsung dari
template resmi di folder ``asset/`` lalu dirender secara native menggunakan ReportLab
sehingga cepat, lintas platform (tanpa LibreOffice/Word), dan berbagi XObject gambar
yang sama agar ukuran file PDF gabungan tetap ringan.
"""
import html
import io
import zipfile
from datetime import date
from pathlib import Path
from threading import Lock

from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph, Table, TableStyle

from .config import ROOT

PAGE_W, PAGE_H = A4  # 595.276 x 841.890 pt
MARGIN_LEFT = 51.0   # 1020 dxa (18 mm)
MARGIN_TOP = 42.5    # 850 dxa (15 mm)

COLOR_CYAN = colors.HexColor("#008CE0")
COLOR_NAVY = colors.HexColor("#0C3366")
COLOR_HEADER_NAVY = colors.HexColor("#0F3360")
COLOR_META_DARK = colors.HexColor("#122D52")
COLOR_META_MUTED = colors.HexColor("#4A6583")
COLOR_DIVIDER_LINE = colors.HexColor("#D2E1EE")

MONTHS_ID = (
    "",
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
)

_init_lock = Lock()
_fonts_ready = False
_font_names = {
    "header_bi": "Helvetica-BoldOblique",
    "title_light": "Helvetica",
    "title_bold": "Helvetica-Bold",
    "meta_med": "Helvetica",
    "meta_bold": "Helvetica-Bold",
}
_assets_cache = None


def _register_first(alias, candidates, fallback):
    for raw_path in candidates:
        path = Path(raw_path)
        if not path.is_file():
            continue
        try:
            pdfmetrics.registerFont(TTFont(alias, str(path)))
            return alias
        except Exception:
            continue
    return fallback


def _ensure_fonts():
    global _fonts_ready
    if _fonts_ready:
        return _font_names
    with _init_lock:
        if _fonts_ready:
            return _font_names
        win = Path(r"C:\Windows\Fonts")
        dejavu = Path("/usr/share/fonts/truetype/dejavu")
        liberation = Path("/usr/share/fonts/truetype/liberation")

        _font_names["header_bi"] = _register_first(
            "ArsitaHeaderBI",
            [
                win / "arialbi.ttf",
                liberation / "LiberationSans-BoldItalic.ttf",
                dejavu / "DejaVuSans-BoldOblique.ttf",
            ],
            "Helvetica-BoldOblique",
        )
        _font_names["title_light"] = _register_first(
            "ArsitaTitleLight",
            [
                win / "DUBAI-LIGHT.TTF",
                win / "segoeuil.ttf",
                liberation / "LiberationSans-Regular.ttf",
                dejavu / "DejaVuSans.ttf",
            ],
            "Helvetica",
        )
        _font_names["title_bold"] = _register_first(
            "ArsitaTitleBold",
            [
                win / "DUBAI-BOLD.TTF",
                win / "seguisb.ttf",
                liberation / "LiberationSans-Bold.ttf",
                dejavu / "DejaVuSans-Bold.ttf",
            ],
            "Helvetica-Bold",
        )
        _font_names["meta_med"] = _register_first(
            "ArsitaMetaMed",
            [
                win / "DUBAI-MEDIUM.TTF",
                win / "segoeui.ttf",
                liberation / "LiberationSans-Regular.ttf",
                dejavu / "DejaVuSans.ttf",
            ],
            "Helvetica",
        )
        _font_names["meta_bold"] = _register_first(
            "ArsitaMetaBold",
            [
                win / "DUBAI-BOLD.TTF",
                win / "segoeuib.ttf",
                liberation / "LiberationSans-Bold.ttf",
                dejavu / "DejaVuSans-Bold.ttf",
            ],
            "Helvetica-Bold",
        )
        _fonts_ready = True
    return _font_names


def _read_docx_member(docx_path, member_name):
    if not docx_path.is_file():
        return None
    try:
        with zipfile.ZipFile(docx_path) as archive:
            if member_name in archive.namelist():
                return archive.read(member_name)
    except Exception:
        return None
    return None


def _encode_bg_jpeg(raw_bytes):
    """Kompres latar belakang 300 DPI ke JPEG 200 DPI tajam agar ukuran PDF tetap ringan."""
    if not raw_bytes:
        return None
    with Image.open(io.BytesIO(raw_bytes)) as img:
        rgb = img.convert("RGB")
        target_size = (1654, 2339)  # A4 portrait @ 200 DPI
        if rgb.size[0] > target_size[0] or rgb.size[1] > target_size[1]:
            rgb = rgb.resize(target_size, Image.Resampling.LANCZOS)
        out = io.BytesIO()
        rgb.save(out, format="JPEG", quality=88, optimize=True, subsampling=0)
        return out.getvalue()


def _encode_logo_png(raw_bytes, max_width):
    if not raw_bytes:
        return None
    with Image.open(io.BytesIO(raw_bytes)) as img:
        rgba = img.convert("RGBA")
        if rgba.size[0] > max_width:
            ratio = max_width / float(rgba.size[0])
            new_h = max(1, int(round(rgba.size[1] * ratio)))
            rgba = rgba.resize((max_width, new_h), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        rgba.save(out, format="PNG", optimize=True)
        return out.getvalue()


def _load_template_assets():
    global _assets_cache
    if _assets_cache is not None:
        return _assets_cache
    with _init_lock:
        if _assets_cache is not None:
            return _assets_cache
        asset_dir = ROOT / "asset"
        cover_docx = asset_dir / "template-cover-dokumen-gabungan.docx"
        divider_docx = asset_dir / "template-pemisah-dokumen-gabungan.docx"

        bg_raw = (
            _read_docx_member(cover_docx, "word/media/cover_bg_woven.png")
            or _read_docx_member(divider_docx, "word/media/image1.png")
        )
        bps_raw = (
            _read_docx_member(divider_docx, "word/media/image2.png")
            or _read_docx_member(cover_docx, "word/media/logo_bps.png")
        )
        if bps_raw is None:
            fallback_bps = asset_dir / "logo-bps.png"
            if fallback_bps.is_file():
                bps_raw = fallback_bps.read_bytes()

        berakhlak_raw = (
            _read_docx_member(cover_docx, "word/media/logo_berakhlak.png")
            or _read_docx_member(divider_docx, "word/media/image4.png")
        )

        _assets_cache = {
            "bg_jpeg": _encode_bg_jpeg(bg_raw),
            "logo_bps_png": _encode_logo_png(bps_raw, max_width=560),
            "logo_berakhlak_png": _encode_logo_png(berakhlak_raw, max_width=900),
        }
    return _assets_cache


def format_id_date_range(start_iso, end_iso=None):
    """Format rentang tanggal Indonesia resmi memakai En Dash (mis. 1 – 3 Desember 2026)."""
    if not start_iso:
        return "-"
    try:
        start = date.fromisoformat(str(start_iso)[:10])
    except ValueError:
        return str(start_iso)

    end = start
    if end_iso:
        try:
            end = date.fromisoformat(str(end_iso)[:10])
        except ValueError:
            end = start

    if end <= start:
        return f"{start.day} {MONTHS_ID[start.month]} {start.year}"
    if start.year == end.year and start.month == end.month:
        return f"{start.day} \u2013 {end.day} {MONTHS_ID[start.month]} {start.year}"
    if start.year == end.year:
        return (
            f"{start.day} {MONTHS_ID[start.month]} \u2013 "
            f"{end.day} {MONTHS_ID[end.month]} {end.year}"
        )
    return (
        f"{start.day} {MONTHS_ID[start.month]} {start.year} \u2013 "
        f"{end.day} {MONTHS_ID[end.month]} {end.year}"
    )


def _draw_page_chrome(c, readers, fonts):
    """Gambar latar penuh A4 dan header resmi BPS Kota Bontang + BerAKHLAK."""
    if readers["bg"] is not None:
        c.drawImage(readers["bg"], 0, 0, width=PAGE_W, height=PAGE_H, preserveAspectRatio=False)
    else:
        c.setFillColor(colors.white)
        c.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)

    header_row_h = 48.2  # 964 dxa
    mid_y = PAGE_H - MARGIN_TOP - (header_row_h / 2.0)

    # Logo BPS (604800 x 469865 EMU = 47.62 x 37.00 pt)
    if readers["bps"] is not None:
        bps_w, bps_h = 47.62, 37.00
        c.drawImage(
            readers["bps"],
            MARGIN_LEFT,
            mid_y - bps_h / 2.0,
            width=bps_w,
            height=bps_h,
            mask="auto",
            preserveAspectRatio=True,
        )

    # Teks instansi BPS Kota Bontang (Arial Bold Italic 9pt, #0F3360)
    text_x = MARGIN_LEFT + 55.25
    c.setFillColor(COLOR_HEADER_NAVY)
    c.setFont(fonts["header_bi"], 9.0)
    c.drawString(text_x, mid_y + 2.2, "BADAN PUSAT STATISTIK")
    c.drawString(text_x, mid_y - 9.2, "KOTA BONTANG")

    # Garis pemisah vertikal tipis (#D2E1EE)
    sep_x = MARGIN_LEFT + 176.3
    c.setStrokeColor(COLOR_DIVIDER_LINE)
    c.setLineWidth(0.75)
    c.line(sep_x, mid_y - 16.5, sep_x, mid_y + 16.5)

    # Logo BerAKHLAK (1530000 x 563231 EMU = 120.47 x 44.35 pt)
    if readers["berakhlak"] is not None:
        ber_w, ber_h = 120.47, 44.35
        c.drawImage(
            readers["berakhlak"],
            sep_x + 10.2,
            mid_y - ber_h / 2.0,
            width=ber_w,
            height=ber_h,
            mask="auto",
            preserveAspectRatio=True,
        )


def _draw_cover_page(c, readers, fonts, cover_meta):
    _draw_page_chrome(c, readers, fonts)

    name = (cover_meta.get("name") or "Kegiatan").strip()
    if len(name) > 125:
        title_size, title_leading = 23.0, 29.0
    elif len(name) > 70:
        title_size, title_leading = 28.0, 34.5
    else:
        title_size, title_leading = 33.0, 40.0

    title_style = ParagraphStyle(
        "CoverTitle",
        fontName=fonts["title_bold"],
        fontSize=title_size,
        leading=title_leading,
        textColor=COLOR_NAVY,
    )
    title_html = (
        f'<font name="{fonts["title_light"]}" color="#008CE0">Laporan </font>'
        f'<font name="{fonts["title_bold"]}" color="#0C3366">{html.escape(name)}</font>'
    )
    title_max_w = 414.0  # Aman dari ornamen pita warna di sisi kanan
    title_para = Paragraph(title_html, title_style)
    _, title_h = title_para.wrap(title_max_w, 300.0)
    title_top = 192.5  # 42.5 + 48.2 + 101.8 pt sesuai template DOCX
    title_y = PAGE_H - title_top - title_h
    title_para.drawOn(c, MARGIN_LEFT, title_y)

    # Blok metadata 4 baris sejajar titik dua (Dubai Medium + Dubai Bold)
    label_style = ParagraphStyle(
        "MetaLabel",
        fontName=fonts["meta_med"],
        fontSize=13.0,
        leading=17.0,
        textColor=COLOR_CYAN,
    )
    colon_style = ParagraphStyle(
        "MetaColon",
        parent=label_style,
        alignment=1,  # center
    )
    val_style = ParagraphStyle(
        "MetaValue",
        fontName=fonts["meta_bold"],
        fontSize=13.0,
        leading=17.0,
        textColor=COLOR_META_DARK,
    )

    cat_name = (cover_meta.get("category_name") or "").strip()
    sub_name = (cover_meta.get("subcategory_name") or "").strip()
    is_default_sub = bool(cover_meta.get("is_default_sub"))
    if cat_name and sub_name and not is_default_sub and cat_name.lower() != sub_name.lower():
        category_display = f"{cat_name} \u2013 {sub_name}"
    else:
        category_display = cat_name or sub_name or "-"

    rows_data = [
        ("Tanggal", format_id_date_range(cover_meta.get("activity_date"), cover_meta.get("activity_end_date"))),
        ("Tempat", (cover_meta.get("location") or "-").strip() or "-"),
        ("Kategori", category_display),
        ("PIC", (cover_meta.get("pic_names") or "-").strip() or "-"),
    ]
    table_rows = [
        [
            Paragraph(html.escape(label), label_style),
            Paragraph(":", colon_style),
            Paragraph(html.escape(value), val_style),
        ]
        for label, value in rows_data
    ]
    meta_table = Table(table_rows, colWidths=[58.0, 12.0, 314.0])
    meta_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (1, -1), 0),
                ("RIGHTPADDING", (0, 0), (1, -1), 0),
                ("LEFTPADDING", (2, 0), (2, -1), 3.5),
                ("RIGHTPADDING", (2, 0), (2, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -2), 5.5),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 0),
            ]
        )
    )
    _, table_h = meta_table.wrap(384.0, 260.0)

    # Posisi bawaan di template DOCX ~527 pt dari atas; jaga jarak aman dari judul & pita bawah
    default_meta_top = 527.0
    min_meta_top = title_top + title_h + 28.0
    max_meta_top = PAGE_H - 120.0 - table_h
    meta_top = min(max(default_meta_top, min_meta_top), max_meta_top)
    meta_y = PAGE_H - meta_top - table_h
    meta_table.drawOn(c, MARGIN_LEFT, meta_y)


def _draw_divider_page(c, readers, fonts, index, total_docs, item_meta):
    _draw_page_chrome(c, readers, fonts)

    doc_name = (item_meta.get("name") or f"Dokumen {index}").strip()
    kind_label = "Dokumen Wajib" if item_meta.get("kind") == "wajib" else "Dokumen Opsional"
    page_count = int(item_meta.get("page_count") or 0)

    max_w = 406.0  # Aman dari pita anyaman sisi kanan
    kicker_style = ParagraphStyle(
        "DividerKicker",
        fontName=fonts["title_light"],
        fontSize=27.0,
        leading=32.0,
        textColor=COLOR_CYAN,
    )
    if len(doc_name) > 110:
        name_size, name_leading = 23.0, 29.0
    elif len(doc_name) > 65:
        name_size, name_leading = 28.0, 34.5
    else:
        name_size, name_leading = 33.0, 40.0

    name_style = ParagraphStyle(
        "DividerTitle",
        fontName=fonts["title_bold"],
        fontSize=name_size,
        leading=name_leading,
        textColor=COLOR_NAVY,
    )
    meta_style = ParagraphStyle(
        "DividerMeta",
        fontName=fonts["meta_med"],
        fontSize=12.0,
        leading=16.5,
        textColor=COLOR_META_MUTED,
    )

    kicker_para = Paragraph(f"Dokumen {index:02d}", kicker_style)
    name_para = Paragraph(html.escape(doc_name), name_style)
    meta_parts = [f"Bagian {index} dari {total_docs}", kind_label]
    if page_count > 0:
        meta_parts.append(f"{page_count} halaman")
    meta_para = Paragraph(html.escape("  \u00b7  ".join(meta_parts)), meta_style)

    _, kicker_h = kicker_para.wrap(max_w, 80.0)
    _, name_h = name_para.wrap(max_w, 260.0)
    _, meta_h = meta_para.wrap(max_w, 60.0)

    # Posisikan blok judul secara visual seimbang di zona putih tengah-kiri
    start_top = 286.0
    kicker_y = PAGE_H - start_top - kicker_h
    kicker_para.drawOn(c, MARGIN_LEFT, kicker_y)

    name_y = kicker_y - 6.0 - name_h
    name_para.drawOn(c, MARGIN_LEFT, name_y)

    # Garis aksen biru tipis sebagai pemisah judul dan metadata faktual
    rule_y = name_y - 16.0
    c.setFillColor(COLOR_CYAN)
    c.roundRect(MARGIN_LEFT, rule_y, 44.0, 2.5, 1.25, fill=1, stroke=0)

    meta_y = rule_y - 14.0 - meta_h
    meta_para.drawOn(c, MARGIN_LEFT, meta_y)


def build_cover_and_dividers_pdf(cover_meta, divider_items):
    """Bangun 1 bundel PDF berisi Halaman 0 (Cover) dan Halaman 1..N (Pemisah tiap dokumen).

    Semua halaman berbagi satu instance ImageReader sehingga objek gambar latar dan logo
    tidak diduplikasi di dalam PDF.
    """
    fonts = _ensure_fonts()
    assets = _load_template_assets()
    readers = {
        "bg": ImageReader(io.BytesIO(assets["bg_jpeg"])) if assets["bg_jpeg"] else None,
        "bps": ImageReader(io.BytesIO(assets["logo_bps_png"])) if assets["logo_bps_png"] else None,
        "berakhlak": (
            ImageReader(io.BytesIO(assets["logo_berakhlak_png"]))
            if assets["logo_berakhlak_png"]
            else None
        ),
    }

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"ARSITA - {cover_meta.get('name') or 'Dokumen Gabungan'}")
    c.setAuthor("ARSITA - BPS Kota Bontang")

    _draw_cover_page(c, readers, fonts, cover_meta)
    c.showPage()

    total_docs = len(divider_items)
    for idx, item_meta in enumerate(divider_items, start=1):
        _draw_divider_page(c, readers, fonts, idx, total_docs, item_meta)
        c.showPage()

    c.save()
    return buf.getvalue()
