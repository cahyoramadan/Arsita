"""Abstraksi penyimpanan berkas ARSITA: Cloudflare R2 atau disk lokal.

R2 dipakai untuk seluruh berkas aplikasi (PDF dokumen, gambar editor, PDF
gabungan). Backend lokal dipertahankan untuk pengembangan dan pengujian tanpa
jaringan, serta sebagai cadangan bila R2 belum dikonfigurasi.
"""
import os
import unicodedata
from pathlib import Path

from flask import current_app

DEFAULT_R2_PREFIX = ""


class StorageError(Exception):
    """Kegagalan operasi penyimpanan."""


class StorageObjectNotFound(StorageError):
    """Objek tidak ditemukan di penyimpanan."""


def _ascii_meta(value, limit=512):
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    text = "".join(ch for ch in text if ch.isprintable() or ch == " ")
    return text[:limit]


def validate_key(key):
    if not isinstance(key, str) or not key.strip():
        raise StorageError("Nama objek penyimpanan tidak valid.")
    if key.startswith("/") or "\\" in key or "\x00" in key:
        raise StorageError("Nama objek penyimpanan tidak valid.")
    if any(part in ("", ".", "..") for part in key.split("/")):
        raise StorageError("Nama objek penyimpanan tidak valid.")
    if len(key) > 512:
        raise StorageError("Nama objek penyimpanan terlalu panjang.")
    return key


class Storage:
    name = "base"

    def put(self, key, data, content_type="application/octet-stream", metadata=None):
        raise NotImplementedError

    def get(self, key):
        raise NotImplementedError

    def delete(self, key):
        raise NotImplementedError

    def copy(self, src_key, dst_key, content_type=None, metadata=None):
        raise NotImplementedError

    def exists(self, key):
        raise NotImplementedError

    def check(self):
        return {"backend": self.name}


class LocalStorage(Storage):
    name = "local"

    def __init__(self, root):
        self.root = Path(root).resolve()

    def _path(self, key):
        validate_key(key)
        path = (self.root / key).resolve()
        if path != self.root and self.root not in path.parents:
            raise StorageError("Nama objek penyimpanan tidak valid.")
        return path

    def put(self, key, data, content_type="application/octet-stream", metadata=None):
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, path)

    def get(self, key):
        path = self._path(key)
        try:
            return path.read_bytes()
        except FileNotFoundError:
            raise StorageObjectNotFound(f"Objek '{key}' tidak ditemukan.")

    def delete(self, key):
        try:
            self._path(key).unlink(missing_ok=True)
        except FileNotFoundError:
            pass
        except OSError as exc:
            raise StorageError(f"Gagal menghapus '{key}' dari penyimpanan lokal: {exc}") from exc

    def copy(self, src_key, dst_key, content_type=None, metadata=None):
        src_path = self._path(src_key)
        dst_path = self._path(dst_key)
        if not src_path.is_file():
            raise StorageObjectNotFound(f"Objek '{src_key}' tidak ditemukan.")
        if src_path == dst_path:
            return
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = dst_path.with_name(dst_path.name + ".tmp")
        tmp.write_bytes(src_path.read_bytes())
        os.replace(tmp, dst_path)

    def exists(self, key):
        return self._path(key).is_file()

    def check(self):
        self.root.mkdir(parents=True, exist_ok=True)
        return {"backend": self.name, "root": str(self.root)}


class R2Storage(Storage):
    name = "r2"

    def __init__(self, account_id, access_key_id, secret_access_key, bucket, endpoint=None,
                 prefix=DEFAULT_R2_PREFIX):
        if not (account_id and access_key_id and secret_access_key and bucket):
            raise StorageError("Konfigurasi R2 belum lengkap.")
        import boto3
        from botocore.config import Config

        self.bucket = bucket
        self.prefix = (prefix or "").strip("/")
        self.endpoint = endpoint or f"https://{account_id}.r2.cloudflarestorage.com"
        self.client = boto3.client(
            "s3",
            endpoint_url=self.endpoint,
            aws_access_key_id=access_key_id,
            aws_secret_access_key=secret_access_key,
            region_name="auto",
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
                retries={"max_attempts": 3, "mode": "standard"},
                connect_timeout=10,
                read_timeout=60,
            ),
        )

    def _key(self, key):
        key = validate_key(key)
        return f"{self.prefix}/{key}" if self.prefix else key

    def _not_found(self, exc):
        response = getattr(exc, "response", None) or {}
        code = str(response.get("Error", {}).get("Code", ""))
        status = response.get("ResponseMetadata", {}).get("HTTPStatusCode")
        return status == 404 or code in ("404", "NoSuchKey", "NotFound")

    def put(self, key, data, content_type="application/octet-stream", metadata=None):
        from botocore.exceptions import ClientError

        clean = {str(k): _ascii_meta(v) for k, v in (metadata or {}).items()
                 if v is not None and str(v) != ""}
        try:
            self.client.put_object(Bucket=self.bucket, Key=self._key(key), Body=data,
                                   ContentType=content_type, Metadata=clean)
        except ClientError as exc:
            raise StorageError(f"Gagal mengunggah '{key}' ke R2: {exc}") from exc

    def get(self, key):
        from botocore.exceptions import ClientError

        try:
            response = self.client.get_object(Bucket=self.bucket, Key=self._key(key))
            return response["Body"].read()
        except ClientError as exc:
            if self._not_found(exc):
                raise StorageObjectNotFound(f"Objek '{key}' tidak ditemukan.")
            raise StorageError(f"Gagal mengambil '{key}' dari R2: {exc}") from exc

    def delete(self, key):
        from botocore.exceptions import BotoCoreError, ClientError

        try:
            self.client.delete_object(Bucket=self.bucket, Key=self._key(key))
        except ClientError as exc:
            if self._not_found(exc):
                return
            raise StorageError(f"Gagal menghapus '{key}' dari R2: {exc}") from exc
        except BotoCoreError as exc:
            raise StorageError(f"Gagal menghapus '{key}' dari R2: {exc}") from exc

    def copy(self, src_key, dst_key, content_type=None, metadata=None):
        from botocore.exceptions import BotoCoreError, ClientError

        src_full = self._key(src_key)
        dst_full = self._key(dst_key)
        if src_full == dst_full:
            return
        kwargs = {
            "Bucket": self.bucket,
            "Key": dst_full,
            "CopySource": {"Bucket": self.bucket, "Key": src_full},
        }
        if metadata is not None:
            clean = {str(k): _ascii_meta(v) for k, v in metadata.items()
                     if v is not None and str(v) != ""}
            kwargs["Metadata"] = clean
            kwargs["MetadataDirective"] = "REPLACE"
            if content_type:
                kwargs["ContentType"] = content_type
        try:
            self.client.copy_object(**kwargs)
        except ClientError as exc:
            if self._not_found(exc):
                raise StorageObjectNotFound(f"Objek '{src_key}' tidak ditemukan.")
            raise StorageError(f"Gagal menyalin '{src_key}' ke '{dst_key}' di R2: {exc}") from exc
        except BotoCoreError as exc:
            raise StorageError(f"Gagal menyalin '{src_key}' ke '{dst_key}' di R2: {exc}") from exc

    def exists(self, key):
        from botocore.exceptions import ClientError

        try:
            self.client.head_object(Bucket=self.bucket, Key=self._key(key))
            return True
        except ClientError as exc:
            if self._not_found(exc):
                return False
            raise StorageError(f"Gagal memeriksa '{key}' di R2: {exc}") from exc

    def check(self):
        self.client.head_bucket(Bucket=self.bucket)
        return {"backend": self.name, "bucket": self.bucket, "endpoint": self.endpoint}


def _r2_settings(config):
    return {
        "account_id": (config.get("R2_ACCOUNT_ID") or "").strip(),
        "access_key_id": (config.get("R2_ACCESS_KEY_ID") or "").strip(),
        "secret_access_key": (config.get("R2_SECRET_ACCESS_KEY") or "").strip(),
        "bucket": (config.get("R2_BUCKET") or "").strip(),
        "endpoint": (config.get("R2_ENDPOINT") or "").strip() or None,
        "prefix": (config.get("R2_PREFIX") or "").strip(),
    }


def missing_r2_settings(settings):
    labels = {
        "account_id": "R2_ACCOUNT_ID",
        "access_key_id": "R2_ACCESS_KEY_ID",
        "secret_access_key": "R2_SECRET_ACCESS_KEY",
        "bucket": "R2_BUCKET",
    }
    return [labels[key] for key, value in settings.items() if key in labels and not value]


def build_storage(config):
    choice = (config.get("STORAGE_BACKEND") or "auto").strip().lower()
    if choice not in ("auto", "", "r2", "local"):
        raise RuntimeError(
            "ARSITA_STORAGE_BACKEND harus 'auto', 'r2', atau 'local'."
        )
    settings = _r2_settings(config)
    missing = missing_r2_settings(settings)

    if choice == "local":
        return LocalStorage(config["STORAGE_DIR"])
    if choice == "r2":
        if missing:
            raise RuntimeError(
                "ARSITA_STORAGE_BACKEND=r2 tetapi konfigurasi R2 belum lengkap: "
                + ", ".join(missing)
                + ". Isi file .env lalu jalankan ulang server."
            )
        return R2Storage(**settings)
    if missing:
        return LocalStorage(config["STORAGE_DIR"])
    return R2Storage(**settings)


def init_storage(app):
    storage = build_storage(app.config)
    app.extensions["arsita_storage"] = storage
    if app.config.get("STORAGE_BACKEND", "auto") in ("auto", "", None):
        if storage.name == "r2":
            app.logger.info("Penyimpanan berkas: Cloudflare R2 (bucket %s)", storage.bucket)
        else:
            app.logger.warning(
                "Penyimpanan berkas: lokal (%s). Lengkapi R2_ACCESS_KEY_ID dan R2_SECRET_ACCESS_KEY "
                "di .env untuk memakai Cloudflare R2.",
                storage.root,
            )
    return storage


def get_storage():
    storage = current_app.extensions.get("arsita_storage")
    if storage is None:
        storage = init_storage(current_app)
    return storage


def storage_info():
    storage = get_storage()
    info = {"backend": storage.name}
    if storage.name == "r2":
        info["bucket"] = storage.bucket
    return info
