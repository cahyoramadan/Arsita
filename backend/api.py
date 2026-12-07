"""Endpoint REST ARSITA (/api/*)."""
import json
import re
import uuid

from flask import Blueprint, g, jsonify, request, send_file, session
from werkzeug.security import check_password_hash, generate_password_hash

from . import auth, services
from .auth import (activity_creator_required, admin_required, can_access_activity, can_delete_document,
                   can_upload, csrf_token, login_required)
from .db import get_db, now_iso
from .errors import ApiError

bp = Blueprint("api", __name__, url_prefix="/api")

KINDS = ("wajib", "opsional")
DOCUMENT_FORMATS = ("pdf", "editor")
MAX_EDITOR_HTML_CHARS = 36 * 1024 * 1024
MAX_EDITOR_REQUEST_BYTES = 36 * 1024 * 1024
STATUS_FILTERS = ("lengkap", "proses", "belum")
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,40}$")
CATEGORY_ICON_KEYS = frozenset((
    "folder", "package", "archive", "layers", "building", "user", "users", "briefcase", "wallet",
    "plane", "pin", "file", "calendar", "list", "check", "upload", "download", "eye", "clock",
    "alert", "merge", "settings", "refresh", "home", "search",
))


# ------------------------------------------------------------------ helpers
def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Permintaan tidak valid (JSON diharapkan).", 400)
    return data


def text(data, field, label, maxlen, required=True):
    v = data.get(field)
    if v is None:
        v = ""
    if not isinstance(v, str):
        raise ApiError(f"{label} tidak valid.", 400, field)
    v = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", v).strip()
    if required and not v:
        raise ApiError(f"{label} wajib diisi.", 400, field)
    if len(v) > maxlen:
        raise ApiError(f"{label} maksimal {maxlen} karakter.", 400, field)
    return v


def to_int(v, label="ID"):
    try:
        return int(v)
    except (TypeError, ValueError):
        raise ApiError(f"{label} tidak valid.", 400)


def row_or_404(db, sql, args, msg):
    r = db.execute(sql, args).fetchone()
    if r is None:
        raise ApiError(msg, 404)
    return r


def activity_for(db, aid):
    """Fetch an activity and enforce its role-specific assignment scope."""
    act = row_or_404(
        db, "SELECT a.*, s.name AS sub_name, s.category_id, c.name AS cat_name, c.code AS cat_code "
            "FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
            "JOIN categories c ON c.id=s.category_id WHERE a.id=?", (aid,), "Kegiatan tidak ditemukan.")
    if not can_access_activity(db, g.user, aid):
        raise ApiError("Anda tidak memiliki akses ke kegiatan ini.", 403)
    return act


def pics_of(db, ids):
    out = {i: [] for i in ids}
    if not ids:
        return out
    ph = ",".join("?" * len(ids))
    for r in db.execute(
            f"SELECT ap.activity_id, u.id, u.full_name FROM activity_pics ap JOIN users u ON u.id=ap.user_id "
            f"WHERE ap.activity_id IN ({ph}) ORDER BY u.full_name", list(ids)):
        out[r["activity_id"]].append({"id": r["id"], "name": r["full_name"]})
    return out


def activity_summary(a, pics, prog, merged_ok):
    return {
        "id": a["id"], "code": a["code"], "name": a["name"], "activity_date": a["activity_date"],
        "activity_end_date": a["activity_end_date"],
        "location": a["location"], "notes": a["notes"], "subcategory_id": a["subcategory_id"],
        "subcategory_name": a["sub_name"], "category_id": a["category_id"], "category_name": a["cat_name"],
        "category_code": a["cat_code"], "created_at": a["created_at"], "pics": pics, "progress": prog,
        "merged_available": merged_ok,
    }


def like(q):
    return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def query_activities(db, user, subcategory_id=None, q=None, date_from=None, date_to=None, pic_id=None,
                     status=None, order="a.activity_date DESC, a.id DESC", limit=1000, only_status=None):
    sql = ("SELECT a.*, s.name AS sub_name, s.category_id, c.name AS cat_name, c.code AS cat_code "
           "FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
           "JOIN categories c ON c.id=s.category_id WHERE 1=1")
    args = []
    if user["role"] == "pic":
        sql += " AND EXISTS (SELECT 1 FROM activity_pics x WHERE x.activity_id=a.id AND x.user_id=?)"
        args.append(user["id"])
    if subcategory_id:
        sql += " AND a.subcategory_id=?"
        args.append(subcategory_id)
    if q:
        sql += (" AND (a.name LIKE ? ESCAPE '\\' OR a.location LIKE ? ESCAPE '\\' OR a.code LIKE ? ESCAPE '\\')")
        args += [like(q)] * 3
    if date_from:
        sql += " AND a.activity_end_date>=?"
        args.append(services.parse_date(date_from, "date_from"))
    if date_to:
        sql += " AND a.activity_date<=?"
        args.append(services.parse_date(date_to, "date_to"))
    if pic_id:
        sql += " AND EXISTS (SELECT 1 FROM activity_pics y WHERE y.activity_id=a.id AND y.user_id=?)"
        args.append(pic_id)
    sql += f" ORDER BY {order}"
    rows = db.execute(sql, args).fetchall()
    ids = [r["id"] for r in rows]
    prog = services.compute_progress(db, ids)
    pics = pics_of(db, ids)
    merged_ok = {r["activity_id"] for r in db.execute(
        "SELECT activity_id FROM merged_results WHERE is_valid=1 AND stored_name IS NOT NULL")}
    out = []
    for r in rows:
        p = prog[r["id"]]
        if status and p["status"] != status:
            continue
        if only_status and p["status"] not in only_status:
            continue
        out.append(activity_summary(r, pics[r["id"]], p, r["id"] in merged_ok))
        if limit is not None and len(out) >= limit:
            break
    return out


def build_detail(db, act):
    aid = act["id"]
    items = services.checklist_for_activity(db, aid, act["subcategory_id"])
    prog = services.compute_progress(db, [aid])[aid]
    mi = services.merged_info(db, aid)
    d = activity_summary(act, pics_of(db, [aid])[aid], prog, mi["available"])
    d.update({
        "checklist": items, "merged": mi,
        "permissions": {
            "can_upload": can_upload(g.user),
            "can_delete_document": can_delete_document(g.user),
            "can_view_history": g.user["role"] != "operator",
            "can_manage": g.user["role"] == "admin",
        },
    })
    return d


# ------------------------------------------------------------------ auth
@bp.get("/health")
def health():
    return jsonify({"ok": True})


@bp.get("/me")
def me():
    db = get_db()
    u = auth.load_user()
    mb, _ = services.get_max_upload_bytes(db)
    return jsonify({"user": u, "csrf": csrf_token(), "max_upload_mb": mb})


@bp.post("/login")
def login():
    data = body()
    username = text(data, "username", "Username", 60)
    password = data.get("password")
    if not isinstance(password, str) or not password:
        raise ApiError("Password wajib diisi.", 400, "password")
    auth.check_login_allowed(username)
    db = get_db()
    row = db.execute(
        "SELECT u.*, r.name AS role_name, r.label AS role_label FROM users u JOIN roles r ON r.id=u.role_id "
        "WHERE u.username=? AND u.is_active=1", (username,)).fetchone()
    # check_password_hash dijalankan walau user tidak ada agar waktu respons relatif seragam
    ok = check_password_hash(row["password_hash"] if row else generate_password_hash("x"), password)
    if not row or not ok:
        auth.record_login_failure(username)
        raise ApiError("Username atau password salah.", 401)
    auth.clear_login_failures(username)
    session.clear()
    session.permanent = False
    session["uid"] = row["id"]
    token = csrf_token()
    g.pop("user", None)
    return jsonify({"user": auth.user_dict(row), "csrf": token})


@bp.post("/logout")
def logout():
    session.clear()
    return jsonify({"ok": True, "csrf": csrf_token()})


# ------------------------------------------------------------------ navigasi & pengaturan
@bp.get("/nav")
@login_required
def nav():
    db = get_db()
    cats = []
    subs = {}
    scope, args = "", []
    if g.user["role"] == "pic":
        scope = " AND EXISTS (SELECT 1 FROM activity_pics x WHERE x.activity_id=a.id AND x.user_id=?)"
        args = [g.user["id"]]
    sql = ("SELECT s.*, (SELECT COUNT(*) FROM activities a WHERE a.subcategory_id=s.id" + scope + ") AS activity_count,"
           " (SELECT COUNT(*) FROM checklist_items i WHERE i.subcategory_id=s.id) AS item_count "
           "FROM subcategories s ORDER BY s.position, s.id")
    for s in db.execute(sql, args):
        subs.setdefault(s["category_id"], []).append(
            {"id": s["id"], "name": s["name"], "is_default": bool(s["is_default"]), "position": s["position"],
             "activity_count": s["activity_count"], "item_count": s["item_count"]})
    for c in db.execute("SELECT * FROM categories ORDER BY position, id"):
        subcategories = subs.get(c["id"], [])
        cats.append({"id": c["id"], "code": c["code"], "name": c["name"], "icon_key": c["icon_key"],
                     "position": c["position"], "subcategories": subcategories})
    return jsonify({"categories": cats})


# ------------------------------------------------------------------ dashboard
@bp.get("/dashboard")
@login_required
def dashboard():
    db = get_db()
    allacts = query_activities(db, g.user, order="a.created_at DESC, a.id DESC")
    stats = {
        "total": len(allacts),
        "running": sum(1 for a in allacts if a["progress"]["status"] == "proses"),
        "incomplete": sum(1 for a in allacts if a["progress"]["status"] != "lengkap"),
        "complete": sum(1 for a in allacts if a["progress"]["status"] == "lengkap"),
        "not_started": sum(1 for a in allacts if a["progress"]["status"] == "belum"),
    }
    incomplete = sorted((a for a in allacts if a["progress"]["status"] != "lengkap"),
                        key=lambda a: (a["activity_date"], a["id"]), reverse=True)[:8]
    complete = [a for a in allacts if a["progress"]["status"] == "lengkap"][:8]
    sql = ("SELECT h.*, a.name AS activity_name FROM upload_history h JOIN activities a ON a.id=h.activity_id "
           "WHERE h.action IN ('upload','replace','delete')")
    args = []
    if g.user["role"] == "pic":
        sql += " AND EXISTS (SELECT 1 FROM activity_pics x WHERE x.activity_id=a.id AND x.user_id=?)"
        args.append(g.user["id"])
    sql += " ORDER BY h.id DESC LIMIT 10"
    recent = [{"id": h["id"], "action": h["action"], "item_name": h["item_name"], "file_name": h["file_name"],
               "activity_id": h["activity_id"], "activity_name": h["activity_name"], "username": h["username"],
               "created_at": h["created_at"]} for h in db.execute(sql, args)]
    return jsonify({"stats": stats, "latest": allacts[:8], "incomplete": incomplete, "complete": complete,
                    "recent_uploads": recent})


# ------------------------------------------------------------------ akun pengguna
@bp.get("/users")
@admin_required
def list_users():
    db = get_db()
    sql = ("SELECT u.id, u.username, u.full_name, u.is_active, u.created_at, r.name AS role, r.label AS role_label,"
           " CASE WHEN r.name='pic' THEN (SELECT COUNT(*) FROM activity_pics p WHERE p.user_id=u.id)"
           " ELSE 0 END AS activity_count "
           "FROM users u JOIN roles r ON r.id=u.role_id WHERE 1=1")
    args = []
    role = request.args.get("role")
    if role:
        if role not in ("admin", "pic", "operator"):
            raise ApiError("Filter peran tidak valid.", 400)
        sql += " AND r.name=?"
        args.append(role)
    if request.args.get("active") == "1":
        sql += " AND u.is_active=1"
    sql += " ORDER BY CASE r.name WHEN 'admin' THEN 0 WHEN 'pic' THEN 1 ELSE 2 END, u.full_name"
    users = [dict(r) for r in db.execute(sql, args)]
    return jsonify({"users": users})


@bp.post("/users")
@admin_required
def create_user():
    data = body()
    username = text(data, "username", "Username", 40)
    if not USERNAME_RE.match(username):
        raise ApiError("Username 3–40 karakter: huruf, angka, titik, garis bawah, atau strip.", 400, "username")
    full_name = text(data, "full_name", "Nama lengkap", 100)
    password = data.get("password")
    if not isinstance(password, str) or len(password) < 8:
        raise ApiError("Password minimal 8 karakter.", 400, "password")
    role = data.get("role", "pic")
    if role not in ("pic", "operator"):
        raise ApiError("Peran akun baru harus PIC atau Operator.", 400, "role")
    db = get_db()
    if db.execute("SELECT 1 FROM users WHERE username=?", (username,)).fetchone():
        raise ApiError("Username sudah digunakan.", 409, "username")
    rid = db.execute("SELECT id FROM roles WHERE name=?", (role,)).fetchone()["id"]
    uid = db.execute("INSERT INTO users(username,password_hash,full_name,role_id) VALUES (?,?,?,?)",
                     (username, generate_password_hash(password), full_name, rid)).lastrowid
    db.commit()
    return jsonify({"id": uid}), 201


@bp.put("/users/<int:uid>")
@admin_required
def update_user(uid):
    data = body()
    db = get_db()
    u = row_or_404(db, "SELECT u.*, r.name AS role_name FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?",
                   (uid,), "Pengguna tidak ditemukan.")
    if u["role_name"] == "admin":
        raise ApiError("Akun Admin tidak dapat diubah dari pengelolaan akun.", 400)
    full_name = text(data, "full_name", "Nama lengkap", 100) if "full_name" in data else u["full_name"]
    is_active = u["is_active"]
    if "is_active" in data:
        is_active = 1 if data["is_active"] else 0
        if uid == g.user["id"] and not is_active:
            raise ApiError("Anda tidak dapat menonaktifkan akun sendiri.", 400)
    pw_hash = u["password_hash"]
    if data.get("password"):
        pw = data["password"]
        if not isinstance(pw, str) or len(pw) < 8:
            raise ApiError("Password minimal 8 karakter.", 400, "password")
        pw_hash = generate_password_hash(pw)
    db.execute("UPDATE users SET full_name=?, is_active=?, password_hash=?, updated_at=? WHERE id=?",
               (full_name, is_active, pw_hash, now_iso(), uid))
    db.commit()
    return jsonify({"ok": True})


@bp.delete("/users/<int:uid>")
@admin_required
def delete_user(uid):
    db = get_db()
    u = row_or_404(db, "SELECT u.*, r.name AS role_name FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?",
                   (uid,), "Pengguna tidak ditemukan.")
    if uid == g.user["id"]:
        raise ApiError("Anda tidak dapat menghapus akun sendiri.", 400)
    if u["role_name"] == "admin":
        raise ApiError("Akun Admin tidak dapat dihapus dari sini.", 400)
    db.execute("DELETE FROM users WHERE id=?", (uid,))
    db.commit()
    return jsonify({"ok": True})


# ------------------------------------------------------------------ kategori & subkategori
def _renumber(db, table, scope_col, scope_val):
    where, args = ("", [])
    if scope_col:
        where, args = f" WHERE {scope_col}=?", [scope_val]
    rows = db.execute(f"SELECT id FROM {table}{where} ORDER BY position, id", args).fetchall()
    for n, r in enumerate(rows, 1):
        db.execute(f"UPDATE {table} SET position=? WHERE id=?", (n, r["id"]))
    return [r["id"] for r in rows]


def _move(db, table, scope_col, scope_val, rid, direction):
    if direction not in ("up", "down"):
        raise ApiError("Arah tidak valid.", 400)
    ids = _renumber(db, table, scope_col, scope_val)
    if rid not in ids:
        raise ApiError("Data tidak ditemukan.", 404)
    i = ids.index(rid)
    j = i - 1 if direction == "up" else i + 1
    if 0 <= j < len(ids):
        db.execute(f"UPDATE {table} SET position=? WHERE id=?", (j + 1, ids[i]))
        db.execute(f"UPDATE {table} SET position=? WHERE id=?", (i + 1, ids[j]))


@bp.post("/categories")
@admin_required
def create_category():
    data = body()
    name = text(data, "name", "Nama kategori", 150)
    code = text(data, "code", "Kode akun", 20, required=False)
    icon_key = text(data, "icon_key", "Ikon kategori", 30, required=False) or "folder"
    if icon_key not in CATEGORY_ICON_KEYS:
        raise ApiError("Ikon kategori tidak valid.", 400, "icon_key")
    db = get_db()
    pos = (db.execute("SELECT COALESCE(MAX(position),0) FROM categories").fetchone()[0]) + 1
    cid = db.execute("INSERT INTO categories(code,name,icon_key,position) VALUES (?,?,?,?)",
                     (code or None, name, icon_key, pos)).lastrowid
    # Setiap kategori minimal punya satu subkategori bawaan agar dapat dipakai langsung.
    db.execute("INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,1,1)", (cid, name))
    db.commit()
    return jsonify({"id": cid}), 201


@bp.put("/categories/<int:cid>")
@admin_required
def update_category(cid):
    data = body()
    db = get_db()
    category = row_or_404(db, "SELECT icon_key FROM categories WHERE id=?", (cid,), "Kategori tidak ditemukan.")
    name = text(data, "name", "Nama kategori", 150)
    code = text(data, "code", "Kode akun", 20, required=False)
    icon_key = text(data, "icon_key", "Ikon kategori", 30, required=False) if "icon_key" in data else category["icon_key"]
    if icon_key and icon_key not in CATEGORY_ICON_KEYS:
        raise ApiError("Ikon kategori tidak valid.", 400, "icon_key")
    ts = now_iso()
    db.execute("UPDATE categories SET name=?, code=?, icon_key=?, updated_at=? WHERE id=?",
               (name, code or None, icon_key, ts, cid))
    # subkategori bawaan mengikuti nama kategori
    db.execute("UPDATE subcategories SET name=?, updated_at=? WHERE category_id=? AND is_default=1", (name, ts, cid))
    db.commit()
    return jsonify({"ok": True})


@bp.delete("/categories/<int:cid>")
@admin_required
def delete_category(cid):
    db = get_db()
    row_or_404(db, "SELECT 1 FROM categories WHERE id=?", (cid,), "Kategori tidak ditemukan.")
    n = db.execute("SELECT COUNT(*) FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
                   "WHERE s.category_id=?", (cid,)).fetchone()[0]
    if n:
        raise ApiError(f"Kategori masih memiliki {n} kegiatan. Hapus kegiatan tersebut terlebih dahulu.", 409)
    db.execute("DELETE FROM categories WHERE id=?", (cid,))
    _renumber(db, "categories", None, None)
    db.commit()
    return jsonify({"ok": True})


@bp.post("/categories/<int:cid>/move")
@admin_required
def move_category(cid):
    db = get_db()
    _move(db, "categories", None, None, cid, body().get("direction"))
    db.commit()
    return jsonify({"ok": True})


@bp.post("/categories/<int:cid>/subcategories")
@admin_required
def create_subcategory(cid):
    data = body()
    db = get_db()
    row_or_404(db, "SELECT 1 FROM categories WHERE id=?", (cid,), "Kategori tidak ditemukan.")
    name = text(data, "name", "Nama subkategori", 200)
    has_explicit = db.execute(
        "SELECT 1 FROM subcategories WHERE category_id=? AND is_default=0 LIMIT 1", (cid,)).fetchone()
    if not has_explicit:
        default = db.execute(
            "SELECT id FROM subcategories WHERE category_id=? AND is_default=1", (cid,)).fetchone()
        if default:
            has_data = db.execute(
                "SELECT (SELECT COUNT(*) FROM activities WHERE subcategory_id=?) + "
                "(SELECT COUNT(*) FROM checklist_items WHERE subcategory_id=?)",
                (default["id"], default["id"])).fetchone()[0]
            if not has_data:
                db.execute("DELETE FROM subcategories WHERE id=?", (default["id"],))
    pos = db.execute("SELECT COALESCE(MAX(position),0) FROM subcategories WHERE category_id=?", (cid,)).fetchone()[0] + 1
    sid = db.execute("INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,?,0)",
                     (cid, name, pos)).lastrowid
    db.commit()
    return jsonify({"id": sid}), 201


@bp.put("/subcategories/<int:sid>")
@admin_required
def update_subcategory(sid):
    data = body()
    db = get_db()
    row_or_404(db, "SELECT 1 FROM subcategories WHERE id=?", (sid,), "Subkategori tidak ditemukan.")
    name = text(data, "name", "Nama subkategori", 200)
    db.execute("UPDATE subcategories SET name=?, updated_at=? WHERE id=?", (name, now_iso(), sid))
    db.commit()
    return jsonify({"ok": True})


@bp.delete("/subcategories/<int:sid>")
@admin_required
def delete_subcategory(sid):
    db = get_db()
    s = row_or_404(db, "SELECT * FROM subcategories WHERE id=?", (sid,), "Subkategori tidak ditemukan.")
    n = db.execute("SELECT COUNT(*) FROM activities WHERE subcategory_id=?", (sid,)).fetchone()[0]
    if n:
        raise ApiError(f"Subkategori masih memiliki {n} kegiatan. Hapus kegiatan tersebut terlebih dahulu.", 409)
    db.execute("DELETE FROM subcategories WHERE id=?", (sid,))
    remaining = db.execute("SELECT COUNT(*) FROM subcategories WHERE category_id=?", (s["category_id"],)).fetchone()[0]
    if not s["is_default"] and remaining == 0:
        category = row_or_404(db, "SELECT name FROM categories WHERE id=?", (s["category_id"],),
                              "Kategori tidak ditemukan.")
        db.execute("INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,1,1)",
                   (s["category_id"], category["name"]))
    _renumber(db, "subcategories", "category_id", s["category_id"])
    db.commit()
    return jsonify({"ok": True})


@bp.post("/subcategories/<int:sid>/move")
@admin_required
def move_subcategory(sid):
    db = get_db()
    s = row_or_404(db, "SELECT * FROM subcategories WHERE id=?", (sid,), "Subkategori tidak ditemukan.")
    _move(db, "subcategories", "category_id", s["category_id"], sid, body().get("direction"))
    db.commit()
    return jsonify({"ok": True})


@bp.get("/subcategories/<int:sid>")
@login_required
def get_subcategory(sid):
    db = get_db()
    s = row_or_404(
        db, "SELECT s.*, c.name AS cat_name, c.code AS cat_code FROM subcategories s "
            "JOIN categories c ON c.id=s.category_id WHERE s.id=?", (sid,), "Subkategori tidak ditemukan.")
    return jsonify({"id": s["id"], "name": s["name"], "is_default": bool(s["is_default"]),
                    "category_id": s["category_id"], "category_name": s["cat_name"], "category_code": s["cat_code"]})


# ------------------------------------------------------------------ checklist dokumen (Admin)
def _resync_subcategory(db, sid, user):
    for r in db.execute("SELECT id FROM activities WHERE subcategory_id=?", (sid,)).fetchall():
        services.rebuild_merged(db, r["id"], user)


def _item_fields(data):
    name = text(data, "name", "Nama dokumen", 300)
    desc = text(data, "description", "Keterangan", 4000, required=False)
    kind = data.get("kind", "wajib")
    if kind not in KINDS:
        raise ApiError("Jenis dokumen tidak valid.", 400, "kind")
    document_format = data.get("format", "pdf")
    if document_format not in DOCUMENT_FORMATS:
        raise ApiError("Format dokumen tidak valid.", 400, "format")
    return name, desc, kind, document_format


@bp.get("/subcategories/<int:sid>/checklist")
@admin_required
def get_checklist(sid):
    db = get_db()
    row_or_404(db, "SELECT 1 FROM subcategories WHERE id=?", (sid,), "Subkategori tidak ditemukan.")
    rows = db.execute(
        "SELECT id, subcategory_id, position, name, description, kind, format, created_at, updated_at "
        "FROM checklist_items WHERE subcategory_id=? ORDER BY position, id", (sid,)).fetchall()
    return jsonify({"items": [dict(r) for r in rows]})


@bp.post("/subcategories/<int:sid>/checklist")
@admin_required
def add_checklist_item(sid):
    db = get_db()
    row_or_404(db, "SELECT 1 FROM subcategories WHERE id=?", (sid,), "Subkategori tidak ditemukan.")
    name, desc, kind, document_format = _item_fields(body())
    pos = db.execute("SELECT COALESCE(MAX(position),0) FROM checklist_items WHERE subcategory_id=?", (sid,)).fetchone()[0] + 1
    iid = db.execute("INSERT INTO checklist_items(subcategory_id,position,name,description,kind,format) "
                     "VALUES (?,?,?,?,?,?)", (sid, pos, name, desc, kind, document_format)).lastrowid
    db.commit()
    _resync_subcategory(db, sid, g.user)
    return jsonify({"id": iid}), 201


@bp.put("/checklist/<int:iid>")
@admin_required
def update_checklist_item(iid):
    db = get_db()
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=?", (iid,), "Dokumen checklist tidak ditemukan.")
    name, desc, kind, document_format = _item_fields(body())
    if document_format != it["format"] and db.execute(
            "SELECT 1 FROM uploaded_documents WHERE checklist_item_id=? LIMIT 1", (iid,)).fetchone():
        raise ApiError("Hapus dokumen yang sudah diunggah sebelum mengubah format.", 409, "format")
    db.execute("UPDATE checklist_items SET name=?, description=?, kind=?, format=?, condition_key=NULL, updated_at=? WHERE id=?",
               (name, desc, kind, document_format, now_iso(), iid))
    db.commit()
    _resync_subcategory(db, it["subcategory_id"], g.user)
    return jsonify({"ok": True})


@bp.delete("/checklist/<int:iid>")
@admin_required
def delete_checklist_item(iid):
    db = get_db()
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=?", (iid,), "Dokumen checklist tidak ditemukan.")
    files = [services.doc_path(r["activity_id"], r["stored_name"]) for r in db.execute(
        "SELECT activity_id, stored_name FROM uploaded_documents WHERE checklist_item_id=?", (iid,))]
    db.execute("DELETE FROM checklist_items WHERE id=?", (iid,))
    _renumber(db, "checklist_items", "subcategory_id", it["subcategory_id"])
    db.commit()
    for p in files:
        services.safe_unlink(p)
    _resync_subcategory(db, it["subcategory_id"], g.user)
    return jsonify({"ok": True, "deleted_files": len(files)})


@bp.post("/checklist/<int:iid>/move")
@admin_required
def move_checklist_item(iid):
    db = get_db()
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=?", (iid,), "Dokumen checklist tidak ditemukan.")
    _move(db, "checklist_items", "subcategory_id", it["subcategory_id"], iid, body().get("direction"))
    db.commit()
    _resync_subcategory(db, it["subcategory_id"], g.user)   # urutan PDF gabungan ikut berubah
    return jsonify({"ok": True})


# ------------------------------------------------------------------ kegiatan
@bp.get("/activities")
@login_required
def list_activities():
    db = get_db()
    a = request.args
    status = a.get("status") or None
    if status and status not in STATUS_FILTERS:
        raise ApiError("Filter status tidak valid.", 400)
    pic_id = to_int(a.get("pic_id")) if a.get("pic_id") else None
    sub = to_int(a.get("subcategory_id")) if a.get("subcategory_id") else None
    rows = query_activities(db, g.user, subcategory_id=sub, q=(a.get("q") or "").strip()[:100] or None,
                            date_from=a.get("date_from") or None, date_to=a.get("date_to") or None,
                            pic_id=pic_id, status=status, limit=None if a.get("all") == "1" else 1000)
    return jsonify({"activities": rows})


def _activity_fields(db, data, creating):
    name = text(data, "name", "Nama kegiatan", 200)
    adate = services.parse_date(data.get("activity_date"))
    end_date = services.parse_date(data.get("activity_end_date") or adate, "activity_end_date")
    if end_date < adate:
        raise ApiError("Tanggal selesai harus sama dengan atau setelah tanggal mulai.", 400, "activity_end_date")
    location = text(data, "location", "Tempat kegiatan", 200)
    notes = text(data, "notes", "Keterangan tambahan", 2000, required=False)
    pic_ids = data.get("pic_ids")
    if not isinstance(pic_ids, list) or not pic_ids:
        raise ApiError("Pilih minimal satu PIC.", 400, "pic_ids")
    pic_ids = sorted({to_int(p, "PIC") for p in pic_ids})
    ph = ",".join("?" * len(pic_ids))
    found = db.execute(
        f"SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='pic' AND u.is_active=1 AND u.id IN ({ph})",
        pic_ids).fetchall()
    if len(found) != len(pic_ids):
        raise ApiError("PIC yang dipilih tidak valid atau tidak aktif.", 400, "pic_ids")
    sub = None
    if creating:
        sub = to_int(data.get("subcategory_id"), "Subkategori")
        row_or_404(db, "SELECT 1 FROM subcategories WHERE id=?", (sub,), "Subkategori tidak ditemukan.")
    return name, adate, end_date, location, notes, pic_ids, sub


@bp.post("/activities")
@activity_creator_required
def create_activity():
    db = get_db()
    data = body()
    if g.user["role"] == "pic":
        data["pic_ids"] = [g.user["id"]]
    name, adate, end_date, location, notes, pic_ids, sub = _activity_fields(db, data, True)
    aid = db.execute(
        "INSERT INTO activities(subcategory_id,name,activity_date,activity_end_date,location,notes,created_by) "
        "VALUES (?,?,?,?,?,?,?)",
        (sub, name, adate, end_date, location, notes, g.user["id"])).lastrowid
    db.execute("UPDATE activities SET code=? WHERE id=?", (f"KGT-{aid:06d}", aid))
    for p in pic_ids:
        db.execute("INSERT INTO activity_pics(activity_id,user_id) VALUES (?,?)", (aid, p))
    db.commit()
    return jsonify({"id": aid}), 201


@bp.put("/activities/<int:aid>")
@admin_required
def update_activity(aid):
    db = get_db()
    act = activity_for(db, aid)
    name, adate, end_date, location, notes, pic_ids, _ = _activity_fields(db, body(), False)
    db.execute("UPDATE activities SET name=?, activity_date=?, activity_end_date=?, location=?, notes=?, updated_at=? WHERE id=?",
               (name, adate, end_date, location, notes, now_iso(), aid))
    db.execute("DELETE FROM activity_pics WHERE activity_id=?", (aid,))
    for p in pic_ids:
        db.execute("INSERT INTO activity_pics(activity_id,user_id) VALUES (?,?)", (aid, p))
    db.commit()
    # nama/tanggal berubah -> nama file PDF gabungan ikut diperbarui
    if (act["name"], act["activity_date"], act["activity_end_date"]) != (name, adate, end_date):
        services.rebuild_merged(db, aid, g.user)
    return jsonify({"ok": True})


@bp.delete("/activities/<int:aid>")
@admin_required
def delete_activity(aid):
    db = get_db()
    activity_for(db, aid)
    files = services.delete_activity_files(db, aid)
    db.execute("DELETE FROM activities WHERE id=?", (aid,))
    db.commit()
    for p in files:
        services.safe_unlink(p)
    d = services.uploads_dir(aid)
    try:
        d.rmdir()
    except OSError:
        pass
    return jsonify({"ok": True})


@bp.get("/activities/<int:aid>")
@login_required
def get_activity(aid):
    db = get_db()
    return jsonify(build_detail(db, activity_for(db, aid)))


@bp.get("/activities/<int:aid>/history")
@login_required
def activity_history(aid):
    if g.user["role"] == "operator":
        raise ApiError("Peran Operator tidak dapat melihat riwayat perubahan.", 403)
    db = get_db()
    activity_for(db, aid)
    rows = db.execute("SELECT id, item_name, action, file_name, size_bytes, username, created_at "
                      "FROM upload_history WHERE activity_id=? ORDER BY id DESC LIMIT 200", (aid,)).fetchall()
    return jsonify({"history": [dict(r) for r in rows]})


# ------------------------------------------------------------------ dokumen
@bp.post("/activities/<int:aid>/items/<int:iid>/document")
@login_required
def upload_document(aid, iid):
    db = get_db()
    act = activity_for(db, aid)
    if not can_upload(g.user):
        raise ApiError("Peran Anda tidak diizinkan mengunggah dokumen.", 403)
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=? AND subcategory_id=?",
                    (iid, act["subcategory_id"]), "Dokumen checklist tidak ditemukan.")
    if it["format"] != "pdf":
        raise ApiError("Item ini menggunakan format Editor Teks.", 400, "file")
    mb, max_bytes = services.get_max_upload_bytes(db)
    data, pages, original = services.read_and_validate_pdf(request.files.get("file"), max_bytes, mb)

    stored = f"{iid}_{uuid.uuid4().hex}.pdf"
    path = services.doc_path(aid, stored)
    existing = db.execute("SELECT * FROM uploaded_documents WHERE activity_id=? AND checklist_item_id=?",
                          (aid, iid)).fetchone()
    try:
        services.write_atomic(path, data)
        ts = now_iso()
        if existing:
            db.execute(
                "UPDATE uploaded_documents SET original_name=?, stored_name=?, size_bytes=?, page_count=?, sha256=?,"
                " uploaded_by=?, uploaded_at=?, updated_at=? WHERE id=?",
                (original, stored, len(data), pages, services.sha256_hex(data), g.user["id"], ts, ts, existing["id"]))
        else:
            db.execute(
                "INSERT INTO uploaded_documents(activity_id,checklist_item_id,original_name,stored_name,size_bytes,"
                "page_count,sha256,uploaded_by,uploaded_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (aid, iid, original, stored, len(data), pages, services.sha256_hex(data), g.user["id"], ts, ts))
        action = "replace" if existing else "upload"
        services.log_history(db, aid, iid, it["name"], action, g.user, original, len(data))
        db.commit()
    except Exception:
        db.rollback()
        services.safe_unlink(path)
        raise
    if existing:  # file lama dibuang SETELAH file baru tersimpan; tidak ikut ke PDF gabungan
        services.safe_unlink(services.doc_path(aid, existing["stored_name"]))
    result = services.rebuild_merged(db, aid, g.user)
    detail = build_detail(db, activity_for(db, aid))
    detail["merge_error"] = result["error"]
    detail["action"] = action
    return jsonify(detail), 200 if existing else 201


@bp.post("/activities/<int:aid>/items/<int:iid>/editor")
@login_required
def save_editor_document(aid, iid):
    db = get_db()
    act = activity_for(db, aid)
    if not can_upload(g.user):
        raise ApiError("Peran Anda tidak diizinkan mengunggah dokumen.", 403)
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=? AND subcategory_id=?",
                    (iid, act["subcategory_id"]), "Dokumen checklist tidak ditemukan.")
    if it["format"] != "editor":
        raise ApiError("Item ini menggunakan format PDF.", 400, "content_html")
    request.max_content_length = MAX_EDITOR_REQUEST_BYTES
    payload = body()
    raw_content = payload.get("content_html")
    if not isinstance(raw_content, str):
        raise ApiError("Isi dokumen tidak valid.", 400, "content_html")
    if len(raw_content) > MAX_EDITOR_HTML_CHARS:
        raise ApiError(f"Isi dokumen maksimal {MAX_EDITOR_HTML_CHARS} karakter.", 400, "content_html")
    layout = services.normalize_editor_layout(payload.get("layout", {}))
    content_html = services.sanitize_editor_html(raw_content)
    data, pages = services.render_editor_pdf(content_html, it["name"], layout)
    layout_json = json.dumps(layout, separators=(",", ":"))
    original = re.sub(r"[\x00-\x1f/\\]", "_", it["name"]).strip()[:180] or "Dokumen"
    original += ".pdf"
    stored = f"{iid}_{uuid.uuid4().hex}.pdf"
    path = services.doc_path(aid, stored)
    existing = db.execute("SELECT * FROM uploaded_documents WHERE activity_id=? AND checklist_item_id=?",
                          (aid, iid)).fetchone()
    try:
        services.write_atomic(path, data)
        ts = now_iso()
        if existing:
            db.execute(
                "UPDATE uploaded_documents SET original_name=?, stored_name=?, size_bytes=?, page_count=?, sha256=?,"
                " content_html=?, editor_layout=?, uploaded_by=?, uploaded_at=?, updated_at=? WHERE id=?",
                (original, stored, len(data), pages, services.sha256_hex(data), content_html, layout_json,
                 g.user["id"], ts, ts, existing["id"]))
        else:
            db.execute(
                "INSERT INTO uploaded_documents(activity_id,checklist_item_id,original_name,stored_name,size_bytes,"
                "page_count,sha256,content_html,editor_layout,uploaded_by,uploaded_at,updated_at) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                (aid, iid, original, stored, len(data), pages, services.sha256_hex(data), content_html, layout_json,
                 g.user["id"], ts, ts))
        action = "replace" if existing else "upload"
        services.log_history(db, aid, iid, it["name"], action, g.user, original, len(data))
        db.commit()
    except Exception:
        db.rollback()
        services.safe_unlink(path)
        raise
    if existing:
        services.safe_unlink(services.doc_path(aid, existing["stored_name"]))
    result = services.rebuild_merged(db, aid, g.user)
    detail = build_detail(db, activity_for(db, aid))
    detail["merge_error"] = result["error"]
    detail["action"] = action
    return jsonify(detail), 200 if existing else 201


@bp.delete("/activities/<int:aid>/items/<int:iid>/document")
@login_required
def delete_document(aid, iid):
    db = get_db()
    activity_for(db, aid)
    if not can_delete_document(g.user):
        raise ApiError("Peran Anda tidak diizinkan menghapus dokumen.", 403)
    d = row_or_404(db, "SELECT d.*, i.name AS item_name FROM uploaded_documents d JOIN checklist_items i "
                       "ON i.id=d.checklist_item_id WHERE d.activity_id=? AND d.checklist_item_id=?",
                   (aid, iid), "Dokumen belum diunggah.")
    db.execute("DELETE FROM uploaded_documents WHERE id=?", (d["id"],))
    services.log_history(db, aid, iid, d["item_name"], "delete", g.user, d["original_name"], d["size_bytes"])
    db.commit()
    services.safe_unlink(services.doc_path(aid, d["stored_name"]))
    result = services.rebuild_merged(db, aid, g.user)   # PDF gabungan lama otomatis tidak valid
    detail = build_detail(db, activity_for(db, aid))
    detail["merge_error"] = result["error"]
    return jsonify(detail)


@bp.get("/documents/<int:doc_id>/editor")
@login_required
def get_editor_document(doc_id):
    db = get_db()
    d = row_or_404(db, "SELECT d.activity_id, d.content_html, d.editor_layout, i.format FROM uploaded_documents d "
                       "JOIN checklist_items i ON i.id=d.checklist_item_id WHERE d.id=?",
                   (doc_id,), "Dokumen tidak ditemukan.")
    activity_for(db, d["activity_id"])
    if d["format"] != "editor":
        raise ApiError("Dokumen ini tidak menggunakan Editor Teks.", 404)
    return jsonify({"content_html": d["content_html"],
                    "layout": services.editor_layout_from_json(d["editor_layout"])})


def _send_pdf(path, name, download):
    if not path.exists():
        raise ApiError("File tidak ditemukan di penyimpanan.", 404)
    safe_name = re.sub(r'[\r\n"\\/]', "_", name)
    resp = send_file(path, mimetype="application/pdf", as_attachment=download, download_name=safe_name,
                     conditional=True, max_age=0)
    resp.headers["Cache-Control"] = "private, no-store"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.get("/documents/<int:doc_id>/file")
@login_required
def get_document_file(doc_id):
    db = get_db()
    d = row_or_404(db, "SELECT * FROM uploaded_documents WHERE id=?", (doc_id,), "Dokumen tidak ditemukan.")
    activity_for(db, d["activity_id"])      # cek hak akses
    return _send_pdf(services.doc_path(d["activity_id"], d["stored_name"]), d["original_name"],
                     request.args.get("download") == "1")


@bp.get("/activities/<int:aid>/merged")
@login_required
def get_merged(aid):
    db = get_db()
    activity_for(db, aid)
    m = db.execute("SELECT * FROM merged_results WHERE activity_id=?", (aid,)).fetchone()
    if not m or not m["is_valid"] or not m["stored_name"]:
        raise ApiError("Dokumen belum lengkap. Lengkapi seluruh dokumen wajib untuk membuat PDF gabungan.", 409)
    return _send_pdf(services.merged_dir() / m["stored_name"], m["file_name"],
                     request.args.get("inline") != "1")
