"""Pindahkan berkas lokal ARSITA ke Cloudflare R2.

Yang dilakukan:
  1. Dokumen PDF di `storage/uploads/<kegiatan>/` diunggah ke
     `dokumen-pendukung/<folder>/<YYYY>/<MM>/<kode-kegiatan>/...`,
     lalu `uploaded_documents.stored_name` diganti menjadi key R2.
  2. PDF gabungan di `storage/merged/` diunggah ke
     `pdf-gabungan/<kode-kegiatan>/...`, lalu key-nya disimpan.
  3. Gambar base64 lama di `content_html` editor diekstrak ke
     `editor-teks/<YYYY>/<MM>/<uuid>.<ext>`, dicatat di tabel `editor_images`,
     dan diganti menjadi `/api/editor-images/<id>`.

File lokal TIDAK dihapus. Jalankan dari folder proyek:

    .\\.venv\\Scripts\\python.exe -m backend.r2_migrate --dry-run
    .\\.venv\\Scripts\\python.exe -m backend.r2_migrate

Setelah unduhan dari R2 diverifikasi, folder `storage\\` boleh diarsipkan/dihapus.
Gunakan `--cleanup` (saat tidak ada yang sedang mengedit) untuk membuang gambar
editor yang sudah tidak dirujuk dokumen mana pun, misalnya sisa unggahan yang
dibatalkan.
"""
import argparse
import re
import sys
from pathlib import Path

from . import services
from .app import create_app
from .db import get_db
from .storage import get_storage

DATA_IMAGE_RE = re.compile(r"data:image/(png|jpeg);base64,([A-Za-z0-9+/]*={0,2})", re.IGNORECASE)


def _local_document(root, activity_id, stored_name):
    return Path(root) / "uploads" / str(int(activity_id)) / stored_name


def _local_merged(root, stored_name):
    return Path(root) / "merged" / stored_name


def _migrate_documents(app, root, dry_run):
    db = get_db()
    rows = db.execute(
        "SELECT d.id, d.activity_id, d.checklist_item_id, d.original_name, d.stored_name,"
        " d.uploaded_by, d.uploaded_at, a.code AS activity_code, a.name AS activity_name,"
        " a.activity_date, a.subcategory_id, i.name AS item_name, i.storage_folder"
        " FROM uploaded_documents d"
        " JOIN activities a ON a.id = d.activity_id"
        " JOIN checklist_items i ON i.id = d.checklist_item_id"
        " ORDER BY d.id").fetchall()
    changed = skipped = missing = 0
    for row in rows:
        stored = row["stored_name"] or ""
        if "/" in stored or "\\" in stored:
            skipped += 1
            continue
        source = _local_document(root, row["activity_id"], stored)
        if not source.is_file():
            missing += 1
            app.logger.warning("File lokal tidak ditemukan, dilewati: %s", source)
            print(f"  ! lewat  id={row['id']}  {source} (tidak ada)")
            continue
        activity = {"id": row["activity_id"], "code": row["activity_code"],
                    "name": row["activity_name"], "activity_date": row["activity_date"],
                    "subcategory_id": row["subcategory_id"]}
        item = {"id": row["checklist_item_id"], "name": row["item_name"],
                "storage_folder": row["storage_folder"] or ""}
        key = services.r2_document_key(activity, item, row["original_name"], row["uploaded_at"])
        print(f"  + dokumen id={row['id']}  {stored}  ->  {key}")
        if dry_run:
            changed += 1
            continue
        data = source.read_bytes()
        user = {"id": row["uploaded_by"]} if row["uploaded_by"] else None
        get_storage().put(key, data, "application/pdf", metadata=services.document_metadata(
            activity, item, row["original_name"], user, row["uploaded_at"]))
        db.execute("UPDATE uploaded_documents SET stored_name=? WHERE id=?", (key, row["id"]))
        db.commit()
        changed += 1
    return {"changed": changed, "skipped": skipped, "missing": missing, "total": len(rows)}


def _migrate_merged(app, root, dry_run):
    db = get_db()
    rows = db.execute(
        "SELECT m.activity_id, m.stored_name, m.file_name, a.code AS activity_code,"
        " a.name AS activity_name, a.subcategory_id"
        " FROM merged_results m JOIN activities a ON a.id = m.activity_id"
        " WHERE m.stored_name IS NOT NULL AND m.stored_name <> '' ORDER BY m.activity_id").fetchall()
    changed = skipped = missing = 0
    for row in rows:
        stored = row["stored_name"] or ""
        if "/" in stored or "\\" in stored:
            skipped += 1
            continue
        source = _local_merged(root, stored)
        if not source.is_file():
            missing += 1
            app.logger.warning("PDF gabungan lokal tidak ditemukan, dilewati: %s", source)
            print(f"  ! lewat  kegiatan={row['activity_id']}  {source} (tidak ada)")
            continue
        activity = {"id": row["activity_id"], "code": row["activity_code"],
                    "name": row["activity_name"], "subcategory_id": row["subcategory_id"]}
        key = services.r2_merged_key(activity)
        print(f"  + gabungan kegiatan={row['activity_id']}  {stored}  ->  {key}")
        if dry_run:
            changed += 1
            continue
        data = source.read_bytes()
        get_storage().put(key, data, "application/pdf", metadata=services.merged_metadata(activity))
        db.execute("UPDATE merged_results SET stored_name=? WHERE activity_id=?",
                   (key, row["activity_id"]))
        db.commit()
        changed += 1
    return {"changed": changed, "skipped": skipped, "missing": missing, "total": len(rows)}


def _migrate_editor_images(dry_run):
    db = get_db()
    rows = db.execute(
        "SELECT id, activity_id, content_html, uploaded_by, uploaded_at FROM uploaded_documents"
        " WHERE content_html LIKE '%data:image/%' ORDER BY id").fetchall()
    documents = images = 0
    for row in rows:
        content = row["content_html"] or ""
        matches = list(DATA_IMAGE_RE.finditer(content))
        if not matches:
            continue
        print(f"  + editor dokumen id={row['id']}  {len(matches)} gambar base64")
        documents += 1
        for match in matches:
            data_url = match.group(0)
            images += 1
            if dry_run:
                extension = "png" if match.group(1).lower() == "png" else "jpg"
                print(f"      -> {services.new_editor_image_key(extension)}")
                continue
            data, mime, width, height = services._validated_editor_image(data_url)
            stored = services.store_editor_image(
                db, row["activity_id"], data, mime, width, height, "Gambar editor lama",
                {"id": row["uploaded_by"]} if row["uploaded_by"] else None)
            print(f"      -> {stored['object_key']}")
            content = content.replace(data_url, f"/api/editor-images/{stored['id']}", 1)
        if not dry_run:
            db.execute("UPDATE uploaded_documents SET content_html=? WHERE id=?", (content, row["id"]))
            db.commit()
    return {"documents": documents, "images": images}


def _cleanup_orphans(dry_run):
    db = get_db()
    referenced = services._referenced_editor_image_ids(db)
    rows = db.execute("SELECT id, activity_id, object_key FROM editor_images ORDER BY id").fetchall()
    removed = 0
    for row in rows:
        if row["id"] in referenced:
            continue
        removed += 1
        print(f"  - gambar id={row['id']} kegiatan={row['activity_id']}  {row['object_key']}")
        if dry_run:
            continue
        db.execute("DELETE FROM editor_images WHERE id=?", (row["id"],))
        db.commit()
        get_storage().delete(row["object_key"])
    return removed


def main(argv=None):
    parser = argparse.ArgumentParser(description="Migrasi berkas lokal ARSITA ke Cloudflare R2.")
    parser.add_argument("--dry-run", action="store_true", help="tampilkan rencana tanpa mengunggah")
    parser.add_argument("--cleanup", action="store_true",
                        help="hapus gambar editor yang tidak dirujuk dokumen (jalankan saat tidak ada yang mengedit)")
    args = parser.parse_args(argv)

    app = create_app()
    with app.app_context():
        storage = get_storage()
        if storage.name != "r2" and not args.dry_run:
            print("Penyimpanan aktif bukan R2. Lengkapi R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, "
                  "dan R2_BUCKET di .env lalu jalankan ulang.", file=sys.stderr)
            return 2
        root = Path(app.config["STORAGE_DIR"])
        print(f"Folder lokal : {root}")
        print(f"Tujuan       : {storage.check() if storage.name == 'r2' else 'R2 (dry-run)'}")
        print("Mode         : DRY-RUN (tidak ada perubahan)" if args.dry_run else "Mode         : MIGRASI")

        if args.cleanup:
            print("\nMembersihkan gambar editor tanpa rujukan:")
            removed = _cleanup_orphans(args.dry_run)
            print(f"\n{removed} gambar {'akan dihapus' if args.dry_run else 'dihapus'}.")
            return 0

        print("\n[1/3] Dokumen PDF")
        docs = _migrate_documents(app, root, args.dry_run)
        print("\n[2/3] PDF gabungan")
        merged = _migrate_merged(app, root, args.dry_run)
        print("\n[3/3] Gambar editor (base64 lama)")
        editor = _migrate_editor_images(args.dry_run)

        print("\nRingkasan:")
        print(f"  dokumen   : {docs['changed']} diproses, {docs['skipped']} sudah R2, "
              f"{docs['missing']} file lokal hilang (dari {docs['total']})")
        print(f"  gabungan  : {merged['changed']} diproses, {merged['skipped']} sudah R2, "
              f"{merged['missing']} file lokal hilang (dari {merged['total']})")
        print(f"  editor    : {editor['images']} gambar pada {editor['documents']} dokumen")
        if args.dry_run:
            print("\nJalankan tanpa --dry-run untuk mengunggah.")
        else:
            print("\nSelesai. File lokal tidak dihapus; verifikasi unduhan dari R2 lebih dulu.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
