"""Autentikasi (sesi + hash password), CSRF, dan RBAC."""
import secrets
import time
from functools import wraps

from flask import g, request, session

from .db import get_db
from .errors import ApiError

# Pembatasan percobaan login: maksimal MAX_FAILS gagal dalam WINDOW detik per (IP, username)
MAX_FAILS = 5
WINDOW = 600
_fails = {}


def _rate_key(username):
    return (request.remote_addr or "?", (username or "").lower())


def check_login_allowed(username):
    k = _rate_key(username)
    now = time.time()
    _fails[k] = [t for t in _fails.get(k, []) if now - t < WINDOW]
    if len(_fails[k]) >= MAX_FAILS:
        raise ApiError("Terlalu banyak percobaan login gagal. Coba lagi dalam beberapa menit.", 429)


def record_login_failure(username):
    _fails.setdefault(_rate_key(username), []).append(time.time())


def clear_login_failures(username):
    _fails.pop(_rate_key(username), None)


def reset_rate_limits():  # dipakai pengujian
    _fails.clear()


def user_dict(row):
    return {"id": row["id"], "username": row["username"], "full_name": row["full_name"],
            "role": row["role_name"], "role_label": row["role_label"], "is_active": bool(row["is_active"])}


def load_user():
    """Muat pengguna dari sesi; dicek ulang ke database tiap request (akun nonaktif langsung ditolak)."""
    if "user" in g:
        return g.user
    g.user = None
    uid = session.get("uid")
    if uid:
        if session.permanent:
            session.permanent = False
        row = get_db().execute(
            "SELECT u.*, r.name AS role_name, r.label AS role_label FROM users u JOIN roles r ON r.id=u.role_id "
            "WHERE u.id=? AND u.is_active=1", (uid,)).fetchone()
        if row:
            g.user = user_dict(row)
        else:
            session.clear()
    return g.user


def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


def verify_csrf():
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    sent = request.headers.get("X-CSRF-Token", "")
    expected = session.get("csrf", "")
    if not expected or not secrets.compare_digest(sent, expected):
        raise ApiError("Sesi keamanan tidak valid. Muat ulang halaman lalu coba lagi.", 403)


def login_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if load_user() is None:
            raise ApiError("Silakan login terlebih dahulu.", 401)
        return fn(*a, **kw)
    return wrapper


def role_required(*roles):
    def deco(fn):
        @wraps(fn)
        @login_required
        def wrapper(*a, **kw):
            if g.user["role"] not in roles:
                raise ApiError("Anda tidak memiliki hak akses untuk tindakan ini.", 403)
            return fn(*a, **kw)
        return wrapper
    return deco


ALL_ROLES = ("admin", "pic", "operator")
WEB_MANAGEABLE_ROLES = ("pic", "operator")
PIC_ASSIGNABLE_ROLES = ("admin", "pic")

admin_required = role_required("admin")
manager_required = role_required("admin", "pic")
activity_creator_required = role_required("admin", "pic", "operator")


def can_access_activity(db, user, activity_id):
    return user["role"] in ALL_ROLES


def can_manage_activities(user):
    return user["role"] in PIC_ASSIGNABLE_ROLES


def can_view_history(user):
    return user["role"] == "admin"


def can_upload(user):
    return user["role"] in ALL_ROLES


def can_delete_document(user):
    return user["role"] in ALL_ROLES and can_upload(user)
