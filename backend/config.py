"""Konfigurasi ARSITA. Semua nilai dapat diubah lewat environment variable."""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent

# .env di folder proyek dimuat lebih dulu; environment variable yang sudah ada
# tetap diutamakan.
load_dotenv(ROOT / ".env")


def _bool(name, default):
    return os.environ.get(name, "1" if default else "0").lower() in ("1", "true", "yes")


class Config:
    DATABASE_URL = os.environ.get("ARSITA_DATABASE_URL", "").strip() or None
    DATA_DIR = Path(os.environ.get("ARSITA_DATA_DIR", ROOT / "data"))
    STORAGE_DIR = Path(os.environ.get("ARSITA_STORAGE_DIR", ROOT / "storage"))
    FRONTEND_DIR = Path(os.environ.get("ARSITA_FRONTEND_DIR", ROOT / "frontend"))
    DATABASE = Path(os.environ.get("ARSITA_DB", ROOT / "data" / "arsita.db"))

    # Penyimpanan berkas: "auto" (R2 bila kredensial lengkap), "r2", atau "local".
    STORAGE_BACKEND = os.environ.get("ARSITA_STORAGE_BACKEND", "auto").strip().lower()

    # Cloudflare R2 (S3 API).
    R2_ACCOUNT_ID = os.environ.get("R2_ACCOUNT_ID", "").strip()
    R2_ACCESS_KEY_ID = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
    R2_SECRET_ACCESS_KEY = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
    R2_BUCKET = os.environ.get("R2_BUCKET", "").strip()
    R2_ENDPOINT = os.environ.get("R2_ENDPOINT", "").strip()
    R2_PREFIX = os.environ.get("R2_PREFIX", "").strip().strip("/")

    # Batas ukuran file PDF (MB). Nilai awal; Admin dapat mengubahnya di menu Pengaturan.
    DEFAULT_MAX_UPLOAD_MB = 10
    HARD_MAX_UPLOAD_MB = 10

    # Sesi
    SESSION_COOKIE_NAME = "arsita_session"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = _bool("ARSITA_COOKIE_SECURE", False)  # set 1 bila memakai HTTPS

    # Kredensial awal untuk instalasi lokal; jangan gunakan untuk deployment.
    SEED_ADMIN_USERNAME = "admin"
    SEED_ADMIN_PASSWORD = "admin"

    TESTING = False
