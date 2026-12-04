"""Konfigurasi ARSITA. Semua nilai dapat diubah lewat environment variable."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _bool(name, default):
    return os.environ.get(name, "1" if default else "0").lower() in ("1", "true", "yes")


class Config:
    DATA_DIR = Path(os.environ.get("ARSITA_DATA_DIR", ROOT / "data"))
    STORAGE_DIR = Path(os.environ.get("ARSITA_STORAGE_DIR", ROOT / "storage"))
    FRONTEND_DIR = Path(os.environ.get("ARSITA_FRONTEND_DIR", ROOT / "frontend"))
    DATABASE = Path(os.environ.get("ARSITA_DB", ROOT / "data" / "arsita.db"))

    # Batas ukuran file PDF (MB). Nilai awal; Admin dapat mengubahnya di menu Pengaturan.
    DEFAULT_MAX_UPLOAD_MB = 10
    HARD_MAX_UPLOAD_MB = 10

    # Sesi
    SESSION_COOKIE_NAME = "arsita_session"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = _bool("ARSITA_COOKIE_SECURE", False)  # set 1 bila memakai HTTPS
    SESSION_LIFETIME_HOURS = int(os.environ.get("ARSITA_SESSION_HOURS", "12"))

    # Kredensial awal untuk instalasi lokal; jangan gunakan untuk deployment.
    SEED_ADMIN_USERNAME = "admin"
    SEED_ADMIN_PASSWORD = "admin"

    TESTING = False
