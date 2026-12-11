"""Application factory ARSITA."""
import os
import secrets
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

from . import api, auth, db
from .config import Config
from .errors import ApiError
from .storage import init_storage


def _secret_key(app):
    env = os.environ.get("ARSITA_SECRET_KEY")
    if env:
        return env
    f = Path(app.config["DATA_DIR"]) / "secret.key"
    f.parent.mkdir(parents=True, exist_ok=True)
    if not f.exists():
        f.write_text(secrets.token_hex(32))
        try:
            f.chmod(0o600)
        except OSError:
            pass
    return f.read_text().strip()


def create_app(overrides=None):
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    if overrides:
        app.config.update(overrides)
        if "DATABASE" in overrides and "DATABASE_URL" not in overrides:
            app.config["DATABASE_URL"] = None
    app.config["SECRET_KEY"] = _secret_key(app)
    app.config["MAX_CONTENT_LENGTH"] = (app.config["HARD_MAX_UPLOAD_MB"] + 2) * 1024 * 1024
    app.config["JSON_SORT_KEYS"] = False

    init_storage(app)
    db.init_db(app)
    app.teardown_appcontext(db.close_db)
    app.register_blueprint(api.bp)

    frontend = Path(app.config["FRONTEND_DIR"])
    asset_dir = Path(__file__).resolve().parent.parent / "asset"

    @app.before_request
    def _csrf():
        if request.path.startswith("/api/"):
            auth.verify_csrf()

    @app.get("/")
    def index():
        return send_from_directory(frontend, "index.html", max_age=0)

    @app.get("/asset/<path:filename>")
    def static_assets(filename):
        return send_from_directory(asset_dir, filename, max_age=0)

    @app.get("/<path:filename>")
    def assets(filename):
        if filename.startswith("api/"):
            raise ApiError("Endpoint tidak ditemukan.", 404)
        # Vite emits content-hashed filenames under assets/, safe to cache immutably.
        is_hashed = filename.startswith("assets/")
        resp = send_from_directory(frontend, filename, max_age=31536000 if is_hashed else 0)
        if is_hashed:
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp

    @app.after_request
    def _headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        resp.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            "object-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
        if request.path.startswith("/api/") and resp.mimetype == "application/json":
            resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.errorhandler(ApiError)
    def _api_error(e):
        payload = {"error": e.message}
        if e.field:
            payload["field"] = e.field
        return jsonify(payload), e.status

    @app.errorhandler(HTTPException)
    def _http_error(e):
        msgs = {404: "Halaman atau data tidak ditemukan.", 405: "Metode tidak diizinkan.",
                413: "Ukuran file melebihi batas yang diizinkan."}
        if request.path.startswith("/api/") or e.code in (413,):
            return jsonify({"error": msgs.get(e.code, e.description)}), e.code
        return e

    @app.errorhandler(Exception)
    def _unexpected(e):
        app.logger.exception("Kesalahan tidak terduga")
        return jsonify({"error": "Terjadi kesalahan pada server. Silakan coba lagi."}), 500

    return app
