"""Logika bisnis: kelengkapan dokumen, validasi PDF, penyimpanan file, penggabungan PDF."""
import hashlib
import io
import os
import re
import unicodedata
import uuid
from datetime import date
from pathlib import Path
from threading import Lock

from flask import current_app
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


# ------------------------------------------------------------------ kelengkapan
def _bulk_load(db, activity_ids):
    ids = list(activity_ids)
    if not ids:
        return {}, {}, {}, {}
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
    enabled = {}
    for r in db.execute(
            f"SELECT activity_id, condition_key FROM activity_conditions WHERE enabled=1 AND activity_id IN ({ph})", ids):
        enabled.setdefault(r["activity_id"], set()).add(r["condition_key"])
    docs = {}
    for r in db.execute(f"SELECT * FROM uploaded_documents WHERE activity_id IN ({ph})", ids):
        docs.setdefault(r["activity_id"], {})[r["checklist_item_id"]] = r
    return acts, items, enabled, docs


def item_state(it, enabled_keys):
    """Return 'wajib' | 'kondisional_aktif' | 'kondisional_nonaktif' | 'opsional'."""
    if it["kind"] == "wajib":
        return "wajib"
    if it["kind"] == "opsional":
        return "opsional"
    return "kondisional_aktif" if it["condition_key"] in enabled_keys else "kondisional_nonaktif"


def counts_as_required(state):
    return state in ("wajib", "kondisional_aktif")


def compute_progress(db, activity_ids):
    """Hitung kelengkapan untuk banyak kegiatan sekaligus. Return {activity_id: dict}."""
    acts, items, enabled, docs = _bulk_load(db, activity_ids)
    out = {}
    for aid, a in acts.items():
        en = enabled.get(aid, set())
        dd = docs.get(aid, {})
        total = done = uploaded = 0
        for it in items.get(a["subcategory_id"], []):
            st = item_state(it, en)
            has = it["id"] in dd
            if st == "kondisional_nonaktif":
                continue
            if has:
                uploaded += 1
            if counts_as_required(st):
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
    enabled = {r["condition_key"] for r in db.execute(
        "SELECT condition_key FROM activity_conditions WHERE activity_id=? AND enabled=1", (activity_id,))}
    docs = {r["checklist_item_id"]: r for r in db.execute(
        "SELECT d.*, u.full_name AS uploader_name, u.username AS uploader_username "
        "FROM uploaded_documents d LEFT JOIN users u ON u.id=d.uploaded_by WHERE d.activity_id=?", (activity_id,))}
    rows = db.execute(
        "SELECT i.*, c.label AS condition_label FROM checklist_items i "
        "LEFT JOIN conditions c ON c.key=i.condition_key WHERE i.subcategory_id=? ORDER BY i.position, i.id",
        (subcategory_id,)).fetchall()
    result = []
    for n, it in enumerate(rows, 1):
        st = item_state(it, enabled)
        d = docs.get(it["id"])
        result.append({
            "id": it["id"], "number": n, "name": it["name"], "description": it["description"],
            "kind": it["kind"], "condition_key": it["condition_key"], "condition_label": it["condition_label"],
            "state": st, "required": counts_as_required(st), "applicable": st != "kondisional_nonaktif",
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
        enabled = {r["condition_key"] for r in db.execute(
            "SELECT condition_key FROM activity_conditions WHERE activity_id=? AND enabled=1", (activity_id,))}
        docs = {r["checklist_item_id"]: r for r in db.execute(
            "SELECT * FROM uploaded_documents WHERE activity_id=?", (activity_id,))}
        parts = []
        for it in db.execute("SELECT * FROM checklist_items WHERE subcategory_id=? ORDER BY position, id",
                             (act["subcategory_id"],)):
            if item_state(it, enabled) == "kondisional_nonaktif":
                continue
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
