import io
import os
import uuid
from pathlib import Path
from typing import Tuple
from fastapi import HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from app.core.config import get_settings

settings = get_settings()

ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP", "MPO"}
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_VIDEO_BYTES = 50 * 1024 * 1024  # 50 MB


def _ensure_local_dir(subdir: str) -> Path:
    base = Path(settings.LOCAL_STORAGE_PATH).resolve()
    target = (base / subdir).resolve()
    if not str(target).startswith(str(base)):
        raise HTTPException(status_code=400, detail="Invalid storage path")
    target.mkdir(parents=True, exist_ok=True)
    return target


async def save_validated_image(file: UploadFile, folder: str = "products") -> Tuple[str, str, int, int, bytes]:
    """
    Validates image bytes strictly via Pillow (prevents spoofed Content-Type or polyglot payloads),
    strips EXIF metadata by re-encoding to WebP/JPEG, and stores in local or S3-compatible storage.
    Returns (public_url, storage_key, width, height, raw_bytes).
    """
    raw = await file.read()
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Image must be non-empty and under 10 MB.")

    try:
        img = Image.open(io.BytesIO(raw))
        img.verify()
        img = Image.open(io.BytesIO(raw))
        fmt = (img.format or "").upper()
        if fmt not in ALLOWED_IMAGE_FORMATS:
            raise HTTPException(status_code=400, detail=f"Unsupported image format: {fmt}. Use JPEG, PNG or WebP.")
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        img.thumbnail((2000, 2000))
        width, height = img.size
        if width < 32 or height < 32:
            raise HTTPException(status_code=400, detail="Image dimensions too small (min 32px).")

        # Re-encode cleanly to strip EXIF and optimize for web delivery
        out = io.BytesIO()
        ext = "webp"
        img.save(out, format="WEBP", quality=88, method=4)
        cleaned_bytes = out.getvalue()
    except HTTPException:
        raise
    except (UnidentifiedImageError, Exception):
        raise HTTPException(status_code=400, detail="Invalid or corrupted image file.")

    filename = f"{uuid.uuid4().hex}.{ext}"
    storage_key = f"{folder}/{filename}"

    # Prefer Vercel Blob for permanent global CDN image storage when configured
    if os.getenv("BLOB_READ_WRITE_TOKEN"):
        from vercel import blob as vercel_blob

        uploaded = await vercel_blob.put_blob(
            storage_key,
            cleaned_bytes,
            access="public",
            content_type="image/webp",
            add_random_suffix=False,
            allow_overwrite=True,
            cache_control_max_age=31536000,
        )
        return uploaded.url, storage_key, width, height, cleaned_bytes

    if settings.STORAGE_BACKEND == "s3" and settings.S3_BUCKET_NAME:
        import boto3

        s3 = boto3.client(
            "s3",
            region_name=settings.S3_REGION,
            endpoint_url=settings.S3_ENDPOINT_URL or None,
            aws_access_key_id=settings.S3_ACCESS_KEY_ID or None,
            aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY or None,
        )
        s3.put_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=storage_key,
            Body=cleaned_bytes,
            ContentType="image/webp",
        )
        base_url = settings.PUBLIC_STORAGE_BASE_URL.rstrip("/")
        return f"{base_url}/{storage_key}", storage_key, width, height, cleaned_bytes

    target_dir = _ensure_local_dir(folder)
    file_path = target_dir / filename
    with open(file_path, "wb") as f:
        f.write(cleaned_bytes)

    base_url = settings.PUBLIC_STORAGE_BASE_URL.rstrip("/")
    return f"{base_url}/{storage_key}", storage_key, width, height, cleaned_bytes


def read_stored_image_bytes(storage_key_or_url: str) -> bytes:
    """Loads stored image bytes for internal AI processing."""
    if not storage_key_or_url:
        raise ValueError("Empty image reference")
    if storage_key_or_url.startswith("http://") or storage_key_or_url.startswith("https://"):
        import httpx

        resp = httpx.get(storage_key_or_url, timeout=15.0)
        resp.raise_for_status()
        return resp.content
    base = Path(settings.LOCAL_STORAGE_PATH).resolve()
    key = storage_key_or_url
    if "/media/" in key:
        key = key.split("/media/", 1)[1]
    key = key.lstrip("/")
    candidate = (base / key).resolve()
    if str(candidate).startswith(str(base)) and candidate.is_file():
        return candidate.read_bytes()
    if os.path.isfile(storage_key_or_url):
        return Path(storage_key_or_url).read_bytes()
    raise FileNotFoundError(f"Stored image not found: {storage_key_or_url}")
