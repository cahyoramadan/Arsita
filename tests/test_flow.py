"""Pengujian alur ARSITA end-to-end lewat Flask test client.  Jalankan: python -m unittest tests.test_flow -v"""
import base64
import io
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pypdf import PdfReader, PdfWriter

from backend import auth
from backend.app import create_app
from backend.db import _PostgresConnection, connect, init_db, insert_id


def make_pdf(label, pages=1):
    """PDF kecil dengan teks label di tiap halaman (reportlab bila ada, jika tidak pypdf blank + metadata)."""
    try:
        from reportlab.pdfgen import canvas
        buf = io.BytesIO()
        c = canvas.Canvas(buf)
        for i in range(pages):
            c.drawString(100, 750, f"{label} hal {i + 1}")
            c.showPage()
        c.save()
        return buf.getvalue()
    except ImportError:
        w = PdfWriter()
        for _ in range(pages):
            w.add_blank_page(200, 200)
        w.add_metadata({"/Title": label})
        b = io.BytesIO()
        w.write(b)
        return b.getvalue()


class Client:
    def __init__(self, app):
        self.c = app.test_client()
        self.csrf = self.c.get("/api/me").json["csrf"]

    def req(self, method, url, **kw):
        h = kw.pop("headers", {})
        h["X-CSRF-Token"] = self.csrf
        return getattr(self.c, method)(url, headers=h, **kw)

    def login(self, u, p):
        r = self.req("post", "/api/login", json={"username": u, "password": p})
        if r.status_code == 200:
            self.csrf = r.json["csrf"]
        return r

    def upload(self, aid, iid, data, name="x.pdf"):
        return self.req("post", f"/api/activities/{aid}/items/{iid}/document",
                        data={"file": (io.BytesIO(data), name)}, content_type="multipart/form-data")


class FlowTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.app = create_app({"DATABASE_URL": None, "DATABASE": self.tmp / "t.db", "DATA_DIR": self.tmp,
                               "STORAGE_DIR": self.tmp, "STORAGE_BACKEND": "local", "TESTING": True})
        auth.reset_rate_limits()
        self.op = Client(self.app)
        self.assertEqual(self.op.login("admin", "admin").status_code, 200)
        self.default_operator_id = self.make_operator("base_operator", "Operator Default")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def make_pic(self, username, name):
        r = self.op.req("post", "/api/users", json={
            "username": username, "full_name": name, "password": "rahasia123",
            "role": "pic"})
        self.assertEqual(r.status_code, 201, r.json)
        return r.json["id"]

    def make_operator(self, username, name):
        r = self.op.req("post", "/api/users", json={
            "username": username, "full_name": name, "password": "rahasia123",
            "role": "operator"})
        self.assertEqual(r.status_code, 201, r.json)
        return r.json["id"]

    def konsumsi_sub(self):
        nav = self.op.req("get", "/api/nav").json["categories"]
        return nav[0]["subcategories"][0]["id"]       # Biaya Konsumsi

    def make_activity(self, pic_ids, sub=None, name="Pelatihan SPKRT Gelombang 1",
                      activity_date="2026-11-23", activity_end_date=None, assigned_operator_id=None):
        data = {
            "name": name, "activity_date": activity_date, "location": "Ballroom Hotel Bintang Sintuk",
            "notes": "", "pic_user_id": pic_ids[0], "subcategory_id": sub or self.konsumsi_sub()}
        if activity_end_date:
            data["activity_end_date"] = activity_end_date
        r = self.op.req("post", "/api/activities", json=data)
        self.assertEqual(r.status_code, 201, r.json)
        return r.json["id"]

    def test_login_and_hash(self):
        import sqlite3
        c = sqlite3.connect(self.tmp / "t.db")
        h = c.execute("select password_hash from users where username='admin'").fetchone()[0]
        self.assertNotEqual(h, "admin")
        self.assertTrue(h.startswith(("scrypt:", "pbkdf2:")))
        bad = Client(self.app)
        self.assertEqual(bad.login("admin", "salah").status_code, 401)
        self.assertEqual(Client(self.app).req("get", "/api/dashboard").status_code, 401)

    def test_session_survives_refresh_and_has_no_idle_expiry(self):
        with self.op.c.session_transaction() as session:
            session.permanent = True
            session["last_activity"] = 0
        self.assertEqual(self.op.req("get", "/").status_code, 200)
        response = self.op.req("get", "/api/me")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["user"]["username"], "admin")
        with self.op.c.session_transaction() as session:
            self.assertFalse(session.permanent)

    def test_csrf_required(self):
        c = self.op.c
        r = c.post("/api/categories", json={"name": "X"})          # tanpa token
        self.assertEqual(r.status_code, 403)

    def test_self_service_password_change_removed(self):
        response = self.op.req("post", "/api/me/password", json={"current": "admin", "new": "password123"})
        self.assertIn(response.status_code, (404, 405))

    def test_login_rate_limit(self):
        c = Client(self.app)
        for _ in range(5):
            c.login("admin", "x")
        self.assertEqual(c.login("admin", "admin").status_code, 429)

    def test_checklist_order_and_optional_items(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        d = self.op.req("get", f"/api/activities/{aid}").json
        names = [i["name"] for i in d["checklist"]]
        self.assertEqual(names[:7], ["Kerangka Acuan Kegiatan (KAK)", "Form Permintaan", "Undangan", "Daftar Hadir",
                                     "Notula", "Dokumen Komitmen Pengadaan Barang/Jasa", "Bukti Prestasi Pekerjaan"])
        self.assertEqual(d["progress"]["required_total"], 7)
        self.assertNotIn("conditions", d)
        optional = [item for item in d["checklist"] if item["kind"] == "opsional"]
        self.assertGreater(len(optional), 0)
        self.assertTrue(all(not item["required"] for item in optional))

    def test_existing_checklist_items_are_backfilled_as_distinct_catalog_documents(self):
        conn = connect(self.app.config["DATABASE"])
        items = conn.execute(
            "SELECT id, catalog_document_id FROM checklist_items ORDER BY id"
        ).fetchall()
        catalog_count = conn.execute("SELECT COUNT(*) FROM document_catalog").fetchone()[0]
        conn.close()
        catalog_ids = [item["catalog_document_id"] for item in items]
        self.assertTrue(items)
        self.assertTrue(all(catalog_ids))
        self.assertEqual(len(catalog_ids), len(set(catalog_ids)))
        self.assertEqual(catalog_count, len(items))

    def test_document_catalog_selection_shares_edits_and_blocks_removal_with_uploads(self):
        nav = self.op.req("get", "/api/nav").json["categories"]
        sub_a = self.konsumsi_sub()
        sub_b = next(sub["id"] for category in nav for sub in category["subcategories"] if sub["id"] != sub_a)
        created = self.op.req("post", "/api/documents", json={
            "name": "Dokumen Bersama", "description": "Ketentuan awal", "kind": "wajib", "format": "pdf",
        })
        self.assertEqual(created.status_code, 201, created.json)
        document_id = created.json["id"]

        assigned_a = self.op.req("post", f"/api/subcategories/{sub_a}/checklist", json={"document_id": document_id})
        assigned_b = self.op.req("post", f"/api/subcategories/{sub_b}/checklist", json={"document_id": document_id})
        self.assertEqual(assigned_a.status_code, 201, assigned_a.json)
        self.assertEqual(assigned_b.status_code, 201, assigned_b.json)
        duplicate = self.op.req("post", f"/api/subcategories/{sub_a}/checklist", json={"document_id": document_id})
        self.assertEqual(duplicate.status_code, 409)

        updated = self.op.req("put", f"/api/documents/{document_id}", json={
            "name": "Dokumen Bersama Diperbarui", "description": "Ketentuan baru", "kind": "opsional", "format": "pdf",
        })
        self.assertEqual(updated.status_code, 200, updated.json)
        item_a = next(item for item in self.op.req(
            "get", f"/api/subcategories/{sub_a}/checklist").json["items"]
            if item["catalog_document_id"] == document_id)
        item_b = next(item for item in self.op.req(
            "get", f"/api/subcategories/{sub_b}/checklist").json["items"]
            if item["catalog_document_id"] == document_id)
        self.assertEqual(item_a["name"], "Dokumen Bersama Diperbarui")
        self.assertEqual(item_b["description"], "Ketentuan baru")
        self.assertEqual(item_a["kind"], "opsional")

        activity_id = self.make_activity([self.make_pic("dokumen_pic", "PIC Dokumen")], sub=sub_b)
        activity_item = next(item for item in self.op.req(
            "get", f"/api/activities/{activity_id}").json["checklist"] if item["id"] == item_b["id"])
        self.assertEqual(activity_item["name"], "Dokumen Bersama Diperbarui")
        self.assertEqual(self.op.upload(activity_id, item_b["id"], make_pdf("Dokumen Bersama")).status_code, 201)

        blocked = self.op.req("delete", f"/api/checklist/{item_b['id']}")
        self.assertEqual(blocked.status_code, 409)
        self.assertEqual(self.op.req("delete", f"/api/documents/{document_id}").status_code, 409)
        self.assertTrue(any(item["id"] == item_b["id"] for item in self.op.req(
            "get", f"/api/subcategories/{sub_b}/checklist").json["items"]))

        deleted_upload = self.op.req(
            "delete", f"/api/activities/{activity_id}/items/{item_b['id']}/document")
        self.assertEqual(deleted_upload.status_code, 200, deleted_upload.json)
        self.assertEqual(self.op.req("delete", f"/api/checklist/{item_b['id']}").status_code, 200)
        self.assertEqual(self.op.req("delete", f"/api/checklist/{item_a['id']}").status_code, 200)
        self.assertEqual(self.op.req("delete", f"/api/documents/{document_id}").status_code, 200)

    def test_full_workflow_merge_order(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        p = Client(self.app)
        self.assertEqual(p.login("base_operator", "rahasia123").status_code, 200)
        d = p.req("get", f"/api/activities/{aid}").json
        req = [i for i in d["checklist"] if i["required"]]
        # unggah DIBALIK (bukan urutan checklist) -> hasil gabungan tetap urut checklist
        for n, it in enumerate(reversed(req)):
            if n == len(req) - 1:
                m = p.req("get", f"/api/activities/{aid}/merged")
                self.assertEqual(m.status_code, 409)
                self.assertIn("belum lengkap", m.json["error"])
            r = p.upload(aid, it["id"], make_pdf(it["name"], pages=2), name=f"{n}.pdf")
            self.assertIn(r.status_code, (200, 201), r.json)
        d = p.req("get", f"/api/activities/{aid}").json
        self.assertEqual(d["progress"]["status"], "lengkap")
        self.assertEqual(d["progress"]["percent"], 100)
        self.assertTrue(d["merged"]["available"])
        m = p.req("get", f"/api/activities/{aid}/merged")
        self.assertEqual(m.status_code, 200)
        self.assertIn("ARSITA_Pelatihan_SPKRT_Gelombang_1_2026-11-23.pdf", m.headers["Content-Disposition"])
        reader = PdfReader(io.BytesIO(m.data))
        # 1 halaman sampul + 7 halaman pemisah + 7x2 halaman dokumen = 22 halaman
        self.assertEqual(len(reader.pages), 1 + len(req) + 14)
        titles = [o.title for o in reader.outline]
        self.assertEqual(titles, ["Sampul Laporan"] + [f"{idx + 1}. {i['name']}" for idx, i in enumerate(req)])
        cover_txt = " ".join(reader.pages[0].extract_text().split())
        self.assertIn("Laporan", cover_txt)
        self.assertIn("Pelatihan SPKRT Gelombang 1", cover_txt)
        self.assertIn("23 November 2026", cover_txt)
        self.assertIn("Amar", cover_txt)
        div1_txt = " ".join(reader.pages[1].extract_text().split())
        self.assertIn("Dokumen 01", div1_txt)
        self.assertIn(req[0]["name"], div1_txt)
        doc1_txt = reader.pages[2].extract_text()
        if doc1_txt:
            self.assertIn("Kerangka Acuan", doc1_txt)

    def test_optional_docs_do_not_block_completion_and_can_be_uploaded(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        d = self.op.req("get", f"/api/activities/{aid}").json
        for it in d["checklist"]:
            if it["required"]:
                self.op.upload(aid, it["id"], make_pdf(it["name"]))
        d = self.op.req("get", f"/api/activities/{aid}").json
        self.assertTrue(d["progress"]["complete"])
        optional = next(i for i in d["checklist"] if i["kind"] == "opsional")
        self.assertEqual(self.op.upload(aid, optional["id"], make_pdf(optional["name"])).status_code, 201)
        d = self.op.req("get", f"/api/activities/{aid}").json
        self.assertTrue(d["progress"]["complete"])
        self.assertEqual(d["progress"]["required_total"], 7)
        self.assertTrue(d["merged"]["available"])
        self.assertEqual(d["merged"]["doc_count"], 8)
        self.assertEqual(self.op.req("put", f"/api/activities/{aid}/conditions",
                                     json={"conditions": {}}).status_code, 405)

    def test_replace_and_delete_update_merge(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        d = self.op.req("get", f"/api/activities/{aid}").json
        req = [i for i in d["checklist"] if i["required"]]
        for it in req:
            self.op.upload(aid, it["id"], make_pdf(it["name"], 1))
        first = self.op.req("get", f"/api/activities/{aid}/merged").data
        # 1 sampul + 7 pemisah + 7 halaman dokumen = 15 halaman
        self.assertEqual(len(PdfReader(io.BytesIO(first)).pages), 1 + 7 + 7)
        # ganti dokumen ke-3 dengan 3 halaman -> gabungan diperbarui (dokumen lama tak ikut)
        r = self.op.upload(aid, req[2]["id"], make_pdf("baru", 3), name="baru.pdf")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["action"], "replace")
        second = self.op.req("get", f"/api/activities/{aid}/merged").data
        # 1 sampul + 7 pemisah + 9 halaman dokumen = 17 halaman
        self.assertEqual(len(PdfReader(io.BytesIO(second)).pages), 1 + 7 + 9)
        # file lama benar-benar terhapus dari disk (hanya 1 file per item)
        files = list((self.tmp / "uploads" / str(aid)).glob("*.pdf"))
        self.assertEqual(len(files), 7)
        self.assertEqual(len(list((self.tmp / "merged").glob("*.pdf"))), 1)
        # hapus dokumen -> status kembali belum diunggah, gabungan tidak valid, file dihapus
        r = self.op.req("delete", f"/api/activities/{aid}/items/{req[0]['id']}/document")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.json["merged"]["available"])
        self.assertEqual(r.json["progress"]["status"], "proses")
        self.assertEqual(len(list((self.tmp / "uploads" / str(aid)).glob("*.pdf"))), 6)
        self.assertEqual(list((self.tmp / "merged").glob("*.pdf")), [])
        self.assertEqual(self.op.req("get", f"/api/activities/{aid}/merged").status_code, 409)
        hist = self.op.req("get", f"/api/activities/{aid}/history").json["history"]
        self.assertIn("replace", [h["action"] for h in hist])
        self.assertIn("delete", [h["action"] for h in hist])

    def test_activity_delete_removes_document_and_editor_image_objects(self):
        from PIL import Image

        pic = self.make_pic("hapus_kegiatan_pic", "PIC Hapus Kegiatan")
        aid = self.make_activity([pic])
        item_id = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]["id"]
        self.assertEqual(self.op.upload(aid, item_id, make_pdf("dokumen")).status_code, 201)

        image_buffer = io.BytesIO()
        Image.new("RGB", (4, 4), (12, 34, 56)).save(image_buffer, format="PNG")
        uploaded_image = self.op.req(
            "post", f"/api/activities/{aid}/editor-images",
            data={"file": (io.BytesIO(image_buffer.getvalue()), "gambar.png")},
            content_type="multipart/form-data")
        self.assertEqual(uploaded_image.status_code, 201, uploaded_image.json)

        storage = self.app.extensions["arsita_storage"]
        conn = connect(self.app.config["DATABASE"])
        document = conn.execute(
            "SELECT stored_name FROM uploaded_documents WHERE activity_id=?", (aid,)).fetchone()
        image = conn.execute(
            "SELECT object_key FROM editor_images WHERE id=?", (uploaded_image.json["id"],)).fetchone()
        conn.close()
        document_key = document["stored_name"]
        image_key = image["object_key"]
        self.assertTrue(storage.exists(document_key))
        self.assertTrue(storage.exists(image_key))

        response = self.op.req("delete", f"/api/activities/{aid}")
        self.assertEqual(response.status_code, 200, response.json)
        self.assertFalse(storage.exists(document_key))
        self.assertFalse(storage.exists(image_key))

    def test_activity_delete_keeps_database_rows_when_storage_delete_fails(self):
        from backend.storage import StorageError

        pic = self.make_pic("hapus_gagal_pic", "PIC Hapus Gagal")
        aid = self.make_activity([pic])
        item_id = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]["id"]
        self.assertEqual(self.op.upload(aid, item_id, make_pdf("dokumen")).status_code, 201)
        storage = self.app.extensions["arsita_storage"]

        with patch.object(storage, "delete", side_effect=StorageError("R2 unavailable")):
            response = self.op.req("delete", f"/api/activities/{aid}")

        self.assertEqual(response.status_code, 502, response.json)
        conn = connect(self.app.config["DATABASE"])
        self.assertIsNotNone(conn.execute("SELECT 1 FROM activities WHERE id=?", (aid,)).fetchone())
        self.assertIsNotNone(conn.execute(
            "SELECT 1 FROM uploaded_documents WHERE activity_id=?", (aid,)).fetchone())
        conn.close()

    def test_document_delete_keeps_database_row_when_storage_delete_fails(self):
        from backend.storage import StorageError

        pic = self.make_pic("hapus_dokumen_gagal_pic", "PIC Hapus Dokumen Gagal")
        aid = self.make_activity([pic])
        item_id = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]["id"]
        self.assertEqual(self.op.upload(aid, item_id, make_pdf("dokumen")).status_code, 201)
        storage = self.app.extensions["arsita_storage"]

        with patch.object(storage, "delete", side_effect=StorageError("R2 unavailable")):
            response = self.op.req("delete", f"/api/activities/{aid}/items/{item_id}/document")

        self.assertEqual(response.status_code, 502, response.json)
        conn = connect(self.app.config["DATABASE"])
        self.assertIsNotNone(conn.execute(
            "SELECT 1 FROM uploaded_documents WHERE activity_id=? AND checklist_item_id=?",
            (aid, item_id)).fetchone())
        conn.close()

    def test_upload_validation(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        iid = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]["id"]
        self.assertEqual(self.op.upload(aid, iid, b"hello", "a.txt").status_code, 400)          # bukan pdf
        self.assertEqual(self.op.upload(aid, iid, b"<html>x</html>", "a.pdf").status_code, 400)   # ekstensi palsu
        self.assertEqual(self.op.upload(aid, iid, b"%PDF-1.4 rusak", "a.pdf").status_code, 400)  # rusak
        self.assertEqual(self.op.upload(aid, iid, b"", "a.pdf").status_code, 400)
        self.assertEqual(self.op.req("get", "/api/me").json["max_upload_mb"], 10)
        pdf = make_pdf("x")
        big = pdf + b"\0" * (10 * 1024 * 1024 + 1 - len(pdf))
        self.assertEqual(self.op.upload(aid, iid, big, "big.pdf").status_code, 413)
        self.assertIn(self.op.req("put", "/api/settings", json={"max_upload_mb": 5}).status_code, (404, 405))
        # nama file berbahaya tidak dipakai sebagai path
        r = self.op.upload(aid, iid, make_pdf("ok"), "../../etc/passwd.pdf")
        self.assertEqual(r.status_code, 201)
        doc = next(i for i in r.json["checklist"] if i["id"] == iid)["document"]
        self.assertEqual(doc["file_name"], "passwd.pdf")
        self.assertEqual(self.op.upload(aid, 999999, make_pdf("x")).status_code, 404)

    def test_editor_documents_generate_pdf_and_join_activity_merge(self):
        from PIL import Image

        sub = self.konsumsi_sub()
        created = self.op.req("post", f"/api/subcategories/{sub}/checklist", json={
            "name": "Dokumen Editor", "description": "", "kind": "wajib", "format": "editor",
        })
        self.assertEqual(created.status_code, 201, created.json)
        editor_id = created.json["id"]
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        checklist = self.op.req("get", f"/api/activities/{aid}").json["checklist"]
        editor_item = next(item for item in checklist if item["id"] == editor_id)
        self.assertEqual(editor_item["format"], "editor")
        self.assertEqual(self.op.upload(aid, editor_id, make_pdf("wrong format")).status_code, 400)
        empty = self.op.req("post", f"/api/activities/{aid}/items/{editor_id}/editor",
                            json={"content_html": "<p><br></p>"})
        self.assertEqual(empty.status_code, 400)
        remote_image = self.op.req("post", f"/api/activities/{aid}/items/{editor_id}/editor",
                                   json={"content_html": '<p><img src="https://example.com/image.png"></p>'})
        self.assertEqual(remote_image.status_code, 400)
        oversized_table = "<table><tbody>" + "<tr><td>Isi</td></tr>" * 21 + "</tbody></table>"
        rejected_table = self.op.req("post", f"/api/activities/{aid}/items/{editor_id}/editor",
                                     json={"content_html": oversized_table})
        self.assertEqual(rejected_table.status_code, 400)

        for item in checklist:
            if item["required"] and item["id"] != editor_id:
                self.assertEqual(self.op.upload(aid, item["id"], make_pdf(item["name"])).status_code, 201)
        image_buffer = io.BytesIO()
        Image.new("RGB", (20, 10), (20, 90, 160)).save(image_buffer, format="PNG")
        image_data = base64.b64encode(image_buffer.getvalue()).decode("ascii")
        with patch("backend.services.MAX_EDITOR_IMAGE_BYTES", len(image_buffer.getvalue()) - 1):
            too_large_image = self.op.req(
                "post", f"/api/activities/{aid}/items/{editor_id}/editor",
                json={"content_html": f'<p><img src="data:image/png;base64,{image_data}"></p>'})
        self.assertEqual(too_large_image.status_code, 400)
        self.assertIn("maksimal 25 MB", too_large_image.json["error"])
        invalid_layout = self.op.req(
            "post", f"/api/activities/{aid}/items/{editor_id}/editor",
            json={"content_html": "<p>Isi</p>", "layout": {"margin": "huge"}})
        self.assertEqual(invalid_layout.status_code, 400)
        long_content = "".join(f"<p>Bagian halaman ke-{index} untuk menguji aliran dokumen.</p>"
                               for index in range(100))
        saved = self.op.req("post", f"/api/activities/{aid}/items/{editor_id}/editor", json={
            "content_html": "<h1>Ringkasan</h1><p><strong>Isi penting</strong>"
                            '<span style="font-family: Georgia; font-size: 18px; color: #0b5cad; background-color: #fff176">Warna</span>'
                            f'<img src="data:image/png;base64,{image_data}" alt="Logo uji" style="width: 50%; text-align: center">'
                            "<script>alert(1)</script></p>"
                            "<ol><li>Langkah satu</li></ol><p style='text-align: center'>Selesai</p>"
                            "<table style='width: 70%' align='right'><tbody><tr><th>Kolom A</th><th>Kolom B</th></tr>"
                            "<tr><td>Nama</td><td>ARSITA</td></tr></tbody></table>" + long_content,
            "layout": {"margin": "narrow", "paper": "letter", "orientation": "landscape"},
        })
        self.assertEqual(saved.status_code, 201, saved.json)
        doc = next(item for item in saved.json["checklist"] if item["id"] == editor_id)["document"]
        self.assertTrue(saved.json["merged"]["available"])
        self.assertEqual(saved.json["merged"]["doc_count"], 8)
        editor_content = self.op.req("get", f"/api/documents/{doc['id']}/editor")
        self.assertEqual(editor_content.status_code, 200)
        self.assertNotIn("<script", editor_content.json["content_html"])
        self.assertIn("<img", editor_content.json["content_html"])
        self.assertIn("<table ", editor_content.json["content_html"])
        self.assertIn('width="50%"', editor_content.json["content_html"])
        self.assertIn('width="70%"', editor_content.json["content_html"])
        self.assertIn('align="right"', editor_content.json["content_html"])
        self.assertIn("font-family:Georgia", editor_content.json["content_html"])
        self.assertEqual(editor_content.json["layout"], {
            "margin": "narrow", "paper": "letter", "orientation": "landscape",
        })
        editor_content.close()

        file_response = self.op.req("get", f"/api/documents/{doc['id']}/file")
        self.assertEqual(file_response.status_code, 200)
        generated = PdfReader(io.BytesIO(file_response.data))
        editor_page_count = len(generated.pages)
        self.assertGreater(editor_page_count, 1)
        self.assertEqual(float(generated.pages[0].mediabox.width), 792)
        self.assertEqual(float(generated.pages[0].mediabox.height), 612)
        text = generated.pages[0].extract_text()
        self.assertIn("Ringkasan", text)
        self.assertIn("Isi penting", text)
        self.assertIn("Warna", text)
        self.assertIn("Langkah satu", text)
        self.assertIn("Selesai", text)
        self.assertIn("Kolom A", text)
        self.assertIn("ARSITA", text)
        self.assertNotIn("alert", text)
        self.assertIsNotNone(generated.pages[0]["/Resources"].get("/XObject"))
        file_response.close()

        merged_response = self.op.req("get", f"/api/activities/{aid}/merged")
        merged = PdfReader(io.BytesIO(merged_response.data))
        # 1 sampul + 8 pemisah + 7 dokumen wajib 1 hlm + dokumen editor
        self.assertEqual(len(merged.pages), 1 + 8 + 7 + editor_page_count)
        merged_response.close()
        changed_format = self.op.req("put", f"/api/checklist/{editor_id}", json={
            "name": "Dokumen Editor", "description": "", "kind": "wajib", "format": "pdf",
        })
        self.assertEqual(changed_format.status_code, 409)

    def test_editor_image_upload_proxy_and_cleanup(self):
        from PIL import Image

        sub = self.konsumsi_sub()
        created = self.op.req("post", f"/api/subcategories/{sub}/checklist", json={
            "name": "Dokumen Bergambar", "description": "", "kind": "wajib", "format": "editor",
        })
        self.assertEqual(created.status_code, 201, created.json)
        editor_id = created.json["id"]
        pic = self.make_pic("amar", "Amar")
        other = self.make_pic("budi", "Budi")
        aid = self.make_activity([pic])
        other_operator_id = self.make_operator("other_editor_operator", "Operator Lain")
        other_activity = self.make_activity([other], name="Kegiatan Budi",
                                            assigned_operator_id=other_operator_id)

        buffer = io.BytesIO()
        Image.new("RGB", (20, 10), (20, 90, 160)).save(buffer, format="PNG")
        png = buffer.getvalue()
        uploaded = self.op.req("post", f"/api/activities/{aid}/editor-images",
                               data={"file": (io.BytesIO(png), "logo.png")},
                               content_type="multipart/form-data")
        self.assertEqual(uploaded.status_code, 201, uploaded.json)
        image_id = uploaded.json["id"]
        self.assertEqual(uploaded.json["mime"], "image/png")
        self.assertEqual(uploaded.json["url"], f"/api/editor-images/{image_id}")

        fetched = self.op.req("get", uploaded.json["url"])
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.data, png)
        self.assertEqual(fetched.mimetype, "image/png")
        fetched.close()

        fake = self.op.req("post", f"/api/activities/{aid}/editor-images",
                           data={"file": (io.BytesIO(b"bukan gambar"), "palsu.png")},
                           content_type="multipart/form-data")
        self.assertEqual(fake.status_code, 400)

        saved = self.op.req("post", f"/api/activities/{aid}/items/{editor_id}/editor", json={
            "content_html": f'<p>Gambar di R2</p><p><img src="/api/editor-images/{image_id}" alt="Logo"></p>'})
        self.assertEqual(saved.status_code, 201, saved.json)
        doc_id = next(it for it in saved.json["checklist"] if it["id"] == editor_id)["document"]["id"]
        stored = self.op.req("get", f"/api/documents/{doc_id}/editor")
        self.assertIn(f'/api/editor-images/{image_id}', stored.json["content_html"])
        stored.close()

        # Pengguna belum login tidak boleh membuka gambar; Operator lain dapat mengakses bersama
        self.assertEqual(Client(self.app).req("get", f"/api/editor-images/{image_id}").status_code, 401)
        other_operator = Client(self.app)
        self.assertEqual(other_operator.login("other_editor_operator", "rahasia123").status_code, 200)
        other_fetch = other_operator.req("get", f"/api/editor-images/{image_id}")
        self.assertEqual(other_fetch.status_code, 200)
        other_fetch.close()
        self.assertNotEqual(other_activity, aid)

        self.assertEqual(self.op.req("delete", f"/api/activities/{aid}/items/{editor_id}/document").status_code, 200)
        conn = connect(self.app.config["DATABASE"])
        self.assertIsNone(conn.execute("SELECT 1 FROM editor_images WHERE id=?", (image_id,)).fetchone())
        conn.close()
        self.assertEqual(list((self.tmp / "editor-teks").rglob("*.png")), [])

        orphan = self.op.req("get", f"/api/editor-images/{image_id}")
        self.assertEqual(orphan.status_code, 404)

    def test_r2_key_layout_and_folder_classification(self):
        from backend import services

        key = services.r2_document_key(
            {"id": 12, "code": "KGT-000012", "activity_date": "2026-03-05",
             "name": "Kegiatan / Sintuk"},
            {"id": 5, "name": "Notula", "storage_folder": "notula"},
            "Notula final.pdf", "2026-12-08T07:31:12.000Z")
        self.assertRegex(
            key,
            r"^dokumen-pendukung/notula/2026/12/05-03-2026-Kegiatan_Sintuk/"
            r"5_[0-9a-f]{32}_Notula_final\.pdf$")
        custom_key = services.r2_document_key(
            {"id": 13, "code": "KGT-000013", "activity_date": "2026-03-05", "name": "Kegiatan Sensus"},
            {"id": 10, "name": "Anu", "storage_folder": "lainnya"},
            "Anu.pdf", "2026-12-08T07:31:12.000Z")
        self.assertRegex(
            custom_key,
            r"^dokumen-pendukung/anu/2026/12/05-03-2026-Kegiatan_Sensus/"
            r"10_[0-9a-f]{32}_Anu\.pdf$")
        merged = services.r2_merged_key({"id": 12, "code": "KGT-000012"})
        self.assertRegex(merged, r"^pdf-gabungan/KGT-000012/12_[0-9a-f]{32}\.pdf$")
        self.assertTrue(services.new_editor_image_key("png").startswith("editor-teks/"))

        items = {it["name"]: it["storage_folder"] for it in
                 self.op.req("get", f"/api/subcategories/{self.konsumsi_sub()}/checklist").json["items"]}
        self.assertEqual(items["Kerangka Acuan Kegiatan (KAK)"], "kak")
        self.assertEqual(items["Form Permintaan"], "form-permintaan")
        self.assertEqual(items["Undangan"], "undangan")
        self.assertEqual(items["Daftar Hadir"], "daftar-hadir")
        self.assertEqual(items["Notula"], "notula")
        self.assertEqual(items["Dokumen Komitmen Pengadaan Barang/Jasa"], "komitmen-pengadaan")
        self.assertEqual(items["Bukti Prestasi Pekerjaan"], "bukti-prestasi")
        self.assertEqual(items["Surat Setoran Pajak (SSP) PPh 22 sebesar 1,5%"], "ssp-pph-22")
        self.assertEqual(items["SSP PPh 23 sebesar 2%"], "ssp-pph-23")

        added = self.op.req("post", f"/api/subcategories/{self.konsumsi_sub()}/checklist", json={
            "name": "Anu", "description": "", "kind": "opsional", "format": "pdf"})
        self.assertEqual(added.status_code, 201, added.json)
        items = {it["id"]: it["storage_folder"] for it in
                 self.op.req("get", f"/api/subcategories/{self.konsumsi_sub()}/checklist").json["items"]}
        self.assertEqual(items[added.json["id"]], "anu")
        overridden = self.op.req("put", f"/api/checklist/{added.json['id']}", json={
            "name": "Anu", "description": "", "kind": "opsional", "format": "pdf",
            "storage_folder": "undangan"})
        self.assertEqual(overridden.status_code, 200, overridden.json)
        invalid = self.op.req("put", f"/api/checklist/{added.json['id']}", json={
            "name": "Anu", "description": "", "kind": "opsional", "format": "pdf",
            "storage_folder": "../naik"})
        self.assertEqual(invalid.status_code, 400)
        conn = connect(self.app.config["DATABASE"])
        conn.execute("UPDATE checklist_items SET storage_folder='lainnya' WHERE id=?",
                     (added.json["id"],))
        conn.commit()
        conn.close()
        init_db(self.app)
        items = {it["id"]: it["storage_folder"] for it in
                 self.op.req("get", f"/api/subcategories/{self.konsumsi_sub()}/checklist").json["items"]}
        self.assertEqual(items[added.json["id"]], "anu")

    def test_r2_backend_requires_credentials(self):
        with self.assertRaises(RuntimeError):
            create_app({"DATABASE": self.tmp / "r2.db", "DATA_DIR": self.tmp, "STORAGE_DIR": self.tmp,
                        "STORAGE_BACKEND": "r2", "R2_ACCOUNT_ID": "", "R2_ACCESS_KEY_ID": "",
                        "R2_SECRET_ACCESS_KEY": "", "R2_BUCKET": "", "R2_ENDPOINT": "", "TESTING": True})

    def test_existing_checklist_migrates_to_pdf_format(self):
        import sqlite3

        db_path = self.tmp / "legacy-editor.db"
        schema_path = Path(__file__).parent.parent / "backend" / "schema.sql"
        schema = schema_path.read_text(encoding="utf-8")
        schema = schema.replace(
            "  format         TEXT NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','editor','both')),\n"
            "  storage_folder TEXT NOT NULL DEFAULT '', -- subfolder R2: kak, notula, ssp-pph-22, ...\n",
            "  storage_folder TEXT NOT NULL DEFAULT '', -- subfolder R2: kak, notula, ssp-pph-22, ...\n",
        )
        schema = schema.replace(
            "CREATE TABLE IF NOT EXISTS document_catalog (\n"
            "  id             INTEGER PRIMARY KEY AUTOINCREMENT,\n"
            "  name           TEXT NOT NULL,\n"
            "  description    TEXT NOT NULL DEFAULT '',\n"
            "  format         TEXT NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','editor','both')),\n"
            "  storage_folder TEXT NOT NULL DEFAULT '',\n"
            "  kind           TEXT NOT NULL DEFAULT 'wajib' CHECK (kind IN ('wajib','opsional')),\n"
            "  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),\n"
            "  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))\n"
            ");\n\n",
            "",
        )
        schema = schema.replace(
            "  catalog_document_id INTEGER REFERENCES document_catalog(id) ON DELETE RESTRICT,\n", "")
        schema = schema.replace("  content_html      TEXT NOT NULL DEFAULT '',\n", "")
        schema = schema.replace("  editor_layout     TEXT NOT NULL DEFAULT '{}',\n", "")
        conn = sqlite3.connect(db_path)
        conn.executescript(schema)
        conn.close()
        config = {"DATABASE": db_path, "DATA_DIR": self.tmp / "legacy-editor-data",
                  "STORAGE_DIR": self.tmp / "legacy-editor-storage", "STORAGE_BACKEND": "local", "TESTING": True}
        create_app(config)
        conn = connect(db_path)
        item = conn.execute("SELECT format, catalog_document_id FROM checklist_items LIMIT 1").fetchone()
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(uploaded_documents)")}
        self.assertEqual(item["format"], "pdf")
        self.assertIsNotNone(item["catalog_document_id"])
        self.assertIn("content_html", columns)
        self.assertIn("editor_layout", columns)
        conn.close()

    def test_existing_two_format_schema_migrates_to_support_both(self):
        import sqlite3

        db_path = self.tmp / "legacy-two-format.db"
        schema_path = Path(__file__).parent.parent / "backend" / "schema.sql"
        old_schema = schema_path.read_text(encoding="utf-8").replace(
            "CHECK (format IN ('pdf','editor','both'))",
            "CHECK (format IN ('pdf','editor'))",
        )
        conn = sqlite3.connect(db_path)
        conn.executescript(old_schema)
        conn.execute("INSERT INTO roles(name,label) VALUES ('admin','Admin'),('operator','Operator')")
        conn.execute("INSERT INTO app_settings(key,value) VALUES ('role_model_version','3')")
        admin_role = conn.execute("SELECT id FROM roles WHERE name='admin'").fetchone()[0]
        op_role = conn.execute("SELECT id FROM roles WHERE name='operator'").fetchone()[0]
        conn.execute("INSERT INTO users(username,password_hash,full_name,role_id) VALUES ('admin','h','Admin',?)",
                     (admin_role,))
        op_id = conn.execute(
            "INSERT INTO users(username,password_hash,full_name,role_id) VALUES ('op','h','Op',?) RETURNING id",
            (op_role,)).fetchone()[0]
        pic_id = conn.execute("INSERT INTO pic_contacts(full_name) VALUES ('Amar') RETURNING id").fetchone()[0]
        cat_id = conn.execute("INSERT INTO categories(code,name,position) VALUES ('521211','Bahan',1) RETURNING id").fetchone()[0]
        sub_id = conn.execute(
            "INSERT INTO subcategories(category_id,name,position) VALUES (?,'Konsumsi',1) RETURNING id",
            (cat_id,)).fetchone()[0]
        doc_cat_id = conn.execute(
            "INSERT INTO document_catalog(name,description,format,storage_folder,kind) "
            "VALUES ('Notula','','pdf','notula','wajib') RETURNING id").fetchone()[0]
        item_id = conn.execute(
            "INSERT INTO checklist_items(subcategory_id,catalog_document_id,position,name,description,format,storage_folder,kind) "
            "VALUES (?,?,1,'Notula','','pdf','notula','wajib') RETURNING id",
            (sub_id, doc_cat_id)).fetchone()[0]
        act_id = conn.execute(
            "INSERT INTO activities(code,subcategory_id,assigned_operator_id,pic_contact_id,name,activity_date,activity_end_date) "
            "VALUES ('KGT-000001',?,?,?,'Rapat','2026-04-01','2026-04-01') RETURNING id",
            (sub_id, op_id, pic_id)).fetchone()[0]
        conn.execute(
            "INSERT INTO uploaded_documents(activity_id,checklist_item_id,original_name,stored_name,size_bytes,page_count,sha256) "
            "VALUES (?,?,'notula.pdf','key.pdf',10,1,'abc')",
            (act_id, item_id))
        conn.commit()
        conn.close()

        config = {"DATABASE": db_path, "DATA_DIR": self.tmp / "legacy-two-format-data",
                  "STORAGE_DIR": self.tmp / "legacy-two-format-storage", "STORAGE_BACKEND": "local", "TESTING": True}
        create_app(config)

        conn = connect(db_path)
        conn.execute("UPDATE document_catalog SET format='both' WHERE id=?", (doc_cat_id,))
        conn.execute("UPDATE checklist_items SET format='both' WHERE id=?", (item_id,))
        conn.commit()
        self.assertEqual(
            conn.execute("SELECT format FROM document_catalog WHERE id=?", (doc_cat_id,)).fetchone()["format"],
            "both")
        self.assertEqual(
            conn.execute("SELECT format FROM checklist_items WHERE id=?", (item_id,)).fetchone()["format"],
            "both")
        self.assertEqual(
            conn.execute("SELECT original_name FROM uploaded_documents WHERE checklist_item_id=?",
                         (item_id,)).fetchone()["original_name"],
            "notula.pdf")
        conn.close()

    def test_hybrid_format_notula_pdf_editor_transitions_and_cleanup(self):
        from PIL import Image

        sub = self.konsumsi_sub()
        checklist = self.op.req("get", f"/api/subcategories/{sub}/checklist").json["items"]
        notula = next(it for it in checklist if it["name"] == "Notula")
        self.assertEqual(notula["format"], "both")

        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])

        # Unggah PDF langsung ke Notula (format='both')
        pdf_res = self.op.upload(aid, notula["id"], make_pdf("Notula Scan", 2), "notula-scan.pdf")
        self.assertEqual(pdf_res.status_code, 201, pdf_res.json)
        notula_pdf = next(it for it in pdf_res.json["checklist"] if it["id"] == notula["id"])
        self.assertEqual(notula_pdf["document"]["source"], "pdf")
        self.assertEqual(
            self.op.req("get", f"/api/documents/{notula_pdf['document']['id']}/editor").status_code, 404)

        # Ganti Notula dari PDF menjadi Teks Editor beserta gambar
        buffer = io.BytesIO()
        Image.new("RGB", (24, 16), (30, 120, 200)).save(buffer, format="PNG")
        img_res = self.op.req("post", f"/api/activities/{aid}/editor-images",
                              data={"file": (io.BytesIO(buffer.getvalue()), "rapat.png")},
                              content_type="multipart/form-data")
        self.assertEqual(img_res.status_code, 201, img_res.json)
        image_id = img_res.json["id"]

        ed_res = self.op.req("post", f"/api/activities/{aid}/items/{notula['id']}/editor", json={
            "content_html": f'<h2>Notula Rapat</h2><p>Pembahasan resmi.</p><p><img src="/api/editor-images/{image_id}" alt="Foto"></p>',
        })
        self.assertEqual(ed_res.status_code, 200, ed_res.json)
        self.assertEqual(ed_res.json["action"], "replace")
        notula_ed = next(it for it in ed_res.json["checklist"] if it["id"] == notula["id"])
        self.assertEqual(notula_ed["document"]["source"], "editor")
        stored_ed = self.op.req("get", f"/api/documents/{notula_ed['document']['id']}/editor")
        self.assertEqual(stored_ed.status_code, 200, stored_ed.json)
        self.assertIn("Pembahasan resmi.", stored_ed.json["content_html"])

        # Ganti kembali ke PDF; bersihkan HTML dan gambar R2
        pdf_again = self.op.upload(aid, notula["id"], make_pdf("Notula Final", 1), "notula-final-ttd.pdf")
        self.assertEqual(pdf_again.status_code, 200, pdf_again.json)
        self.assertEqual(pdf_again.json["action"], "replace")
        notula_final = next(it for it in pdf_again.json["checklist"] if it["id"] == notula["id"])
        self.assertEqual(notula_final["document"]["source"], "pdf")
        self.assertEqual(
            self.op.req("get", f"/api/documents/{notula_final['document']['id']}/editor").status_code, 404)

        conn = connect(self.app.config["DATABASE"])
        row = conn.execute(
            "SELECT content_html, editor_layout FROM uploaded_documents WHERE id=?",
            (notula_final["document"]["id"],)).fetchone()
        self.assertEqual(row["content_html"], "")
        self.assertEqual(row["editor_layout"], "{}")
        self.assertIsNone(conn.execute("SELECT 1 FROM editor_images WHERE id=?", (image_id,)).fetchone())
        conn.close()
        self.assertEqual(list((self.tmp / "editor-teks").rglob("*.png")), [])

        # Lengkapi item wajib lain untuk memverifikasi PDF gabungan valid
        for it in checklist:
            if it["kind"] == "wajib" and it["id"] != notula["id"]:
                self.assertEqual(
                    self.op.upload(aid, it["id"], make_pdf(it["name"], 1), f"d{it['id']}.pdf").status_code, 201)
        merged_res = self.op.req("get", f"/api/activities/{aid}/merged")
        self.assertEqual(merged_res.status_code, 200)
        self.assertGreaterEqual(len(PdfReader(io.BytesIO(merged_res.data)).pages), 7)
        merged_res.close()

    def test_catalog_format_upgrade_to_both_and_incompatible_downgrade(self):
        sub = self.konsumsi_sub()
        created_doc = self.op.req("post", "/api/documents", json={
            "name": "Dokumen Fleksibel", "description": "", "kind": "opsional", "format": "pdf",
        })
        self.assertEqual(created_doc.status_code, 201, created_doc.json)
        doc_id = created_doc.json["id"]

        assigned = self.op.req("post", f"/api/subcategories/{sub}/checklist", json={"document_id": doc_id})
        self.assertEqual(assigned.status_code, 201, assigned.json)
        item_id = assigned.json["id"]

        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        self.assertEqual(self.op.upload(aid, item_id, make_pdf("Awal", 1), "awal.pdf").status_code, 201)

        # Upgrade pdf -> both diperbolehkan walau sudah ada unggahan PDF
        upgrade = self.op.req("put", f"/api/documents/{doc_id}", json={
            "name": "Dokumen Fleksibel", "description": "", "kind": "opsional", "format": "both",
        })
        self.assertEqual(upgrade.status_code, 200, upgrade.json)

        # Downgrade both -> editor ditolak karena masih ada unggahan PDF
        bad_down = self.op.req("put", f"/api/documents/{doc_id}", json={
            "name": "Dokumen Fleksibel", "description": "", "kind": "opsional", "format": "editor",
        })
        self.assertEqual(bad_down.status_code, 409)

        # Ganti ke Editor -> downgrade both -> pdf ditolak, downgrade both -> editor berhasil
        self.assertEqual(self.op.req("post", f"/api/activities/{aid}/items/{item_id}/editor", json={
            "content_html": "<p>Isi dari editor.</p>",
        }).status_code, 200)
        bad_down_pdf = self.op.req("put", f"/api/documents/{doc_id}", json={
            "name": "Dokumen Fleksibel", "description": "", "kind": "opsional", "format": "pdf",
        })
        self.assertEqual(bad_down_pdf.status_code, 409)
        ok_down_editor = self.op.req("put", f"/api/documents/{doc_id}", json={
            "name": "Dokumen Fleksibel", "description": "", "kind": "opsional", "format": "editor",
        })
        self.assertEqual(ok_down_editor.status_code, 200, ok_down_editor.json)
        ok_up_both = self.op.req("put", f"/api/documents/{doc_id}", json={
            "name": "Dokumen Fleksibel", "description": "", "kind": "opsional", "format": "both",
        })
        self.assertEqual(ok_up_both.status_code, 200, ok_up_both.json)

    def test_rbac(self):
        a = self.make_pic("amar", "Amar")
        b = self.make_pic("budi", "Budi")
        operator_a = self.make_operator("operator_a", "Operator A")
        aid = self.make_activity([a])
        bid = self.make_activity([b], name="Kegiatan Budi")
        pa = Client(self.app)
        pa.login("operator_a", "rahasia123")
        ids = {x["id"] for x in pa.req("get", "/api/activities").json["activities"]}
        self.assertEqual(ids, {aid, bid})
        self.assertEqual(pa.req("get", f"/api/activities/{bid}").status_code, 200)
        iid = self.op.req("get", f"/api/activities/{bid}").json["checklist"][0]["id"]
        self.assertEqual(pa.upload(bid, iid, make_pdf("x")).status_code, 201)
        doc_id = self.op.req("get", f"/api/activities/{bid}").json["checklist"][0]["document"]["id"]
        file_res = pa.req("get", f"/api/documents/{doc_id}/file")
        self.assertEqual(file_res.status_code, 200)
        file_res.close()
        for method, url, kw in [("delete", f"/api/activities/{aid}", {}),
                                ("put", f"/api/activities/{aid}", {"json": {}}),
                                ("get", f"/api/activities/{aid}/history", {}),
                                ("post", "/api/users", {"json": {}}), ("post", "/api/categories", {"json": {"name": "x"}}),
                                ("get", "/api/documents", {}),
                                ("post", "/api/documents", {"json": {"name": "x"}}),
                                ("post", f"/api/subcategories/{self.konsumsi_sub()}/checklist", {"json": {"name": "x"}})]:
            self.assertEqual(pa.req(method, url, **kw).status_code, 403, url)
        self.assertIn(pa.req("put", "/api/settings", json={"max_upload_mb": 5}).status_code, (404, 405))
        self.op.req("put", f"/api/users/{operator_a}", json={"is_active": False})
        self.assertEqual(pa.req("get", "/api/activities").status_code, 401)

    def test_admin_can_upload(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        iid = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]["id"]
        self.assertEqual(self.op.upload(aid, iid, make_pdf("x")).status_code, 201)

    def test_operator_can_create_activity_and_logs_are_admin_only(self):
        pic = self.make_pic("amar", "Amar")
        op_id = self.make_operator("op_logger", "Operator Pencatat")
        client = Client(self.app)
        client.login("op_logger", "rahasia123")
        r = client.req("post", "/api/activities", json={
            "name": "Kegiatan Buatan Operator", "activity_date": "2026-11-23", "activity_end_date": "2026-11-23",
            "location": "Bontang", "notes": "", "subcategory_id": self.konsumsi_sub(), "pic_contact_id": pic})
        self.assertEqual(r.status_code, 201, r.json)
        aid = r.json["id"]

        # Operator tidak melihat identitas pelaku / riwayat log
        op_detail = client.req("get", f"/api/activities/{aid}").json
        self.assertEqual(op_detail["pics"][0]["id"], pic)
        self.assertIsNone(op_detail["created_by_name"])
        self.assertFalse(op_detail["permissions"]["can_view_history"])
        self.assertEqual(client.req("get", f"/api/activities/{aid}/history").status_code, 403)
        self.assertEqual(client.req("get", "/api/dashboard").json["recent_uploads"], [])
        self.assertEqual(client.req("put", f"/api/activities/{aid}", json={}).status_code, 403)

        # Operator mengunggah dokumen -> uploader disembunyikan dari Operator, tetapi terlihat oleh Admin
        first_item = op_detail["checklist"][0]["id"]
        up_res = client.upload(aid, first_item, make_pdf("Notula Op"))
        self.assertEqual(up_res.status_code, 201, up_res.json)
        self.assertIsNone(up_res.json["checklist"][0]["document"]["uploader"])

        # Admin melihat pembuat, uploader, riwayat pembuatan/perubahan/unggahan, dan log dashboard
        admin_detail = self.op.req("get", f"/api/activities/{aid}").json
        self.assertEqual(admin_detail["created_by_name"], "Operator Pencatat")
        self.assertTrue(admin_detail["permissions"]["can_view_history"])
        self.assertEqual(admin_detail["checklist"][0]["document"]["uploader"], "Operator Pencatat")
        self.assertEqual(self.op.req("put", f"/api/activities/{aid}", json={
            "name": "Kegiatan Buatan Operator Rev", "activity_date": "2026-11-23", "activity_end_date": "2026-11-24",
            "location": "Bontang", "notes": "", "pic_contact_id": pic}).status_code, 200)

        hist = self.op.req("get", f"/api/activities/{aid}/history").json["history"]
        actions = [(row["action"], row["username"]) for row in hist]
        self.assertIn(("create", "Operator Pencatat"), actions)
        self.assertIn(("upload", "Operator Pencatat"), actions)
        self.assertIn(("update", "Administrator"), actions)

        recent = self.op.req("get", "/api/dashboard").json["recent_uploads"]
        self.assertTrue(any(row["action"] == "create" and row["username"] == "Operator Pencatat" for row in recent))

        # Akun Operator dapat dihapus tanpa error dan log/nama pengunggah tetap terjaga
        self.assertEqual(self.op.req("delete", f"/api/users/{op_id}").status_code, 200)
        after_del = self.op.req("get", f"/api/activities/{aid}").json
        self.assertEqual(after_del["checklist"][0]["document"]["uploader"], "Operator Pencatat")

    def test_three_role_rbac_admin_pic_operator(self):
        from werkzeug.security import generate_password_hash
        from backend.db import get_db, insert_id

        pic_id = self.make_pic("pic_budi", "Budi PIC")
        pic2_id = self.make_pic("pic_siti", "Siti PIC")

        # Akun Admin tidak boleh dibuat, diubah, dipromosikan, atau dihapus melalui halaman web
        admin_create = self.op.req("post", "/api/users", json={
            "username": "admin_kedua", "full_name": "Admin Kedua", "password": "rahasia123", "role": "admin",
        })
        self.assertEqual(admin_create.status_code, 403, admin_create.json)

        seed_admin_id = self.op.req("get", "/api/me").json["user"]["id"]
        self.assertEqual(
            self.op.req("put", f"/api/users/{seed_admin_id}", json={"full_name": "Admin Diubah"}).status_code,
            403,
        )
        self.assertEqual(
            self.op.req("put", f"/api/users/{pic_id}", json={"role": "admin"}).status_code,
            403,
        )
        self.assertEqual(
            self.op.req("delete", f"/api/users/{seed_admin_id}").status_code,
            403,
        )

        # Simulasi akun Admin tambahan yang dibuat lewat sistem/DB langsung (bukan lewat web)
        with self.app.app_context():
            db = get_db()
            admin_role_id = db.execute("SELECT id FROM roles WHERE name='admin'").fetchone()["id"]
            admin2_id = insert_id(
                db,
                "INSERT INTO users(username,password_hash,full_name,role_id) VALUES (?,?,?,?)",
                ("admin_kedua", generate_password_hash("rahasia123"), "Admin Kedua", admin_role_id),
            )
            db.commit()

        self.assertEqual(
            self.op.req("put", f"/api/users/{admin2_id}", json={"full_name": "Admin Kedua Rev"}).status_code,
            403,
        )
        self.assertEqual(
            self.op.req("delete", f"/api/users/{admin2_id}").status_code,
            403,
        )

        bad_role = self.op.req("post", "/api/users", json={
            "username": "invalid_user", "full_name": "Invalid", "password": "rahasia123", "role": "user",
        })
        self.assertEqual(bad_role.status_code, 400, bad_role.json)

        # Operator memilih PIC: hanya akun Admin (selain Administrator bawaan) dan PIC yang muncul
        operator = Client(self.app)
        self.assertEqual(operator.login("base_operator", "rahasia123").status_code, 200)
        pic_options = operator.req("get", "/api/pic-options?active=1").json["pics"]
        option_roles = {row["role"] for row in pic_options}
        option_ids = {row["id"] for row in pic_options}
        option_usernames = {row["username"] for row in pic_options}
        self.assertEqual(option_roles, {"admin", "pic"})
        self.assertIn(pic_id, option_ids)
        self.assertIn(pic2_id, option_ids)
        self.assertIn(admin2_id, option_ids)
        self.assertNotIn("admin", option_usernames)
        self.assertNotIn(self.default_operator_id, option_ids)

        bad_seed_pic = operator.req("post", "/api/activities", json={
            "name": "PIC Administrator Ditolak", "activity_date": "2026-11-23", "activity_end_date": "2026-11-23",
            "location": "Bontang", "notes": "", "subcategory_id": self.konsumsi_sub(),
            "pic_user_id": seed_admin_id,
        })
        self.assertEqual(bad_seed_pic.status_code, 400)

        bad_pic_act = operator.req("post", "/api/activities", json={
            "name": "PIC Operator Ditolak", "activity_date": "2026-11-23", "activity_end_date": "2026-11-23",
            "location": "Bontang", "notes": "", "subcategory_id": self.konsumsi_sub(),
            "pic_user_id": self.default_operator_id,
        })
        self.assertEqual(bad_pic_act.status_code, 400)

        created = operator.req("post", "/api/activities", json={
            "name": "Kegiatan Pilih Admin", "activity_date": "2026-11-23", "activity_end_date": "2026-11-23",
            "location": "Bontang", "notes": "", "subcategory_id": self.konsumsi_sub(), "pic_user_id": pic_id,
        })
        self.assertEqual(created.status_code, 201, created.json)
        aid = created.json["id"]

        # PIC dapat login, kelola kategori/dokumen/checklist & edit kegiatan, tetapi ditolak di Manajemen Akun & Log
        pic_client = Client(self.app)
        self.assertEqual(pic_client.login("pic_budi", "rahasia123").status_code, 200)
        pic_detail = pic_client.req("get", f"/api/activities/{aid}").json
        self.assertTrue(pic_detail["permissions"]["can_manage"])
        self.assertFalse(pic_detail["permissions"]["can_view_history"])
        self.assertEqual(pic_client.req("put", f"/api/activities/{aid}", json={
            "name": "Kegiatan Diedit PIC", "activity_date": "2026-11-23", "activity_end_date": "2026-11-24",
            "location": "Bontang", "notes": "", "pic_user_id": pic2_id,
        }).status_code, 200)
        cat_res = pic_client.req("post", "/api/categories", json={"name": "Kategori PIC", "code": ""})
        self.assertEqual(cat_res.status_code, 201, cat_res.json)
        self.assertEqual(pic_client.req("get", "/api/documents").status_code, 200)
        self.assertEqual(pic_client.req("put", "/api/me/profile", json={"full_name": "Budi PIC Rev"}).status_code, 200)
        self.assertEqual(pic_client.req("get", "/api/users").status_code, 403)
        self.assertEqual(pic_client.req("get", "/api/logs").status_code, 403)
        self.assertEqual(pic_client.req("get", f"/api/activities/{aid}/history").status_code, 403)

        # Akun PIC yang masih dipakai pada kegiatan tidak bisa dihapus langsung (409), tetapi dapat dinonaktifkan
        self.assertEqual(self.op.req("delete", f"/api/users/{pic2_id}").status_code, 409)
        self.assertEqual(self.op.req("put", f"/api/users/{pic2_id}", json={"is_active": False}).status_code, 200)
        self.assertEqual(self.op.req("get", f"/api/activities/{aid}").json["pics"][0]["id"], pic2_id)

    def test_operator_accesses_all_activities_and_can_manage_documents(self):
        pic = self.make_pic("amar", "Amar")
        other_pic = self.make_pic("budi", "Budi")
        uid = self.make_operator("operator1", "Operator")
        aid = self.make_activity([pic])
        other_id = self.make_activity([other_pic], name="Kegiatan Lain")

        operator = Client(self.app)
        self.assertEqual(operator.login("operator1", "rahasia123").status_code, 200)
        created_by_op = operator.req("post", "/api/activities", json={
            "name": "Kegiatan Operator", "activity_date": "2026-11-23", "activity_end_date": "2026-11-23",
            "location": "Bontang", "notes": "", "subcategory_id": self.konsumsi_sub(), "pic_contact_id": other_pic})
        self.assertEqual(created_by_op.status_code, 201, created_by_op.json)
        third_id = created_by_op.json["id"]

        listed = self.op.req("get", "/api/users?role=operator").json["users"]
        user_record = next(user for user in listed if user["id"] == uid)
        self.assertEqual(user_record["role_label"], "Operator")
        self.assertEqual(user_record["activity_count"], 1)

        self.assertEqual({a["id"] for a in operator.req("get", "/api/activities").json["activities"]},
                         {aid, other_id, third_id})
        detail = operator.req("get", f"/api/activities/{aid}").json
        self.assertTrue(detail["permissions"]["can_upload"])
        self.assertTrue(detail["permissions"]["can_delete_document"])
        self.assertNotIn("can_edit_conditions", detail["permissions"])
        self.assertFalse(detail["permissions"]["can_view_history"])
        self.assertEqual(operator.req("get", f"/api/activities/{aid}/history").status_code, 403)
        self.assertEqual(operator.req("put", f"/api/activities/{aid}/conditions",
                                      json={"conditions": {"pph22": True}}).status_code, 405)
        self.assertEqual(operator.req("post", "/api/activities", json={}).status_code, 400)
        self.assertEqual(operator.req("get", "/api/users").status_code, 403)

        required = [item for item in detail["checklist"] if item["required"]]
        for item in required:
            response = operator.upload(aid, item["id"], make_pdf(item["name"]))
            self.assertIn(response.status_code, (200, 201), response.json)
        self.assertEqual(operator.req("get", f"/api/activities/{aid}/merged").status_code, 200)
        first = required[0]
        self.assertEqual(operator.upload(aid, first["id"], make_pdf("diganti")).status_code, 200)
        self.assertEqual(operator.req("delete", f"/api/activities/{aid}/items/{first['id']}/document").status_code, 200)
        other_item = self.op.req("get", f"/api/activities/{other_id}").json["checklist"][0]
        self.assertEqual(operator.upload(other_id, other_item["id"], make_pdf("operator")).status_code, 201)

    def test_legacy_user_role_migrates_to_operator(self):
        from werkzeug.security import generate_password_hash

        pic = self.make_pic("legacy_pic", "Legacy PIC")
        assigned_activity = self.make_activity([pic], name="Kegiatan Ditugaskan")
        conn = connect(self.tmp / "t.db")
        old_user_id = conn.execute("INSERT INTO roles(name,label) VALUES ('user','User')").lastrowid
        legacy_user_id = conn.execute(
            "INSERT INTO users(username,password_hash,full_name,role_id) VALUES (?,?,?,?)",
            ("legacy_user", generate_password_hash("rahasia123"), "Legacy User", old_user_id)).lastrowid
        conn.execute("DROP TRIGGER activities_assignment_update")
        conn.execute("UPDATE activities SET assigned_operator_id=NULL WHERE id=?", (assigned_activity,))
        conn.execute("INSERT INTO activity_users(activity_id,user_id) VALUES (?,?)",
                     (assigned_activity, legacy_user_id))
        conn.execute("DELETE FROM app_settings WHERE key='role_model_version'")
        conn.commit()
        conn.close()
        init_db(self.app)
        migrated = self.op.req("get", "/api/users?role=operator").json["users"]
        self.assertIn("legacy_user", [user["username"] for user in migrated])
        self.assertEqual(self.op.req("get", "/api/me").json["user"]["role"], "admin")
        legacy_client = Client(self.app)
        self.assertEqual(legacy_client.login("legacy_user", "rahasia123").status_code, 200)
        self.assertEqual(
            {activity["id"] for activity in legacy_client.req("get", "/api/activities").json["activities"]},
            {assigned_activity})

        conn = connect(self.tmp / "t.db")
        self.assertEqual({row["name"] for row in conn.execute("SELECT name FROM roles")},
                         {"admin", "pic", "operator"})
        conn.close()

    def test_legacy_operator_accounts_require_manual_migration(self):
        pic = self.make_pic("legacy_pic", "Legacy PIC")
        aid = self.make_activity([pic])
        conn = connect(self.tmp / "t.db")
        conn.execute("DROP TRIGGER activities_assignment_update")
        conn.execute("UPDATE activities SET assigned_operator_id=NULL WHERE id=?", (aid,))
        conn.execute("DELETE FROM app_settings WHERE key='role_model_version'")
        conn.commit()
        conn.close()
        with self.assertRaisesRegex(RuntimeError, "pemetaan manual"):
            init_db(self.app)

    def test_legacy_v3_activities_migrate_pic_user_to_admin(self):
        conn = connect(self.tmp / "t.db")
        admin_id = conn.execute("SELECT id FROM users WHERE username='admin'").fetchone()["id"]
        sub_id = self.konsumsi_sub()
        contact_id = conn.execute("INSERT INTO pic_contacts(full_name) VALUES ('Kontak Lama')").lastrowid
        conn.execute("DROP TRIGGER IF EXISTS activities_assignment_insert")
        conn.execute("DROP TRIGGER IF EXISTS activities_assignment_update")
        aid = conn.execute(
            "INSERT INTO activities(code,subcategory_id,pic_contact_id,pic_user_id,name,activity_date,activity_end_date) "
            "VALUES ('KGT-LEGACY-1',?,?,NULL,'Kegiatan V3','2026-11-23','2026-11-23')",
            (sub_id, contact_id),
        ).lastrowid
        conn.execute("UPDATE app_settings SET value='3' WHERE key='role_model_version'")
        conn.commit()
        conn.close()

        init_db(self.app)
        conn = connect(self.tmp / "t.db")
        row = conn.execute("SELECT pic_user_id FROM activities WHERE id=?", (aid,)).fetchone()
        version = conn.execute("SELECT value FROM app_settings WHERE key='role_model_version'").fetchone()["value"]
        conn.close()
        self.assertEqual(row["pic_user_id"], admin_id)
        self.assertEqual(version, "4")

    def test_category_icon_selection(self):
        created = self.op.req("post", "/api/categories", json={
            "name": "Transportasi", "code": "", "icon_key": "plane"})
        self.assertEqual(created.status_code, 201, created.json)
        categories = self.op.req("get", "/api/nav").json["categories"]
        category = next(item for item in categories if item["id"] == created.json["id"])
        self.assertEqual(category["icon_key"], "plane")
        self.assertEqual(self.op.req("put", f"/api/categories/{category['id']}", json={
            "name": "Transportasi", "code": "", "icon_key": "wallet"}).status_code, 200)
        self.assertEqual(self.op.req("put", f"/api/categories/{category['id']}", json={
            "name": "Transportasi", "code": "", "icon_key": "not-an-icon"}).status_code, 400)

    def test_dashboard_and_filters(self):
        pic = self.make_pic("amar", "Amar")
        a1 = self.make_activity([pic])
        self.make_activity([pic], name="Kegiatan Dua")
        d = self.op.req("get", "/api/dashboard").json
        self.assertEqual(d["stats"]["total"], 2)
        self.assertEqual(d["stats"]["incomplete"], 2)
        iid = self.op.req("get", f"/api/activities/{a1}").json["checklist"][0]["id"]
        self.op.upload(a1, iid, make_pdf("x"))
        d = self.op.req("get", "/api/dashboard").json
        self.assertEqual(d["stats"]["running"], 1)
        self.assertEqual(len(d["recent_uploads"]), 3)
        self.assertEqual(d["recent_uploads"][0]["action"], "upload")
        r = self.op.req("get", "/api/activities?status=proses").json["activities"]
        self.assertEqual([x["id"] for x in r], [a1])
        r = self.op.req("get", "/api/activities?q=Dua").json["activities"]
        self.assertEqual(len(r), 1)
        r = self.op.req("get", "/api/activities?q=%25").json["activities"]      # wildcard di-escape
        self.assertEqual(r, [])
        self.assertEqual(len(self.op.req("get", "/api/activities?date_from=2026-11-24").json["activities"]), 0)

    def test_activity_list_can_request_all_results(self):
        pic = self.make_pic("indeks_pic", "PIC Indeks")
        first_id = self.make_activity([pic])
        db = connect(self.app.config["DATABASE"])
        try:
            activity = db.execute(
                "SELECT subcategory_id, created_by, pic_user_id, assigned_operator_id "
                "FROM activities WHERE id=?", (first_id,)).fetchone()
            db.executemany(
                "INSERT INTO activities(code,subcategory_id,assigned_operator_id,pic_user_id,name,activity_date,"
                "activity_end_date,location,created_by) VALUES (?,?,?,?,?,?,?,?,?)",
                [(f"KGT-TEST-{i:04d}", activity["subcategory_id"], activity["assigned_operator_id"],
                  activity["pic_user_id"], f"Kegiatan {i}", "2026-11-23", "2026-11-23", "Bontang",
                  activity["created_by"]) for i in range(1000)])
            db.commit()
        finally:
            db.close()

        default = self.op.req("get", "/api/activities")
        all_results = self.op.req("get", "/api/activities?all=1")
        self.assertEqual(default.status_code, 200)
        self.assertEqual(all_results.status_code, 200)
        self.assertEqual(len(default.json["activities"]), 1000)
        self.assertEqual(len(all_results.json["activities"]), 1001)

    def test_dashboard_incomplete_activities_are_newest_first(self):
        pic = self.make_pic("dashboard_pic", "Dashboard PIC")
        dates = ["2026-11-10", "2026-11-17", "2026-11-23", "2026-12-01", "2026-12-04", "2026-12-07"]
        for index, activity_date in enumerate(dates):
            self.make_activity([pic], name=f"Kegiatan {index}", activity_date=activity_date)

        incomplete = self.op.req("get", "/api/dashboard").json["incomplete"]
        self.assertEqual([activity["activity_date"] for activity in incomplete[:5]],
                         sorted(dates, reverse=True)[:5])

    def test_activity_date_range_and_validation(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic], activity_end_date="2026-11-25")
        detail = self.op.req("get", f"/api/activities/{aid}").json
        self.assertEqual(detail["activity_date"], "2026-11-23")
        self.assertEqual(detail["activity_end_date"], "2026-11-25")
        overlap = self.op.req("get", "/api/activities?date_from=2026-11-24&date_to=2026-11-24").json["activities"]
        self.assertEqual([activity["id"] for activity in overlap], [aid])
        self.assertEqual(len(self.op.req("get", "/api/activities?date_from=2026-11-26").json["activities"]), 0)

        updated = self.op.req("put", f"/api/activities/{aid}", json={
            "name": "Kegiatan Rentang Diperbarui", "activity_date": "2026-11-22", "activity_end_date": "2026-11-24",
            "location": "Bontang", "notes": "", "pic_contact_id": pic,
            "assigned_operator_id": self.default_operator_id,
        })
        self.assertEqual(updated.status_code, 200, updated.json)
        detail = self.op.req("get", f"/api/activities/{aid}").json
        self.assertEqual((detail["activity_date"], detail["activity_end_date"]), ("2026-11-22", "2026-11-24"))

        legacy_id = self.make_activity([pic], name="Kegiatan Tanggal Tunggal")
        legacy = self.op.req("get", f"/api/activities/{legacy_id}").json
        self.assertEqual(legacy["activity_end_date"], legacy["activity_date"])

        invalid = self.op.req("post", "/api/activities", json={
            "name": "Rentang tidak valid", "activity_date": "2026-11-23", "activity_end_date": "2026-11-22",
            "location": "Bontang", "notes": "", "pic_contact_id": pic,
            "assigned_operator_id": self.default_operator_id, "subcategory_id": self.konsumsi_sub(),
        })
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(invalid.json["field"], "activity_end_date")

    def test_existing_activity_gets_end_date_migration(self):
        import sqlite3

        legacy_db = self.tmp / "legacy.db"
        schema_path = Path(__file__).parent.parent / "backend" / "schema.sql"
        schema = schema_path.read_text(encoding="utf-8").replace(
            "  activity_end_date TEXT NOT NULL DEFAULT '', -- tanggal selesai, YYYY-MM-DD\n", "")
        conn = sqlite3.connect(legacy_db)
        conn.executescript(schema)
        conn.execute("PRAGMA foreign_keys=OFF")
        admin_role = conn.execute("INSERT INTO roles(name,label) VALUES ('admin','Admin')").lastrowid
        operator_role = conn.execute("INSERT INTO roles(name,label) VALUES ('operator','Operator')").lastrowid
        conn.execute("INSERT INTO users(username,password_hash,full_name,role_id) VALUES ('admin','hash','Admin',?)",
                     (admin_role,))
        conn.execute("INSERT INTO users(username,password_hash,full_name,role_id) VALUES ('op','hash','Operator',?)",
                     (operator_role,))
        pic_id = conn.execute("INSERT INTO pic_contacts(full_name) VALUES ('PIC Lama')").lastrowid
        conn.execute(
            "INSERT INTO activities(subcategory_id,assigned_operator_id,pic_contact_id,name,activity_date,location,notes,created_by) "
            "VALUES (1,2,?,'Kegiatan lama','2026-11-23','','',1)", (pic_id,)
        )
        conn.commit()
        conn.close()

        create_app({"DATABASE": legacy_db, "DATA_DIR": self.tmp / "legacy-data",
                    "STORAGE_DIR": self.tmp / "legacy-storage", "STORAGE_BACKEND": "local", "TESTING": True})
        conn = sqlite3.connect(legacy_db)
        activity_end_date = conn.execute("SELECT activity_end_date FROM activities").fetchone()[0]
        conn.close()
        self.assertEqual(activity_end_date, "2026-11-23")

    def test_checklist_editing_updates_activities(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        sub = self.konsumsi_sub()
        for it in self.op.req("get", f"/api/activities/{aid}").json["checklist"]:
            if it["required"]:
                self.op.upload(aid, it["id"], make_pdf(it["name"]))
        self.assertTrue(self.op.req("get", f"/api/activities/{aid}").json["merged"]["available"])
        r = self.op.req("post", f"/api/subcategories/{sub}/checklist",
                        json={"name": "Dokumen Baru", "description": "", "kind": "wajib"})
        self.assertEqual(r.status_code, 201)
        d = self.op.req("get", f"/api/activities/{aid}").json
        self.assertFalse(d["progress"]["complete"])
        self.assertFalse(d["merged"]["available"])
        # Jenis lama "kondisional" tidak lagi diterima.
        bad = self.op.req("post", f"/api/subcategories/{sub}/checklist", json={"name": "Z", "kind": "kondisional"})
        self.assertEqual(bad.status_code, 400)
        # hapus kegiatan -> file ikut terhapus
        self.assertEqual(self.op.req("delete", f"/api/activities/{aid}").status_code, 200)
        self.assertEqual(list(self.tmp.glob("uploads/**/*.pdf")), [])
        self.assertEqual(list((self.tmp / "merged").glob("*.pdf")), [])

    def test_legacy_conditional_items_migrate_to_optional_notes(self):
        db_path = self.tmp / "legacy-conditions.db"
        data_dir = self.tmp / "legacy-conditions-data"
        storage_dir = self.tmp / "legacy-conditions-storage"
        config = {"DATABASE": db_path, "DATA_DIR": data_dir, "STORAGE_DIR": storage_dir,
                  "STORAGE_BACKEND": "local", "TESTING": True}
        create_app(config)
        conn = connect(db_path)
        item = conn.execute("SELECT id, subcategory_id FROM checklist_items ORDER BY id LIMIT 1").fetchone()
        operator_role = conn.execute("SELECT id FROM roles WHERE name='operator'").fetchone()["id"]
        operator_id = conn.execute(
            "INSERT INTO users(username,password_hash,full_name,role_id) VALUES ('operator','hash','Operator',?)",
            (operator_role,)).lastrowid
        admin_id = conn.execute("SELECT id FROM users WHERE username='admin'").fetchone()["id"]
        aid = conn.execute(
            "INSERT INTO activities(subcategory_id,assigned_operator_id,pic_user_id,name,activity_date) "
            "VALUES (?,?,?,?,?)",
            (item["subcategory_id"], operator_id, admin_id, "Legacy", "2026-11-23")).lastrowid
        conn.execute("INSERT INTO conditions(key,label,description,position) VALUES (?,?,?,?)",
                     ("legacy", "Syarat lama", "Berlaku untuk transaksi tertentu.", 1))
        conn.execute("UPDATE checklist_items SET kind='kondisional', condition_key='legacy' WHERE id=?",
                     (item["id"],))
        conn.execute("INSERT INTO activity_conditions(activity_id,condition_key,enabled) VALUES (?,?,1)",
                     (aid, "legacy"))
        conn.commit()
        conn.close()

        create_app(config)
        conn = connect(db_path)
        migrated = conn.execute("SELECT kind, description, condition_key FROM checklist_items WHERE id=?",
                                (item["id"],)).fetchone()
        self.assertEqual(migrated["kind"], "opsional")
        self.assertIn("Berlaku untuk transaksi tertentu.", migrated["description"])
        self.assertIsNone(migrated["condition_key"])
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM activity_conditions").fetchone()[0], 0)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM conditions").fetchone()[0], 0)
        conn.close()

    def test_category_management(self):
        self.assertEqual(self.op.req("post", "/api/categories", json={"name": "Terlalu Panjang", "code": "12345678"}).status_code, 400)
        self.assertEqual(self.op.req("post", "/api/categories", json={"name": "Bukan Angka", "code": "5212AB"}).status_code, 400)
        r = self.op.req("post", "/api/categories", json={"name": "Belanja Uji", "code": "5299991"})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.op.req("put", f"/api/categories/{r.json['id']}", json={"name": "Belanja Uji", "code": "12345678"}).status_code, 400)
        nav = self.op.req("get", "/api/nav").json["categories"]
        self.assertEqual(nav[-1]["name"], "Belanja Uji")
        self.assertEqual(len(nav[-1]["subcategories"]), 1)
        cid = r.json["id"]
        sub = self.op.req("post", f"/api/categories/{cid}/subcategories", json={"name": "Subkategori B"})
        self.assertEqual(sub.status_code, 201)
        nav = self.op.req("get", "/api/nav").json["categories"][-1]
        self.assertEqual([(item["name"], item["is_default"]) for item in nav["subcategories"]],
                         [("Subkategori B", False)])
        self.assertEqual(self.op.req("delete", f"/api/subcategories/{sub.json['id']}").status_code, 200)
        nav = self.op.req("get", "/api/nav").json["categories"][-1]
        self.assertEqual(len(nav["subcategories"]), 1)
        self.assertTrue(nav["subcategories"][0]["is_default"])
        self.assertEqual(self.op.req("delete", f"/api/categories/{r.json['id']}").status_code, 200)
        # kategori berisi kegiatan tidak bisa dihapus
        pic = self.make_pic("amar", "Amar")
        self.make_activity([pic])
        cid = self.op.req("get", "/api/nav").json["categories"][0]["id"]
        self.assertEqual(self.op.req("delete", f"/api/categories/{cid}").status_code, 409)

    def test_startup_removes_unused_default_subcategory_when_named_one_exists(self):
        created = self.op.req("post", "/api/categories", json={"name": "Kategori Migrasi", "code": "529998"})
        self.assertEqual(created.status_code, 201)
        cid = created.json["id"]
        conn = connect(self.app.config["DATABASE"])
        conn.execute(
            "INSERT INTO subcategories(category_id,name,position,is_default) VALUES (?,?,2,0)",
            (cid, "Subkategori B"))
        conn.commit()
        conn.close()

        init_db(self.app)
        category = next(c for c in self.op.req("get", "/api/nav").json["categories"] if c["id"] == cid)
        self.assertEqual([sub["name"] for sub in category["subcategories"]], ["Subkategori B"])

    def test_postgres_adapter_translates_placeholders_and_returns_insert_id(self):
        class FakeCursor:
            def execute(self, sql, args):
                self.sql = sql
                self.args = args

            def fetchone(self):
                return {"id": 23}

        class FakeConnection:
            def __init__(self):
                self.cursors = []

            def cursor(self):
                cursor = FakeCursor()
                self.cursors.append(cursor)
                return cursor

        native = FakeConnection()
        connection = _PostgresConnection(native)
        self.assertEqual(insert_id(connection, "INSERT INTO users(username) VALUES (?)", ("op",)), 23)
        self.assertEqual(native.cursors[0].sql, "INSERT INTO users(username) VALUES (%s) RETURNING id")
        self.assertEqual(native.cursors[0].args, ("op",))

    def test_editor_image_reference_query_uses_a_postgres_parameter(self):
        from backend.services import _referenced_editor_image_ids

        class FakeCursor:
            def execute(self, sql, args=()):
                self.sql = sql
                self.args = args

            def __iter__(self):
                return iter(())

        class FakeConnection:
            def __init__(self):
                self.cursors = []

            def cursor(self):
                cursor = FakeCursor()
                self.cursors.append(cursor)
                return cursor

        native = FakeConnection()
        connection = _PostgresConnection(native)
        self.assertEqual(_referenced_editor_image_ids(connection), set())
        self.assertEqual(
            native.cursors[0].sql,
            "SELECT content_html FROM uploaded_documents WHERE content_html LIKE %s",
        )
        self.assertEqual(native.cursors[0].args, ("%/api/editor-images/%",))

    def test_postgres_migration_uses_explicit_existing_activity_assignments(self):
        from backend.pg_migrate import _legacy_mappings

        pic = self.make_pic("migration_pic", "PIC Migrasi")
        aid = self.make_activity([pic])
        source = connect(self.tmp / "t.db")
        try:
            users, _, _, activities = _legacy_mappings(source, {})
        finally:
            source.close()
        activity, pic_id, operator_id = next(item for item in activities if item[0]["id"] == aid)
        self.assertEqual((pic_id, operator_id), (pic, None))
        self.assertEqual(activity["name"], "Pelatihan SPKRT Gelombang 1")
        self.assertTrue(any(u["id"] == pic for u in users))

    def test_activity_rename_relocates_r2_document_folder_keys(self):
        from backend import services

        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic], name="Sensus Ekonomi", activity_date="2026-12-01",
                                 activity_end_date="2026-12-03")
        checklist = self.op.req("get", f"/api/activities/{aid}").json["checklist"]
        kak = next(it for it in checklist if "KAK" in it["name"])
        notula = next(it for it in checklist if it["name"] == "Notula")

        with patch("backend.services.new_document_key", side_effect=services.r2_document_key):
            self.assertEqual(self.op.upload(aid, kak["id"], make_pdf("KAK", 1), "kak.pdf").status_code, 201)
            self.assertEqual(self.op.upload(aid, notula["id"], make_pdf("Notula", 1), "notula.pdf").status_code, 201)

        conn = connect(self.app.config["DATABASE"])
        before = conn.execute(
            "SELECT id, stored_name FROM uploaded_documents WHERE activity_id=? ORDER BY id", (aid,)
        ).fetchall()
        conn.close()
        self.assertEqual(len(before), 2)
        for row in before:
            self.assertIn("/01-12-2026-Sensus_Ekonomi/", row["stored_name"])
            self.assertTrue((self.tmp / row["stored_name"]).is_file())

        updated = self.op.req("put", f"/api/activities/{aid}", json={
            "name": "Sensus Ekonomi by", "activity_date": "2026-12-05", "activity_end_date": "2026-12-06",
            "location": "Hotel Sintuk", "notes": "", "pic_contact_id": pic,
        })
        self.assertEqual(updated.status_code, 200, updated.json)

        conn = connect(self.app.config["DATABASE"])
        after = conn.execute(
            "SELECT id, stored_name FROM uploaded_documents WHERE activity_id=? ORDER BY id", (aid,)
        ).fetchall()
        conn.close()
        for old_row, new_row in zip(before, after):
            self.assertEqual(old_row["id"], new_row["id"])
            self.assertIn("/05-12-2026-Sensus_Ekonomi_by/", new_row["stored_name"])
            self.assertEqual(old_row["stored_name"].split("/")[-1], new_row["stored_name"].split("/")[-1])
            self.assertTrue((self.tmp / new_row["stored_name"]).is_file())
            self.assertFalse((self.tmp / old_row["stored_name"]).exists())
            dl = self.op.req("get", f"/api/documents/{new_row['id']}/file")
            self.assertEqual(dl.status_code, 200)
            dl.close()

    def test_activity_rename_rolls_back_when_storage_copy_fails(self):
        from backend import services
        from backend.storage import StorageError, get_storage

        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic], name="Sensus Ekonomi", activity_date="2026-12-01",
                                 activity_end_date="2026-12-03")
        checklist = self.op.req("get", f"/api/activities/{aid}").json["checklist"]
        first, second = checklist[0], checklist[1]

        with patch("backend.services.new_document_key", side_effect=services.r2_document_key):
            self.assertEqual(self.op.upload(aid, first["id"], make_pdf("Satu", 1), "satu.pdf").status_code, 201)
            self.assertEqual(self.op.upload(aid, second["id"], make_pdf("Dua", 1), "dua.pdf").status_code, 201)

        conn = connect(self.app.config["DATABASE"])
        before = conn.execute(
            "SELECT id, stored_name FROM uploaded_documents WHERE activity_id=? ORDER BY id", (aid,)
        ).fetchall()
        conn.close()

        with self.app.app_context():
            storage = get_storage()
        real_copy = storage.copy
        calls = {"n": 0}

        def flaky_copy(src, dst, content_type=None, metadata=None):
            calls["n"] += 1
            if calls["n"] == 2:
                raise StorageError("R2 unavailable during copy")
            return real_copy(src, dst, content_type=content_type, metadata=metadata)

        with patch.object(storage, "copy", side_effect=flaky_copy):
            failed = self.op.req("put", f"/api/activities/{aid}", json={
                "name": "Sensus Gagal", "activity_date": "2026-12-01", "activity_end_date": "2026-12-03",
                "location": "Hotel Sintuk", "notes": "", "pic_contact_id": pic,
            })
        self.assertEqual(failed.status_code, 502)

        detail = self.op.req("get", f"/api/activities/{aid}").json
        self.assertEqual(detail["name"], "Sensus Ekonomi")
        conn = connect(self.app.config["DATABASE"])
        after = conn.execute(
            "SELECT id, stored_name FROM uploaded_documents WHERE activity_id=? ORDER BY id", (aid,)
        ).fetchall()
        conn.close()
        self.assertEqual([r["stored_name"] for r in after], [r["stored_name"] for r in before])
        for row in before:
            self.assertTrue((self.tmp / row["stored_name"]).is_file())
        self.assertEqual([p for p in (self.tmp / "dokumen-pendukung").rglob("*.pdf") if "Sensus_Gagal" in str(p)], [])

    def test_reuse_document_shares_storage_key_tracks_source_and_logs_history(self):
        from backend import services

        nav = self.op.req("get", "/api/nav").json["categories"]
        sub_a = self.konsumsi_sub()
        sub_b = next(sub["id"] for cat in nav for sub in cat["subcategories"] if sub["id"] != sub_a)
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic], sub=sub_a, name="Sensus Ekonomi")
        bid = self.make_activity([pic], sub=sub_b, name="Pengadaan Perlengkapan Sensus")

        notula_a = next(
            it for it in self.op.req("get", f"/api/activities/{aid}").json["checklist"] if it["name"] == "Notula"
        )
        with patch("backend.services.new_document_key", side_effect=services.r2_document_key):
            saved = self.op.req("post", f"/api/activities/{aid}/items/{notula_a['id']}/editor", json={
                "content_html": "<h2>Notula Sensus</h2><p>Hasil rapat koordinasi.</p>",
            })
        self.assertEqual(saved.status_code, 201, saved.json)
        src_doc_id = next(it for it in saved.json["checklist"] if it["id"] == notula_a["id"])["document"]["id"]

        target_b = self.op.req("get", f"/api/activities/{bid}").json["checklist"][0]
        operator = Client(self.app)
        self.assertEqual(operator.login("base_operator", "rahasia123").status_code, 200)

        reusable = operator.req("get", f"/api/activities/{bid}/reusable-documents?item_id={target_b['id']}")
        self.assertEqual(reusable.status_code, 200, reusable.json)
        match = next(row for row in reusable.json["documents"] if row["id"] == src_doc_id)
        self.assertEqual(match["activity_id"], aid)
        self.assertEqual(match["source"], "editor")

        reused = operator.req("post", f"/api/activities/{bid}/items/{target_b['id']}/reuse", json={
            "source_document_id": src_doc_id,
        })
        self.assertEqual(reused.status_code, 201, reused.json)
        self.assertEqual(reused.json["action"], "reuse")
        doc_b = next(it for it in reused.json["checklist"] if it["id"] == target_b["id"])["document"]
        # Info 'Salinan dari' tampil untuk Operator maupun Admin
        self.assertEqual(doc_b["reused_from"]["activity_id"], aid)
        self.assertEqual(doc_b["reused_from"]["activity_name"], "Sensus Ekonomi")
        self.assertEqual(doc_b["reused_from"]["item_name"], "Notula")
        self.assertIsNone(doc_b["uploader"])

        admin_b = self.op.req("get", f"/api/activities/{bid}").json
        admin_doc_b = next(it for it in admin_b["checklist"] if it["id"] == target_b["id"])["document"]
        self.assertEqual(admin_doc_b["reused_from"]["activity_name"], "Sensus Ekonomi")
        self.assertEqual(admin_doc_b["uploader"], "Operator Default")

        # Key storage identik (0 duplikasi file)
        conn = connect(self.app.config["DATABASE"])
        key_a = conn.execute("SELECT stored_name FROM uploaded_documents WHERE id=?", (src_doc_id,)).fetchone()[0]
        key_b = conn.execute("SELECT stored_name FROM uploaded_documents WHERE id=?", (doc_b["id"],)).fetchone()[0]
        conn.close()
        self.assertEqual(key_a, key_b)

        # Log 'reuse' tercatat di upload_history dan hanya dapat diakses Admin
        self.assertEqual(operator.req("get", f"/api/activities/{bid}/history").status_code, 403)
        hist = self.op.req("get", f"/api/activities/{bid}/history").json["history"]
        self.assertTrue(any(
            row["action"] == "reuse" and row["username"] == "Operator Default" and "Sensus Ekonomi" in (row["file_name"] or "")
            for row in hist
        ))
        recent = self.op.req("get", "/api/dashboard").json["recent_uploads"]
        self.assertTrue(any(row["action"] == "reuse" and row["activity_id"] == bid for row in recent))

        dl = operator.req("get", f"/api/documents/{doc_b['id']}/file")
        self.assertEqual(dl.status_code, 200)
        self.assertGreaterEqual(len(PdfReader(io.BytesIO(dl.data)).pages), 1)
        dl.close()

    def test_reuse_reference_counting_protects_shared_file_on_replace_delete_and_rename(self):
        from backend import services

        nav = self.op.req("get", "/api/nav").json["categories"]
        sub_a = self.konsumsi_sub()
        sub_b = next(sub["id"] for cat in nav for sub in cat["subcategories"] if sub["id"] != sub_a)
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic], sub=sub_a, name="Sensus Ekonomi", activity_date="2026-12-01",
                                 activity_end_date="2026-12-03")
        bid = self.make_activity([pic], sub=sub_b, name="Belanja Lain", activity_date="2026-12-02",
                                 activity_end_date="2026-12-04")

        item_a = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]
        item_b = self.op.req("get", f"/api/activities/{bid}").json["checklist"][0]
        with patch("backend.services.new_document_key", side_effect=services.r2_document_key):
            up_a = self.op.upload(aid, item_a["id"], make_pdf("KAK Asli", 2), "kak-asli.pdf")
        self.assertEqual(up_a.status_code, 201, up_a.json)
        doc_a_id = next(it for it in up_a.json["checklist"] if it["id"] == item_a["id"])["document"]["id"]

        reused = self.op.req("post", f"/api/activities/{bid}/items/{item_b['id']}/reuse", json={
            "source_document_id": doc_a_id,
        })
        self.assertEqual(reused.status_code, 201, reused.json)
        doc_b_id = next(it for it in reused.json["checklist"] if it["id"] == item_b["id"])["document"]["id"]

        # Rename Kegiatan A memindahkan folder dan memperbarui referensi Kegiatan B
        self.assertEqual(self.op.req("put", f"/api/activities/{aid}", json={
            "name": "Sensus Ekonomi Rev", "activity_date": "2026-12-01", "activity_end_date": "2026-12-03",
            "location": "Hotel Sintuk", "notes": "", "pic_contact_id": pic,
        }).status_code, 200)
        conn = connect(self.app.config["DATABASE"])
        key_a = conn.execute("SELECT stored_name FROM uploaded_documents WHERE id=?", (doc_a_id,)).fetchone()[0]
        key_b = conn.execute("SELECT stored_name FROM uploaded_documents WHERE id=?", (doc_b_id,)).fetchone()[0]
        conn.close()
        self.assertEqual(key_a, key_b)
        self.assertIn("/01-12-2026-Sensus_Ekonomi_Rev/", key_a)
        self.assertTrue((self.tmp / key_a).is_file())

        # Rename Kegiatan B tidak memindahkan folder milik Kegiatan A
        self.assertEqual(self.op.req("put", f"/api/activities/{bid}", json={
            "name": "Belanja Lain Rev", "activity_date": "2026-12-02", "activity_end_date": "2026-12-04",
            "location": "Hotel Sintuk", "notes": "", "pic_contact_id": pic,
        }).status_code, 200)
        conn = connect(self.app.config["DATABASE"])
        key_b_after = conn.execute("SELECT stored_name FROM uploaded_documents WHERE id=?", (doc_b_id,)).fetchone()[0]
        conn.close()
        self.assertEqual(key_b_after, key_a)

        # Kegiatan A mengganti dokumen; key lama dipertahankan selama masih dipakai Kegiatan B
        with patch("backend.services.new_document_key", side_effect=services.r2_document_key):
            rep_a = self.op.upload(aid, item_a["id"], make_pdf("KAK Baru", 1), "kak-baru.pdf")
        self.assertEqual(rep_a.status_code, 200, rep_a.json)
        self.assertTrue((self.tmp / key_a).is_file())
        dl_b = self.op.req("get", f"/api/documents/{doc_b_id}/file")
        self.assertEqual(dl_b.status_code, 200)
        self.assertEqual(len(PdfReader(io.BytesIO(dl_b.data)).pages), 2)
        dl_b.close()

        # Hapus Kegiatan A; key bersama aman dan snapshot 'Salinan dari' tetap tampil di B
        self.assertEqual(self.op.req("delete", f"/api/activities/{aid}").status_code, 200)
        self.assertTrue((self.tmp / key_a).is_file())
        detail_b = self.op.req("get", f"/api/activities/{bid}").json
        reused_meta = next(it for it in detail_b["checklist"] if it["id"] == item_b["id"])["document"]["reused_from"]
        self.assertIsNone(reused_meta["activity_id"])
        self.assertEqual(reused_meta["activity_name"], "Sensus Ekonomi Rev")

        # Hapus dokumen di Kegiatan B (referensi terakhir) turut menghapus berkas di storage
        self.assertEqual(self.op.req("delete", f"/api/activities/{bid}/items/{item_b['id']}/document").status_code, 200)
        self.assertFalse((self.tmp / key_a).exists())

    def test_admin_logs_endpoint_and_operator_forbidden(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic], name="Kegiatan Log")
        item = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]
        self.assertEqual(self.op.upload(aid, item["id"], make_pdf("Uji Log"), "uji.pdf").status_code, 201)

        operator = Client(self.app)
        self.assertEqual(operator.login("base_operator", "rahasia123").status_code, 200)
        self.assertEqual(operator.req("get", "/api/logs").status_code, 403)

        all_logs = self.op.req("get", "/api/logs")
        self.assertEqual(all_logs.status_code, 200, all_logs.json)
        actions = [row["action"] for row in all_logs.json["logs"]]
        self.assertIn("create", actions)
        self.assertIn("upload", actions)

        only_upload = self.op.req("get", "/api/logs?action=upload")
        self.assertEqual(only_upload.status_code, 200)
        self.assertTrue(all(row["action"] == "upload" for row in only_upload.json["logs"]))
        self.assertEqual(self.op.req("get", "/api/logs?action=tidak-valid").status_code, 400)

        # Hapus kegiatan + buat/hapus kategori + logout -> semua tetap tercatat permanen
        before_total = all_logs.json["total"]
        self.assertEqual(self.op.req("delete", f"/api/activities/{aid}").status_code, 200)
        cat_id = self.op.req("post", "/api/categories", json={"name": "Kategori Uji Log", "code": ""}).json["id"]
        self.assertEqual(self.op.req("delete", f"/api/categories/{cat_id}").status_code, 200)
        self.assertEqual(operator.req("post", "/api/logout").status_code, 200)

        after_logs = self.op.req("get", "/api/logs").json
        self.assertGreater(after_logs["total"], before_total)
        after_actions = [row["action"] for row in after_logs["logs"]]
        for expected in ("create", "upload", "delete_activity", "category_create", "category_delete",
                         "user_create", "login", "logout"):
            self.assertIn(expected, after_actions)
        del_row = next(row for row in after_logs["logs"] if row["action"] == "delete_activity")
        self.assertEqual(del_row["activity_name"], "Kegiatan Log")
        self.assertEqual(del_row["username"], "Administrator")
        self.assertTrue(del_row["created_at"])
        # Log pembuatan kegiatan lama tetap tersimpan meski kegiatannya sudah dihapus
        self.assertTrue(any(row["action"] == "create" and row["activity_name"] == "Kegiatan Log"
                            for row in after_logs["logs"]))

    def test_operator_can_edit_own_profile_and_admin_cannot(self):
        # Admin tidak menggunakan Edit Profil mandiri
        self.assertEqual(self.op.req("put", "/api/me/profile", json={"full_name": "Admin Baru"}).status_code, 403)

        self.make_operator("op_profil", "Nama Awal")
        op = Client(self.app)
        self.assertEqual(op.login("op_profil", "rahasia123").status_code, 200)

        # Ubah nama lengkap saja (tanpa ganti password)
        renamed = op.req("put", "/api/me/profile", json={"full_name": "Nama Diperbarui"})
        self.assertEqual(renamed.status_code, 200, renamed.json)
        self.assertEqual(renamed.json["user"]["full_name"], "Nama Diperbarui")

        # Ganti password gagal bila password saat ini salah / kosong / konfirmasi beda / < 8 karakter
        self.assertEqual(op.req("put", "/api/me/profile", json={
            "full_name": "Nama Diperbarui", "current_password": "", "new_password": "passwordbaru1",
        }).status_code, 400)
        self.assertEqual(op.req("put", "/api/me/profile", json={
            "full_name": "Nama Diperbarui", "current_password": "salah", "new_password": "passwordbaru1",
        }).status_code, 400)
        self.assertEqual(op.req("put", "/api/me/profile", json={
            "full_name": "Nama Diperbarui", "current_password": "rahasia123",
            "new_password": "passwordbaru1", "confirm_password": "beda",
        }).status_code, 400)
        self.assertEqual(op.req("put", "/api/me/profile", json={
            "full_name": "Nama Diperbarui", "current_password": "rahasia123",
            "new_password": "pendek", "confirm_password": "pendek",
        }).status_code, 400)

        # Ganti password valid -> login lama ditolak, login baru berhasil
        ok = op.req("put", "/api/me/profile", json={
            "full_name": "Nama Final", "current_password": "rahasia123",
            "new_password": "passwordbaru1", "confirm_password": "passwordbaru1",
        })
        self.assertEqual(ok.status_code, 200, ok.json)
        self.assertEqual(ok.json["user"]["full_name"], "Nama Final")

        self.assertEqual(Client(self.app).login("op_profil", "rahasia123").status_code, 401)
        self.assertEqual(Client(self.app).login("op_profil", "passwordbaru1").status_code, 200)


if __name__ == "__main__":
    unittest.main()
