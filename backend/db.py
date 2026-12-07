"""Koneksi SQLite, inisialisasi skema, dan seed data awal dari Referensi."""
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from flask import current_app, g
from werkzeug.security import generate_password_hash

from . import seed_data


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def connect(path):
    conn = sqlite3.connect(str(path), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def get_db():
    if "db" not in g:
        g.db = connect(current_app.config["DATABASE"])
    return g.db


def close_db(_exc=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db(app):
    """Buat skema (idempotent) dan isi data awal bila masih kosong."""
    cfg = app.config
    Path(cfg["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    (Path(cfg["STORAGE_DIR"]) / "uploads").mkdir(parents=True, exist_ok=True)
    (Path(cfg["STORAGE_DIR"]) / "merged").mkdir(parents=True, exist_ok=True)

    conn = connect(cfg["DATABASE"])
    try:
        conn.executescript((Path(__file__).parent / "schema.sql").read_text(encoding="utf-8"))
        _migrate(conn)
        _seed(conn, cfg)
        conn.commit()
    finally:
        conn.close()


def _migrate(conn):
    role_model = conn.execute(
        "SELECT value FROM app_settings WHERE key='role_model_version'").fetchone()
    legacy_operator = conn.execute("SELECT id FROM roles WHERE name='operator'").fetchone()
    if role_model is None and legacy_operator:
        legacy_count = conn.execute(
            "SELECT COUNT(*) FROM users WHERE role_id=?", (legacy_operator["id"],)).fetchone()[0]
        if legacy_count:
            raise RuntimeError(
                "Legacy Operator accounts need manual review before this database can be upgraded. "
                "Back up the database, assign legacy Admin/PIC accounts to their intended roles, then set "
                "app_settings.role_model_version to 2 before restarting ARSITA. Remaining Operator accounts "
                "will receive the new Operator permissions."
            )

    old_user = conn.execute("SELECT id FROM roles WHERE name='user'").fetchone()
    operator = conn.execute("SELECT id FROM roles WHERE name='operator'").fetchone()
    if old_user:
        if operator:
            conn.execute("UPDATE users SET role_id=? WHERE role_id=?", (operator["id"], old_user["id"]))
            conn.execute("DELETE FROM roles WHERE id=?", (old_user["id"],))
        else:
            conn.execute("UPDATE roles SET name='operator', label='Operator' WHERE id=?", (old_user["id"],))
    for name, label in (("admin", "Admin"), ("pic", "PIC"), ("operator", "Operator")):
        conn.execute("INSERT OR IGNORE INTO roles(name,label) VALUES (?,?)", (name, label))
        conn.execute("UPDATE roles SET label=? WHERE name=?", (label, name))
    conn.execute(
        "INSERT OR REPLACE INTO app_settings(key,value) VALUES ('role_model_version','2')"
    )

    columns = {row["name"] for row in conn.execute("PRAGMA table_info(activities)")}
    if "activity_end_date" not in columns:
        conn.execute("ALTER TABLE activities ADD COLUMN activity_end_date TEXT NOT NULL DEFAULT ''")
    conn.execute(
        "UPDATE activities SET activity_end_date=activity_date "
        "WHERE activity_end_date IS NULL OR activity_end_date=''"
    )
    item_columns = {row["name"] for row in conn.execute("PRAGMA table_info(checklist_items)")}
    if "format" not in item_columns:
        conn.execute("ALTER TABLE checklist_items ADD COLUMN format TEXT NOT NULL DEFAULT 'pdf'")
    document_columns = {row["name"] for row in conn.execute("PRAGMA table_info(uploaded_documents)")}
    if "content_html" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN content_html TEXT NOT NULL DEFAULT ''")
    if "editor_layout" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN editor_layout TEXT NOT NULL DEFAULT '{}'")
    conn.execute(
        "DELETE FROM subcategories "
        "WHERE is_default=1 "
        "AND EXISTS (SELECT 1 FROM subcategories explicit "
        "            WHERE explicit.category_id=subcategories.category_id AND explicit.is_default=0) "
        "AND NOT EXISTS (SELECT 1 FROM activities WHERE activities.subcategory_id=subcategories.id) "
        "AND NOT EXISTS (SELECT 1 FROM checklist_items WHERE checklist_items.subcategory_id=subcategories.id)"
    )
    conn.execute("UPDATE app_settings SET value='10' WHERE key='max_upload_mb'")

    category_columns = {row["name"] for row in conn.execute("PRAGMA table_info(categories)")}
    if "icon_key" not in category_columns:
        conn.execute("ALTER TABLE categories ADD COLUMN icon_key TEXT")

    for item in conn.execute(
            "SELECT id, description, condition_key, kind FROM checklist_items "
            "WHERE kind='kondisional' OR condition_key IS NOT NULL").fetchall():
        description = item["description"] or ""
        if item["condition_key"]:
            condition = conn.execute(
                "SELECT description FROM conditions WHERE key=?", (item["condition_key"],)).fetchone()
            if condition and condition["description"] and condition["description"] not in description:
                description = f"{description.rstrip()} {condition['description']}".strip()
        conn.execute(
            "UPDATE checklist_items SET description=?, kind=?, condition_key=NULL WHERE id=?",
            (description, "opsional" if item["kind"] == "kondisional" else item["kind"], item["id"]))
    conn.execute("DELETE FROM activity_conditions")
    conn.execute("DELETE FROM conditions")


def _seed(conn, cfg):
    # Akun awal (hanya bila belum ada pengguna sama sekali)
    if conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
        role_id = conn.execute("SELECT id FROM roles WHERE name='admin'").fetchone()[0]
        conn.execute(
            "INSERT INTO users(username,password_hash,full_name,role_id) VALUES (?,?,?,?)",
            (cfg["SEED_ADMIN_USERNAME"], generate_password_hash(cfg["SEED_ADMIN_PASSWORD"]),
             "Administrator", role_id))

    conn.execute("INSERT OR IGNORE INTO app_settings(key,value) VALUES ('max_upload_mb', ?)",
                 (str(cfg["DEFAULT_MAX_UPLOAD_MB"]),))

    if conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0] == 0:
        for cpos, cat in enumerate(seed_data.CATEGORIES, 1):
            cid = conn.execute("INSERT INTO categories(code,name,position) VALUES (?,?,?)",
                               (cat["code"], cat["name"], cpos)).lastrowid
            for spos, (sname, items) in enumerate(cat["subs"], 1):
                is_default = sname is None
                sid = conn.execute(
                    "INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,?,?)",
                    (cid, cat["name"] if is_default else sname, spos, 1 if is_default else 0)).lastrowid
                for ipos, it in enumerate(items, 1):
                    conn.execute(
                        "INSERT INTO checklist_items(subcategory_id,position,name,description,kind)"
                        " VALUES (?,?,?,?,?)",
                        (sid, ipos, it["name"], it["description"], it["kind"]))
