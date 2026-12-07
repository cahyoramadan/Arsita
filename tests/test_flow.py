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
from backend.db import connect, init_db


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
        self.app = create_app({"DATABASE": self.tmp / "t.db", "DATA_DIR": self.tmp, "STORAGE_DIR": self.tmp,
                               "TESTING": True})
        auth.reset_rate_limits()
        self.op = Client(self.app)
        self.assertEqual(self.op.login("admin", "admin").status_code, 200)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    # --- util
    def make_pic(self, username, name):
        r = self.op.req("post", "/api/users", json={"username": username, "full_name": name, "password": "rahasia123"})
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
                      activity_date="2026-11-23", activity_end_date=None):
        data = {
            "name": name, "activity_date": activity_date, "location": "Ballroom Hotel Bintang Sintuk",
            "notes": "", "pic_ids": pic_ids, "subcategory_id": sub or self.konsumsi_sub()}
        if activity_end_date:
            data["activity_end_date"] = activity_end_date
        r = self.op.req("post", "/api/activities", json=data)
        self.assertEqual(r.status_code, 201, r.json)
        return r.json["id"]

    # --- tests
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

    def test_full_workflow_merge_order(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        p = Client(self.app)
        self.assertEqual(p.login("amar", "rahasia123").status_code, 200)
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
        self.assertEqual(len(reader.pages), 14)
        titles = [o.title for o in reader.outline]
        self.assertEqual(titles, [i["name"] for i in req])      # urutan sesuai checklist
        txt = reader.pages[0].extract_text()
        if txt:
            self.assertIn("Kerangka Acuan", txt)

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
        self.assertEqual(len(PdfReader(io.BytesIO(first)).pages), 7)
        # ganti dokumen ke-3 dengan 3 halaman -> gabungan diperbarui (dokumen lama tak ikut)
        r = self.op.upload(aid, req[2]["id"], make_pdf("baru", 3), name="baru.pdf")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["action"], "replace")
        second = self.op.req("get", f"/api/activities/{aid}/merged").data
        self.assertEqual(len(PdfReader(io.BytesIO(second)).pages), 9)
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
        self.assertEqual(len(merged.pages), 7 + editor_page_count)
        merged_response.close()
        changed_format = self.op.req("put", f"/api/checklist/{editor_id}", json={
            "name": "Dokumen Editor", "description": "", "kind": "wajib", "format": "pdf",
        })
        self.assertEqual(changed_format.status_code, 409)

    def test_existing_checklist_migrates_to_pdf_format(self):
        import sqlite3

        db_path = self.tmp / "legacy-editor.db"
        schema_path = Path(__file__).parent.parent / "backend" / "schema.sql"
        schema = schema_path.read_text(encoding="utf-8")
        schema = schema.replace("  format         TEXT NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','editor')),\n", "")
        schema = schema.replace("  content_html      TEXT NOT NULL DEFAULT '',\n", "")
        schema = schema.replace("  editor_layout     TEXT NOT NULL DEFAULT '{}',\n", "")
        conn = sqlite3.connect(db_path)
        conn.executescript(schema)
        conn.close()
        config = {"DATABASE": db_path, "DATA_DIR": self.tmp / "legacy-editor-data",
                  "STORAGE_DIR": self.tmp / "legacy-editor-storage", "TESTING": True}
        create_app(config)
        conn = connect(db_path)
        item = conn.execute("SELECT format FROM checklist_items LIMIT 1").fetchone()
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(uploaded_documents)")}
        self.assertEqual(item["format"], "pdf")
        self.assertIn("content_html", columns)
        self.assertIn("editor_layout", columns)
        conn.close()

    def test_rbac(self):
        a = self.make_pic("amar", "Amar")
        b = self.make_pic("budi", "Budi")
        aid = self.make_activity([a])
        bid = self.make_activity([b], name="Kegiatan Budi")
        pa = Client(self.app)
        pa.login("amar", "rahasia123")
        # PIC hanya melihat kegiatannya
        ids = [x["id"] for x in pa.req("get", "/api/activities").json["activities"]]
        self.assertEqual(ids, [aid])
        self.assertEqual(pa.req("get", f"/api/activities/{bid}").status_code, 403)
        iid = self.op.req("get", f"/api/activities/{bid}").json["checklist"][0]["id"]
        self.assertEqual(pa.upload(bid, iid, make_pdf("x")).status_code, 403)
        # unggahan Budi tidak dapat diunduh Amar
        self.op.upload(bid, iid, make_pdf("rahasia"))
        doc_id = self.op.req("get", f"/api/activities/{bid}").json["checklist"][0]["document"]["id"]
        self.assertEqual(pa.req("get", f"/api/documents/{doc_id}/file").status_code, 403)
        self.assertEqual(pa.req("get", f"/api/activities/{bid}/merged").status_code, 403)
        # PIC dapat membuat kegiatan sendiri, tetapi tidak mengelola akun atau konfigurasi Admin.
        for method, url, kw in [("delete", f"/api/activities/{aid}", {}),
                                ("post", "/api/users", {"json": {}}), ("post", "/api/categories", {"json": {"name": "x"}}),
                                ("post", f"/api/subcategories/{self.konsumsi_sub()}/checklist", {"json": {"name": "x"}})]:
            self.assertEqual(pa.req(method, url, **kw).status_code, 403, url)
        self.assertIn(pa.req("put", "/api/settings", json={"max_upload_mb": 5}).status_code, (404, 405))
        # akun dinonaktifkan -> sesi langsung ditolak
        self.op.req("put", f"/api/users/{a}", json={"is_active": False})
        self.assertEqual(pa.req("get", "/api/activities").status_code, 401)

    def test_admin_can_upload(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        iid = self.op.req("get", f"/api/activities/{aid}").json["checklist"][0]["id"]
        self.assertEqual(self.op.upload(aid, iid, make_pdf("x")).status_code, 201)

    def test_pic_can_create_own_activity(self):
        pic = self.make_pic("amar", "Amar")
        client = Client(self.app)
        client.login("amar", "rahasia123")
        r = client.req("post", "/api/activities", json={
            "name": "Kegiatan Buatan PIC", "activity_date": "2026-11-23", "activity_end_date": "2026-11-23",
            "location": "Bontang", "notes": "", "subcategory_id": self.konsumsi_sub()})
        self.assertEqual(r.status_code, 201, r.json)
        aid = r.json["id"]
        self.assertEqual(client.req("get", f"/api/activities/{aid}").json["pics"][0]["id"], pic)
        self.assertEqual(client.req("put", f"/api/activities/{aid}", json={}).status_code, 403)

    def test_operator_accesses_all_activities_but_only_inputs_documents(self):
        pic = self.make_pic("amar", "Amar")
        other_pic = self.make_pic("budi", "Budi")
        aid = self.make_activity([pic])
        other_id = self.make_activity([other_pic], name="Kegiatan Lain")
        unassigned_id = self.make_activity([other_pic], name="Kegiatan Ketiga")
        uid = self.make_operator("operator1", "Operator")
        listed = self.op.req("get", "/api/users?role=operator").json["users"]
        user_record = next(user for user in listed if user["id"] == uid)
        self.assertEqual(user_record["role_label"], "Operator")
        self.assertNotIn("activity_ids", user_record)

        operator = Client(self.app)
        self.assertEqual(operator.login("operator1", "rahasia123").status_code, 200)
        self.assertEqual({a["id"] for a in operator.req("get", "/api/activities").json["activities"]},
                         {aid, other_id, unassigned_id})
        self.assertEqual(operator.req("get", f"/api/activities/{unassigned_id}").status_code, 200)
        detail = operator.req("get", f"/api/activities/{aid}").json
        self.assertTrue(detail["permissions"]["can_upload"])
        self.assertFalse(detail["permissions"]["can_delete_document"])
        self.assertNotIn("can_edit_conditions", detail["permissions"])
        self.assertFalse(detail["permissions"]["can_view_history"])
        self.assertEqual(operator.req("get", f"/api/activities/{aid}/history").status_code, 403)
        self.assertEqual(operator.req("put", f"/api/activities/{aid}/conditions",
                                      json={"conditions": {"pph22": True}}).status_code, 405)
        self.assertEqual(operator.req("post", "/api/activities", json={}).status_code, 403)
        self.assertEqual(operator.req("get", "/api/users").status_code, 403)

        required = [item for item in detail["checklist"] if item["required"]]
        for item in required:
            response = operator.upload(aid, item["id"], make_pdf(item["name"]))
            self.assertIn(response.status_code, (200, 201), response.json)
        self.assertEqual(operator.req("get", f"/api/activities/{aid}/merged").status_code, 200)
        first = required[0]
        self.assertEqual(operator.upload(aid, first["id"], make_pdf("diganti")).status_code, 200)
        self.assertEqual(operator.req("delete", f"/api/activities/{aid}/items/{first['id']}/document").status_code, 403)
        other_item = operator.req("get", f"/api/activities/{other_id}").json["checklist"][0]
        self.assertEqual(operator.upload(other_id, other_item["id"], make_pdf("operator")).status_code, 201)

    def test_legacy_user_role_migrates_to_operator(self):
        from werkzeug.security import generate_password_hash

        pic = self.make_pic("legacy_pic", "Legacy PIC")
        assigned_activity = self.make_activity([pic], name="Kegiatan Ditugaskan")
        other_activity = self.make_activity([pic], name="Kegiatan Lain")
        conn = connect(self.tmp / "t.db")
        old_user_id = conn.execute("INSERT INTO roles(name,label) VALUES ('user','User')").lastrowid
        legacy_user_id = conn.execute(
            "INSERT INTO users(username,password_hash,full_name,role_id) VALUES (?,?,?,?)",
            ("legacy_user", generate_password_hash("rahasia123"), "Legacy User", old_user_id)).lastrowid
        conn.execute("INSERT INTO activity_users(activity_id,user_id) VALUES (?,?)",
                     (assigned_activity, legacy_user_id))
        conn.execute("DELETE FROM app_settings WHERE key='role_model_version'")
        conn.commit()
        conn.close()
        init_db(self.app)
        migrated = self.op.req("get", "/api/users?role=operator").json["users"]
        self.assertEqual([user["username"] for user in migrated], ["legacy_user"])
        self.assertEqual(self.op.req("get", "/api/me").json["user"]["role"], "admin")
        legacy_client = Client(self.app)
        self.assertEqual(legacy_client.login("legacy_user", "rahasia123").status_code, 200)
        self.assertEqual(
            {activity["id"] for activity in legacy_client.req("get", "/api/activities").json["activities"]},
            {assigned_activity, other_activity})

        conn = connect(self.tmp / "t.db")
        self.assertEqual({row["name"] for row in conn.execute("SELECT name FROM roles")},
                         {"admin", "pic", "operator"})
        conn.close()

    def test_legacy_operator_accounts_require_manual_migration(self):
        conn = connect(self.tmp / "t.db")
        conn.execute("DELETE FROM roles WHERE name='operator'")
        conn.execute("UPDATE roles SET name='operator', label='Operator' WHERE name='admin'")
        conn.execute("DELETE FROM app_settings WHERE key='role_model_version'")
        conn.commit()
        conn.close()
        with self.assertRaisesRegex(RuntimeError, "manual review"):
            init_db(self.app)

    def test_admin_cannot_create_admin_or_user_roles(self):
        for role in ("admin", "user"):
            response = self.op.req("post", "/api/users", json={
                "username": f"invalid_{role}", "full_name": "Invalid", "password": "rahasia123", "role": role})
            self.assertEqual(response.status_code, 400, response.json)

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
        self.assertEqual(len(d["recent_uploads"]), 1)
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
            activity = db.execute("SELECT subcategory_id, created_by FROM activities WHERE id=?", (first_id,)).fetchone()
            db.executemany(
                "INSERT INTO activities(code,subcategory_id,name,activity_date,activity_end_date,location,created_by) "
                "VALUES (?,?,?,?,?,?,?)",
                [(f"KGT-TEST-{i:04d}", activity["subcategory_id"], f"Kegiatan {i}", "2026-11-23",
                  "2026-11-23", "Bontang", activity["created_by"]) for i in range(1000)])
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
            "location": "Bontang", "notes": "", "pic_ids": [pic],
        })
        self.assertEqual(updated.status_code, 200, updated.json)
        detail = self.op.req("get", f"/api/activities/{aid}").json
        self.assertEqual((detail["activity_date"], detail["activity_end_date"]), ("2026-11-22", "2026-11-24"))

        legacy_id = self.make_activity([pic], name="Kegiatan Tanggal Tunggal")
        legacy = self.op.req("get", f"/api/activities/{legacy_id}").json
        self.assertEqual(legacy["activity_end_date"], legacy["activity_date"])

        invalid = self.op.req("post", "/api/activities", json={
            "name": "Rentang tidak valid", "activity_date": "2026-11-23", "activity_end_date": "2026-11-22",
            "location": "Bontang", "notes": "", "pic_ids": [pic], "subcategory_id": self.konsumsi_sub(),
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
        conn.execute(
            "INSERT INTO activities(subcategory_id,name,activity_date,location,notes,created_by) "
            "VALUES (1,'Kegiatan lama','2026-11-23','','',1)"
        )
        conn.commit()
        conn.close()

        create_app({"DATABASE": legacy_db, "DATA_DIR": self.tmp / "legacy-data",
                    "STORAGE_DIR": self.tmp / "legacy-storage", "TESTING": True})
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
        config = {"DATABASE": db_path, "DATA_DIR": data_dir, "STORAGE_DIR": storage_dir, "TESTING": True}
        create_app(config)
        conn = connect(db_path)
        item = conn.execute("SELECT id, subcategory_id FROM checklist_items ORDER BY id LIMIT 1").fetchone()
        aid = conn.execute(
            "INSERT INTO activities(subcategory_id,name,activity_date) VALUES (?,?,?)",
            (item["subcategory_id"], "Legacy", "2026-11-23")).lastrowid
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
        r = self.op.req("post", "/api/categories", json={"name": "Belanja Uji", "code": "529999"})
        self.assertEqual(r.status_code, 201)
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


if __name__ == "__main__":
    unittest.main()
