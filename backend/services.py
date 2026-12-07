"""Logika bisnis: kelengkapan dokumen, validasi PDF, penyimpanan file, penggabungan PDF."""
import base64
import hashlib
import html
import io
import json
import os
import re
import unicodedata
import uuid
import warnings
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from threading import Lock

from flask import current_app
from PIL import Image, UnidentifiedImageError
from pypdf import PdfReader, PdfWriter

from .db import now_iso
from .errors import ApiError

_merge_lock = Lock()


# ------------------------------------------------------------------ path / storage
def uploads_dir(activity_id):
    d = Path(current_app.config["STORAGE_DIR"]) / "uploads" / str(int(activity_id))
    d.mkdir(parents=True, exist_ok=True)
    return d


def merged_dir():
    d = Path(current_app.config["STORAGE_DIR"]) / "merged"
    d.mkdir(parents=True, exist_ok=True)
    return d


def doc_path(activity_id, stored_name):
    # stored_name selalu uuid hasil generate sendiri; tetap dipastikan tidak ada path traversal
    if os.path.basename(stored_name) != stored_name:
        raise ApiError("Nama file tidak valid.", 400)
    return uploads_dir(activity_id) / stored_name


def safe_unlink(path):
    try:
        Path(path).unlink(missing_ok=True)
    except OSError:
        current_app.logger.warning("Gagal menghapus file %s", path)


def write_atomic(path, data):
    tmp = Path(str(path) + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


# ------------------------------------------------------------------ settings
def get_max_upload_bytes(db):
    row = db.execute("SELECT value FROM app_settings WHERE key='max_upload_mb'").fetchone()
    try:
        mb = int(row["value"]) if row else current_app.config["DEFAULT_MAX_UPLOAD_MB"]
    except (TypeError, ValueError):
        mb = current_app.config["DEFAULT_MAX_UPLOAD_MB"]
    mb = min(max(1, mb), current_app.config["HARD_MAX_UPLOAD_MB"])
    return mb, mb * 1024 * 1024


# ------------------------------------------------------------------ validasi PDF
def read_and_validate_pdf(file_storage, max_bytes, max_mb):
    """Baca file unggahan dan validasi di backend. Return (bytes, jumlah_halaman, nama_asli)."""
    if file_storage is None or not file_storage.filename:
        raise ApiError("Pilih file PDF terlebih dahulu.", 400, "file")

    original = (file_storage.filename or "").replace("\\", "/").split("/")[-1].strip()
    original = re.sub(r"[\x00-\x1f]", "", original)[:200] or "dokumen.pdf"
    if not original.lower().endswith(".pdf"):
        raise ApiError("File harus berformat PDF (.pdf).", 400, "file")

    data = file_storage.stream.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ApiError(f"Ukuran file melebihi batas {max_mb} MB.", 413, "file")
    if len(data) == 0:
        raise ApiError("File kosong.", 400, "file")
    if not data[:1024].lstrip().startswith(b"%PDF-"):
        raise ApiError("Isi file bukan PDF yang valid.", 400, "file")

    try:
        reader = PdfReader(io.BytesIO(data), strict=False)
        if reader.is_encrypted:
            raise ApiError("PDF terenkripsi/berpassword tidak didukung. Hapus proteksi lalu unggah kembali.",
                           400, "file")
        pages = len(reader.pages)
        if pages < 1:
            raise ApiError("PDF tidak memiliki halaman.", 400, "file")
        # uji bahwa halaman pertama dapat dibaca
        _ = reader.pages[0].mediabox
    except ApiError:
        raise
    except Exception:
        raise ApiError("File PDF rusak atau tidak dapat dibaca.", 400, "file")
    return data, pages, original


# ------------------------------------------------------------------ editor teks
MAX_EDITOR_IMAGE_BYTES = 25 * 1024 * 1024
MAX_EDITOR_IMAGE_PIXELS = 16_000_000
EDITOR_PDF_FONTS = {
    "Arial": "Helvetica",
    "Georgia": "Times-Roman",
    "Times New Roman": "Times-Roman",
    "Courier New": "Courier",
    "Verdana": "Helvetica",
    "Tahoma": "Helvetica",
}
EDITOR_LAYOUT_DEFAULT = {"margin": "normal", "paper": "a4", "orientation": "portrait"}
EDITOR_MARGINS_MM = {
    "normal": (25.4, 25.4),
    "narrow": (12.7, 12.7),
    "wide": (25.4, 50.8),
}


def normalize_editor_layout(layout):
    if not isinstance(layout, dict):
        raise ApiError("Pengaturan layout dokumen tidak valid.", 400, "layout")
    result = {**EDITOR_LAYOUT_DEFAULT, **layout}
    if result["margin"] not in EDITOR_MARGINS_MM:
        raise ApiError("Margin dokumen tidak valid.", 400, "layout")
    if result["paper"] not in ("a4", "letter"):
        raise ApiError("Ukuran kertas tidak valid.", 400, "layout")
    if result["orientation"] not in ("portrait", "landscape"):
        raise ApiError("Orientasi dokumen tidak valid.", 400, "layout")
    return {key: result[key] for key in EDITOR_LAYOUT_DEFAULT}


def editor_layout_from_json(value):
    try:
        parsed = json.loads(value or "{}")
    except (TypeError, json.JSONDecodeError):
        parsed = {}
    try:
        return normalize_editor_layout(parsed)
    except ApiError:
        return dict(EDITOR_LAYOUT_DEFAULT)


def _validated_editor_image(src):
    if not isinstance(src, str):
        raise ApiError("Data gambar tidak valid.", 400, "content_html")
    match = re.fullmatch(r"data:image/(png|jpeg);base64,([A-Za-z0-9+/]*={0,2})", src, re.IGNORECASE)
    if not match:
        raise ApiError("Gambar harus berupa PNG atau JPEG yang valid.", 400, "content_html")
    try:
        data = base64.b64decode(match.group(2), validate=True)
    except ValueError:
        raise ApiError("Data gambar tidak valid.", 400, "content_html")
    if not data or len(data) > MAX_EDITOR_IMAGE_BYTES:
        raise ApiError("Ukuran gambar maksimal 25 MB.", 400, "content_html")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                image_format = image.format
                width, height = image.size
                if width < 1 or height < 1 or width * height > MAX_EDITOR_IMAGE_PIXELS:
                    raise ApiError("Dimensi gambar terlalu besar.", 400, "content_html")
                if image_format not in ("PNG", "JPEG"):
                    raise ApiError("Gambar harus berupa PNG atau JPEG.", 400, "content_html")
                image.verify()
    except ApiError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError,
            Image.DecompressionBombWarning):
        raise ApiError("Gambar rusak atau tidak dapat dibaca.", 400, "content_html")
    mime = "image/png" if image_format == "PNG" else "image/jpeg"
    return data, mime


class _EditorHtmlParser(HTMLParser):
    _allowed = frozenset(("p", "div", "br", "b", "strong", "i", "em", "u", "s", "strike",
                          "h1", "h2", "h3", "ul", "ol", "li", "span", "img",
                          "table", "thead", "tbody", "tfoot", "tr", "th", "td"))
    _blocked = frozenset(("script", "style", "iframe", "object", "svg", "math"))
    _alignable = frozenset(("p", "div", "h1", "h2", "h3", "li", "th", "td", "img", "table"))
    _font_families = frozenset(("Arial", "Georgia", "Times New Roman", "Courier New", "Verdana", "Tahoma"))
    _font_sizes = frozenset(("10px", "12px", "14px", "16px", "18px", "20px", "24px", "28px", "32px"))

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = {"tag": "root", "attrs": {}, "children": []}
        self.stack = [self.root]
        self.blocked_depth = 0

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if self.blocked_depth:
            if tag in self._blocked:
                self.blocked_depth += 1
            return
        if tag in self._blocked:
            self.blocked_depth = 1
            return
        if tag == "img":
            values = dict(attrs)
            data, mime = _validated_editor_image(values.get("src", ""))
            alt = values.get("alt", "")
            if not isinstance(alt, str):
                alt = ""
            width = self._width(values.get("width"), values.get("style", ""))
            align = self._alignment(values.get("align"), values.get("style", ""))
            image_attrs = {
                "src": f"data:{mime};base64,{base64.b64encode(data).decode('ascii')}",
                "alt": re.sub(r"[\x00-\x1f]", " ", alt)[:200],
            }
            if width:
                image_attrs["width"] = width
            if align:
                image_attrs["align"] = align
            node = {
                "tag": "img",
                "attrs": image_attrs,
                "children": [],
            }
            self.stack[-1]["children"].append(node)
            return
        if tag not in self._allowed:
            return
        node_attrs = {}
        values = dict(attrs)
        style_values = self._style_values(values.get("style", ""))
        if tag in self._alignable:
            align = self._alignment(values.get("align"), values.get("style", ""))
            if align:
                node_attrs["align"] = align
        if tag == "table":
            width = self._width(values.get("width"), values.get("style", ""))
            if width:
                node_attrs["width"] = width
        if tag == "span":
            font_family = style_values.get("font-family", "").strip(" '\"")
            font_size = style_values.get("font-size", "").lower()
            color = style_values.get("color", "").lower()
            background = style_values.get("background-color", "").lower()
            if font_family in self._font_families:
                node_attrs["font-family"] = font_family
            if font_size in self._font_sizes:
                node_attrs["font-size"] = font_size
            if re.fullmatch(r"#[0-9a-f]{3}(?:[0-9a-f]{3})?", color):
                node_attrs["color"] = color
            if re.fullmatch(r"#[0-9a-f]{3}(?:[0-9a-f]{3})?", background):
                node_attrs["background-color"] = background
        node = {"tag": tag, "attrs": node_attrs, "children": []}
        self.stack[-1]["children"].append(node)
        if tag != "br":
            self.stack.append(node)

    @staticmethod
    def _style_values(style):
        if not isinstance(style, str):
            return {}
        values = {}
        for declaration in style.split(";"):
            key, separator, value = declaration.partition(":")
            if separator:
                values[key.strip().lower()] = value.strip()
        return values

    @classmethod
    def _alignment(cls, attribute, style):
        style_align = cls._style_values(style).get("text-align", "")
        align = (attribute or style_align).strip().lower() if isinstance(attribute or style_align, str) else ""
        return align if align in ("left", "center", "right", "justify") else ""

    @classmethod
    def _width(cls, attribute, style):
        style_width = cls._style_values(style).get("width", "")
        width = attribute if isinstance(attribute, str) and attribute else style_width
        match = re.fullmatch(r"\s*(\d{1,3})(?:%|)\s*", width) if isinstance(width, str) else None
        if not match:
            return ""
        value = min(100, max(20, int(match.group(1))))
        return f"{value}%"

    def handle_endtag(self, tag):
        tag = tag.lower()
        if self.blocked_depth:
            if tag in self._blocked:
                self.blocked_depth -= 1
            return
        aliases = {"strong": "b", "em": "i", "strike": "s"}
        tag = aliases.get(tag, tag)
        for index in range(len(self.stack) - 1, 0, -1):
            current = self.stack[index]["tag"]
            if aliases.get(current, current) == tag:
                del self.stack[index:]
                return

    def handle_data(self, data):
        if not self.blocked_depth and data:
            self.stack[-1]["children"].append(data)


def _editor_nodes(content_html):
    parser = _EditorHtmlParser()
    parser.feed(content_html)
    parser.close()
    return parser.root["children"]


def _editor_text(nodes):
    return "".join(
        node if isinstance(node, str) else node["attrs"].get("alt", "") if node["tag"] == "img"
        else _editor_text(node["children"])
        for node in nodes
    )


def _editor_table_rows(table):
    rows = []

    def visit(node):
        if isinstance(node, dict):
            if node["tag"] == "tr":
                rows.append([child for child in node["children"]
                             if not isinstance(child, str) and child["tag"] in ("td", "th")])
                return
            for child in node["children"]:
                visit(child)

    visit(table)
    return rows


def _contains_editor_block(nodes):
    return any(
        isinstance(node, dict) and (
            node["tag"] in ("img", "table") or _contains_editor_block(node["children"])
        )
        for node in nodes
    )


def _validate_editor_tables(nodes, inside_table=False):
    for node in nodes:
        if isinstance(node, str):
            continue
        if node["tag"] == "table":
            if inside_table:
                raise ApiError("Tabel bersarang tidak didukung.", 400, "content_html")
            rows = _editor_table_rows(node)
            column_count = max((len(row) for row in rows), default=0)
            if not rows or len(rows) > 20 or not column_count or column_count > 10:
                raise ApiError("Tabel maksimal 20 baris dan 10 kolom.", 400, "content_html")
            _validate_editor_tables(node["children"], inside_table=True)
        else:
            _validate_editor_tables(node["children"], inside_table)


def _serialize_editor_nodes(nodes):
    output = []
    aliases = {"strong": "b", "em": "i", "strike": "s"}
    for node in nodes:
        if isinstance(node, str):
            output.append(html.escape(node, quote=False))
            continue
        tag = aliases.get(node["tag"], node["tag"])
        if tag == "br":
            output.append("<br/>")
            continue
        if tag == "img":
            src = html.escape(node["attrs"]["src"], quote=True)
            alt = html.escape(node["attrs"]["alt"], quote=True)
            width = f' width="{node["attrs"]["width"]}"' if "width" in node["attrs"] else ""
            align = f' align="{node["attrs"]["align"]}"' if "align" in node["attrs"] else ""
            style = []
            if "width" in node["attrs"]:
                style.append(f'width:{node["attrs"]["width"]}')
            if "align" in node["attrs"]:
                style.append(f'text-align:{node["attrs"]["align"]}')
            style_attr = f' style="{";".join(style)}"' if style else ""
            output.append(f'<img src="{src}" alt="{alt}"{width}{align}{style_attr}/>')
            continue
        attrs = ""
        if "align" in node["attrs"]:
            attrs = f' align="{node["attrs"]["align"]}"'
        table_style = []
        if tag == "table" and "width" in node["attrs"]:
            attrs += f' width="{node["attrs"]["width"]}"'
            table_style.append(f'width:{node["attrs"]["width"]}')
        if tag == "table" and "align" in node["attrs"]:
            table_style.append(f'text-align:{node["attrs"]["align"]}')
        if table_style:
            attrs += f' style="{";".join(table_style)}"'
        if tag == "span":
            style = ";".join(f"{key}:{value}" for key, value in node["attrs"].items())
            attrs = f' style="{html.escape(style, quote=True)}"' if style else ""
        output.append(f"<{tag}{attrs}>")
        output.append(_serialize_editor_nodes(node["children"]))
        output.append(f"</{tag}>")
    return "".join(output)


def sanitize_editor_html(content_html):
    """Keep supported formatting, safe images, and bounded tables; discard active markup."""
    nodes = _editor_nodes(content_html)
    _validate_editor_tables(nodes)
    if not _editor_text(nodes).strip():
        raise ApiError("Isi dokumen tidak boleh kosong.", 400, "content_html")
    return _serialize_editor_nodes(nodes)


def _editor_inline_markup(nodes):
    output = []
    for node in nodes:
        if isinstance(node, str):
            output.append(html.escape(node))
            continue
        tag = node["tag"]
        if tag == "br":
            output.append("<br/>")
        elif tag == "span":
            attrs = []
            if "font-family" in node["attrs"]:
                attrs.append(f'face="{EDITOR_PDF_FONTS[node["attrs"]["font-family"]]}"')
            if "font-size" in node["attrs"]:
                size = int(node["attrs"]["font-size"][:-2])
                attrs.append(f'size="{max(7, round(size * 0.75))}"')
            if "color" in node["attrs"]:
                attrs.append(f'color="{node["attrs"]["color"]}"')
            if "background-color" in node["attrs"]:
                attrs.append(f'backColor="{node["attrs"]["background-color"]}"')
            nested = _editor_inline_markup(node["children"])
            output.append(f"<font {' '.join(attrs)}>{nested}</font>" if attrs else nested)
        elif tag in ("b", "strong", "i", "em", "u", "s", "strike"):
            normalized = {"strong": "b", "em": "i", "strike": "s"}.get(tag, tag)
            output.append(f"<{normalized}>{_editor_inline_markup(node['children'])}</{normalized}>")
        else:
            output.append(_editor_inline_markup(node["children"]))
    return "".join(output)


def render_editor_pdf(content_html, title, layout=None):
    """Render sanitized editor content to a PDF for download and merging."""
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
    from reportlab.lib.pagesizes import A4, letter, landscape, portrait
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import (Image as ReportLabImage, ListFlowable, ListItem, Paragraph,
                                    SimpleDocTemplate, Spacer, Table, TableStyle)

    nodes = _editor_nodes(content_html)
    _validate_editor_tables(nodes)
    layout = normalize_editor_layout(layout or {})
    alignments = {"left": TA_LEFT, "center": TA_CENTER, "right": TA_RIGHT, "justify": TA_JUSTIFY}
    page_size = A4 if layout["paper"] == "a4" else letter
    page_size = landscape(page_size) if layout["orientation"] == "landscape" else portrait(page_size)
    margin_y_mm, margin_x_mm = EDITOR_MARGINS_MM[layout["margin"]]
    margin_x, margin_y = margin_x_mm * mm, margin_y_mm * mm
    page_width, page_height = page_size
    available_width = page_width - 2 * margin_x
    available_height = page_height - 2 * margin_y
    body_style = ParagraphStyle("EditorBody", fontName="Helvetica", fontSize=11, leading=15,
                                textColor=colors.HexColor("#18273a"), spaceAfter=7)
    cell_style = ParagraphStyle("EditorCell", parent=body_style, fontSize=9, leading=12, spaceAfter=0)
    heading_styles = {
        "h1": ParagraphStyle("EditorH1", parent=body_style, fontName="Helvetica-Bold",
                             fontSize=20, leading=25, spaceBefore=8, spaceAfter=10),
        "h2": ParagraphStyle("EditorH2", parent=body_style, fontName="Helvetica-Bold",
                             fontSize=16, leading=20, spaceBefore=7, spaceAfter=8),
        "h3": ParagraphStyle("EditorH3", parent=body_style, fontName="Helvetica-Bold",
                             fontSize=13, leading=17, spaceBefore=6, spaceAfter=6),
    }
    cell_header_style = ParagraphStyle("EditorCellHeader", parent=cell_style, fontName="Helvetica-Bold")

    def paragraph(nodes_to_render, tag="p", align="left", base_style=None):
        style = heading_styles.get(tag, base_style or body_style)
        style = ParagraphStyle(f"{style.name}-{align}", parent=style, alignment=alignments[align])
        return Paragraph(_editor_inline_markup(nodes_to_render) or " ", style)

    def image_flowable(node, max_width=available_width, max_height=available_height):
        data, _mime = _validated_editor_image(node["attrs"]["src"])
        image = ReportLabImage(io.BytesIO(data))
        requested_width = max_width * int(node["attrs"].get("width", "100%")[:-1]) / 100
        scale = min(requested_width / image.imageWidth, max_height / image.imageHeight)
        image.drawWidth = image.imageWidth * scale
        image.drawHeight = image.imageHeight * scale
        image.hAlign = {"left": "LEFT", "center": "CENTER", "right": "RIGHT"}.get(
            node["attrs"].get("align", "left"), "LEFT")
        return image

    def split_editor_blocks(nodes_to_render):
        segments, current = [], []

        def flush():
            if current:
                segments.append(("paragraph", current.copy()))
                current.clear()

        for node in nodes_to_render:
            if isinstance(node, dict) and node["tag"] in ("img", "table"):
                flush()
                segments.append((node["tag"], node))
            elif isinstance(node, dict) and _contains_editor_block(node["children"]):
                for kind, value in split_editor_blocks(node["children"]):
                    if kind == "paragraph":
                        current.append({**node, "children": value})
                    else:
                        flush()
                        segments.append((kind, value))
            else:
                current.append(node)
        flush()
        return segments

    def paragraph_flowables(nodes_to_render, tag="p", align="left", max_width=available_width, base_style=None):
        flowables = []
        for kind, value in split_editor_blocks(nodes_to_render):
            if kind == "img":
                flowables.append(image_flowable(value, max_width, min(available_height, 420)))
                flowables.append(Spacer(1, 5))
            elif kind == "table":
                flowables.append(table_flowable(value, max_width))
                flowables.append(Spacer(1, 8))
            elif _editor_inline_markup(value).strip():
                flowables.append(paragraph(value, tag, align, base_style))
        return flowables

    def table_flowable(node, table_width=available_width):
        rows = _editor_table_rows(node)
        column_count = max(len(row) for row in rows)
        requested_width = table_width * int(node["attrs"].get("width", "100%")[:-1]) / 100
        column_width = requested_width / column_count
        data = []
        for row in rows:
            cells = []
            for cell in row:
                cell_flowables = paragraph_flowables(
                    cell["children"], "p", cell["attrs"].get("align", "left"), column_width - 10,
                    cell_header_style if cell["tag"] == "th" else cell_style)
                if not cell_flowables:
                    cell_flowables = [Paragraph(" ", cell_style)]
                cells.append(cell_flowables)
            cells.extend([[Paragraph(" ", cell_style)] for _ in range(column_count - len(cells))])
            data.append(cells)
        has_header = bool(rows[0]) and all(cell["tag"] == "th" for cell in rows[0])
        table = Table(data, colWidths=[column_width] * column_count,
                      repeatRows=1 if has_header else 0,
                      hAlign={"left": "LEFT", "center": "CENTER", "right": "RIGHT"}.get(
                          node["attrs"].get("align", "left"), "LEFT"), splitByRow=1)
        commands = [
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#9aa8b8")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]
        if has_header:
            commands.extend([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eaf1f8")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ])
        table.setStyle(TableStyle(commands))
        return table

    story = []

    def render_blocks(blocks):
        inline = []

        def flush_inline():
            if inline:
                story.extend(paragraph_flowables(inline))
                inline.clear()

        for node in blocks:
            if isinstance(node, str):
                inline.append(node)
                continue
            tag = node["tag"]
            if tag == "br":
                inline.append(node)
            elif tag in ("img", "table"):
                flush_inline()
                story.extend(paragraph_flowables([node]))
            elif tag in ("ul", "ol"):
                flush_inline()
                entries = [ListItem(paragraph_flowables(
                    child["children"], "p", child["attrs"].get("align", "left"), available_width - 20))
                           for child in node["children"] if not isinstance(child, str) and child["tag"] == "li"]
                if entries:
                    story.append(ListFlowable(entries, bulletType="1" if tag == "ol" else "bullet",
                                              start="1", leftIndent=20, bulletFontName="Helvetica",
                                              bulletFontSize=10, bulletColor=colors.HexColor("#18273a")))
                    story.append(Spacer(1, 4))
            elif tag == "div":
                flush_inline()
                render_blocks(node["children"])
            elif tag in ("p", "h1", "h2", "h3", "li"):
                flush_inline()
                story.extend(paragraph_flowables(node["children"], tag, node["attrs"].get("align", "left")))
            else:
                inline.append(node)
        flush_inline()

    render_blocks(nodes)
    output = io.BytesIO()
    document = SimpleDocTemplate(output, pagesize=page_size, leftMargin=margin_x, rightMargin=margin_x,
                                 topMargin=margin_y, bottomMargin=margin_y, title=title[:200])
    document.build(story)
    data = output.getvalue()
    return data, len(PdfReader(io.BytesIO(data), strict=False).pages)


# ------------------------------------------------------------------ kelengkapan
def _bulk_load(db, activity_ids):
    ids = list(activity_ids)
    if not ids:
        return {}, {}, {}
    ph = ",".join("?" * len(ids))
    acts = {r["id"]: r for r in db.execute(
        f"SELECT id, subcategory_id FROM activities WHERE id IN ({ph})", ids)}
    sub_ids = sorted({a["subcategory_id"] for a in acts.values()})
    items = {}
    if sub_ids:
        ph2 = ",".join("?" * len(sub_ids))
        for r in db.execute(
                f"SELECT * FROM checklist_items WHERE subcategory_id IN ({ph2}) ORDER BY position, id", sub_ids):
            items.setdefault(r["subcategory_id"], []).append(r)
    docs = {}
    for r in db.execute(f"SELECT * FROM uploaded_documents WHERE activity_id IN ({ph})", ids):
        docs.setdefault(r["activity_id"], {})[r["checklist_item_id"]] = r
    return acts, items, docs


def compute_progress(db, activity_ids):
    """Hitung kelengkapan untuk banyak kegiatan sekaligus. Return {activity_id: dict}."""
    acts, items, docs = _bulk_load(db, activity_ids)
    out = {}
    for aid, a in acts.items():
        dd = docs.get(aid, {})
        total = done = uploaded = 0
        for it in items.get(a["subcategory_id"], []):
            has = it["id"] in dd
            if has:
                uploaded += 1
            if it["kind"] == "wajib":
                total += 1
                if has:
                    done += 1
        complete = total > 0 and done == total
        if complete:
            status = "lengkap"
        elif uploaded > 0:
            status = "proses"
        else:
            status = "belum"
        out[aid] = {
            "required_total": total,
            "required_done": done,
            "required_missing": total - done,
            "uploaded_count": uploaded,
            "percent": int(round(done * 100 / total)) if total else 0,
            "complete": complete,
            "status": status,
            "status_label": {"lengkap": "Lengkap", "proses": "Dalam Proses", "belum": "Belum Dimulai"}[status],
        }
    return out


def checklist_for_activity(db, activity_id, subcategory_id):
    """Daftar checklist + status unggahan untuk halaman detail."""
    docs = {r["checklist_item_id"]: r for r in db.execute(
        "SELECT d.*, u.full_name AS uploader_name, u.username AS uploader_username "
        "FROM uploaded_documents d LEFT JOIN users u ON u.id=d.uploaded_by WHERE d.activity_id=?", (activity_id,))}
    rows = db.execute(
        "SELECT * FROM checklist_items WHERE subcategory_id=? ORDER BY position, id",
        (subcategory_id,)).fetchall()
    result = []
    for n, it in enumerate(rows, 1):
        d = docs.get(it["id"])
        result.append({
            "id": it["id"], "number": n, "name": it["name"], "description": it["description"],
            "kind": it["kind"], "format": it["format"], "required": it["kind"] == "wajib",
            "uploaded": d is not None,
            "document": None if d is None else {
                "id": d["id"], "file_name": d["original_name"], "size_bytes": d["size_bytes"],
                "page_count": d["page_count"], "uploaded_at": d["uploaded_at"], "updated_at": d["updated_at"],
                "uploader": d["uploader_name"] or d["uploader_username"] or "—",
            },
        })
    return result


# ------------------------------------------------------------------ riwayat
def log_history(db, activity_id, item_id, item_name, action, user=None, file_name=None, size=None):
    db.execute(
        "INSERT INTO upload_history(activity_id,checklist_item_id,item_name,action,file_name,size_bytes,user_id,username,created_at)"
        " VALUES (?,?,?,?,?,?,?,?,?)",
        (activity_id, item_id, item_name, action, file_name, size,
         user["id"] if user else None, (user["full_name"] or user["username"]) if user else "Sistem", now_iso()))


# ------------------------------------------------------------------ penggabungan PDF
def _slug(text):
    t = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    t = re.sub(r"[^A-Za-z0-9]+", "_", t).strip("_")
    return t[:80] or "Kegiatan"


def merged_filename(activity):
    start = activity["activity_date"]
    end = activity["activity_end_date"]
    period = start if start == end else f"{start}_{end}"
    return f"ARSITA_{_slug(activity['name'])}_{period}.pdf"


def invalidate_merged(db, activity_id, error=None):
    """Hapus PDF gabungan lama (file + status) sehingga tidak lagi dianggap valid."""
    row = db.execute("SELECT stored_name FROM merged_results WHERE activity_id=?", (activity_id,)).fetchone()
    old = row["stored_name"] if row else None
    if row:
        db.execute(
            "UPDATE merged_results SET is_valid=0, stored_name=NULL, file_name=NULL, size_bytes=NULL, page_count=NULL,"
            " doc_count=NULL, error=?, updated_at=? WHERE activity_id=?", (error, now_iso(), activity_id))
    return old


def rebuild_merged(db, activity_id, user=None):
    """Sinkronkan PDF gabungan dengan keadaan dokumen saat ini.

    - Lengkap  -> buat ulang PDF gabungan sesuai urutan checklist.
    - Belum    -> hapus PDF gabungan yang lama (tidak valid).
    Return dict {"merged": bool, "error": str|None}. Tidak melempar exception ke pemanggil.
    """
    with _merge_lock:
        act = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
        if act is None:
            return {"merged": False, "error": None}
        prog = compute_progress(db, [activity_id])[activity_id]
        old_stored = db.execute("SELECT stored_name FROM merged_results WHERE activity_id=?",
                                (activity_id,)).fetchone()
        old_stored = old_stored["stored_name"] if old_stored else None

        if not prog["complete"]:
            invalidate_merged(db, activity_id)
            db.commit()
            if old_stored:
                safe_unlink(merged_dir() / old_stored)
            return {"merged": False, "error": None}

        # Susun dokumen mengikuti urutan checklist (bukan urutan waktu unggah)
        docs = {r["checklist_item_id"]: r for r in db.execute(
            "SELECT * FROM uploaded_documents WHERE activity_id=?", (activity_id,))}
        parts = []
        for it in db.execute("SELECT * FROM checklist_items WHERE subcategory_id=? ORDER BY position, id",
                             (act["subcategory_id"],)):
            d = docs.get(it["id"])
            if d is not None:
                parts.append((it["name"], d))

        new_stored = f"{activity_id}_{uuid.uuid4().hex}.pdf"
        new_path = merged_dir() / new_stored
        try:
            writer = PdfWriter()
            total_pages = 0
            for name, d in parts:
                p = doc_path(activity_id, d["stored_name"])
                if not p.exists():
                    raise ApiError(f"File dokumen '{name}' tidak ditemukan di penyimpanan.", 500)
                before = len(writer.pages)
                writer.append(PdfReader(str(p), strict=False), outline_item=name)
                total_pages += len(writer.pages) - before
            buf = io.BytesIO()
            writer.write(buf)
            data = buf.getvalue()
            write_atomic(new_path, data)
        except Exception as exc:  # noqa: BLE001 - kegagalan merge tidak boleh menggagalkan unggahan
            safe_unlink(new_path)
            msg = exc.message if isinstance(exc, ApiError) else "Gagal menggabungkan PDF."
            current_app.logger.exception("Gagal merge PDF kegiatan %s", activity_id)
            invalidate_merged(db, activity_id, error=msg)
            _upsert_merge_error(db, activity_id, msg)
            db.commit()
            if old_stored:
                safe_unlink(merged_dir() / old_stored)
            return {"merged": False, "error": msg}

        ts = now_iso()
        db.execute(
            "INSERT INTO merged_results(activity_id,file_name,stored_name,size_bytes,page_count,doc_count,is_valid,error,generated_at,updated_at)"
            " VALUES (?,?,?,?,?,?,1,NULL,?,?) ON CONFLICT(activity_id) DO UPDATE SET file_name=excluded.file_name,"
            " stored_name=excluded.stored_name, size_bytes=excluded.size_bytes, page_count=excluded.page_count,"
            " doc_count=excluded.doc_count, is_valid=1, error=NULL, generated_at=excluded.generated_at,"
            " updated_at=excluded.updated_at",
            (activity_id, merged_filename(act), new_stored, len(data), total_pages, len(parts), ts, ts))
        log_history(db, activity_id, None, "PDF gabungan", "merge", user,
                    merged_filename(act), len(data))
        db.commit()
        if old_stored:
            safe_unlink(merged_dir() / old_stored)
        return {"merged": True, "error": None}


def _upsert_merge_error(db, activity_id, msg):
    db.execute(
        "INSERT INTO merged_results(activity_id,is_valid,error,updated_at) VALUES (?,0,?,?)"
        " ON CONFLICT(activity_id) DO UPDATE SET is_valid=0, error=excluded.error, updated_at=excluded.updated_at",
        (activity_id, msg, now_iso()))


def merged_info(db, activity_id):
    r = db.execute("SELECT * FROM merged_results WHERE activity_id=?", (activity_id,)).fetchone()
    if r is None:
        return {"available": False, "error": None}
    return {
        "available": bool(r["is_valid"] and r["stored_name"]),
        "error": r["error"],
        "file_name": r["file_name"], "size_bytes": r["size_bytes"], "page_count": r["page_count"],
        "doc_count": r["doc_count"], "generated_at": r["generated_at"],
    }


# ------------------------------------------------------------------ penghapusan data + file
def delete_activity_files(db, activity_id):
    """Kumpulkan path file milik kegiatan (dihapus dari disk setelah commit)."""
    paths = [doc_path(activity_id, r["stored_name"]) for r in db.execute(
        "SELECT stored_name FROM uploaded_documents WHERE activity_id=?", (activity_id,))]
    m = db.execute("SELECT stored_name FROM merged_results WHERE activity_id=?", (activity_id,)).fetchone()
    if m and m["stored_name"]:
        paths.append(merged_dir() / m["stored_name"])
    return paths


def parse_date(value, field="activity_date"):
    try:
        d = date.fromisoformat(str(value))
    except (TypeError, ValueError):
        raise ApiError("Tanggal tidak valid (format YYYY-MM-DD).", 400, field)
    if d.year < 2000 or d.year > 2100:
        raise ApiError("Tanggal di luar rentang yang diizinkan.", 400, field)
    return d.isoformat()


def sha256_hex(data):
    return hashlib.sha256(data).hexdigest()
