"""Endpoint REST ARSITA (/api/*)."""
import io
import json
import re

from flask import Blueprint, current_app, g, jsonify, request, send_file, session
from werkzeug.security import check_password_hash, generate_password_hash

from . import auth, folders, services
from .auth import (ALL_ROLES, PIC_ASSIGNABLE_ROLES, WEB_MANAGEABLE_ROLES, activity_creator_required, admin_required,
                   can_access_activity, can_delete_document, can_manage_activities, can_upload,
                   can_view_history, csrf_token, login_required, manager_required)
from .db import get_db, insert_id, now_iso
from .errors import ApiError
from .storage import StorageError, StorageObjectNotFound, get_storage, storage_info

bp = Blueprint("api", __name__, url_prefix="/api")

KINDS = ("wajib", "opsional")
DOCUMENT_FORMATS = ("pdf", "editor", "both")
MAX_EDITOR_HTML_CHARS = 36 * 1024 * 1024
MAX_EDITOR_REQUEST_BYTES = 36 * 1024 * 1024
STATUS_FILTERS = ("lengkap", "proses", "belum")
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,40}$")
CATEGORY_ICON_KEYS = frozenset((
    "folder", "package", "archive", "layers", "building", "user", "users", "briefcase", "wallet",
    "plane", "pin", "file", "calendar", "list", "check", "upload", "download", "eye", "clock",
    "alert", "merge", "settings", "refresh", "home", "search",
))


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
    """Fetch an activity and enforce its role-specific access scope."""
    act = row_or_404(
        db, "SELECT a.*, s.name AS sub_name, s.category_id, c.name AS cat_name, c.code AS cat_code, "
            "COALESCE(cr.full_name, cr.username) AS created_by_name "
            "FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
            "JOIN categories c ON c.id=s.category_id LEFT JOIN users cr ON cr.id=a.created_by "
            "WHERE a.id=?", (aid,), "Kegiatan tidak ditemukan.")
    if not can_access_activity(db, g.user, aid):
        raise ApiError("Anda tidak memiliki akses ke kegiatan ini.", 403)
    return act


def pics_of(db, ids):
    out = {i: [] for i in ids}
    if not ids:
        return out
    ph = ",".join("?" * len(ids))
    for r in db.execute(
            f"SELECT a.id AS activity_id, p.id, p.full_name "
            f"FROM activities a JOIN pic_contacts p ON p.id=a.pic_contact_id "
            f"WHERE a.id IN ({ph}) ORDER BY p.full_name", list(ids)):
        out[r["activity_id"]].append({"id": r["id"], "name": r["full_name"]})
    return out


def activity_summary(a, pics, prog, merged_ok, include_actor=False):
    return {
        "id": a["id"], "code": a["code"], "name": a["name"], "activity_date": a["activity_date"],
        "activity_end_date": a["activity_end_date"],
        "location": a["location"], "notes": a["notes"], "subcategory_id": a["subcategory_id"],
        "subcategory_name": a["sub_name"], "category_id": a["category_id"], "category_name": a["cat_name"],
        "category_code": a["cat_code"], "created_at": a["created_at"], "pics": pics, "progress": prog,
        "pic_contact_id": a["pic_contact_id"],
        "created_by_name": a["created_by_name"] if include_actor else None,
        "merged_available": merged_ok,
    }


def like(q):
    return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def query_activities(db, user, subcategory_id=None, q=None, date_from=None, date_to=None, pic_id=None,
                     status=None, order="a.activity_date DESC, a.id DESC", limit=1000, only_status=None):
    sql = ("SELECT a.*, s.name AS sub_name, s.category_id, c.name AS cat_name, c.code AS cat_code, "
           "COALESCE(cr.full_name, cr.username) AS created_by_name "
           "FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
           "JOIN categories c ON c.id=s.category_id LEFT JOIN users cr ON cr.id=a.created_by WHERE 1=1")
    args = []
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
        sql += " AND a.pic_contact_id=?"
        args.append(pic_id)
    sql += f" ORDER BY {order}"
    rows = db.execute(sql, args).fetchall()
    ids = [r["id"] for r in rows]
    prog = services.compute_progress(db, ids)
    pics = pics_of(db, ids)
    merged_ok = {r["activity_id"] for r in db.execute(
        "SELECT activity_id FROM merged_results WHERE is_valid=1 AND stored_name IS NOT NULL")}
    include_actor = can_view_history(user)
    out = []
    for r in rows:
        p = prog[r["id"]]
        if status and p["status"] != status:
            continue
        if only_status and p["status"] not in only_status:
            continue
        out.append(activity_summary(r, pics[r["id"]], p, r["id"] in merged_ok, include_actor=include_actor))
        if limit is not None and len(out) >= limit:
            break
    return out


def build_detail(db, act):
    aid = act["id"]
    show_history = can_view_history(g.user)
    items = services.checklist_for_activity(db, aid, act["subcategory_id"], include_actor=show_history)
    prog = services.compute_progress(db, [aid])[aid]
    mi = services.merged_info(db, aid)
    d = activity_summary(act, pics_of(db, [aid])[aid], prog, mi["available"], include_actor=show_history)
    d.update({
        "checklist": items, "merged": mi,
        "permissions": {
            "can_upload": can_upload(g.user),
            "can_delete_document": can_delete_document(g.user),
            "can_view_history": show_history,
            "can_manage": can_manage_activities(g.user),
        },
    })
    return d


@bp.get("/health")
def health():
    return jsonify({"ok": True, "storage": storage_info()})


@bp.get("/me")
def me():
    db = get_db()
    u = auth.load_user()
    mb, _ = services.get_max_upload_bytes(db)
    return jsonify({"user": u, "csrf": csrf_token(), "max_upload_mb": mb})


@bp.put("/me/profile")
@login_required
def update_my_profile():
    if g.user["role"] != "operator":
        raise ApiError("Edit profil mandiri tersedia untuk akun Operator.", 403)
    data = body()
    full_name = text(data, "full_name", "Nama lengkap", 100)
    new_password = data.get("new_password") or ""
    current_password = data.get("current_password") or ""
    confirm_password = data.get("confirm_password")
    if not isinstance(new_password, str):
        raise ApiError("Password baru tidak valid.", 400, "new_password")
    if not isinstance(current_password, str):
        raise ApiError("Password saat ini tidak valid.", 400, "current_password")

    db = get_db()
    row = row_or_404(
        db,
        "SELECT u.*, r.name AS role_name, r.label AS role_label FROM users u JOIN roles r ON r.id=u.role_id "
        "WHERE u.id=? AND u.is_active=1",
        (g.user["id"],), "Pengguna tidak ditemukan.")
    pw_hash = row["password_hash"]
    if new_password:
        if not current_password:
            raise ApiError("Masukkan password saat ini untuk mengganti password.", 400, "current_password")
        if not check_password_hash(row["password_hash"], current_password):
            raise ApiError("Password saat ini tidak sesuai.", 400, "current_password")
        if len(new_password) < 8:
            raise ApiError("Password baru minimal 8 karakter.", 400, "new_password")
        if confirm_password is not None and confirm_password != new_password:
            raise ApiError("Konfirmasi password baru tidak cocok.", 400, "confirm_password")
        pw_hash = generate_password_hash(new_password)
    elif current_password:
        raise ApiError("Masukkan password baru minimal 8 karakter.", 400, "new_password")

    db.execute(
        "UPDATE users SET full_name=?, password_hash=?, updated_at=? WHERE id=?",
        (full_name, pw_hash, now_iso(), row["id"]))
    updated = db.execute(
        "SELECT u.*, r.name AS role_name, r.label AS role_label FROM users u JOIN roles r ON r.id=u.role_id "
        "WHERE u.id=?", (row["id"],)).fetchone()
    g.user = auth.user_dict(updated)
    services.log_history(db, None, None, full_name, "user_update", g.user,
                         entity_type="user", detail="Memperbarui profil sendiri")
    db.commit()
    return jsonify({"user": g.user})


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
    logged_in = auth.user_dict(row)
    services.log_history(db, None, None, logged_in["full_name"], "login", logged_in,
                         entity_type="auth", detail=f"@{logged_in['username']} · {logged_in['role_label']}")
    db.commit()
    return jsonify({"user": logged_in, "csrf": token})


@bp.post("/logout")
def logout():
    u = auth.load_user()
    if u:
        db = get_db()
        services.log_history(db, None, None, u["full_name"], "logout", u,
                             entity_type="auth", detail=f"@{u['username']} · {u['role_label']}")
        db.commit()
    session.clear()
    return jsonify({"ok": True, "csrf": csrf_token()})


@bp.get("/nav")
@login_required
def nav():
    db = get_db()
    cats = []
    subs = {}
    sql = ("SELECT s.*, (SELECT COUNT(*) FROM activities a WHERE a.subcategory_id=s.id) AS activity_count,"
           " (SELECT COUNT(*) FROM checklist_items i WHERE i.subcategory_id=s.id) AS item_count "
           "FROM subcategories s ORDER BY s.position, s.id")
    for s in db.execute(sql):
        subs.setdefault(s["category_id"], []).append(
            {"id": s["id"], "name": s["name"], "is_default": bool(s["is_default"]), "position": s["position"],
             "activity_count": s["activity_count"], "item_count": s["item_count"]})
    for c in db.execute("SELECT * FROM categories ORDER BY position, id"):
        subcategories = subs.get(c["id"], [])
        cats.append({"id": c["id"], "code": c["code"], "name": c["name"], "icon_key": c["icon_key"],
                     "position": c["position"], "subcategories": subcategories})
    return jsonify({"categories": cats})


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
                        key=lambda a: (a["activity_date"], a["id"]), reverse=True)[:30]
    complete = [a for a in allacts if a["progress"]["status"] == "lengkap"][:30]
    recent = []
    if can_view_history(g.user):
        sql = ("SELECT h.*, COALESCE(a.name, h.activity_name, h.item_name) AS activity_name "
               "FROM upload_history h LEFT JOIN activities a ON a.id=h.activity_id "
               "WHERE h.action IN ('create','update','delete_activity','upload','replace','reuse','delete') "
               "ORDER BY h.id DESC LIMIT 10")
        recent = [{"id": h["id"], "action": h["action"], "item_name": h["item_name"], "file_name": h["file_name"],
                   "activity_id": h["activity_id"], "activity_name": h["activity_name"], "username": h["username"],
                   "created_at": h["created_at"]} for h in db.execute(sql)]
    return jsonify({"stats": stats, "latest": allacts[:8], "incomplete": incomplete, "complete": complete,
                    "recent_uploads": recent})


@bp.get("/logs")
@admin_required
def list_activity_logs():
    db = get_db()
    action = (request.args.get("action") or "").strip()
    valid_actions = (
        "create", "update", "delete_activity",
        "upload", "replace", "reuse", "delete", "merge",
        "user_create", "user_update", "user_delete",
        "category_create", "category_update", "category_delete",
        "subcategory_create", "subcategory_update", "subcategory_delete",
        "catalog_create", "catalog_update", "catalog_delete",
        "checklist_add", "checklist_remove",
        "login", "logout",
    )
    if action and action not in valid_actions:
        raise ApiError("Filter aksi log tidak valid.", 400)
    limit = to_int(request.args.get("limit") or 2000, "Batas")
    limit = max(1, min(limit, 5000))
    sql = (
        "SELECT h.id, h.activity_id, h.entity_type, h.item_name, h.action, h.file_name, h.detail, h.size_bytes, "
        "h.username, h.created_at, "
        "COALESCE(a.code, h.activity_code, '') AS activity_code, "
        "COALESCE(a.name, h.activity_name, '') AS activity_name, "
        "COALESCE(s.name, h.subcategory_name, '') AS subcategory_name, "
        "COALESCE(c.name, h.category_name, '') AS category_name "
        "FROM upload_history h "
        "LEFT JOIN activities a ON a.id=h.activity_id "
        "LEFT JOIN subcategories s ON s.id=a.subcategory_id "
        "LEFT JOIN categories c ON c.id=s.category_id WHERE 1=1"
    )
    args = []
    if action:
        sql += " AND h.action=?"
        args.append(action)
    sql += " ORDER BY h.id DESC LIMIT ?"
    args.append(limit)
    rows = [dict(r) for r in db.execute(sql, args).fetchall()]
    total = db.execute("SELECT COUNT(*) FROM upload_history").fetchone()[0]
    return jsonify({"logs": rows, "total": total})


@bp.get("/users")
@admin_required
def list_users():
    db = get_db()
    sql = ("SELECT u.id, u.username, u.full_name, u.is_active, u.created_at, r.name AS role, r.label AS role_label,"
           " (SELECT COUNT(*) FROM activities a WHERE a.created_by=u.id) AS activity_count "
           "FROM users u JOIN roles r ON r.id=u.role_id WHERE 1=1")
    args = []
    role = request.args.get("role")
    if role:
        if role not in ALL_ROLES:
            raise ApiError("Filter peran tidak valid.", 400)
        sql += " AND r.name=?"
        args.append(role)
    if request.args.get("active") == "1":
        sql += " AND u.is_active=1"
    sql += " ORDER BY CASE r.name WHEN 'admin' THEN 0 WHEN 'pic' THEN 1 ELSE 2 END, lower(u.full_name), u.id"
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
    role = data.get("role", "operator")
    if role == "admin":
        raise ApiError("Akun Admin tidak dapat dibuat melalui halaman web.", 403, "role")
    if role not in WEB_MANAGEABLE_ROLES:
        raise ApiError(
            "Hanya akun Operator yang dapat dibuat melalui halaman web. PIC adalah data kontak, bukan akun login.",
            400,
            "role",
        )
    db = get_db()
    if db.execute("SELECT 1 FROM users WHERE lower(username)=lower(?)", (username,)).fetchone():
        raise ApiError("Username sudah digunakan.", 409, "username")
    role_row = db.execute("SELECT id, label FROM roles WHERE name=?", (role,)).fetchone()
    rid = role_row["id"]
    uid = insert_id(db, "INSERT INTO users(username,password_hash,full_name,role_id) VALUES (?,?,?,?)",
                    (username, generate_password_hash(password), full_name, rid))
    services.log_history(db, None, None, full_name, "user_create", g.user,
                         entity_type="user", detail=f"@{username} · Peran {role_row['label']}")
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
        raise ApiError("Akun Admin tidak dapat diubah melalui halaman web.", 403)
    full_name = text(data, "full_name", "Nama lengkap", 100) if "full_name" in data else u["full_name"]
    new_role = data.get("role", u["role_name"])
    if new_role == "admin":
        raise ApiError("Peran akun tidak dapat diubah menjadi Admin melalui halaman web.", 403, "role")
    if new_role not in WEB_MANAGEABLE_ROLES:
        raise ApiError("Peran akun web hanya tersedia untuk Operator.", 400, "role")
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
    role_row = db.execute("SELECT id, label FROM roles WHERE name=?", (new_role,)).fetchone()
    rid = role_row["id"]
    db.execute("UPDATE users SET full_name=?, role_id=?, is_active=?, password_hash=?, updated_at=? WHERE id=?",
               (full_name, rid, is_active, pw_hash, now_iso(), uid))
    services.log_history(
        db, None, None, full_name, "user_update", g.user, entity_type="user",
        detail=f"@{u['username']} · Peran {role_row['label']} · {'Aktif' if is_active else 'Nonaktif'}",
    )
    db.commit()
    return jsonify({"ok": True})


@bp.delete("/users/<int:uid>")
@admin_required
def delete_user(uid):
    db = get_db()
    u = row_or_404(db, "SELECT u.*, r.name AS role_name, r.label AS role_label "
                       "FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?",
                   (uid,), "Pengguna tidak ditemukan.")
    if u["role_name"] == "admin":
        raise ApiError("Akun Admin tidak dapat dihapus melalui halaman web.", 403)
    if uid == g.user["id"]:
        raise ApiError("Anda tidak dapat menghapus akun sendiri.", 400)
    db.execute(
        "UPDATE uploaded_documents SET uploaded_by_name=? WHERE uploaded_by=? AND uploaded_by_name=''",
        (u["full_name"] or u["username"], uid))
    db.execute("UPDATE activities SET assigned_operator_id=NULL WHERE assigned_operator_id=?", (uid,))
    db.execute("UPDATE activities SET pic_user_id=NULL WHERE pic_user_id=?", (uid,))
    db.execute("DELETE FROM users WHERE id=?", (uid,))
    services.log_history(db, None, None, u["full_name"] or u["username"], "user_delete", g.user,
                         entity_type="user", detail=f"@{u['username']} · Peran {u['role_label']}")
    db.commit()
    return jsonify({"ok": True})


def _query_pic_contacts(db, active_only=False):
    sql = (
        "SELECT p.id, p.full_name, p.is_active, p.created_at, "
        "(SELECT COUNT(*) FROM activities a WHERE a.pic_contact_id=p.id) AS activity_count "
        "FROM pic_contacts p"
    )
    if active_only:
        sql += " WHERE p.is_active=1"
    sql += " ORDER BY lower(p.full_name), p.id"
    return [dict(row) for row in db.execute(sql)]


@bp.get("/pic-options")
@login_required
def list_pic_options():
    rows = _query_pic_contacts(get_db(), active_only=request.args.get("active") == "1")
    return jsonify({"pics": rows})


@bp.get("/pic-contacts")
@login_required
def list_pic_contacts():
    rows = _query_pic_contacts(get_db(), active_only=request.args.get("active") == "1")
    return jsonify({"pic_contacts": rows})


@bp.post("/pic-contacts")
@admin_required
def create_pic_contact():
    db = get_db()
    full_name = text(body(), "full_name", "Nama PIC", 100)
    contact_id = insert_id(
        db, "INSERT INTO pic_contacts(full_name, created_by) VALUES (?, ?)", (full_name, g.user["id"]))
    services.log_history(db, None, None, full_name, "pic_create", g.user,
                         entity_type="pic", detail="Data PIC kegiatan")
    db.commit()
    return jsonify({"id": contact_id}), 201


@bp.put("/pic-contacts/<int:contact_id>")
@admin_required
def update_pic_contact(contact_id):
    db = get_db()
    contact = row_or_404(db, "SELECT * FROM pic_contacts WHERE id=?", (contact_id,), "PIC tidak ditemukan.")
    data = body()
    full_name = text(data, "full_name", "Nama PIC", 100) if "full_name" in data else contact["full_name"]
    is_active = contact["is_active"]
    if "is_active" in data:
        if not isinstance(data["is_active"], bool):
            raise ApiError("Status PIC tidak valid.", 400, "is_active")
        is_active = 1 if data["is_active"] else 0
    db.execute(
        "UPDATE pic_contacts SET full_name=?, is_active=?, updated_at=? WHERE id=?",
        (full_name, is_active, now_iso(), contact_id),
    )
    services.log_history(
        db, None, None, full_name, "pic_update", g.user, entity_type="pic",
        detail="Aktif" if is_active else "Nonaktif",
    )
    db.commit()
    if full_name != contact["full_name"]:
        for r in db.execute(
            "SELECT a.id FROM activities a JOIN merged_results m ON m.activity_id=a.id "
            "WHERE a.pic_contact_id=? AND m.is_valid=1",
            (contact_id,),
        ).fetchall():
            services.rebuild_merged(db, r["id"], g.user)
    return jsonify({"ok": True})


@bp.delete("/pic-contacts/<int:contact_id>")
@admin_required
def delete_pic_contact(contact_id):
    db = get_db()
    contact = row_or_404(db, "SELECT * FROM pic_contacts WHERE id=?", (contact_id,), "PIC tidak ditemukan.")
    if db.execute("SELECT 1 FROM activities WHERE pic_contact_id=? LIMIT 1", (contact_id,)).fetchone():
        raise ApiError(
            "PIC masih tercatat pada kegiatan. Nonaktifkan PIC atau ubah PIC kegiatan terlebih dahulu.",
            409,
        )
    db.execute("DELETE FROM pic_contacts WHERE id=?", (contact_id,))
    services.log_history(db, None, None, contact["full_name"], "pic_delete", g.user, entity_type="pic")
    db.commit()
    return jsonify({"ok": True})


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


def _category_code(data):
    code = text(data, "code", "Kode akun belanja", 7, required=False)
    if code and not re.fullmatch(r"\d{1,7}", code):
        raise ApiError("Kode akun belanja harus berupa angka maksimal 7 digit.", 400, "code")
    return code or None


@bp.post("/categories")
@manager_required
def create_category():
    data = body()
    name = text(data, "name", "Nama kategori", 150)
    code = _category_code(data)
    icon_key = text(data, "icon_key", "Ikon kategori", 30, required=False) or "folder"
    if icon_key not in CATEGORY_ICON_KEYS:
        raise ApiError("Ikon kategori tidak valid.", 400, "icon_key")
    db = get_db()
    pos = (db.execute("SELECT COALESCE(MAX(position),0) FROM categories").fetchone()[0]) + 1
    cid = insert_id(db, "INSERT INTO categories(code,name,icon_key,position) VALUES (?,?,?,?)",
                    (code, name, icon_key, pos))
    # Setiap kategori minimal punya satu subkategori bawaan agar dapat dipakai langsung.
    db.execute("INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,1,1)", (cid, name))
    services.log_history(db, None, None, name, "category_create", g.user,
                         entity_type="category", category_name=name, detail=f"Kode {code}" if code else "")
    db.commit()
    return jsonify({"id": cid}), 201


@bp.put("/categories/<int:cid>")
@manager_required
def update_category(cid):
    data = body()
    db = get_db()
    category = row_or_404(db, "SELECT name, icon_key FROM categories WHERE id=?", (cid,), "Kategori tidak ditemukan.")
    name = text(data, "name", "Nama kategori", 150)
    code = _category_code(data)
    icon_key = text(data, "icon_key", "Ikon kategori", 30, required=False) if "icon_key" in data else category["icon_key"]
    if icon_key and icon_key not in CATEGORY_ICON_KEYS:
        raise ApiError("Ikon kategori tidak valid.", 400, "icon_key")
    ts = now_iso()
    db.execute("UPDATE categories SET name=?, code=?, icon_key=?, updated_at=? WHERE id=?",
               (name, code, icon_key, ts, cid))
    # subkategori bawaan mengikuti nama kategori
    db.execute("UPDATE subcategories SET name=?, updated_at=? WHERE category_id=? AND is_default=1", (name, ts, cid))
    services.log_history(db, None, None, name, "category_update", g.user,
                         entity_type="category", category_name=name, detail=f"Kode {code}" if code else "")
    db.commit()
    if name != category["name"]:
        for sub_row in db.execute("SELECT id FROM subcategories WHERE category_id=?", (cid,)).fetchall():
            _resync_subcategory(db, sub_row["id"], g.user)
    return jsonify({"ok": True})


@bp.delete("/categories/<int:cid>")
@manager_required
def delete_category(cid):
    db = get_db()
    cat = row_or_404(db, "SELECT name, code FROM categories WHERE id=?", (cid,), "Kategori tidak ditemukan.")
    n = db.execute("SELECT COUNT(*) FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
                   "WHERE s.category_id=?", (cid,)).fetchone()[0]
    if n:
        raise ApiError(f"Kategori masih memiliki {n} kegiatan. Hapus kegiatan tersebut terlebih dahulu.", 409)
    db.execute("DELETE FROM categories WHERE id=?", (cid,))
    _renumber(db, "categories", None, None)
    services.log_history(db, None, None, cat["name"], "category_delete", g.user,
                         entity_type="category", category_name=cat["name"],
                         detail=f"Kode {cat['code']}" if cat["code"] else "")
    db.commit()
    return jsonify({"ok": True})


@bp.post("/categories/<int:cid>/move")
@manager_required
def move_category(cid):
    db = get_db()
    _move(db, "categories", None, None, cid, body().get("direction"))
    db.commit()
    return jsonify({"ok": True})


@bp.post("/categories/<int:cid>/subcategories")
@manager_required
def create_subcategory(cid):
    data = body()
    db = get_db()
    cat = row_or_404(db, "SELECT name FROM categories WHERE id=?", (cid,), "Kategori tidak ditemukan.")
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
    sid = insert_id(db, "INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,?,0)",
                    (cid, name, pos))
    services.log_history(db, None, None, name, "subcategory_create", g.user,
                         entity_type="subcategory", subcategory_name=name, category_name=cat["name"])
    db.commit()
    return jsonify({"id": sid}), 201


@bp.put("/subcategories/<int:sid>")
@manager_required
def update_subcategory(sid):
    data = body()
    db = get_db()
    sub = row_or_404(db, "SELECT s.id, s.name, c.name AS cat_name FROM subcategories s JOIN categories c ON c.id=s.category_id WHERE s.id=?",
                     (sid,), "Subkategori tidak ditemukan.")
    name = text(data, "name", "Nama subkategori", 200)
    db.execute("UPDATE subcategories SET name=?, updated_at=? WHERE id=?", (name, now_iso(), sid))
    services.log_history(db, None, None, name, "subcategory_update", g.user,
                         entity_type="subcategory", subcategory_name=name, category_name=sub["cat_name"])
    db.commit()
    if name != sub["name"]:
        _resync_subcategory(db, sid, g.user)
    return jsonify({"ok": True})


@bp.delete("/subcategories/<int:sid>")
@manager_required
def delete_subcategory(sid):
    db = get_db()
    s = row_or_404(db, "SELECT s.*, c.name AS cat_name FROM subcategories s JOIN categories c ON c.id=s.category_id WHERE s.id=?",
                   (sid,), "Subkategori tidak ditemukan.")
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
    services.log_history(db, None, None, s["name"], "subcategory_delete", g.user,
                         entity_type="subcategory", subcategory_name=s["name"], category_name=s["cat_name"])
    db.commit()
    return jsonify({"ok": True})


@bp.post("/subcategories/<int:sid>/move")
@manager_required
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
    folder = data.get("storage_folder")
    if folder is None or folder == "":
        folder = folders.classify_storage_folder(name)
    elif not isinstance(folder, str) or not folders.is_valid_folder(folder.strip()):
        raise ApiError("Folder penyimpanan tidak valid.", 400, "storage_folder")
    else:
        folder = folder.strip()
    return name, desc, kind, document_format, folder


def _create_catalog_document(db, fields):
    return insert_id(
        db, "INSERT INTO document_catalog(name,description,kind,format,storage_folder) "
            "VALUES (?,?,?,?,?)", fields)


def _update_catalog_document(db, document_id, data, user):
    document = row_or_404(
        db, "SELECT * FROM document_catalog WHERE id=?", (document_id,), "Dokumen katalog tidak ditemukan.")
    name, desc, kind, document_format, folder = _item_fields(data)
    if document_format != document["format"]:
        if document_format == "pdf" and db.execute(
                "SELECT 1 FROM uploaded_documents d JOIN checklist_items i ON i.id=d.checklist_item_id "
                "WHERE i.catalog_document_id=? AND TRIM(d.content_html) != '' LIMIT 1",
                (document_id,)).fetchone():
            raise ApiError(
                "Hapus unggahan Teks Editor pada semua subkategori sebelum mengubah format menjadi PDF saja.",
                409, "format")
        if document_format == "editor" and db.execute(
                "SELECT 1 FROM uploaded_documents d JOIN checklist_items i ON i.id=d.checklist_item_id "
                "WHERE i.catalog_document_id=? AND TRIM(d.content_html) = '' AND d.source_activity_name = '' LIMIT 1",
                (document_id,)).fetchone():
            raise ApiError(
                "Hapus unggahan file PDF pada semua subkategori sebelum mengubah format menjadi Teks Editor saja.",
                409, "format")

    updated_at = now_iso()
    db.execute(
        "UPDATE document_catalog SET name=?, description=?, kind=?, format=?, storage_folder=?, updated_at=? "
        "WHERE id=?", (name, desc, kind, document_format, folder, updated_at, document_id))
    db.execute(
        "UPDATE checklist_items SET name=?, description=?, kind=?, format=?, storage_folder=?, updated_at=? "
        "WHERE catalog_document_id=?",
        (name, desc, kind, document_format, folder, updated_at, document_id))
    subcategories = db.execute(
        "SELECT DISTINCT subcategory_id FROM checklist_items WHERE catalog_document_id=?",
        (document_id,)).fetchall()
    services.log_history(db, None, None, name, "catalog_update", user,
                         entity_type="catalog", detail=f"{kind} · {document_format}")
    db.commit()
    for row in subcategories:
        _resync_subcategory(db, row["subcategory_id"], user)
    current_app.logger.info("document_catalog.updated user_id=%s document_id=%s", user["id"], document_id)


@bp.get("/documents")
@manager_required
def list_document_catalog():
    rows = get_db().execute(
        "SELECT d.id, d.name, d.description, d.kind, d.format, d.storage_folder, "
        "d.created_at, d.updated_at, COUNT(DISTINCT i.subcategory_id) AS subcategory_count "
        "FROM document_catalog d LEFT JOIN checklist_items i ON i.catalog_document_id=d.id "
        "GROUP BY d.id ORDER BY lower(d.name), d.id"
    ).fetchall()
    return jsonify({"documents": [dict(row) for row in rows]})


@bp.post("/documents")
@manager_required
def create_document_catalog_item():
    fields = _item_fields(body())
    db = get_db()
    document_id = _create_catalog_document(db, fields)
    services.log_history(db, None, None, fields[0], "catalog_create", g.user,
                         entity_type="catalog", detail=f"{fields[2]} · {fields[3]}")
    db.commit()
    current_app.logger.info("document_catalog.created user_id=%s document_id=%s", g.user["id"], document_id)
    return jsonify({"id": document_id}), 201


@bp.put("/documents/<int:document_id>")
@manager_required
def update_document_catalog_item(document_id):
    db = get_db()
    _update_catalog_document(db, document_id, body(), g.user)
    return jsonify({"ok": True})


@bp.delete("/documents/<int:document_id>")
@manager_required
def delete_document_catalog_item(document_id):
    db = get_db()
    doc = row_or_404(db, "SELECT id, name FROM document_catalog WHERE id=?", (document_id,), "Dokumen katalog tidak ditemukan.")
    if db.execute(
            "SELECT 1 FROM checklist_items WHERE catalog_document_id=? LIMIT 1", (document_id,)).fetchone():
        raise ApiError("Lepas dokumen dari semua checklist subkategori sebelum menghapusnya.", 409)
    db.execute("DELETE FROM document_catalog WHERE id=?", (document_id,))
    services.log_history(db, None, None, doc["name"], "catalog_delete", g.user, entity_type="catalog")
    db.commit()
    current_app.logger.info("document_catalog.deleted user_id=%s document_id=%s", g.user["id"], document_id)
    return jsonify({"ok": True})


@bp.get("/subcategories/<int:sid>/checklist")
@manager_required
def get_checklist(sid):
    db = get_db()
    row_or_404(db, "SELECT 1 FROM subcategories WHERE id=?", (sid,), "Subkategori tidak ditemukan.")
    rows = db.execute(
        "SELECT id, subcategory_id, catalog_document_id, position, name, description, kind, format, storage_folder,"
        " created_at, updated_at FROM checklist_items WHERE subcategory_id=? ORDER BY position, id", (sid,)).fetchall()
    return jsonify({"items": [dict(r) for r in rows]})


@bp.post("/subcategories/<int:sid>/checklist")
@manager_required
def add_checklist_item(sid):
    db = get_db()
    sub = row_or_404(db, "SELECT s.name, c.name AS cat_name FROM subcategories s JOIN categories c ON c.id=s.category_id WHERE s.id=?",
                     (sid,), "Subkategori tidak ditemukan.")
    data = body()
    if "document_id" in data:
        document_id = to_int(data["document_id"], "Dokumen")
        if document_id <= 0:
            raise ApiError("Dokumen tidak valid.", 400, "document_id")
        document = row_or_404(
            db, "SELECT * FROM document_catalog WHERE id=?", (document_id,), "Dokumen katalog tidak ditemukan.")
    else:
        fields = _item_fields(data)
        document_id = _create_catalog_document(db, fields)
        document = {
            "id": document_id, "name": fields[0], "description": fields[1], "kind": fields[2],
            "format": fields[3], "storage_folder": fields[4],
        }
    if db.execute(
            "SELECT 1 FROM checklist_items WHERE subcategory_id=? AND catalog_document_id=?",
            (sid, document_id)).fetchone():
        raise ApiError("Dokumen sudah ada pada checklist subkategori ini.", 409, "document_id")
    pos = db.execute("SELECT COALESCE(MAX(position),0) FROM checklist_items WHERE subcategory_id=?", (sid,)).fetchone()[0] + 1
    iid = insert_id(
        db, "INSERT INTO checklist_items(subcategory_id,catalog_document_id,position,name,description,kind,format,storage_folder) "
            "VALUES (?,?,?,?,?,?,?,?)",
        (sid, document_id, pos, document["name"], document["description"], document["kind"],
         document["format"], document["storage_folder"]))
    services.log_history(db, None, iid, document["name"], "checklist_add", g.user,
                         entity_type="checklist", subcategory_name=sub["name"], category_name=sub["cat_name"])
    db.commit()
    current_app.logger.info(
        "document_catalog.assigned user_id=%s document_id=%s subcategory_id=%s",
        g.user["id"], document_id, sid)
    _resync_subcategory(db, sid, g.user)
    return jsonify({"id": iid}), 201


@bp.put("/checklist/<int:iid>")
@manager_required
def update_checklist_item(iid):
    db = get_db()
    it = row_or_404(
        db, "SELECT catalog_document_id FROM checklist_items WHERE id=?", (iid,), "Dokumen checklist tidak ditemukan.")
    _update_catalog_document(db, it["catalog_document_id"], body(), g.user)
    return jsonify({"ok": True})


@bp.delete("/checklist/<int:iid>")
@manager_required
def delete_checklist_item(iid):
    db = get_db()
    it = row_or_404(
        db, "SELECT i.*, s.name AS sub_name, c.name AS cat_name FROM checklist_items i "
            "JOIN subcategories s ON s.id=i.subcategory_id JOIN categories c ON c.id=s.category_id WHERE i.id=?",
        (iid,), "Dokumen checklist tidak ditemukan.")
    if db.execute(
            "SELECT 1 FROM uploaded_documents WHERE checklist_item_id=? LIMIT 1", (iid,)).fetchone():
        raise ApiError(
            "Dokumen masih memiliki unggahan. Hapus unggahan pada semua kegiatan sebelum melepasnya dari checklist.",
            409)
    db.execute("DELETE FROM checklist_items WHERE id=?", (iid,))
    _renumber(db, "checklist_items", "subcategory_id", it["subcategory_id"])
    services.log_history(db, None, None, it["name"], "checklist_remove", g.user,
                         entity_type="checklist", subcategory_name=it["sub_name"], category_name=it["cat_name"])
    db.commit()
    current_app.logger.info(
        "document_catalog.unassigned user_id=%s document_id=%s subcategory_id=%s",
        g.user["id"], it["catalog_document_id"], it["subcategory_id"])
    _resync_subcategory(db, it["subcategory_id"], g.user)
    return jsonify({"ok": True})


@bp.post("/checklist/<int:iid>/move")
@manager_required
def move_checklist_item(iid):
    db = get_db()
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=?", (iid,), "Dokumen checklist tidak ditemukan.")
    _move(db, "checklist_items", "subcategory_id", it["subcategory_id"], iid, body().get("direction"))
    db.commit()
    _resync_subcategory(db, it["subcategory_id"], g.user)   # urutan PDF gabungan ikut berubah
    return jsonify({"ok": True})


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


def _activity_fields(db, data, creating, current_pic_contact_id=None):
    name = text(data, "name", "Nama kegiatan", 200)
    adate = services.parse_date(data.get("activity_date"))
    end_date = services.parse_date(data.get("activity_end_date") or adate, "activity_end_date")
    if end_date < adate:
        raise ApiError("Tanggal selesai harus sama dengan atau setelah tanggal mulai.", 400, "activity_end_date")
    location = text(data, "location", "Tempat kegiatan", 200)
    notes = text(data, "notes", "Keterangan tambahan", 2000, required=False)
    raw_pic = data.get("pic_contact_id") if data.get("pic_contact_id") is not None else data.get("pic_user_id")
    pic_contact_id = to_int(raw_pic, "PIC")
    if pic_contact_id != current_pic_contact_id and not db.execute(
            "SELECT 1 FROM pic_contacts WHERE id=? AND is_active=1",
            (pic_contact_id,)).fetchone():
        raise ApiError("PIC yang dipilih tidak valid atau tidak aktif.", 400, "pic_contact_id")
    sub = None
    if creating:
        sub = to_int(data.get("subcategory_id"), "Subkategori")
        row_or_404(db, "SELECT 1 FROM subcategories WHERE id=?", (sub,), "Subkategori tidak ditemukan.")
    return name, adate, end_date, location, notes, pic_contact_id, sub


@bp.post("/activities")
@activity_creator_required
def create_activity():
    db = get_db()
    data = body()
    name, adate, end_date, location, notes, pic_contact_id, sub = _activity_fields(db, data, True)
    aid = insert_id(
        db, "INSERT INTO activities(subcategory_id,pic_contact_id,name,activity_date,"
            "activity_end_date,location,notes,created_by) VALUES (?,?,?,?,?,?,?,?)",
        (sub, pic_contact_id, name, adate, end_date, location, notes, g.user["id"]))
    db.execute("UPDATE activities SET code=? WHERE id=?", (f"KGT-{aid:06d}", aid))
    services.log_history(db, aid, None, name, "create", g.user)
    db.commit()
    return jsonify({"id": aid}), 201


@bp.put("/activities/<int:aid>")
@manager_required
def update_activity(aid):
    db = get_db()
    act = activity_for(db, aid)
    name, adate, end_date, location, notes, pic_contact_id, _ = _activity_fields(
        db, body(), False, act["pic_contact_id"])
    old_keys = []
    created_keys = []
    try:
        db.execute(
            "UPDATE activities SET name=?, activity_date=?, activity_end_date=?, location=?, notes=?, "
            "pic_contact_id=?, updated_at=? WHERE id=?",
            (name, adate, end_date, location, notes, pic_contact_id, now_iso(), aid))
        db.execute(
            "UPDATE uploaded_documents SET source_activity_name=? WHERE source_activity_id=?",
            (name, aid))
        updated_act = {
            "id": aid, "code": act["code"], "name": name,
            "activity_date": adate, "activity_end_date": end_date,
        }
        old_keys, created_keys = services.relocate_activity_documents(db, updated_act)
        services.log_history(db, aid, None, name, "update", g.user)
        db.commit()
    except StorageError as exc:
        db.rollback()
        for created in created_keys:
            services.safe_delete(created)
        current_app.logger.exception("Gagal memindahkan berkas kegiatan %s di penyimpanan", aid)
        raise ApiError(
            "Gagal memindahkan berkas ke folder baru di penyimpanan. Perubahan kegiatan dibatalkan; silakan coba lagi.",
            502,
        ) from exc
    except Exception:
        db.rollback()
        for created in created_keys:
            services.safe_delete(created)
        raise
    for old_key in old_keys:
        services.safe_delete(old_key)
    # nama/tanggal/tempat/PIC berubah atau berkas dipindahkan -> cover & nama file PDF gabungan ikut diperbarui
    cover_changed = (
        act["name"], act["activity_date"], act["activity_end_date"], act["location"], act["pic_contact_id"],
    ) != (name, adate, end_date, location, pic_contact_id)
    if cover_changed or old_keys:
        services.rebuild_merged(db, aid, g.user)
    return jsonify({"ok": True})


@bp.delete("/activities/<int:aid>")
@manager_required
def delete_activity(aid):
    db = get_db()
    act = activity_for(db, aid)
    keys = services.activity_storage_keys(db, aid)
    services.delete_storage_objects(keys)
    db.execute("DELETE FROM activities WHERE id=?", (aid,))
    services.log_history(
        db, None, None, act["name"], "delete_activity", g.user,
        entity_type="activity",
        activity_code=act["code"] or "",
        activity_name=act["name"],
        subcategory_name=act["sub_name"],
        category_name=act["cat_name"],
        detail=f"Kegiatan {act['code'] or aid} dihapus",
    )
    db.commit()
    return jsonify({"ok": True})


@bp.get("/activities/<int:aid>")
@login_required
def get_activity(aid):
    db = get_db()
    return jsonify(build_detail(db, activity_for(db, aid)))


@bp.get("/activities/<int:aid>/history")
@admin_required
def activity_history(aid):
    db = get_db()
    activity_for(db, aid)
    rows = db.execute("SELECT id, item_name, action, file_name, size_bytes, username, created_at "
                      "FROM upload_history WHERE activity_id=? ORDER BY id DESC LIMIT 200", (aid,)).fetchall()
    return jsonify({"history": [dict(r) for r in rows]})


@bp.get("/activities/<int:aid>/reusable-documents")
@login_required
def list_reusable_documents(aid):
    db = get_db()
    act = activity_for(db, aid)
    item_id = to_int(request.args.get("item_id"), "Dokumen") if request.args.get("item_id") else None
    target_item = None
    if item_id:
        target_item = row_or_404(
            db, "SELECT id, name, catalog_document_id, storage_folder FROM checklist_items "
                "WHERE id=? AND subcategory_id=?",
            (item_id, act["subcategory_id"]), "Dokumen checklist tidak ditemukan.")
    sql = (
        "SELECT d.id, d.original_name, d.size_bytes, d.page_count, d.updated_at, d.content_html, "
        "d.source_activity_id, d.source_activity_name, d.source_activity_code, d.source_item_name, "
        "a.id AS activity_id, a.code AS activity_code, a.name AS activity_name, "
        "a.activity_date, a.activity_end_date, "
        "s.id AS subcategory_id, s.name AS subcategory_name, "
        "c.id AS category_id, c.name AS category_name, "
        "i.id AS item_id, i.name AS item_name, i.catalog_document_id, i.storage_folder, "
        "sa.name AS live_source_activity_name, sa.code AS live_source_activity_code "
        "FROM uploaded_documents d "
        "JOIN activities a ON a.id=d.activity_id "
        "JOIN subcategories s ON s.id=a.subcategory_id "
        "JOIN categories c ON c.id=s.category_id "
        "JOIN checklist_items i ON i.id=d.checklist_item_id "
        "LEFT JOIN activities sa ON sa.id=d.source_activity_id "
        "WHERE d.activity_id != ? "
        "ORDER BY d.updated_at DESC, d.id DESC LIMIT 300"
    )
    rows = db.execute(sql, (aid,)).fetchall()
    target_name = (target_item["name"] or "").strip().lower() if target_item else ""
    target_folder = (target_item["storage_folder"] or "").strip().lower() if target_item else ""
    target_catalog = target_item["catalog_document_id"] if target_item else None
    docs = []
    for r in rows:
        same_doc = False
        if target_item:
            if target_catalog and r["catalog_document_id"] == target_catalog:
                same_doc = True
            elif target_folder and (r["storage_folder"] or "").strip().lower() == target_folder:
                same_doc = True
            elif target_name and (r["item_name"] or "").strip().lower() == target_name:
                same_doc = True
        reused = None
        if r["source_activity_name"] or r["source_activity_id"]:
            reused = {
                "activity_id": r["source_activity_id"],
                "activity_name": r["live_source_activity_name"] or r["source_activity_name"],
                "activity_code": r["live_source_activity_code"] or r["source_activity_code"],
                "item_name": r["source_item_name"],
            }
        docs.append({
            "id": r["id"],
            "file_name": r["original_name"],
            "size_bytes": r["size_bytes"],
            "page_count": r["page_count"],
            "updated_at": r["updated_at"],
            "source": "editor" if (r["content_html"] or "").strip() else "pdf",
            "activity_id": r["activity_id"],
            "activity_code": r["activity_code"],
            "activity_name": r["activity_name"],
            "activity_date": r["activity_date"],
            "activity_end_date": r["activity_end_date"],
            "category_id": r["category_id"],
            "category_name": r["category_name"],
            "subcategory_id": r["subcategory_id"],
            "subcategory_name": r["subcategory_name"],
            "item_id": r["item_id"],
            "item_name": r["item_name"],
            "same_document": same_doc,
            "reused_from": reused,
        })
    return jsonify({"documents": docs})


@bp.post("/activities/<int:aid>/items/<int:iid>/reuse")
@login_required
def reuse_document(aid, iid):
    db = get_db()
    act = activity_for(db, aid)
    if not can_upload(g.user):
        raise ApiError("Peran Anda tidak diizinkan mengunggah dokumen.", 403)
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=? AND subcategory_id=?",
                    (iid, act["subcategory_id"]), "Dokumen checklist tidak ditemukan.")
    payload = body()
    source_doc_id = to_int(payload.get("source_document_id"), "Dokumen sumber")
    if source_doc_id <= 0:
        raise ApiError("Dokumen sumber tidak valid.", 400, "source_document_id")
    src = row_or_404(
        db,
        "SELECT d.*, a.name AS activity_name, a.code AS activity_code, i.name AS item_name "
        "FROM uploaded_documents d "
        "JOIN activities a ON a.id=d.activity_id "
        "JOIN checklist_items i ON i.id=d.checklist_item_id "
        "WHERE d.id=?",
        (source_doc_id,), "Dokumen arsip tidak ditemukan.")
    if src["activity_id"] == aid:
        raise ApiError("Pilih dokumen dari kegiatan lain.", 400, "source_document_id")
    shared_key = services.document_storage_key(src["activity_id"], src["stored_name"])
    if not get_storage().exists(shared_key):
        raise ApiError("File dokumen arsip tidak ditemukan di penyimpanan.", 404)

    existing = db.execute("SELECT * FROM uploaded_documents WHERE activity_id=? AND checklist_item_id=?",
                          (aid, iid)).fetchone()
    src_code = src["activity_code"] or f"KGT-{src['activity_id']:06d}"
    source_label = f"{src['activity_name']} ({src_code})"
    history_file = f"{src['original_name']} · Salinan dari {source_label}"
    pruned_keys = []
    try:
        ts = now_iso()
        if existing:
            db.execute(
                "UPDATE uploaded_documents SET original_name=?, stored_name=?, size_bytes=?, page_count=?, sha256=?,"
                " content_html='', editor_layout='{}',"
                " source_activity_id=?, source_activity_name=?, source_activity_code=?, source_item_name=?,"
                " uploaded_by=?, uploaded_by_name=?, uploaded_at=?, updated_at=? WHERE id=?",
                (src["original_name"], shared_key, src["size_bytes"], src["page_count"], src["sha256"],
                 src["activity_id"], src["activity_name"], src_code, src["item_name"],
                 g.user["id"], g.user["full_name"], ts, ts, existing["id"]))
        else:
            db.execute(
                "INSERT INTO uploaded_documents(activity_id,checklist_item_id,original_name,stored_name,size_bytes,"
                "page_count,sha256,content_html,editor_layout,source_activity_id,source_activity_name,"
                "source_activity_code,source_item_name,uploaded_by,uploaded_by_name,uploaded_at,updated_at) "
                "VALUES (?,?,?,?,?,?,?,'','{}',?,?,?,?,?,?,?,?)",
                (aid, iid, src["original_name"], shared_key, src["size_bytes"], src["page_count"], src["sha256"],
                 src["activity_id"], src["activity_name"], src_code, src["item_name"],
                 g.user["id"], g.user["full_name"], ts, ts))
        services.log_history(db, aid, iid, it["name"], "reuse", g.user, history_file, src["size_bytes"])
        if existing:
            old_images = services.editor_image_ids_in_html(existing["content_html"])
            if old_images:
                pruned_keys = services.prune_editor_images(db, old_images)
        db.commit()
    except Exception:
        db.rollback()
        raise
    if existing and not services.stored_document_key_in_use(db, aid, existing["stored_name"]):
        services.safe_delete(services.document_storage_key(aid, existing["stored_name"]))
    for pruned in pruned_keys:
        services.safe_delete(pruned)
    result = services.rebuild_merged(db, aid, g.user)
    detail = build_detail(db, activity_for(db, aid))
    detail["merge_error"] = result["error"]
    detail["action"] = "reuse"
    return jsonify(detail), 200 if existing else 201


@bp.post("/activities/<int:aid>/items/<int:iid>/document")
@login_required
def upload_document(aid, iid):
    db = get_db()
    act = activity_for(db, aid)
    if not can_upload(g.user):
        raise ApiError("Peran Anda tidak diizinkan mengunggah dokumen.", 403)
    it = row_or_404(db, "SELECT * FROM checklist_items WHERE id=? AND subcategory_id=?",
                    (iid, act["subcategory_id"]), "Dokumen checklist tidak ditemukan.")
    if it["format"] not in ("pdf", "both"):
        raise ApiError("Item ini hanya menggunakan format Editor Teks.", 400, "file")
    mb, max_bytes = services.get_max_upload_bytes(db)
    data, pages, original = services.read_and_validate_pdf(request.files.get("file"), max_bytes, mb)

    key = services.new_document_key(act, it, original)
    existing = db.execute("SELECT * FROM uploaded_documents WHERE activity_id=? AND checklist_item_id=?",
                          (aid, iid)).fetchone()
    pruned_keys = []
    try:
        get_storage().put(key, data, "application/pdf",
                          metadata=services.document_metadata(act, it, original, g.user))
        ts = now_iso()
        if existing:
            db.execute(
                "UPDATE uploaded_documents SET original_name=?, stored_name=?, size_bytes=?, page_count=?, sha256=?,"
                " content_html='', editor_layout='{}',"
                " source_activity_id=NULL, source_activity_name='', source_activity_code='', source_item_name='',"
                " uploaded_by=?, uploaded_by_name=?, uploaded_at=?, updated_at=? WHERE id=?",
                (original, key, len(data), pages, services.sha256_hex(data), g.user["id"],
                 g.user["full_name"], ts, ts, existing["id"]))
        else:
            db.execute(
                "INSERT INTO uploaded_documents(activity_id,checklist_item_id,original_name,stored_name,size_bytes,"
                "page_count,sha256,uploaded_by,uploaded_by_name,uploaded_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (aid, iid, original, key, len(data), pages, services.sha256_hex(data), g.user["id"],
                 g.user["full_name"], ts, ts))
        action = "replace" if existing else "upload"
        services.log_history(db, aid, iid, it["name"], action, g.user, original, len(data))
        if existing:
            old_images = services.editor_image_ids_in_html(existing["content_html"])
            if old_images:
                pruned_keys = services.prune_editor_images(db, old_images)
        db.commit()
    except Exception:
        db.rollback()
        services.safe_delete(key)
        raise
    if existing and not services.stored_document_key_in_use(db, aid, existing["stored_name"]):
        services.safe_delete(services.document_storage_key(aid, existing["stored_name"]))
    for pruned in pruned_keys:
        services.safe_delete(pruned)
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
    if it["format"] not in ("editor", "both"):
        raise ApiError("Item ini hanya menggunakan format PDF.", 400, "content_html")
    request.max_content_length = MAX_EDITOR_REQUEST_BYTES
    payload = body()
    raw_content = payload.get("content_html")
    if not isinstance(raw_content, str):
        raise ApiError("Isi dokumen tidak valid.", 400, "content_html")
    if len(raw_content) > MAX_EDITOR_HTML_CHARS:
        raise ApiError(f"Isi dokumen maksimal {MAX_EDITOR_HTML_CHARS} karakter.", 400, "content_html")
    layout = services.normalize_editor_layout(payload.get("layout", {}))
    created_image_keys = []
    try:
        content_html = services.sanitize_editor_html(raw_content, activity_id=aid, db=db, user=g.user,
                                                     created_keys=created_image_keys)
        data, pages = services.render_editor_pdf(content_html, it["name"], layout, db=db)
    except Exception:
        db.rollback()
        for created in created_image_keys:
            services.safe_delete(created)
        raise
    layout_json = json.dumps(layout, separators=(",", ":"))
    original = re.sub(r"[\x00-\x1f/\\]", "_", it["name"]).strip()[:180] or "Dokumen"
    original += ".pdf"
    key = services.new_document_key(act, it, original)
    existing = db.execute("SELECT * FROM uploaded_documents WHERE activity_id=? AND checklist_item_id=?",
                          (aid, iid)).fetchone()
    pruned_keys = []
    try:
        get_storage().put(key, data, "application/pdf",
                          metadata=services.document_metadata(act, it, original, g.user))
        ts = now_iso()
        if existing:
            db.execute(
                "UPDATE uploaded_documents SET original_name=?, stored_name=?, size_bytes=?, page_count=?, sha256=?,"
                " content_html=?, editor_layout=?,"
                " source_activity_id=NULL, source_activity_name='', source_activity_code='', source_item_name='',"
                " uploaded_by=?, uploaded_by_name=?, uploaded_at=?, updated_at=? WHERE id=?",
                (original, key, len(data), pages, services.sha256_hex(data), content_html, layout_json,
                 g.user["id"], g.user["full_name"], ts, ts, existing["id"]))
        else:
            db.execute(
                "INSERT INTO uploaded_documents(activity_id,checklist_item_id,original_name,stored_name,size_bytes,"
                "page_count,sha256,content_html,editor_layout,uploaded_by,uploaded_by_name,uploaded_at,updated_at) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (aid, iid, original, key, len(data), pages, services.sha256_hex(data), content_html, layout_json,
                 g.user["id"], g.user["full_name"], ts, ts))
        action = "replace" if existing else "upload"
        services.log_history(db, aid, iid, it["name"], action, g.user, original, len(data))
        if existing:
            old_images = services.editor_image_ids_in_html(existing["content_html"])
            new_images = services.editor_image_ids_in_html(content_html)
            pruned_keys = services.prune_editor_images(db, old_images - new_images)
        db.commit()
    except Exception:
        db.rollback()
        services.safe_delete(key)
        for created in created_image_keys:
            services.safe_delete(created)
        raise
    if existing and not services.stored_document_key_in_use(db, aid, existing["stored_name"]):
        services.safe_delete(services.document_storage_key(aid, existing["stored_name"]))
    for pruned in pruned_keys:
        services.safe_delete(pruned)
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
    image_ids = services.editor_image_ids_in_html(d["content_html"])
    try:
        db.execute("DELETE FROM uploaded_documents WHERE id=?", (d["id"],))
        services.log_history(db, aid, iid, d["item_name"], "delete", g.user, d["original_name"], d["size_bytes"])
        pruned_keys = services.prune_editor_images(db, image_ids)
        keys = list(pruned_keys)
        if not services.stored_document_key_in_use(db, aid, d["stored_name"]):
            keys.insert(0, services.document_storage_key(aid, d["stored_name"]))
        services.delete_storage_objects(keys)
        db.commit()
    except Exception:
        db.rollback()
        raise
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
    if d["format"] not in ("editor", "both") or not (d["content_html"] or "").strip():
        raise ApiError("Dokumen ini tidak memiliki isi Editor Teks.", 404)
    return jsonify({"content_html": d["content_html"],
                    "layout": services.editor_layout_from_json(d["editor_layout"])})


@bp.post("/activities/<int:aid>/editor-images")
@login_required
def upload_editor_image(aid):
    """Unggah gambar editor ke R2 (Folder 1 - Editor Teks)."""
    db = get_db()
    activity_for(db, aid)
    if not can_upload(g.user):
        raise ApiError("Peran Anda tidak diizinkan mengunggah gambar.", 403)
    request.max_content_length = services.MAX_EDITOR_IMAGE_BYTES + 1024 * 1024
    data, mime, width, height, original = services.read_editor_image(request.files.get("file"))
    stored = services.store_editor_image(db, aid, data, mime, width, height, original, g.user)
    db.commit()
    return jsonify({
        "id": stored["id"], "url": f"/api/editor-images/{stored['id']}", "mime": mime,
        "size_bytes": len(data), "width": width, "height": height, "original_name": original,
    }), 201


@bp.get("/editor-images/<int:image_id>")
@login_required
def get_editor_image(image_id):
    db = get_db()
    img = row_or_404(db, "SELECT activity_id, object_key, mime, original_name FROM editor_images WHERE id=?",
                     (image_id,), "Gambar tidak ditemukan.")
    activity_for(db, img["activity_id"])
    try:
        data = get_storage().get(img["object_key"])
    except StorageObjectNotFound:
        raise ApiError("Gambar tidak ditemukan di penyimpanan.", 404)
    resp = send_file(io.BytesIO(data), mimetype=img["mime"], conditional=True, max_age=3600,
                     download_name=img["original_name"] or f"gambar-{image_id}")
    resp.headers["Cache-Control"] = "private, max-age=3600"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


def _send_pdf(data, name, download):
    safe_name = re.sub(r'[\r\n"\\/]', "_", name)
    resp = send_file(io.BytesIO(data), mimetype="application/pdf", as_attachment=download, download_name=safe_name,
                     conditional=True, max_age=0)
    resp.headers["Cache-Control"] = "private, no-store"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.get("/documents/<int:doc_id>/file")
@login_required
def get_document_file(doc_id):
    db = get_db()
    d = row_or_404(db, "SELECT * FROM uploaded_documents WHERE id=?", (doc_id,), "Dokumen tidak ditemukan.")
    activity_for(db, d["activity_id"])
    key = services.document_storage_key(d["activity_id"], d["stored_name"])
    try:
        data = get_storage().get(key)
    except StorageObjectNotFound:
        raise ApiError("File tidak ditemukan di penyimpanan.", 404)
    return _send_pdf(data, d["original_name"], request.args.get("download") == "1")


@bp.get("/activities/<int:aid>/merged")
@login_required
def get_merged(aid):
    db = get_db()
    activity_for(db, aid)
    m = db.execute("SELECT * FROM merged_results WHERE activity_id=?", (aid,)).fetchone()
    if not m or not m["is_valid"] or not m["stored_name"]:
        raise ApiError("Dokumen belum lengkap. Lengkapi seluruh dokumen wajib untuk membuat PDF gabungan.", 409)
    try:
        data = get_storage().get(services.merged_storage_key(m["stored_name"]))
    except StorageObjectNotFound:
        raise ApiError("File PDF gabungan tidak ditemukan di penyimpanan. Muat ulang kegiatan untuk membuatnya kembali.", 404)
    return _send_pdf(data, m["file_name"], request.args.get("inline") != "1")
