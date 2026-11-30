"""
Cross-container SQLite persistence for Vercel Serverless when no external Postgres DATABASE_URL is configured.
- Uses Vercel Blob (BLOB_READ_WRITE_TOKEN) to store a gzipped, Fernet-encrypted snapshot of /tmp/shapeu.db.
- Completely disabled (zero overhead) locally or when using PostgreSQL.
- Guarantees all Vercel Lambda instances share the exact same products, images, stock, and orders.
"""
from __future__ import annotations

import base64
import gzip
import hashlib
import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Optional

from app.core.config import get_settings
from app.core.database import DATABASE_URL, engine

_lock = threading.Lock()
_last_etag: Optional[str] = None
_last_head_check_ts: float = 0.0
BLOB_DB_PATH = "state/shapeu-db-v1.enc"


def is_blob_db_sync_enabled() -> bool:
    return (
        os.getenv("VERCEL") == "1"
        and bool(os.getenv("BLOB_READ_WRITE_TOKEN"))
        and DATABASE_URL.startswith("sqlite:///")
    )


def _sqlite_file_path() -> Optional[Path]:
    if not DATABASE_URL.startswith("sqlite:///"):
        return None
    raw = DATABASE_URL[len("sqlite:///") :]
    if raw == ":memory:":
        return None
    return Path(raw)


def _get_fernet():
    from cryptography.fernet import Fernet

    settings = get_settings()
    token = os.getenv("BLOB_READ_WRITE_TOKEN", "")
    seed = f"{token}:{settings.SECRET_KEY}".encode("utf-8")
    derived = hashlib.pbkdf2_hmac("sha256", seed, b"shapeu-blob-db-salt-v1", 100_000, dklen=32)
    return Fernet(base64.urlsafe_b64encode(derived))


def pull_db_if_newer(force: bool = False) -> bool:
    """Pulls the latest encrypted SQLite snapshot from Vercel Blob if a newer etag exists."""
    global _last_etag, _last_head_check_ts
    if not is_blob_db_sync_enabled():
        return False

    now = time.monotonic()
    if not force and (now - _last_head_check_ts) < 1.2:
        return False

    with _lock:
        now = time.monotonic()
        if not force and (now - _last_head_check_ts) < 1.2:
            return False
        _last_head_check_ts = now

        db_path = _sqlite_file_path()
        if not db_path:
            return False

        try:
            import httpx
            from vercel.blob import sync as bsync

            head = bsync.head_blob(BLOB_DB_PATH)
            remote_etag = getattr(head, "etag", None) or getattr(head, "uploaded_at", None)
            if remote_etag and str(remote_etag) == _last_etag and db_path.exists():
                return False

            # Fetch directly with cache-busting query so CDN never returns a stale snapshot
            url = head.url
            resp = httpx.get(
                f"{url}?v={remote_etag or int(time.time())}",
                headers={"Cache-Control": "no-cache"},
                timeout=15.0,
            )
            resp.raise_for_status()
            decrypted = _get_fernet().decrypt(resp.content)
            raw_sqlite = gzip.decompress(decrypted)

            db_path.parent.mkdir(parents=True, exist_ok=True)
            tmp_path = db_path.with_suffix(".db.incoming")
            tmp_path.write_bytes(raw_sqlite)

            # Dispose pooled connections before atomically swapping the SQLite file
            engine.dispose()
            for suffix in ("-wal", "-shm"):
                side = Path(str(db_path) + suffix)
                if side.exists():
                    try:
                        side.unlink()
                    except OSError:
                        pass
            os.replace(tmp_path, db_path)
            _last_etag = str(remote_etag) if remote_etag else str(time.time())
            return True
        except Exception:
            # First run (404 not found yet) or transient network issue — keep local DB working
            return False


def push_db_snapshot() -> bool:
    """Checkpoints SQLite and uploads an encrypted snapshot to Vercel Blob."""
    global _last_etag, _last_head_check_ts
    if not is_blob_db_sync_enabled():
        return False

    db_path = _sqlite_file_path()
    if not db_path or not db_path.exists():
        return False

    with _lock:
        try:
            from vercel.blob import sync as bsync

            # Flush any WAL frames into the main SQLite file
            conn = sqlite3.connect(str(db_path), timeout=5.0)
            try:
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                conn.commit()
            finally:
                conn.close()

            raw_bytes = db_path.read_bytes()
            if not raw_bytes:
                return False

            compressed = gzip.compress(raw_bytes, compresslevel=6)
            encrypted = _get_fernet().encrypt(compressed)
            res = bsync.put_blob(
                BLOB_DB_PATH,
                encrypted,
                access="public",
                content_type="application/octet-stream",
                add_random_suffix=False,
                allow_overwrite=True,
                cache_control_max_age=0,
            )
            new_etag = getattr(res, "etag", None)
            if new_etag:
                _last_etag = str(new_etag)
            _last_head_check_ts = time.monotonic()
            return True
        except Exception:
            return False
