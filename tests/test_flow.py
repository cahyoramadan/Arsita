"""Pengujian alur ARSITA end-to-end lewat Flask test client.  Jalankan: python -m unittest tests.test_flow -v"""
import io
import shutil
import tempfile
import unittest
from pathlib import Path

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

    def make_activity(self, pic_ids, sub=None, name="Pelatihan SPKRT Gelombang 1", activity_end_date=None):
        data = {
            "name": name, "activity_date": "2026-11-23", "location": "Ballroom Hotel Bintang Sintuk",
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

    def test_checklist_order_and_conditional(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        d = self.op.req("get", f"/api/activities/{aid}").json
        names = [i["name"] for i in d["checklist"]]
        self.assertEqual(names[:7], ["Kerangka Acuan Kegiatan (KAK)", "Form Permintaan", "Undangan", "Daftar Hadir",
                                     "Notula", "Dokumen Komitmen Pengadaan Barang/Jasa", "Bukti Prestasi Pekerjaan"])
        # Dokumen pajak kondisional: belum dihitung sebelum kondisi aktif
        self.assertEqual(d["progress"]["required_total"], 7)
        self.assertEqual(len(d["conditions"]), 2)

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

    def test_conditional_docs(self):
        pic = self.make_pic("amar", "Amar")
        aid = self.make_activity([pic])
        d = self.op.req("get", f"/api/activities/{aid}").json
        for it in d["checklist"]:
            if it["required"]:
                self.op.upload(aid, it["id"], make_pdf(it["name"]))
        d = self.op.req("get", f"/api/activities/{aid}").json
        self.assertTrue(d["progress"]["complete"])
        # upload ke dokumen kondisional yang belum aktif ditolak
        sspid = next(i["id"] for i in d["checklist"] if i["condition_key"] == "pph22")
        self.assertEqual(self.op.upload(aid, sspid, make_pdf("x")).status_code, 400)
        # aktifkan PPh 22 -> tidak lengkap lagi, PDF gabungan tidak valid
        r = self.op.req("put", f"/api/activities/{aid}/conditions", json={"conditions": {"pph22": True}})
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.json["progress"]["complete"])
        self.assertFalse(r.json["merged"]["available"])
        self.assertEqual(self.op.req("get", f"/api/activities/{aid}/merged").status_code, 409)
        self.assertEqual(self.op.upload(aid, sspid, make_pdf("SSP")).status_code, 201)
        d = self.op.req("get", f"/api/activities/{aid}").json
        self.assertTrue(d["merged"]["available"])
        self.assertEqual(d["merged"]["doc_count"], 8)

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
        self.assertFalse(detail["permissions"]["can_edit_conditions"])
        self.assertFalse(detail["permissions"]["can_view_history"])
        self.assertEqual(operator.req("get", f"/api/activities/{aid}/history").status_code, 403)
        self.assertEqual(operator.req("put", f"/api/activities/{aid}/conditions",
                                      json={"conditions": {"pph22": True}}).status_code, 403)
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
        # kondisional wajib punya condition_key
        bad = self.op.req("post", f"/api/subcategories/{sub}/checklist", json={"name": "Z", "kind": "kondisional"})
        self.assertEqual(bad.status_code, 400)
        # hapus kegiatan -> file ikut terhapus
        self.assertEqual(self.op.req("delete", f"/api/activities/{aid}").status_code, 200)
        self.assertEqual(list(self.tmp.glob("uploads/**/*.pdf")), [])
        self.assertEqual(list((self.tmp / "merged").glob("*.pdf")), [])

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
