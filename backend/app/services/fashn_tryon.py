"""
FashnTryOnService — Real FASHN AI Virtual Try-On (tryon-v1.6) backend service.

Security, Privacy & Cost Controls:
- Reads FASHN_API_KEY strictly from server environment variables; never exposed client-side.
- Strips EXIF metadata, validates actual image bytes (JPG, JPEG, PNG, WebP) and dimensions.
- Transfers customer photo safely via compressed RGB JPEG data URI (never stored permanently by default).
- Enforces per-user / per-session daily quotas, IP abuse protection, concurrency caps,
  duplicate-request caching, daily & monthly spending limits, and strict session ownership.
- Never fabricates outputs when FASHN API is unconfigured, out of credits, or returns errors.
"""
from __future__ import annotations

import base64
import hashlib
import io
import os
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

import httpx
from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.storage import read_stored_image_bytes
from app.models.models import (
    AIUsageLog,
    Product,
    ProductImage,
    ProductVariant,
    VirtualTryOnSession,
)
from app.services.settings_service import get_all_settings

settings = get_settings()

ALLOWED_TRYON_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP", "MPO"}
CATEGORY_MAP_BY_SLUG = {
    "tops": "tops",
    "kurtis": "tops",
    "shirts": "tops",
    "casual-wear": "tops",
    "trousers": "bottoms",
    "bottoms": "bottoms",
    "maxi-dresses": "one-pieces",
    "gowns": "one-pieces",
    "dresses": "one-pieces",
    "two-piece-sets": "auto",
    "three-piece-sets": "one-pieces",
    "festive-collections": "one-pieces",
}
COMPLEX_ETHNIC_SLUGS = {"three-piece-sets", "festive-collections", "sarees", "lehengas"}


class FashnTryOnService:
    """Service layer wrapping FASHN AI API v1 (`tryon-v1.6`) with quota, safety, and audit controls."""

    def __init__(self, db: Session):
        self.db = db
        self.site_settings = get_all_settings(db)
        self.api_key = (settings.FASHN_API_KEY or os.getenv("FASHN_API_KEY") or "").strip()
        self.base_url = settings.FASHN_API_BASE_URL.rstrip("/")
        self.model_name = str(self.site_settings.get("fashn_model_name") or settings.FASHN_MODEL_NAME or "tryon-v1.6")
        self.generation_mode = str(self.site_settings.get("fashn_generation_mode") or "balanced")
        if self.generation_mode not in ("performance", "balanced", "quality"):
            self.generation_mode = "balanced"
        self.timeout_s = float(settings.TRYON_REQUEST_TIMEOUT_SECONDS or 30.0)
        self.cost_per_credit_usd = Decimal(str(settings.TRYON_ESTIMATED_COST_PER_CREDIT_USD or 0.075))

    @staticmethod
    def hash_ip(ip: Optional[str]) -> str:
        raw = (ip or "unknown").encode("utf-8")
        return hashlib.sha256(raw).hexdigest()

    @staticmethod
    def resolve_fashn_category(product: Product) -> str:
        explicit = (getattr(product, "fashn_category", None) or "").strip().lower()
        if explicit in ("auto", "tops", "bottoms", "one-pieces") and explicit != "auto":
            return explicit
        if product.category and product.category.slug in CATEGORY_MAP_BY_SLUG:
            return CATEGORY_MAP_BY_SLUG[product.category.slug]
        return explicit if explicit in ("auto", "tops", "bottoms", "one-pieces") else "auto"

    @staticmethod
    def resolve_variant_garment_image(product: Product, variant: Optional[ProductVariant]) -> Tuple[Optional[str], Optional[str]]:
        """
        Resolve actual garment image associated with selected colour variant.
        Never recolours unrelated imagery.
        """
        if variant and getattr(variant, "garment_image_url", None):
            return variant.garment_image_url, variant.colour_name

        images = sorted(product.images or [], key=lambda i: (not i.is_primary, i.display_order))
        if variant and images:
            by_var = next((img.url for img in images if img.variant_id == variant.id), None)
            if by_var:
                return by_var, variant.colour_name
            target_colour = (variant.colour_name or "").strip().lower()
            if target_colour:
                by_col = next(
                    (img.url for img in images if (img.colour_name or "").strip().lower() == target_colour),
                    None,
                )
                if by_col:
                    return by_col, variant.colour_name

        primary = next((img.url for img in images if img.view_type == "front"), images[0].url if images else None)
        return primary, variant.colour_name if variant else None

    @staticmethod
    def is_product_eligible(product: Product, global_enabled: bool = True) -> Tuple[bool, Optional[str]]:
        if not global_enabled:
            return False, "Virtual Fitting Studio is currently paused by store administrators."
        if product.status != "published":
            return False, "This product is not currently published."
        if not getattr(product, "virtual_tryon_enabled", True):
            return False, "Virtual Try-On is disabled for this product."
        if not getattr(product, "tryon_approved", True):
            return (
                False,
                "Layered ethnic outfits, sarees, lehengas, and dupatta sets require administrator custom testing approval before Virtual Try-On is enabled.",
            )
        return True, None

    def validate_and_prepare_customer_photo(self, raw_bytes: bytes) -> Tuple[str, str]:
        """
        Validates JPG/JPEG/PNG/WebP bytes, dimensions, strips EXIF, compresses to <= 1296px JPEG,
        and returns (base64_data_uri, sha256_input_hash). Does not persist photo to disk.
        """
        max_mb = int(self.site_settings.get("tryon_max_upload_mb") or settings.TRYON_MAX_UPLOAD_MB or 10)
        if not raw_bytes or len(raw_bytes) > max_mb * 1024 * 1024:
            raise HTTPException(
                status_code=400,
                detail=f"Photograph must be non-empty and under {max_mb} MB.",
            )
        try:
            probe = Image.open(io.BytesIO(raw_bytes))
            probe.verify()
            img = Image.open(io.BytesIO(raw_bytes))
            fmt = (img.format or "").upper()
            if fmt not in ALLOWED_TRYON_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail="Unsupported photo format. Please upload JPG, JPEG, PNG, or WebP.",
                )
            # Apply safe orientation only (no facial/skin/body modification) then strip EXIF
            img = ImageOps.exif_transpose(img).convert("RGB")
            w, h = img.size
            if w < 180 or h < 220:
                raise HTTPException(
                    status_code=400,
                    detail="Photo resolution is too low (minimum 180×220 px) for accurate virtual fitting.",
                )
            if w > 8000 or h > 8000:
                raise HTTPException(
                    status_code=400,
                    detail="Photo dimensions exceed maximum allowed size (8000 px).",
                )
            # FASHN processes at up to 864x1296; resize preserving aspect ratio
            img.thumbnail((1080, 1296), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            img.save(out, format="JPEG", quality=88, optimize=True)
            cleaned = out.getvalue()
        except HTTPException:
            raise
        except (UnidentifiedImageError, Exception) as exc:
            raise HTTPException(status_code=400, detail="Invalid or corrupted image file.") from exc

        img_hash = hashlib.sha256(cleaned).hexdigest()
        b64 = base64.b64encode(cleaned).decode("ascii")
        return f"data:image/jpeg;base64,{b64}", img_hash

    def prepare_garment_input(self, garment_url: str) -> str:
        """
        Ensures FASHN receives either a public HTTPS URL (e.g., Vercel Blob) or a valid base64 data URI
        when running against localhost/private media.
        """
        if not garment_url:
            raise HTTPException(status_code=400, detail="No garment image is available for this colour variant.")
        parsed = urlparse(garment_url)
        if parsed.scheme in ("http", "https") and parsed.hostname not in ("localhost", "127.0.0.1"):
            return garment_url
        try:
            raw = read_stored_image_bytes(garment_url)
            with Image.open(io.BytesIO(raw)) as g_img:
                g_img = g_img.convert("RGB")
                g_img.thumbnail((1080, 1296), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                g_img.save(buf, format="JPEG", quality=90)
                encoded = base64.b64encode(buf.getvalue()).decode("ascii")
                return f"data:image/jpeg;base64,{encoded}"
        except Exception:
            if parsed.scheme in ("http", "https"):
                return garment_url
            raise HTTPException(status_code=400, detail="Unable to load garment reference image for try-on.")

    def get_quota_status(
        self,
        user_id: Optional[str],
        session_token: Optional[str],
        ip_hash: str,
    ) -> Dict[str, Any]:
        daily_limit = int(self.site_settings.get("tryon_daily_limit_per_customer") or settings.TRYON_DEFAULT_DAILY_LIMIT or 3)
        now = datetime.now(timezone.utc)
        day_start = now - timedelta(hours=24)

        q = self.db.query(VirtualTryOnSession).filter(
            VirtualTryOnSession.created_at >= day_start,
            VirtualTryOnSession.status.notin_(("failed", "cancelled")),
        )
        if user_id:
            q = q.filter(VirtualTryOnSession.user_id == user_id)
        elif session_token:
            q = q.filter(VirtualTryOnSession.session_token == session_token)
        else:
            q = q.filter(VirtualTryOnSession.ip_hash == ip_hash)

        used_today = int(q.count() or 0)
        remaining = max(0, daily_limit - used_today)
        return {
            "daily_limit": daily_limit,
            "used_today": used_today,
            "remaining_today": remaining,
            "ai_features_enabled": bool(self.site_settings.get("ai_features_enabled", True)),
            "virtual_tryon_enabled": bool(self.site_settings.get("virtual_tryon_global_enabled", True)),
            "allow_save_look": bool(self.site_settings.get("tryon_allow_save_look", True)),
            "max_upload_mb": int(self.site_settings.get("tryon_max_upload_mb") or 10),
            "model_name": self.model_name,
            "mode": self.generation_mode,
            "api_configured": bool(self.api_key),
        }

    def check_quotas_and_budgets(
        self,
        user_id: Optional[str],
        session_token: Optional[str],
        ip_hash: str,
    ) -> None:
        if not self.site_settings.get("ai_features_enabled", True) or not self.site_settings.get("virtual_tryon_global_enabled", True):
            raise HTTPException(
                status_code=503,
                detail="Virtual Fitting Studio is currently disabled by store settings.",
            )

        quota = self.get_quota_status(user_id, session_token, ip_hash)
        if quota["remaining_today"] <= 0:
            raise HTTPException(
                status_code=429,
                detail=f"You have reached your daily allowance of {quota['daily_limit']} free Virtual Try-On previews. Please try again tomorrow.",
            )

        now = datetime.now(timezone.utc)
        day_start = now - timedelta(hours=24)
        month_start = now - timedelta(days=30)

        # IP-based abuse ceiling (protects against anonymous session token rotation)
        ip_cap = max(quota["daily_limit"] * 3, 9)
        ip_count = (
            self.db.query(func.count(VirtualTryOnSession.id))
            .filter(
                VirtualTryOnSession.ip_hash == ip_hash,
                VirtualTryOnSession.created_at >= day_start,
                VirtualTryOnSession.status.notin_(("failed", "cancelled")),
            )
            .scalar()
            or 0
        )
        if ip_count >= ip_cap:
            raise HTTPException(
                status_code=429,
                detail="Too many Virtual Try-On requests from this network today. Please try again later.",
            )

        # Per-user concurrency check
        max_conc = int(self.site_settings.get("tryon_concurrency_per_user") or 2)
        active_q = self.db.query(VirtualTryOnSession).filter(
            VirtualTryOnSession.status.in_(("queued", "starting", "in_queue", "processing")),
            VirtualTryOnSession.created_at >= now - timedelta(minutes=10),
        )
        if user_id:
            active_q = active_q.filter(VirtualTryOnSession.user_id == user_id)
        elif session_token:
            active_q = active_q.filter(VirtualTryOnSession.session_token == session_token)
        else:
            active_q = active_q.filter(VirtualTryOnSession.ip_hash == ip_hash)
        if (active_q.count() or 0) >= max_conc:
            raise HTTPException(
                status_code=429,
                detail="Another virtual fitting is currently generating. Please wait a moment for it to finish.",
            )

        # Daily & Monthly spending budgets
        daily_spend = (
            self.db.query(func.coalesce(func.sum(AIUsageLog.estimated_cost_usd), 0))
            .filter(AIUsageLog.action_type == "try_on", AIUsageLog.created_at >= day_start)
            .scalar()
            or Decimal("0")
        )
        daily_budget = Decimal(str(self.site_settings.get("tryon_daily_spend_limit_usd") or 10.0))
        if daily_budget > 0 and Decimal(str(daily_spend)) >= daily_budget:
            raise HTTPException(
                status_code=503,
                detail="Virtual Fitting Studio has reached today's store processing budget. Please try again tomorrow.",
            )

        monthly_spend = (
            self.db.query(func.coalesce(func.sum(AIUsageLog.estimated_cost_usd), 0))
            .filter(AIUsageLog.action_type == "try_on", AIUsageLog.created_at >= month_start)
            .scalar()
            or Decimal("0")
        )
        monthly_budget = Decimal(str(self.site_settings.get("tryon_monthly_spend_limit_usd") or 100.0))
        if monthly_budget > 0 and Decimal(str(monthly_spend)) >= monthly_budget:
            raise HTTPException(
                status_code=503,
                detail="Virtual Fitting Studio is temporarily paused because the monthly AI budget limit was reached.",
            )

    def find_reusable_session(
        self,
        user_id: Optional[str],
        session_token: Optional[str],
        product_id: str,
        variant_id: Optional[str],
        input_hash: str,
    ) -> Optional[VirtualTryOnSession]:
        """Duplicate-request protection: reuse non-expired completed result in the same private session."""
        now = datetime.now(timezone.utc)
        q = self.db.query(VirtualTryOnSession).filter(
            VirtualTryOnSession.product_id == product_id,
            VirtualTryOnSession.input_hash == input_hash,
            VirtualTryOnSession.status == "completed",
            VirtualTryOnSession.deleted_at.is_(None),
            VirtualTryOnSession.result_image_url.isnot(None),
            VirtualTryOnSession.expires_at > now,
        )
        if variant_id:
            q = q.filter(VirtualTryOnSession.variant_id == variant_id)
        if user_id:
            q = q.filter(VirtualTryOnSession.user_id == user_id)
        elif session_token:
            q = q.filter(VirtualTryOnSession.session_token == session_token)
        else:
            return None
        return q.order_by(VirtualTryOnSession.created_at.desc()).first()

    def _log_usage(
        self,
        session_obj: Optional[VirtualTryOnSession],
        action_type: str,
        status: str,
        user_id: Optional[str],
        session_token: Optional[str],
        product_id: Optional[str] = None,
        variant_id: Optional[str] = None,
        colour_name: Optional[str] = None,
        credits_used: int = 0,
        duration_ms: Optional[int] = None,
        error_code: Optional[str] = None,
        non_sensitive_error: Optional[str] = None,
    ) -> None:
        cost = Decimal(credits_used) * self.cost_per_credit_usd if credits_used > 0 else Decimal("0.0000")
        self.db.add(
            AIUsageLog(
                tryon_session_id=session_obj.id if session_obj else None,
                user_id=user_id,
                anon_session_token=session_token,
                action_type=action_type,
                product_id=product_id,
                variant_id=variant_id,
                colour_name=colour_name,
                model_name=self.model_name if action_type == "try_on" else "shapeu-cv-1.0",
                status=status,
                duration_ms=duration_ms,
                credits_used=credits_used,
                estimated_cost_usd=cost,
                error_code=error_code,
                non_sensitive_error=(non_sensitive_error or "")[:400] if non_sensitive_error else None,
            )
        )

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    def _post_with_retry(self, url: str, payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
        last_exc: Optional[Exception] = None
        for attempt in range(2):
            try:
                with httpx.Client(timeout=self.timeout_s) as client:
                    resp = client.post(url, headers=self._headers(), json=payload)
                data = {}
                try:
                    data = resp.json()
                except Exception:
                    data = {"message": resp.text[:300]}
                if resp.status_code >= 500 and attempt == 0:
                    time.sleep(0.8)
                    continue
                return resp.status_code, data
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = exc
                if attempt == 0:
                    time.sleep(0.8)
                    continue
                raise HTTPException(
                    status_code=504,
                    detail="FASHN Virtual Try-On service timed out. Please try again in a moment.",
                ) from last_exc
        raise HTTPException(status_code=502, detail="Unable to reach FASHN Virtual Try-On service.")

    def submit_tryon(
        self,
        *,
        product: Product,
        variant: Optional[ProductVariant],
        customer_photo_bytes: bytes,
        user_id: Optional[str],
        session_token: Optional[str],
        ip_address: Optional[str],
        consent_confirmed: bool,
        adult_self_confirmed: bool,
    ) -> VirtualTryOnSession:
        if not consent_confirmed or not adult_self_confirmed:
            raise HTTPException(
                status_code=400,
                detail="Please confirm both AI processing consent and that this is a clear photograph of yourself (18+).",
            )

        eligible, reason = self.is_product_eligible(
            product, bool(self.site_settings.get("virtual_tryon_global_enabled", True))
        )
        if not eligible:
            raise HTTPException(status_code=400, detail=reason or "Virtual Try-On is unavailable for this garment.")

        if not self.api_key:
            raise HTTPException(
                status_code=503,
                detail="FASHN Virtual Try-On API key (FASHN_API_KEY) is not configured yet. Please add FASHN_API_KEY in server environment settings to enable live try-on generation.",
            )

        ip_hash = self.hash_ip(ip_address)
        self.check_quotas_and_budgets(user_id, session_token, ip_hash)

        model_data_uri, input_hash = self.validate_and_prepare_customer_photo(customer_photo_bytes)
        garment_url, colour_name = self.resolve_variant_garment_image(product, variant)
        garment_input = self.prepare_garment_input(garment_url or "")

        # Reuse private session result if customer submits identical image + product + variant
        cached = self.find_reusable_session(
            user_id=user_id,
            session_token=session_token,
            product_id=product.id,
            variant_id=variant.id if variant else None,
            input_hash=input_hash,
        )
        if cached:
            return cached

        fashn_cat = self.resolve_fashn_category(product)
        photo_type = getattr(product, "garment_photo_type", "auto") or "auto"
        if photo_type not in ("auto", "flat-lay", "model"):
            photo_type = "auto"

        retention_hrs = int(self.site_settings.get("tryon_retention_hours") or 24)
        session_obj = VirtualTryOnSession(
            user_id=user_id,
            session_token=session_token,
            ip_hash=ip_hash,
            product_id=product.id,
            variant_id=variant.id if variant else None,
            colour_name=colour_name,
            status="queued",
            model_name=self.model_name,
            generation_mode=self.generation_mode,
            garment_category=fashn_cat,
            garment_photo_type=photo_type,
            garment_image_url=garment_url,
            input_hash=input_hash,
            consent_confirmed=True,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=retention_hrs),
        )
        self.db.add(session_obj)
        self.db.flush()

        payload = {
            "model_name": self.model_name,
            "inputs": {
                "model_image": model_data_uri,
                "garment_image": garment_input,
                "category": fashn_cat,
                "garment_photo_type": photo_type,
                "mode": self.generation_mode,
                "moderation_level": "conservative",
                "num_samples": 1,
                "output_format": "jpeg",
                "return_base64": False,
                "segmentation_free": True,
            },
        }

        status_code, resp_data = self._post_with_retry(f"{self.base_url}/run", payload)

        if status_code >= 400 or not resp_data.get("id"):
            err_code = str(resp_data.get("error") or f"HTTP_{status_code}")
            err_msg = str(resp_data.get("message") or resp_data.get("detail") or "FASHN request failed.")
            if err_code == "OutOfCredits":
                friendly = "The store's Virtual Try-On AI credits are currently exhausted. Please contact support or try later."
                http_code = 429
            elif err_code in ("RateLimitExceeded", "ConcurrencyLimitExceeded"):
                friendly = "Virtual Try-On service is busy right now. Please try again in a few seconds."
                http_code = 429
            elif err_code == "UnauthorizedAccess":
                friendly = "Virtual Try-On API authentication failed. Please verify server FASHN_API_KEY configuration."
                http_code = 502
            else:
                friendly = err_msg
                http_code = 400 if 400 <= status_code < 500 else 502

            session_obj.status = "failed"
            session_obj.error_code = err_code[:80]
            session_obj.error_message = friendly[:400]
            self._log_usage(
                session_obj,
                "try_on",
                "failed",
                user_id,
                session_token,
                product_id=product.id,
                variant_id=variant.id if variant else None,
                colour_name=colour_name,
                error_code=err_code[:80],
                non_sensitive_error=friendly,
            )
            self.db.commit()
            raise HTTPException(status_code=http_code, detail=friendly)

        session_obj.fashn_prediction_id = str(resp_data["id"])
        session_obj.status = "starting"
        self._log_usage(
            session_obj,
            "try_on",
            "started",
            user_id,
            session_token,
            product_id=product.id,
            variant_id=variant.id if variant else None,
            colour_name=colour_name,
        )
        self.db.commit()
        self.db.refresh(session_obj)
        return session_obj

    def poll_status(self, session_obj: VirtualTryOnSession) -> VirtualTryOnSession:
        if session_obj.status in ("completed", "failed", "cancelled") or session_obj.deleted_at is not None:
            return session_obj

        if not session_obj.fashn_prediction_id:
            session_obj.status = "failed"
            session_obj.error_code = "MissingPredictionId"
            session_obj.error_message = "No FASHN prediction ID recorded for this session."
            self.db.commit()
            return session_obj

        if not self.api_key:
            session_obj.status = "failed"
            session_obj.error_code = "MissingApiKey"
            session_obj.error_message = "FASHN_API_KEY is not configured."
            self.db.commit()
            return session_obj

        try:
            with httpx.Client(timeout=self.timeout_s) as client:
                resp = client.get(
                    f"{self.base_url}/status/{session_obj.fashn_prediction_id}",
                    headers=self._headers(),
                )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            raise HTTPException(status_code=504, detail="Timed out polling FASHN try-on status.") from exc

        if resp.status_code == 404:
            session_obj.status = "failed"
            session_obj.error_code = "NotFound"
            session_obj.error_message = "Virtual try-on job expired or was not found on FASHN."
            self.db.commit()
            return session_obj

        if resp.status_code >= 400:
            raise HTTPException(status_code=502, detail="Unable to retrieve try-on status from FASHN.")

        data = resp.json()
        fashn_state = str(data.get("status") or "processing")
        credits_hdr = resp.headers.get("x-fashn-credits-used")
        credits_used = int(credits_hdr) if credits_hdr and credits_hdr.isdigit() else 1

        if fashn_state in ("starting", "in_queue", "processing"):
            session_obj.status = fashn_state
            self.db.commit()
            return session_obj

        now = datetime.now(timezone.utc)
        created = session_obj.created_at
        if created and created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        duration_ms = int((now - created).total_seconds() * 1000) if created else None

        if fashn_state == "completed":
            outputs = data.get("output") or []
            if not outputs:
                session_obj.status = "failed"
                session_obj.error_code = "EmptyOutput"
                session_obj.error_message = "FASHN completed without returning an image."
                self._log_usage(
                    session_obj,
                    "try_on",
                    "failed",
                    session_obj.user_id,
                    session_obj.session_token,
                    product_id=session_obj.product_id,
                    variant_id=session_obj.variant_id,
                    colour_name=session_obj.colour_name,
                    duration_ms=duration_ms,
                    error_code="EmptyOutput",
                    non_sensitive_error=session_obj.error_message,
                )
            else:
                session_obj.status = "completed"
                session_obj.result_image_url = outputs[0]
                session_obj.credits_used = credits_used
                session_obj.duration_ms = duration_ms
                self._log_usage(
                    session_obj,
                    "try_on",
                    "completed",
                    session_obj.user_id,
                    session_obj.session_token,
                    product_id=session_obj.product_id,
                    variant_id=session_obj.variant_id,
                    colour_name=session_obj.colour_name,
                    credits_used=credits_used,
                    duration_ms=duration_ms,
                )
            self.db.commit()
            self.db.refresh(session_obj)
            return session_obj

        # Failed / unknown error state
        err_obj = data.get("error") or {}
        if isinstance(err_obj, dict):
            err_name = str(err_obj.get("name") or "GenerationFailed")
            err_msg = str(err_obj.get("message") or "Virtual try-on could not process this photo.")
        else:
            err_name = "GenerationFailed"
            err_msg = str(err_obj)

        if err_name == "PoseError":
            err_msg = (
                "Could not detect clear body framing in the photo. "
                "Please upload a well-lit front-facing photo showing your upper or full body naturally."
            )

        session_obj.status = "failed"
        session_obj.duration_ms = duration_ms
        session_obj.error_code = err_name[:80]
        session_obj.error_message = err_msg[:400]
        self._log_usage(
            session_obj,
            "try_on",
            "failed",
            session_obj.user_id,
            session_obj.session_token,
            product_id=session_obj.product_id,
            variant_id=session_obj.variant_id,
            colour_name=session_obj.colour_name,
            duration_ms=duration_ms,
            error_code=err_name[:80],
            non_sensitive_error=err_msg,
        )
        self.db.commit()
        self.db.refresh(session_obj)
        return session_obj

    def fetch_fashn_credits(self) -> Optional[Dict[str, Any]]:
        if not self.api_key:
            return None
        try:
            with httpx.Client(timeout=8.0) as client:
                r = client.get(f"{self.base_url}/credits", headers=self._headers())
            if r.status_code == 200:
                return r.json().get("credits")
        except Exception:
            pass
        return None
