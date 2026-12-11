PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roles (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT NOT NULL UNIQUE,            -- admin | pic | operator
  label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role_id       INTEGER NOT NULL REFERENCES roles(id),
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT,                        -- kode akun belanja, mis. 521211
  name       TEXT NOT NULL,
  icon_key   TEXT,
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS subcategories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  is_default  INTEGER NOT NULL DEFAULT 0, -- 1 = kategori tanpa subkategori di Referensi
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Tabel legacy untuk migrasi database lama; kondisi tidak lagi dipakai oleh aplikasi.
CREATE TABLE IF NOT EXISTS conditions (
  key         TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS document_catalog (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  format         TEXT NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','editor','both')),
  storage_folder TEXT NOT NULL DEFAULT '',
  kind           TEXT NOT NULL DEFAULT 'wajib' CHECK (kind IN ('wajib','opsional')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS checklist_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  subcategory_id INTEGER NOT NULL REFERENCES subcategories(id) ON DELETE CASCADE,
  catalog_document_id INTEGER REFERENCES document_catalog(id) ON DELETE RESTRICT,
  position       INTEGER NOT NULL,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  format         TEXT NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','editor','both')),
  storage_folder TEXT NOT NULL DEFAULT '', -- subfolder R2: kak, notula, ssp-pph-22, ...
  -- CHECK keeps the legacy value readable until _migrate converts it to opsional.
  kind           TEXT NOT NULL DEFAULT 'wajib' CHECK (kind IN ('wajib','kondisional','opsional')),
  -- Legacy: migrasi mengubah item kondisional menjadi opsional dan mengosongkan kolom ini.
  condition_key  TEXT REFERENCES conditions(key) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_items_sub ON checklist_items(subcategory_id, position);

CREATE TABLE IF NOT EXISTS activities (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT UNIQUE,             -- ID unik tampilan, mis. KGT-000001
  subcategory_id INTEGER NOT NULL REFERENCES subcategories(id) ON DELETE RESTRICT,
  assigned_operator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  pic_contact_id INTEGER REFERENCES pic_contacts(id) ON DELETE SET NULL,
  pic_user_id    INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  name           TEXT NOT NULL,
  activity_date     TEXT NOT NULL,           -- tanggal mulai, YYYY-MM-DD
  activity_end_date TEXT NOT NULL DEFAULT '', -- tanggal selesai, YYYY-MM-DD
  location       TEXT NOT NULL DEFAULT '',
  notes          TEXT NOT NULL DEFAULT '',
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_act_sub ON activities(subcategory_id, activity_date);

CREATE TABLE IF NOT EXISTS pic_contacts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name  TEXT NOT NULL,
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS activity_pics (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (activity_id, user_id)
);

CREATE TABLE IF NOT EXISTS activity_users (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (activity_id, user_id)
);

-- Legacy condition switches; cleared by _migrate and unused by the application.
CREATE TABLE IF NOT EXISTS activity_conditions (
  activity_id   INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  condition_key TEXT NOT NULL REFERENCES conditions(key) ON UPDATE CASCADE ON DELETE CASCADE,
  enabled       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (activity_id, condition_key)
);

CREATE TABLE IF NOT EXISTS uploaded_documents (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id       INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  checklist_item_id INTEGER NOT NULL REFERENCES checklist_items(id) ON DELETE CASCADE,
  original_name     TEXT NOT NULL,
  stored_name       TEXT NOT NULL,        -- nama acak di storage, bukan nama dari pengguna
  size_bytes        INTEGER NOT NULL,
  page_count        INTEGER NOT NULL,
  sha256            TEXT NOT NULL,
  content_html      TEXT NOT NULL DEFAULT '',
  editor_layout     TEXT NOT NULL DEFAULT '{}',
  source_activity_id   INTEGER REFERENCES activities(id) ON DELETE SET NULL,
  source_activity_name TEXT NOT NULL DEFAULT '',
  source_activity_code TEXT NOT NULL DEFAULT '',
  source_item_name     TEXT NOT NULL DEFAULT '',
  uploaded_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  uploaded_by_name  TEXT NOT NULL DEFAULT '',
  uploaded_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (activity_id, checklist_item_id)
);

CREATE TABLE IF NOT EXISTS editor_images (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id  INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  object_key   TEXT NOT NULL,             -- key di R2: editor-teks/YYYY/MM/<uuid>.<ext>
  original_name TEXT NOT NULL DEFAULT '',
  mime         TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  width        INTEGER,
  height       INTEGER,
  uploaded_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_editor_images_activity ON editor_images(activity_id, id);

CREATE TABLE IF NOT EXISTS merged_results (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id  INTEGER NOT NULL UNIQUE REFERENCES activities(id) ON DELETE CASCADE,
  file_name    TEXT,                      -- nama unduhan ARSITA_[Nama]_[Tanggal].pdf
  stored_name  TEXT,
  size_bytes   INTEGER,
  page_count   INTEGER,
  doc_count    INTEGER,
  is_valid     INTEGER NOT NULL DEFAULT 0,
  error        TEXT,
  generated_at TEXT,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS upload_history (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id       INTEGER REFERENCES activities(id) ON DELETE SET NULL,
  checklist_item_id INTEGER REFERENCES checklist_items(id) ON DELETE SET NULL,
  entity_type       TEXT NOT NULL DEFAULT 'activity',
  activity_code     TEXT NOT NULL DEFAULT '',
  activity_name     TEXT NOT NULL DEFAULT '',
  subcategory_name  TEXT NOT NULL DEFAULT '',
  category_name     TEXT NOT NULL DEFAULT '',
  item_name         TEXT NOT NULL,        -- snapshot nama objek/dokumen
  action            TEXT NOT NULL,
  file_name         TEXT,
  detail            TEXT NOT NULL DEFAULT '',
  size_bytes        INTEGER,
  user_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  username          TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_hist_act ON upload_history(activity_id, id DESC);
