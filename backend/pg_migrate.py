"""Migrate an existing SQLite ARSITA database into an empty PostgreSQL database."""
import argparse
import json
import sqlite3
from pathlib import Path

from . import db, folders
from .config import Config

SEQUENCE_TABLES = (
    "roles", "users", "categories", "subcategories", "pic_contacts", "checklist_items",
    "activities", "uploaded_documents", "editor_images", "merged_results", "upload_history",
)
TARGET_DATA_TABLES = (
    "roles", "users", "app_settings", "categories", "subcategories", "pic_contacts",
    "checklist_items", "activities", "uploaded_documents", "editor_images", "merged_results",
    "upload_history",
)


def _rows(conn, table):
    exists = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
    if not exists:
        return []
    return [dict(row) for row in conn.execute(f"SELECT * FROM {table}")]


def _value(row, key, default=None):
    return row.get(key, default)


def _timestamp(row, key):
    return _value(row, key) or db.now_iso()


def _insert(conn, table, values):
    columns = tuple(values)
    names = ",".join(columns)
    placeholders = ",".join("?" for _ in columns)
    conn.execute(
        f"INSERT INTO {table} ({names}) VALUES ({placeholders})", tuple(values[column] for column in columns))


def _legacy_mappings(source, mapping):
    users = _rows(source, "users")
    role_rows = {row["id"]: row["name"] for row in _rows(source, "roles")}
    user_roles = {user["id"]: role_rows.get(user["role_id"]) for user in users}
    pic_contacts = _rows(source, "pic_contacts")
    contacts_by_id = {contact["id"]: contact for contact in pic_contacts}
    next_contact_id = max(contacts_by_id, default=0) + 1
    legacy_pic_ids = {}
    for user in users:
        if user_roles[user["id"]] == "pic":
            legacy_pic_ids[user["id"]] = next_contact_id
            pic_contacts.append({
                "id": next_contact_id, "full_name": user["full_name"], "is_active": 1,
                "created_by": None, "created_at": user.get("created_at"), "updated_at": user.get("updated_at"),
            })
            next_contact_id += 1

    activity_pics = {}
    for row in _rows(source, "activity_pics"):
        activity_pics.setdefault(row["activity_id"], []).append(row["user_id"])
    activity_users = {}
    for row in _rows(source, "activity_users"):
        role = user_roles.get(row["user_id"])
        if role in ("operator", "user"):
            activity_users.setdefault(row["activity_id"], []).append(row["user_id"])

    activity_columns = {row["name"] for row in source.execute("PRAGMA table_info(activities)")}
    activity_rows = _rows(source, "activities")
    overrides = mapping.get("activities", {})
    if not isinstance(overrides, dict):
        raise ValueError("Mapping JSON must have an 'activities' object keyed by SQLite activity ID.")

    mapped_activities = []
    errors = []
    for activity in activity_rows:
        activity_id = activity["id"]
        override = overrides.get(str(activity_id), {})
        if not isinstance(override, dict):
            errors.append(f"{activity['code'] or activity_id}: mapping entry must be an object")
            continue

        pic_error_count = len(errors)
        pic_id = _value(activity, "pic_contact_id") if "pic_contact_id" in activity_columns else None
        if override.get("pic_contact_id") is not None:
            try:
                pic_id = int(override["pic_contact_id"])
            except (TypeError, ValueError):
                errors.append(f"{activity['code'] or activity_id}: pic_contact_id must be an integer")
                continue
        if not pic_id:
            selected_pic_user = override.get("pic_user_id")
            candidates = activity_pics.get(activity_id, [])
            if selected_pic_user is not None:
                try:
                    selected_pic_user = int(selected_pic_user)
                except (TypeError, ValueError):
                    errors.append(f"{activity['code'] or activity_id}: pic_user_id must be an integer")
                    continue
                if selected_pic_user not in candidates:
                    errors.append(f"{activity['code'] or activity_id}: pic_user_id is not assigned to the activity")
                    continue
                pic_id = legacy_pic_ids.get(selected_pic_user)
            elif len(candidates) == 1:
                pic_id = legacy_pic_ids.get(candidates[0])
            elif "pic_name" in override and isinstance(override["pic_name"], str) and override["pic_name"].strip():
                pic_id = next_contact_id
                pic_contacts.append({
                    "id": next_contact_id, "full_name": override["pic_name"].strip(), "is_active": 1,
                    "created_by": None, "created_at": None, "updated_at": None,
                })
                next_contact_id += 1
            else:
                errors.append(f"{activity['code'] or activity_id}: select one PIC using pic_user_id or pic_name")
            if not pic_id and len(errors) == pic_error_count:
                errors.append(f"{activity['code'] or activity_id}: PIC mapping does not resolve to a contact")

        operator_id = _value(activity, "assigned_operator_id") if "assigned_operator_id" in activity_columns else None
        if override.get("operator_id") is not None:
            operator_id = override["operator_id"]
        if not operator_id:
            candidates = sorted(set(activity_users.get(activity_id, [])))
            if len(candidates) == 1:
                operator_id = candidates[0]

        if operator_id is not None:
            try:
                operator_id = int(operator_id)
            except (TypeError, ValueError):
                errors.append(f"{activity['code'] or activity_id}: operator_id must be an integer")
                operator_id = None
        if operator_id is not None and user_roles.get(operator_id) not in ("operator", "user"):
            errors.append(f"{activity['code'] or activity_id}: assigned Operator account is not valid")
        if pic_id and pic_id not in {contact["id"] for contact in pic_contacts}:
            errors.append(f"{activity['code'] or activity_id}: assigned PIC contact does not exist")
        if pic_id:
            mapped_activities.append((activity, pic_id, operator_id))

    if errors:
        raise ValueError("Activity assignments need review before migration:\n- " + "\n- ".join(errors[:50]))

    for activity_id in overrides:
        if str(activity_id) not in {str(row["id"]) for row in activity_rows}:
            raise ValueError(f"Mapping refers to unknown activity ID {activity_id}.")
    return users, user_roles, pic_contacts, mapped_activities


def migrate(sqlite_path, postgres_url, mapping_path=None):
    if not Path(sqlite_path).is_file():
        raise FileNotFoundError(f"SQLite source does not exist: {sqlite_path}")
    if not postgres_url.startswith(("postgresql://", "postgres://")):
        raise ValueError("ARSITA_DATABASE_URL must be a PostgreSQL connection URL.")
    mapping = {}
    if mapping_path:
        with Path(mapping_path).open(encoding="utf-8") as file:
            mapping = json.load(file)
        if not isinstance(mapping, dict):
            raise ValueError("Mapping file must contain a JSON object.")

    source = sqlite3.connect(sqlite_path)
    source.row_factory = sqlite3.Row
    destination = None
    try:
        destination = db.connect(postgres_url)
        destination.executescript(
            (Path(__file__).parent / "schema_postgres.sql").read_text(encoding="utf-8"))
        if any(destination.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone()
               for table in TARGET_DATA_TABLES):
            raise RuntimeError("The PostgreSQL database must be empty before migration.")
        db._migrate_postgres(destination)

        users, user_roles, contacts, activities = _legacy_mappings(source, mapping)
        admins = [user for user in users if user_roles.get(user["id"]) == "admin"]
        if not admins:
            raise ValueError("Source database has no Admin account to preserve; migration stopped.")

        destination.execute("INSERT INTO roles(name,label) VALUES ('admin','Admin') ON CONFLICT(name) DO NOTHING")
        destination.execute(
            "INSERT INTO roles(name,label) VALUES ('operator','Operator') ON CONFLICT(name) DO NOTHING")
        role_ids = {row["name"]: row["id"] for row in destination.execute("SELECT id,name FROM roles")}
        for user in users:
            old_role = user_roles.get(user["id"])
            if old_role == "pic":
                continue
            role_name = "operator" if old_role == "user" else old_role
            if role_name not in role_ids:
                raise ValueError(f"Unsupported role {old_role!r} for SQLite user ID {user['id']}.")
            _insert(destination, "users", {
                "id": user["id"], "username": user["username"], "password_hash": user["password_hash"],
                "full_name": user["full_name"], "role_id": role_ids[role_name],
                "is_active": _value(user, "is_active", 1), "created_at": _timestamp(user, "created_at"),
                "updated_at": _timestamp(user, "updated_at"),
            })

        for setting in _rows(source, "app_settings"):
            if setting["key"] != "role_model_version":
                destination.execute(
                    "INSERT INTO app_settings(key,value) VALUES (?,?) "
                    "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                    (setting["key"], setting["value"]))
        for table in ("categories", "subcategories"):
            for row in _rows(source, table):
                allowed = ("id", "code", "name", "icon_key", "position", "created_at", "updated_at") \
                    if table == "categories" else (
                        "id", "category_id", "name", "position", "is_default", "created_at", "updated_at")
                values = {key: _value(row, key) for key in allowed if key in row or key in ("icon_key",)}
                values["created_at"] = _timestamp(row, "created_at")
                values["updated_at"] = _timestamp(row, "updated_at")
                _insert(destination, table, values)

        for contact in contacts:
            created_by = contact.get("created_by")
            if user_roles.get(created_by) not in ("admin", "operator", "user"):
                created_by = None
            _insert(destination, "pic_contacts", {
                "id": contact["id"], "full_name": contact["full_name"],
                "is_active": _value(contact, "is_active", 1), "created_by": created_by,
                "created_at": _timestamp(contact, "created_at"),
                "updated_at": _timestamp(contact, "updated_at"),
            })

        condition_descriptions = {
            row["key"]: row["description"] for row in _rows(source, "conditions") if row["description"]
        }
        for row in _rows(source, "checklist_items"):
            kind = row["kind"]
            description = row["description"] or ""
            if kind == "kondisional":
                kind = "opsional"
                condition = condition_descriptions.get(_value(row, "condition_key"))
                if condition and condition not in description:
                    description = f"{description.rstrip()} {condition}".strip()
            _insert(destination, "checklist_items", {
                "id": row["id"], "subcategory_id": row["subcategory_id"], "position": row["position"],
                "name": row["name"], "description": description,
                "format": _value(row, "format", "pdf"),
                "storage_folder": _value(row, "storage_folder", "") or folders.classify_storage_folder(row["name"]),
                "kind": kind, "created_at": _timestamp(row, "created_at"),
                "updated_at": _timestamp(row, "updated_at"),
            })

        for activity, pic_id, operator_id in activities:
            creator = _value(activity, "created_by")
            if user_roles.get(creator) not in ("admin", "operator", "user"):
                creator = None
            _insert(destination, "activities", {
                "id": activity["id"], "code": _value(activity, "code"), "subcategory_id": activity["subcategory_id"],
                "assigned_operator_id": operator_id, "pic_contact_id": pic_id, "name": activity["name"],
                "activity_date": activity["activity_date"],
                "activity_end_date": _value(activity, "activity_end_date") or activity["activity_date"],
                "location": _value(activity, "location", ""), "notes": _value(activity, "notes", ""),
                "created_by": creator, "created_at": _timestamp(activity, "created_at"),
                "updated_at": _timestamp(activity, "updated_at"),
            })

        for row in _rows(source, "uploaded_documents"):
            uploaded_by = _value(row, "uploaded_by")
            uploaded_name = _value(row, "uploaded_by_name", "")
            if user_roles.get(uploaded_by) == "pic":
                uploaded_name = uploaded_name or next(
                    (user["full_name"] for user in users if user["id"] == uploaded_by), "")
                uploaded_by = None
            elif user_roles.get(uploaded_by) not in ("admin", "operator", "user"):
                uploaded_by = None
            _insert(destination, "uploaded_documents", {
                "id": row["id"], "activity_id": row["activity_id"],
                "checklist_item_id": row["checklist_item_id"], "original_name": row["original_name"],
                "stored_name": row["stored_name"], "size_bytes": row["size_bytes"],
                "page_count": row["page_count"], "sha256": row["sha256"],
                "content_html": _value(row, "content_html", ""), "editor_layout": _value(row, "editor_layout", "{}"),
                "source_activity_id": _value(row, "source_activity_id"),
                "source_activity_name": _value(row, "source_activity_name", ""),
                "source_activity_code": _value(row, "source_activity_code", ""),
                "source_item_name": _value(row, "source_item_name", ""),
                "uploaded_by": uploaded_by, "uploaded_by_name": uploaded_name,
                "uploaded_at": _timestamp(row, "uploaded_at"), "updated_at": _timestamp(row, "updated_at"),
            })

        for table, columns in (
            ("editor_images", ("id", "activity_id", "object_key", "original_name", "mime", "size_bytes",
                               "width", "height", "uploaded_by", "created_at")),
            ("merged_results", ("id", "activity_id", "file_name", "stored_name", "size_bytes", "page_count",
                                "doc_count", "is_valid", "error", "generated_at", "updated_at")),
            ("upload_history", ("id", "activity_id", "checklist_item_id", "item_name", "action", "file_name",
                                "size_bytes", "user_id", "username", "created_at")),
        ):
            for row in _rows(source, table):
                values = {key: _value(row, key) for key in columns}
                if "created_at" in values:
                    values["created_at"] = _timestamp(row, "created_at")
                if "updated_at" in values:
                    values["updated_at"] = _timestamp(row, "updated_at")
                user_key = "user_id" if table == "upload_history" else "uploaded_by"
                if user_roles.get(values.get(user_key)) not in ("admin", "operator", "user"):
                    values[user_key] = None
                _insert(destination, table, values)

        destination.execute(
            "INSERT INTO app_settings(key,value) VALUES ('role_model_version','3') "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        for table in SEQUENCE_TABLES:
            destination.execute(
                f"SELECT setval(pg_get_serial_sequence('{table}','id'), "
                f"COALESCE((SELECT MAX(id) FROM {table}),1), EXISTS(SELECT 1 FROM {table}))")
        destination.commit()
        return len(activities), len(users)
    except Exception:
        if destination is not None:
            destination.rollback()
        raise
    finally:
        source.close()
        if destination is not None:
            destination.close()


def main():
    parser = argparse.ArgumentParser(description="Copy ARSITA data from SQLite to PostgreSQL.")
    parser.add_argument("--sqlite-path", required=True, help="Path to the source SQLite database.")
    parser.add_argument("--mapping-file", help="JSON file resolving ambiguous legacy activity assignments.")
    args = parser.parse_args()
    postgres_url = Config.DATABASE_URL
    if not postgres_url:
        parser.error("Set ARSITA_DATABASE_URL in the environment or .env before running this migration.")
    activity_count, user_count = migrate(args.sqlite_path, postgres_url, args.mapping_file)
    print(f"Migrated {activity_count} activities and {user_count} users. Admin password hashes were preserved.")


if __name__ == "__main__":
    main()
