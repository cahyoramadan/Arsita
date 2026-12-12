"""Koneksi SQLite, inisialisasi skema, dan seed data awal dari Referensi."""
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from flask import current_app, g
from werkzeug.security import generate_password_hash

from . import folders, seed_data


class _PostgresRow(dict):
    def __getitem__(self, key):
        if isinstance(key, int):
            return tuple(self.values())[key]
        return super().__getitem__(key)


class _PostgresCursor:
    def __init__(self, cursor):
        self._cursor = cursor

    def execute(self, sql, args=()):
        self._cursor.execute(sql.replace("?", "%s"), args)
        return self

    def fetchone(self):
        row = self._cursor.fetchone()
        return _PostgresRow(row) if row is not None else None

    def fetchall(self):
        return [_PostgresRow(row) for row in self._cursor.fetchall()]

    def __iter__(self):
        for row in self._cursor:
            yield _PostgresRow(row)


class _PostgresConnection:
    is_postgres = True

    def __init__(self, connection):
        self._connection = connection

    def execute(self, sql, args=()):
        cursor = _PostgresCursor(self._connection.cursor())
        return cursor.execute(sql, args)

    def executemany(self, sql, args):
        cursor = self._connection.cursor()
        cursor.executemany(sql.replace("?", "%s"), args)
        return _PostgresCursor(cursor)

    def executescript(self, script):
        for statement in script.split(";"):
            if statement.strip():
                self.execute(statement)

    def commit(self):
        self._connection.commit()

    def rollback(self):
        self._connection.rollback()

    def close(self):
        self._connection.close()


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def connect(path):
    if str(path).startswith(("postgresql://", "postgres://")):
        import psycopg
        from psycopg.rows import dict_row

        return _PostgresConnection(psycopg.connect(str(path), row_factory=dict_row))
    conn = sqlite3.connect(str(path), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def insert_id(conn, sql, args=()):
    row = conn.execute(sql + " RETURNING id", args).fetchone()
    if row is None:
        raise RuntimeError("Database insert did not return an ID.")
    return row["id"]


def get_db():
    if "db" not in g:
        g.db = connect(current_app.config.get("DATABASE_URL") or current_app.config["DATABASE"])
    return g.db


def close_db(_exc=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db(app):
    """Buat skema (idempotent) dan isi data awal bila masih kosong."""
    cfg = app.config
    database = cfg.get("DATABASE_URL") or cfg["DATABASE"]
    if not cfg.get("DATABASE_URL"):
        Path(cfg["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    (Path(cfg["STORAGE_DIR"]) / "uploads").mkdir(parents=True, exist_ok=True)
    (Path(cfg["STORAGE_DIR"]) / "merged").mkdir(parents=True, exist_ok=True)

    conn = connect(database)
    try:
        postgres = getattr(conn, "is_postgres", False)
        schema_name = "schema_postgres.sql" if postgres else "schema.sql"
        conn.executescript((Path(__file__).parent / schema_name).read_text(encoding="utf-8"))
        if postgres:
            _migrate_postgres(conn)
        else:
            _migrate(conn)
        _seed(conn, cfg)
        _ensure_activity_pic_contacts(conn, postgres=postgres)
        _ensure_audit_history_schema(conn, postgres=postgres)
        _backfill_storage_folders(conn)
        _backfill_document_catalog(conn)
        conn.commit()
    finally:
        conn.close()


def _migrate_postgres(conn):
    for sql in (
        "ALTER TABLE activities ADD COLUMN IF NOT EXISTS activity_end_date TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE activities ADD COLUMN IF NOT EXISTS assigned_operator_id BIGINT REFERENCES users(id) ON DELETE SET NULL",
        "ALTER TABLE activities ADD COLUMN IF NOT EXISTS pic_contact_id BIGINT REFERENCES pic_contacts(id) ON DELETE SET NULL",
        "ALTER TABLE activities ADD COLUMN IF NOT EXISTS pic_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT",
        "ALTER TABLE categories ADD COLUMN IF NOT EXISTS icon_key TEXT",
        "ALTER TABLE checklist_items ADD COLUMN IF NOT EXISTS format TEXT NOT NULL DEFAULT 'pdf'",
        "ALTER TABLE checklist_items ADD COLUMN IF NOT EXISTS storage_folder TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE checklist_items ADD COLUMN IF NOT EXISTS catalog_document_id BIGINT "
        "REFERENCES document_catalog(id) ON DELETE RESTRICT",
        "ALTER TABLE uploaded_documents ADD COLUMN IF NOT EXISTS content_html TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE uploaded_documents ADD COLUMN IF NOT EXISTS editor_layout TEXT NOT NULL DEFAULT '{}'",
        "ALTER TABLE uploaded_documents ADD COLUMN IF NOT EXISTS source_activity_id BIGINT REFERENCES activities(id) ON DELETE SET NULL",
        "ALTER TABLE uploaded_documents ADD COLUMN IF NOT EXISTS source_activity_name TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE uploaded_documents ADD COLUMN IF NOT EXISTS source_activity_code TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE uploaded_documents ADD COLUMN IF NOT EXISTS source_item_name TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE uploaded_documents ADD COLUMN IF NOT EXISTS uploaded_by_name TEXT NOT NULL DEFAULT ''",
    ):
        conn.execute(sql)
    _ensure_postgres_format_checks(conn)
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_items_sub_catalog "
        "ON checklist_items(subcategory_id, catalog_document_id)"
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_operator ON activities(assigned_operator_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_pic ON activities(pic_contact_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_pic_user ON activities(pic_user_id)")
    conn.execute("ALTER TABLE activities ALTER COLUMN assigned_operator_id DROP NOT NULL")
    conn.execute("ALTER TABLE activities ALTER COLUMN pic_user_id DROP NOT NULL")
    conn.execute(
        "UPDATE activities SET activity_end_date=activity_date "
        "WHERE activity_end_date IS NULL OR activity_end_date=''"
    )
    for name, label in (("admin", "Admin"), ("operator", "Operator")):
        conn.execute(
            "INSERT INTO roles(name,label) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET label=excluded.label",
            (name, label),
        )
    conn.execute(
        "INSERT INTO app_settings(key,value) VALUES ('max_upload_mb',?) ON CONFLICT(key) DO NOTHING",
        ("10",),
    )


def _migrate(conn):
    role_model = conn.execute(
        "SELECT value FROM app_settings WHERE key='role_model_version'").fetchone()
    tables = {row["name"] for row in conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table'")}
    activity_columns = {row["name"] for row in conn.execute("PRAGMA table_info(activities)")}
    assignments = {}
    pic_assignments = {}
    legacy_pic_ids = {}

    if not role_model or role_model["value"] not in ("3", "4", "5"):
        if "activity_pics" in tables:
            for row in conn.execute(
                    "SELECT ap.activity_id, ap.user_id FROM activity_pics ap"):
                pic_assignments.setdefault(row["activity_id"], []).append(row["user_id"])
        if "activity_users" in tables:
            for row in conn.execute(
                    "SELECT au.activity_id, au.user_id FROM activity_users au"):
                user = conn.execute(
                    "SELECT r.name AS role_name FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?",
                    (row["user_id"],)).fetchone()
                if user and user["role_name"] in ("operator", "user"):
                    assignments.setdefault(row["activity_id"], []).append(row["user_id"])

        errors = []
        for activity in conn.execute("SELECT id, code FROM activities"):
            aid = activity["id"]
            existing_pic_user = None
            if "pic_user_id" in activity_columns:
                existing_pic_user = conn.execute(
                    "SELECT pic_user_id FROM activities WHERE id=?", (aid,)).fetchone()[0]
            if existing_pic_user and not conn.execute(
                    "SELECT 1 FROM users WHERE id=?", (existing_pic_user,)).fetchone():
                errors.append(f"{activity['code'] or aid}: PIC account reference is invalid")
            existing_pic = existing_pic_user
            if not existing_pic and "pic_contact_id" in activity_columns:
                existing_pic = conn.execute(
                    "SELECT pic_contact_id FROM activities WHERE id=?", (aid,)).fetchone()[0]
                if existing_pic and not conn.execute(
                        "SELECT 1 FROM pic_contacts WHERE id=?", (existing_pic,)).fetchone():
                    errors.append(f"{activity['code'] or aid}: PIC contact reference is invalid")
            if not existing_pic:
                pic_ids = pic_assignments.get(aid, [])
                if len(pic_ids) != 1:
                    errors.append(f"{activity['code'] or aid}: perlu tepat satu PIC lama (ditemukan {len(pic_ids)})")
                else:
                    pic_user = conn.execute(
                        "SELECT u.id, u.full_name, r.name AS role_name FROM users u "
                        "JOIN roles r ON r.id=u.role_id WHERE u.id=?", (pic_ids[0],)).fetchone()
                    if not pic_user or pic_user["role_name"] not in ("admin", "pic"):
                        errors.append(f"{activity['code'] or aid}: PIC lama tidak valid")
                    else:
                        legacy_pic_ids[pic_user["id"]] = pic_user["full_name"]

            assigned = None
            if "assigned_operator_id" in activity_columns:
                assigned = conn.execute(
                    "SELECT assigned_operator_id FROM activities WHERE id=?", (aid,)).fetchone()[0]
            if not assigned:
                operator_ids = sorted(set(assignments.get(aid, [])))
                if len(operator_ids) != 1:
                    errors.append(f"{activity['code'] or aid}: perlu tepat satu Operator yang ditugaskan "
                                  f"(ditemukan {len(operator_ids)})")
                else:
                    assigned = operator_ids[0]
            if assigned:
                operator = conn.execute(
                    "SELECT r.name AS role_name FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?",
                    (assigned,)).fetchone()
                if not operator or operator["role_name"] not in ("operator", "user"):
                    errors.append(f"{activity['code'] or aid}: penugasan Operator tidak valid")
                else:
                    assignments[aid] = [assigned]

        if errors:
            raise RuntimeError(
                "Migrasi memerlukan pemetaan manual sebelum aplikasi dapat berjalan. "
                "Cadangkan database, tetapkan tepat satu PIC dan satu Operator pada setiap kegiatan "
                "yang tercantum, lalu jalankan ulang. Rincian: " + "; ".join(errors[:20])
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
            conn.execute(
                "INSERT INTO roles(name,label) VALUES (?,?) ON CONFLICT(name) DO NOTHING", (name, label))
            conn.execute("UPDATE roles SET label=? WHERE name=?", (label, name))

        for row in conn.execute(
                "SELECT u.id, u.full_name FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='pic'"):
            legacy_pic_ids.setdefault(row["id"], row["full_name"])
        if "assigned_operator_id" not in activity_columns:
            conn.execute("ALTER TABLE activities ADD COLUMN assigned_operator_id INTEGER REFERENCES users(id)")
        if "pic_contact_id" not in activity_columns:
            conn.execute("ALTER TABLE activities ADD COLUMN pic_contact_id INTEGER REFERENCES pic_contacts(id)")
        if "pic_user_id" not in activity_columns:
            conn.execute("ALTER TABLE activities ADD COLUMN pic_user_id INTEGER REFERENCES users(id) ON DELETE RESTRICT")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_operator ON activities(assigned_operator_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_pic ON activities(pic_contact_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_pic_user ON activities(pic_user_id)")

        for activity in conn.execute("SELECT id, code FROM activities").fetchall():
            aid = activity["id"]
            if aid in pic_assignments and pic_assignments[aid]:
                conn.execute("UPDATE activities SET pic_user_id=? WHERE id=? AND pic_user_id IS NULL",
                             (pic_assignments[aid][0], aid))
            if aid in assignments and assignments[aid]:
                conn.execute("UPDATE activities SET assigned_operator_id=? WHERE id=?",
                             (assignments[aid][0], aid))

        document_columns = {row["name"] for row in conn.execute("PRAGMA table_info(uploaded_documents)")}
        if "uploaded_by_name" not in document_columns:
            conn.execute("ALTER TABLE uploaded_documents ADD COLUMN uploaded_by_name TEXT NOT NULL DEFAULT ''")
        if "activity_users" in tables:
            conn.execute("DELETE FROM activity_users")
        if "activity_pics" in tables:
            conn.execute("DELETE FROM activity_pics")

    for name, label in (("admin", "Admin"), ("operator", "Operator")):
        conn.execute("INSERT INTO roles(name,label) VALUES (?,?) ON CONFLICT(name) DO NOTHING", (name, label))
        conn.execute("UPDATE roles SET label=? WHERE name=?", (label, name))
    activity_columns = {row["name"] for row in conn.execute("PRAGMA table_info(activities)")}
    if "pic_contact_id" not in activity_columns:
        conn.execute("ALTER TABLE activities ADD COLUMN pic_contact_id INTEGER REFERENCES pic_contacts(id)")
    if "pic_user_id" not in activity_columns:
        conn.execute("ALTER TABLE activities ADD COLUMN pic_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_pic ON activities(pic_contact_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_activities_pic_user ON activities(pic_user_id)")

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
    if "storage_folder" not in item_columns:
        conn.execute("ALTER TABLE checklist_items ADD COLUMN storage_folder TEXT NOT NULL DEFAULT ''")
    if "catalog_document_id" not in item_columns:
        conn.execute(
            "ALTER TABLE checklist_items ADD COLUMN catalog_document_id INTEGER "
            "REFERENCES document_catalog(id) ON DELETE RESTRICT"
        )
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_items_sub_catalog "
        "ON checklist_items(subcategory_id, catalog_document_id)"
    )
    _ensure_sqlite_format_checks(conn)
    document_columns = {row["name"] for row in conn.execute("PRAGMA table_info(uploaded_documents)")}
    if "content_html" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN content_html TEXT NOT NULL DEFAULT ''")
    if "editor_layout" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN editor_layout TEXT NOT NULL DEFAULT '{}'")
    if "source_activity_id" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN source_activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL")
    if "source_activity_name" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN source_activity_name TEXT NOT NULL DEFAULT ''")
    if "source_activity_code" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN source_activity_code TEXT NOT NULL DEFAULT ''")
    if "source_item_name" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN source_item_name TEXT NOT NULL DEFAULT ''")
    if "uploaded_by_name" not in document_columns:
        conn.execute("ALTER TABLE uploaded_documents ADD COLUMN uploaded_by_name TEXT NOT NULL DEFAULT ''")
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


def _ensure_postgres_role_checks(conn):
    """Restrict roles.name CHECK constraint on PostgreSQL to admin and operator."""
    rows = conn.execute(
        "SELECT c.conname, pg_get_constraintdef(c.oid) AS definition "
        "FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid "
        "JOIN pg_namespace n ON n.oid = t.relnamespace "
        "WHERE t.relname = 'roles' AND n.nspname = current_schema() AND c.contype = 'c'"
    ).fetchall()
    has_clean_check = False
    for row in rows:
        definition = row["definition"] or ""
        if "name" not in definition:
            continue
        if "'pic'" not in definition and "'admin'" in definition and "'operator'" in definition:
            has_clean_check = True
        else:
            quoted = row["conname"].replace('"', '""')
            conn.execute(f'ALTER TABLE roles DROP CONSTRAINT "{quoted}"')
    if not has_clean_check:
        conn.execute(
            "ALTER TABLE roles ADD CONSTRAINT roles_name_check "
            "CHECK (name IN ('admin', 'operator'))"
        )


def _find_or_create_pic_contact(conn, full_name, is_active=1):
    clean = (full_name or "").strip() or "PIC"
    existing = conn.execute(
        "SELECT id FROM pic_contacts WHERE lower(full_name)=lower(?) ORDER BY id LIMIT 1",
        (clean,),
    ).fetchone()
    if existing:
        return existing["id"]
    return insert_id(
        conn,
        "INSERT INTO pic_contacts(full_name, is_active) VALUES (?, ?)",
        (clean, 1 if is_active else 0),
    )


def _ensure_activity_pic_contacts(conn, postgres=False):
    """Ensure every activity references pic_contacts (non-login PIC data) and retire legacy pic user role."""
    if postgres:
        conn.execute("ALTER TABLE activities ALTER COLUMN pic_user_id DROP NOT NULL")

    # 1) Migrate any legacy v4 user accounts with role='pic' into pic_contacts
    pic_role = conn.execute("SELECT id FROM roles WHERE name='pic'").fetchone()
    legacy_pic_contact_by_uid = {}
    if pic_role:
        for u in conn.execute(
            "SELECT id, full_name, is_active FROM users WHERE role_id=? ORDER BY id",
            (pic_role["id"],),
        ).fetchall():
            legacy_pic_contact_by_uid[u["id"]] = _find_or_create_pic_contact(
                conn, u["full_name"], u["is_active"]
            )

    # 2) Backfill activities.pic_contact_id from pic_user_id if missing
    for act in conn.execute(
        "SELECT id, code, pic_user_id FROM activities WHERE pic_contact_id IS NULL ORDER BY id"
    ).fetchall():
        cid = None
        if act["pic_user_id"] is not None:
            cid = legacy_pic_contact_by_uid.get(act["pic_user_id"])
            if cid is None:
                user_row = conn.execute(
                    "SELECT full_name, is_active FROM users WHERE id=?",
                    (act["pic_user_id"],),
                ).fetchone()
                if user_row:
                    cid = _find_or_create_pic_contact(conn, user_row["full_name"], user_row["is_active"])
        if cid is not None:
            conn.execute("UPDATE activities SET pic_contact_id=? WHERE id=?", (cid, act["id"]))

    # 3) Clean up legacy 'pic' login users & role row now that activities point to pic_contacts
    if pic_role:
        conn.execute(
            "UPDATE uploaded_documents SET uploaded_by_name="
            "COALESCE((SELECT full_name FROM users WHERE users.id=uploaded_documents.uploaded_by), '') "
            "WHERE uploaded_by IN (SELECT id FROM users WHERE role_id=?) AND uploaded_by_name=''",
            (pic_role["id"],),
        )
        conn.execute(
            "UPDATE activities SET pic_user_id=NULL "
            "WHERE pic_user_id IN (SELECT id FROM users WHERE role_id=?)",
            (pic_role["id"],),
        )
        conn.execute("DELETE FROM users WHERE role_id=?", (pic_role["id"],))
        conn.execute("DELETE FROM roles WHERE id=?", (pic_role["id"],))

    if postgres:
        _ensure_postgres_role_checks(conn)

    # 4) Verify every activity has a valid pic_contact_id
    invalid_assignments = conn.execute(
        "SELECT a.id, a.code FROM activities a "
        "LEFT JOIN pic_contacts p ON p.id=a.pic_contact_id "
        "WHERE a.pic_contact_id IS NULL OR p.id IS NULL LIMIT 20"
    ).fetchall()
    if invalid_assignments:
        labels = ", ".join(row["code"] or str(row["id"]) for row in invalid_assignments)
        raise RuntimeError("Activities must have one valid PIC contact: " + labels)

    if postgres:
        conn.execute("ALTER TABLE activities ALTER COLUMN pic_contact_id SET NOT NULL")
    else:
        conn.executescript(
            "DROP TRIGGER IF EXISTS activities_assignment_insert;"
            "DROP TRIGGER IF EXISTS activities_assignment_update;"
            "CREATE TRIGGER activities_assignment_insert "
            "BEFORE INSERT ON activities "
            "WHEN NEW.pic_contact_id IS NULL "
            "BEGIN SELECT RAISE(ABORT, 'activities require one PIC'); END;"
            "CREATE TRIGGER activities_assignment_update "
            "BEFORE UPDATE OF pic_contact_id ON activities "
            "WHEN NEW.pic_contact_id IS NULL "
            "BEGIN SELECT RAISE(ABORT, 'activities require one PIC'); END;"
        )

    conn.execute(
        "INSERT INTO app_settings(key,value) VALUES ('role_model_version','5') "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value"
    )


def _ensure_audit_history_schema(conn, postgres=False):
    """Ensure upload_history preserves logs permanently (ON DELETE SET NULL + object snapshots)."""
    if postgres:
        for sql in (
            "ALTER TABLE upload_history ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'activity'",
            "ALTER TABLE upload_history ADD COLUMN IF NOT EXISTS activity_code TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE upload_history ADD COLUMN IF NOT EXISTS activity_name TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE upload_history ADD COLUMN IF NOT EXISTS subcategory_name TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE upload_history ADD COLUMN IF NOT EXISTS category_name TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE upload_history ADD COLUMN IF NOT EXISTS detail TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE upload_history ALTER COLUMN activity_id DROP NOT NULL",
        ):
            conn.execute(sql)
        fks = conn.execute(
            "SELECT c.conname, pg_get_constraintdef(c.oid) AS definition "
            "FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid "
            "JOIN pg_namespace n ON n.oid = t.relnamespace "
            "WHERE t.relname = 'upload_history' AND n.nspname = current_schema() AND c.contype = 'f'"
        ).fetchall()
        needs_fk = True
        for row in fks:
            defn = row["definition"] or ""
            if "activity_id" not in defn:
                continue
            if "ON DELETE SET NULL" in defn.upper():
                needs_fk = False
            else:
                quoted = row["conname"].replace('"', '""')
                conn.execute(f'ALTER TABLE upload_history DROP CONSTRAINT "{quoted}"')
        if needs_fk:
            conn.execute(
                "ALTER TABLE upload_history ADD CONSTRAINT upload_history_activity_id_fkey "
                "FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE SET NULL"
            )
    else:
        table_sql = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='upload_history'"
        ).fetchone()
        raw_sql = (table_sql["sql"] or "") if table_sql else ""
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(upload_history)")}
        needs_rebuild = (
            "ON DELETE CASCADE" in raw_sql.upper()
            or "activity_id" not in cols
            or "entity_type" not in cols
            or "detail" not in cols
        )
        if needs_rebuild:
            conn.commit()
            conn.execute("PRAGMA foreign_keys = OFF")
            try:
                conn.execute(
                    "CREATE TABLE upload_history__new ("
                    " id INTEGER PRIMARY KEY AUTOINCREMENT,"
                    " activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,"
                    " checklist_item_id INTEGER REFERENCES checklist_items(id) ON DELETE SET NULL,"
                    " entity_type TEXT NOT NULL DEFAULT 'activity',"
                    " activity_code TEXT NOT NULL DEFAULT '',"
                    " activity_name TEXT NOT NULL DEFAULT '',"
                    " subcategory_name TEXT NOT NULL DEFAULT '',"
                    " category_name TEXT NOT NULL DEFAULT '',"
                    " item_name TEXT NOT NULL,"
                    " action TEXT NOT NULL,"
                    " file_name TEXT,"
                    " detail TEXT NOT NULL DEFAULT '',"
                    " size_bytes INTEGER,"
                    " user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,"
                    " username TEXT,"
                    " created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))"
                    ")"
                )
                et = "entity_type" if "entity_type" in cols else "'activity'"
                ac = "activity_code" if "activity_code" in cols else "''"
                an = "activity_name" if "activity_name" in cols else "''"
                sn = "subcategory_name" if "subcategory_name" in cols else "''"
                cn = "category_name" if "category_name" in cols else "''"
                dt = "detail" if "detail" in cols else "''"
                conn.execute(
                    "INSERT INTO upload_history__new"
                    " (id,activity_id,checklist_item_id,entity_type,activity_code,activity_name,"
                    "  subcategory_name,category_name,item_name,action,file_name,detail,"
                    "  size_bytes,user_id,username,created_at) "
                    f"SELECT id,activity_id,checklist_item_id,{et},{ac},{an},{sn},{cn},"
                    f" item_name,action,file_name,{dt},size_bytes,user_id,username,created_at "
                    "FROM upload_history"
                )
                conn.execute("DROP TABLE upload_history")
                conn.execute("ALTER TABLE upload_history__new RENAME TO upload_history")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_hist_act ON upload_history(activity_id, id DESC)")
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.execute("PRAGMA foreign_keys = ON")

    # Backfill activity snapshots for existing history rows so they survive future deletes.
    conn.execute(
        "UPDATE upload_history SET "
        " activity_code=COALESCE((SELECT a.code FROM activities a WHERE a.id=upload_history.activity_id), ''), "
        " activity_name=COALESCE((SELECT a.name FROM activities a WHERE a.id=upload_history.activity_id), ''), "
        " subcategory_name=COALESCE((SELECT s.name FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
        "  WHERE a.id=upload_history.activity_id), ''), "
        " category_name=COALESCE((SELECT c.name FROM activities a JOIN subcategories s ON s.id=a.subcategory_id "
        "  JOIN categories c ON c.id=s.category_id WHERE a.id=upload_history.activity_id), '') "
        "WHERE activity_id IS NOT NULL AND activity_name=''"
    )


def _ensure_postgres_format_checks(conn):
    """Perluas CHECK format agar menerima pdf, editor, dan both pada tabel PostgreSQL lama."""
    for table in ("document_catalog", "checklist_items"):
        rows = conn.execute(
            "SELECT c.conname, pg_get_constraintdef(c.oid) AS definition "
            "FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid "
            "JOIN pg_namespace n ON n.oid = t.relnamespace "
            "WHERE t.relname = ? AND n.nspname = current_schema() AND c.contype = 'c'",
            (table,),
        ).fetchall()
        has_both = False
        for row in rows:
            definition = row["definition"] or ""
            if "format" not in definition:
                continue
            if "'both'" in definition:
                has_both = True
            else:
                quoted = row["conname"].replace('"', '""')
                conn.execute(f'ALTER TABLE {table} DROP CONSTRAINT "{quoted}"')
        if not has_both:
            conn.execute(
                f"ALTER TABLE {table} ADD CONSTRAINT {table}_format_check "
                "CHECK (format IN ('pdf', 'editor', 'both'))"
            )


def _table_allows_both_format(conn, table):
    row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table,)
    ).fetchone()
    if not row or not row["sql"]:
        return True
    sql = row["sql"]
    if "CHECK" not in sql.upper() or "format" not in sql:
        return True
    return "'both'" in sql


def _ensure_sqlite_format_checks(conn):
    """Bangun ulang tabel SQLite lama bila CHECK kolom format belum mengizinkan 'both'."""
    rebuild_catalog = not _table_allows_both_format(conn, "document_catalog")
    rebuild_items = not _table_allows_both_format(conn, "checklist_items")
    if not rebuild_catalog and not rebuild_items:
        return

    conn.commit()
    conn.execute("PRAGMA foreign_keys = OFF")
    try:
        if rebuild_catalog:
            conn.execute(
                "CREATE TABLE document_catalog__new ("
                " id INTEGER PRIMARY KEY AUTOINCREMENT,"
                " name TEXT NOT NULL,"
                " description TEXT NOT NULL DEFAULT '',"
                " format TEXT NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','editor','both')),"
                " storage_folder TEXT NOT NULL DEFAULT '',"
                " kind TEXT NOT NULL DEFAULT 'wajib' CHECK (kind IN ('wajib','opsional')),"
                " created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),"
                " updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))"
                ")"
            )
            conn.execute(
                "INSERT INTO document_catalog__new"
                " (id, name, description, format, storage_folder, kind, created_at, updated_at) "
                "SELECT id, name, description, format, storage_folder, kind, created_at, updated_at "
                "FROM document_catalog"
            )
            conn.execute("DROP TABLE document_catalog")
            conn.execute("ALTER TABLE document_catalog__new RENAME TO document_catalog")

        if rebuild_items:
            item_columns = {row["name"] for row in conn.execute("PRAGMA table_info(checklist_items)")}
            cond_expr = "condition_key" if "condition_key" in item_columns else "NULL"
            conn.execute(
                "CREATE TABLE checklist_items__new ("
                " id INTEGER PRIMARY KEY AUTOINCREMENT,"
                " subcategory_id INTEGER NOT NULL REFERENCES subcategories(id) ON DELETE CASCADE,"
                " catalog_document_id INTEGER REFERENCES document_catalog(id) ON DELETE RESTRICT,"
                " position INTEGER NOT NULL,"
                " name TEXT NOT NULL,"
                " description TEXT NOT NULL DEFAULT '',"
                " format TEXT NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','editor','both')),"
                " storage_folder TEXT NOT NULL DEFAULT '',"
                " kind TEXT NOT NULL DEFAULT 'wajib' CHECK (kind IN ('wajib','kondisional','opsional')),"
                " condition_key TEXT REFERENCES conditions(key) ON UPDATE CASCADE ON DELETE SET NULL,"
                " created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),"
                " updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))"
                ")"
            )
            conn.execute(
                "INSERT INTO checklist_items__new"
                " (id, subcategory_id, catalog_document_id, position, name, description, format,"
                " storage_folder, kind, condition_key, created_at, updated_at) "
                f"SELECT id, subcategory_id, catalog_document_id, position, name, description, format,"
                f" storage_folder, kind, {cond_expr}, created_at, updated_at "
                "FROM checklist_items"
            )
            conn.execute("DROP TABLE checklist_items")
            conn.execute("ALTER TABLE checklist_items__new RENAME TO checklist_items")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_items_sub ON checklist_items(subcategory_id, position)")
            conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_items_sub_catalog "
                "ON checklist_items(subcategory_id, catalog_document_id)"
            )

        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.execute("PRAGMA foreign_keys = ON")

    violations = conn.execute("PRAGMA foreign_key_check").fetchall()
    if violations:
        raise RuntimeError("Foreign key check failed after migrating format constraints.")


def _backfill_storage_folders(conn):
    """Isi folder R2 kosong dan ganti fallback lama dengan slug nama dokumen."""
    for row in conn.execute("SELECT id, name, storage_folder FROM checklist_items").fetchall():
        existing = (row["storage_folder"] or "").strip()
        if existing and existing != folders.DEFAULT_FOLDER:
            continue
        folder = folders.classify_storage_folder(row["name"])
        if folder != existing:
            conn.execute("UPDATE checklist_items SET storage_folder=? WHERE id=?", (folder, row["id"]))


def _backfill_document_catalog(conn):
    """Create one catalog definition per existing checklist item without merging entries."""
    rows = conn.execute(
        "SELECT id, name, description, kind, format, storage_folder "
        "FROM checklist_items WHERE catalog_document_id IS NULL ORDER BY id"
    ).fetchall()
    for row in rows:
        document_id = insert_id(
            conn,
            "INSERT INTO document_catalog(name,description,kind,format,storage_folder) VALUES (?,?,?,?,?)",
            (row["name"], row["description"], row["kind"], row["format"], row["storage_folder"]),
        )
        conn.execute(
            "UPDATE checklist_items SET catalog_document_id=? WHERE id=?",
            (document_id, row["id"]),
        )


def _seed(conn, cfg):
    # Akun awal (hanya bila belum ada pengguna sama sekali)
    if conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
        role_id = conn.execute("SELECT id FROM roles WHERE name='admin'").fetchone()[0]
        conn.execute(
            "INSERT INTO users(username,password_hash,full_name,role_id) VALUES (?,?,?,?)",
            (cfg["SEED_ADMIN_USERNAME"], generate_password_hash(cfg["SEED_ADMIN_PASSWORD"]),
             "Administrator", role_id))

    conn.execute(
        "INSERT INTO app_settings(key,value) VALUES ('max_upload_mb',?) ON CONFLICT(key) DO NOTHING",
        (str(cfg["DEFAULT_MAX_UPLOAD_MB"]),))

    if conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0] == 0:
        for cpos, cat in enumerate(seed_data.CATEGORIES, 1):
            cid = insert_id(conn, "INSERT INTO categories(code,name,position) VALUES (?,?,?)",
                            (cat["code"], cat["name"], cpos))
            for spos, (sname, items) in enumerate(cat["subs"], 1):
                is_default = sname is None
                sid = insert_id(
                    conn, "INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,?,?)",
                    (cid, cat["name"] if is_default else sname, spos, 1 if is_default else 0))
                for ipos, it in enumerate(items, 1):
                    conn.execute(
                        "INSERT INTO checklist_items(subcategory_id,position,name,description,kind,format)"
                        " VALUES (?,?,?,?,?,?)",
                        (sid, ipos, it["name"], it["description"], it["kind"], it.get("format", "pdf")))
