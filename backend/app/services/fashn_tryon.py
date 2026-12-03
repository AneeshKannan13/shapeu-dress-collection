"""
FashnTryOnService — Supports Open-Source FASHN VTON v1.5 (https://github.com/fashn-AI/fashn-vton-1.5)
by default with ZERO API fees, plus optional FASHN Developer API when configured.

Providers:
1. "fashn_vton_1_5" (DEFAULT, Free Apache-2.0 open-source model):
   - First checks self-hosted `VTON_SELF_HOSTED_URL` (`vton_service/` running `fashn-AI/fashn-vton-1.5`).
   - Otherwise submits to public/cloned open-source `fashn-vton-1.5` Gradio Spaces
     (`/gradio_api/upload` -> `/gradio_api/call/try_on` -> SSE output stream) with automatic mirror failover.
2. "fashn_api" (Optional commercial cloud API when `FASHN_API_KEY` is explicitly configured).

Security & Privacy:
- Validates JPG/JPEG/PNG/WebP bytes & dimensions, strips EXIF metadata, resizes cleanly.
- Never persists raw customer photographs permanently by default.
- Enforces quotas, IP protection, concurrency caps, and strict session ownership.
- Never fabricates AI images when inference fails.
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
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
    "two-piece-sets": "one-pieces",
    "three-piece-sets": "one-pieces",
    "festive-collections": "one-pieces",
}


class FashnTryOnService:
    """Service layer powering My Virtual Fitting Studio via open-source FASHN VTON v1.5 (zero payment) or optional FASHN Cloud API."""

    def __init__(self, db: Session):
        self.db = db
        self.site_settings = get_all_settings(db)
        self.api_key = (settings.FASHN_API_KEY or os.getenv("FASHN_API_KEY") or "").strip()
        self.provider = str(self.site_settings.get("tryon_provider") or settings.TRYON_PROVIDER or "fashn_vton_1_5")
        if self.provider not in ("fashn_vton_1_5", "fashn_api"):
            self.provider = "fashn_vton_1_5"

        self.self_hosted_url = (settings.VTON_SELF_HOSTED_URL or os.getenv("VTON_SELF_HOSTED_URL") or "").strip().rstrip("/")
        self.base_url = settings.FASHN_API_BASE_URL.rstrip("/")
        self.model_name = (
            "fashn-v1.5"
            if self.provider == "fashn_vton_1_5"
            else str(self.site_settings.get("fashn_model_name") or "tryon-v1.6")
        )
        self.generation_mode = str(self.site_settings.get("fashn_generation_mode") or "balanced")
        if self.generation_mode not in ("performance", "balanced", "quality"):
            self.generation_mode = "balanced"
        self.timeout_s = float(settings.TRYON_REQUEST_TIMEOUT_SECONDS or 55.0)
        self.cost_per_credit_usd = (
            Decimal("0.0000")
            if self.provider == "fashn_vton_1_5"
            else Decimal(str(settings.TRYON_ESTIMATED_COST_PER_CREDIT_USD or 0.075))
        )

    def _space_candidates(self) -> List[str]:
        candidates: List[str] = []
        custom = str(self.site_settings.get("fashn_vton_space_url") or "").strip().rstrip("/")
        if custom:
            candidates.append(custom)
        raw_list = os.getenv("FASHN_VTON_SPACE_URLS") or settings.FASHN_VTON_SPACE_URLS
        for item in raw_list.split(","):
            clean = item.strip().rstrip("/")
            if clean and clean not in candidates:
                candidates.append(clean)
        return candidates

    @staticmethod
    def hash_ip(ip: Optional[str]) -> str:
        raw = (ip or "unknown").encode("utf-8")
        return hashlib.sha256(raw).hexdigest()

    @staticmethod
    def resolve_fashn_category(product: Product) -> str:
        explicit = (getattr(product, "fashn_category", None) or "").strip().lower()
        if explicit in ("tops", "bottoms", "one-pieces"):
            return explicit
        if product.category and product.category.slug in CATEGORY_MAP_BY_SLUG:
            return CATEGORY_MAP_BY_SLUG[product.category.slug]
        return "one-pieces"

    @staticmethod
    def resolve_variant_garment_image(product: Product, variant: Optional[ProductVariant]) -> Tuple[Optional[str], Optional[str]]:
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

    def validate_and_prepare_customer_photo_bytes(self, raw_bytes: bytes) -> Tuple[bytes, str]:
        """Validates JPG/JPEG/PNG/WebP bytes, dimensions, strips EXIF, compresses to <= 1296px JPEG."""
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
            img.thumbnail((864, 1296), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            img.save(out, format="JPEG", quality=88, optimize=True)
            cleaned = out.getvalue()
        except HTTPException:
            raise
        except (UnidentifiedImageError, Exception) as exc:
            raise HTTPException(status_code=400, detail="Invalid or corrupted image file.") from exc

        img_hash = hashlib.sha256(cleaned).hexdigest()
        return cleaned, img_hash

    def load_garment_bytes(self, garment_url: str) -> bytes:
        if not garment_url:
            raise HTTPException(status_code=400, detail="No garment image is available for this colour variant.")
        try:
            raw = read_stored_image_bytes(garment_url)
            with Image.open(io.BytesIO(raw)) as g_img:
                g_img = g_img.convert("RGB")
                g_img.thumbnail((864, 1296), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                g_img.save(buf, format="JPEG", quality=90)
                return buf.getvalue()
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail="Unable to load the garment image for virtual try-on. Please retry in a moment.",
            ) from exc

    def get_quota_status(
        self,
        user_id: Optional[str],
        session_token: Optional[str],
        ip_hash: str,
    ) -> Dict[str, Any]:
        daily_limit = int(self.site_settings.get("tryon_daily_limit_per_customer") or settings.TRYON_DEFAULT_DAILY_LIMIT or 10)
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
        api_ready = (self.provider == "fashn_vton_1_5") or bool(self.api_key)
        return {
            "provider": self.provider,
            "daily_limit": daily_limit,
            "used_today": used_today,
            "remaining_today": remaining,
            "ai_features_enabled": bool(self.site_settings.get("ai_features_enabled", True)),
            "virtual_tryon_enabled": bool(self.site_settings.get("virtual_tryon_global_enabled", True)),
            "allow_save_look": bool(self.site_settings.get("tryon_allow_save_look", True)),
            "max_upload_mb": int(self.site_settings.get("tryon_max_upload_mb") or 10),
            "model_name": self.model_name,
            "mode": self.generation_mode,
            "api_configured": api_ready,
            "requires_payment": False if self.provider == "fashn_vton_1_5" else True,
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

        ip_cap = max(quota["daily_limit"] * 3, 20)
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

        max_conc = int(self.site_settings.get("tryon_concurrency_per_user") or 2)
        active_q = self.db.query(VirtualTryOnSession).filter(
            VirtualTryOnSession.status.in_(("queued", "starting", "in_queue", "processing")),
            VirtualTryOnSession.created_at >= now - timedelta(minutes=3),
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

        if self.provider == "fashn_api":
            month_start = now - timedelta(days=30)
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
                    detail="Virtual Fitting Studio has reached today's store processing budget.",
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
                    detail="Virtual Fitting Studio monthly budget limit was reached.",
                )

    def find_reusable_session(
        self,
        user_id: Optional[str],
        session_token: Optional[str],
        product_id: str,
        variant_id: Optional[str],
        input_hash: str,
    ) -> Optional[VirtualTryOnSession]:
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

    def _steps_for_mode(self) -> int:
        if self.generation_mode == "performance":
            return 16
        if self.generation_mode == "quality":
            return 36
        return 25

    def _submit_self_hosted_vton(
        self,
        person_bytes: bytes,
        garment_bytes: bytes,
        fashn_cat: str,
        photo_type: str,
    ) -> str:
        """Calls local/self-hosted GPU `vton_service/` running open-source fashn-vton-1.5 directly."""
        with httpx.Client(timeout=self.timeout_s) as client:
            resp = client.post(
                f"{self.self_hosted_url}/try-on",
                data={
                    "category": fashn_cat,
                    "garment_photo_type": "flat-lay" if photo_type == "flat-lay" else "model",
                    "num_timesteps": str(self._steps_for_mode()),
                },
                files=[
                    ("person_image", ("person.jpg", person_bytes, "image/jpeg")),
                    ("garment_image", ("garment.jpg", garment_bytes, "image/jpeg")),
                ],
            )
        if resp.status_code >= 400:
            raise RuntimeError(f"Self-hosted VTON error ({resp.status_code}): {resp.text[:200]}")
        data = resp.json()
        return str(data["result_data_uri"])

    def _submit_vton_hf_space(
        self,
        person_bytes: bytes,
        garment_bytes: bytes,
        fashn_cat: str,
        photo_type: str,
    ) -> Tuple[str, str]:
        """
        Submits a free open-source fashn-AI/fashn-vton-1.5 inference job to Gradio Spaces
        with automatic mirror failover when a shared queue is full.
        Returns (space_url, event_id).
        """
        g_type = "flat-lay" if photo_type == "flat-lay" else "model"
        steps = self._steps_for_mode()
        last_err = "All open-source FASHN VTON v1.5 queues are currently busy."

        with httpx.Client(timeout=25.0, follow_redirects=True) as client:
            for space_url in self._space_candidates():
                try:
                    up = client.post(
                        f"{space_url}/gradio_api/upload",
                        files=[
                            ("files", ("person.jpg", person_bytes, "image/jpeg")),
                            ("files", ("garment.jpg", garment_bytes, "image/jpeg")),
                        ],
                    )
                    if up.status_code != 200:
                        last_err = f"{space_url} upload HTTP {up.status_code}"
                        continue
                    paths = up.json()
                    if not isinstance(paths, list) or len(paths) < 2:
                        continue

                    payload = {
                        "data": [
                            {"path": paths[0], "meta": {"_type": "gradio.FileData"}},
                            {"path": paths[1], "meta": {"_type": "gradio.FileData"}},
                            fashn_cat,
                            g_type,
                            steps,
                            1.5,
                            42,
                            True,
                        ]
                    }
                    call = client.post(f"{space_url}/gradio_api/call/try_on", json=payload)
                    if call.status_code == 200:
                        ev_id = call.json().get("event_id")
                        if ev_id:
                            return space_url, str(ev_id)
                    else:
                        last_err = f"Space queue busy ({call.status_code}): {call.text[:140]}"
                except Exception as exc:
                    last_err = str(exc)

        raise HTTPException(
            status_code=503,
            detail=f"Free open-source FASHN VTON v1.5 runners are currently at capacity. Please retry in a few seconds ({last_err}).",
        )

    def _poll_vton_hf_space(self, session_obj: VirtualTryOnSession) -> VirtualTryOnSession:
        raw_ref = session_obj.fashn_prediction_id or ""
        if "||" not in raw_ref:
            session_obj.status = "failed"
            session_obj.error_code = "InvalidEventRef"
            session_obj.error_message = "Missing FASHN VTON v1.5 event reference."
            self.db.commit()
            return session_obj

        space_url, event_id = raw_ref.split("||", 1)
        sse_url = f"{space_url}/gradio_api/call/try_on/{event_id}"

        now = datetime.now(timezone.utc)
        created = session_obj.created_at
        if created and created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)

        event_name = ""
        complete_payload: Optional[Any] = None
        err_payload: Optional[str] = None

        try:
            with httpx.Client(timeout=httpx.Timeout(self.timeout_s, connect=10.0), follow_redirects=True) as client:
                with client.stream("GET", sse_url) as resp:
                    if resp.status_code >= 400:
                        raise RuntimeError(f"Space returned HTTP {resp.status_code}")
                    for line in resp.iter_lines():
                        if not line:
                            continue
                        if line.startswith("event:"):
                            event_name = line[len("event:") :].strip()
                        elif line.startswith("data:"):
                            data_str = line[len("data:") :].strip()
                            if event_name == "complete":
                                complete_payload = json.loads(data_str)
                                break
                            elif event_name == "error":
                                err_payload = data_str
                                break
        except Exception as exc:
            err_payload = str(exc)

        done_at = datetime.now(timezone.utc)
        duration_ms = int((done_at - created).total_seconds() * 1000) if created else None

        if complete_payload and isinstance(complete_payload, list):
            first = complete_payload[0] if complete_payload else None
            out_url = first.get("url") if isinstance(first, dict) else (first if isinstance(first, str) else None)
            if out_url:
                # Download result image server-side into base64 data URI so comparison slider & privacy never depend on temporary Space URLs
                result_value = out_url
                try:
                    with httpx.Client(timeout=20.0, follow_redirects=True) as dl_client:
                        img_resp = dl_client.get(out_url)
                        if img_resp.status_code == 200 and img_resp.content:
                            ctype = img_resp.headers.get("content-type", "image/webp").split(";")[0]
                            b64 = base64.b64encode(img_resp.content).decode("ascii")
                            result_value = f"data:{ctype};base64,{b64}"
                except Exception:
                    pass

                session_obj.status = "completed"
                session_obj.result_image_url = result_value
                session_obj.credits_used = 0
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
                    credits_used=0,
                    duration_ms=duration_ms,
                )
                self.db.commit()
                self.db.refresh(session_obj)
                return session_obj

        session_obj.status = "failed"
        session_obj.duration_ms = duration_ms
        session_obj.error_code = "VtonInferenceFailed"
        session_obj.error_message = (
            err_payload or "Open-source FASHN VTON v1.5 could not finish generating this look. Please try again."
        )[:380]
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
            error_code="VtonInferenceFailed",
            non_sensitive_error=session_obj.error_message,
        )
        self.db.commit()
        self.db.refresh(session_obj)
        return session_obj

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

        ip_hash = self.hash_ip(ip_address)
        self.check_quotas_and_budgets(user_id, session_token, ip_hash)

        person_bytes, input_hash = self.validate_and_prepare_customer_photo_bytes(customer_photo_bytes)
        garment_url, colour_name = self.resolve_variant_garment_image(product, variant)
        garment_bytes = self.load_garment_bytes(garment_url or "")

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

        # ------------------------------------------------------------------
        # Path A (DEFAULT): Free Open-Source fashn-AI/fashn-vton-1.5
        # ------------------------------------------------------------------
        if self.provider == "fashn_vton_1_5":
            # 1) Self-hosted GPU microservice (if configured via VTON_SELF_HOSTED_URL)
            if self.self_hosted_url:
                t0 = time.monotonic()
                try:
                    data_uri = self._submit_self_hosted_vton(person_bytes, garment_bytes, fashn_cat, photo_type)
                    dur = int((time.monotonic() - t0) * 1000)
                    session_obj.fashn_prediction_id = "self_hosted||ok"
                    session_obj.status = "completed"
                    session_obj.result_image_url = data_uri
                    session_obj.duration_ms = dur
                    self._log_usage(
                        session_obj, "try_on", "completed", user_id, session_token,
                        product_id=product.id, variant_id=variant.id if variant else None,
                        colour_name=colour_name, credits_used=0, duration_ms=dur,
                    )
                    self.db.commit()
                    self.db.refresh(session_obj)
                    return session_obj
                except Exception:
                    pass  # Fall through cleanly to Hugging Face open-source Spaces

            # 2) Free Open-Source fashn-vton-1.5 Hugging Face Gradio Space queue
            space_url, event_id = self._submit_vton_hf_space(person_bytes, garment_bytes, fashn_cat, photo_type)
            session_obj.fashn_prediction_id = f"{space_url}||{event_id}"
            session_obj.status = "processing"
            self._log_usage(
                session_obj, "try_on", "started", user_id, session_token,
                product_id=product.id, variant_id=variant.id if variant else None,
                colour_name=colour_name,
            )
            self.db.commit()
            self.db.refresh(session_obj)
            return session_obj

        # ------------------------------------------------------------------
        # Path B (Optional): Commercial FASHN Developer API (requires FASHN_API_KEY)
        # ------------------------------------------------------------------
        if not self.api_key:
            session_obj.status = "failed"
            session_obj.error_code = "MissingApiKey"
            session_obj.error_message = "FASHN_API_KEY is not configured. Switch provider to fashn_vton_1_5 for free open-source try-on."
            self.db.commit()
            raise HTTPException(status_code=503, detail=session_obj.error_message)

        person_b64 = base64.b64encode(person_bytes).decode("ascii")
        garment_b64 = base64.b64encode(garment_bytes).decode("ascii")
        payload = {
            "model_name": self.model_name,
            "inputs": {
                "model_image": f"data:image/jpeg;base64,{person_b64}",
                "garment_image": f"data:image/jpeg;base64,{garment_b64}",
                "category": fashn_cat,
                "garment_photo_type": photo_type if photo_type in ("auto", "flat-lay", "model") else "auto",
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
            http_code = 429 if err_code in ("OutOfCredits", "RateLimitExceeded", "ConcurrencyLimitExceeded") else (400 if 400 <= status_code < 500 else 502)
            session_obj.status = "failed"
            session_obj.error_code = err_code[:80]
            session_obj.error_message = err_msg[:400]
            self._log_usage(
                session_obj, "try_on", "failed", user_id, session_token,
                product_id=product.id, variant_id=variant.id if variant else None,
                colour_name=colour_name, error_code=err_code[:80], non_sensitive_error=err_msg,
            )
            self.db.commit()
            raise HTTPException(status_code=http_code, detail=err_msg)

        session_obj.fashn_prediction_id = str(resp_data["id"])
        session_obj.status = "starting"
        self._log_usage(
            session_obj, "try_on", "started", user_id, session_token,
            product_id=product.id, variant_id=variant.id if variant else None,
            colour_name=colour_name,
        )
        self.db.commit()
        self.db.refresh(session_obj)
        return session_obj

    def _post_with_retry(self, url: str, payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
        last_exc: Optional[Exception] = None
        for attempt in range(2):
            try:
                with httpx.Client(timeout=self.timeout_s) as client:
                    resp = client.post(url, headers=self._headers(), json=payload)
                data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"message": resp.text[:300]}
                if resp.status_code >= 500 and attempt == 0:
                    time.sleep(0.8)
                    continue
                return resp.status_code, data
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = exc
                if attempt == 0:
                    time.sleep(0.8)
                    continue
                raise HTTPException(status_code=504, detail="Virtual Try-On service timed out.") from last_exc
        raise HTTPException(status_code=502, detail="Unable to reach Virtual Try-On service.")

    def poll_status(self, session_obj: VirtualTryOnSession) -> VirtualTryOnSession:
        if session_obj.status in ("completed", "failed", "cancelled") or session_obj.deleted_at is not None:
            return session_obj

        if (session_obj.fashn_prediction_id or "").startswith("http"):
            return self._poll_vton_hf_space(session_obj)

        # Commercial FASHN API fallback polling
        if not session_obj.fashn_prediction_id or not self.api_key:
            session_obj.status = "failed"
            session_obj.error_code = "MissingPredictionId"
            session_obj.error_message = "Missing prediction state or FASHN_API_KEY."
            self.db.commit()
            return session_obj

        with httpx.Client(timeout=self.timeout_s) as client:
            resp = client.get(f"{self.base_url}/status/{session_obj.fashn_prediction_id}", headers=self._headers())
        if resp.status_code >= 400:
            raise HTTPException(status_code=502, detail="Unable to retrieve try-on status.")
        data = resp.json()
        fashn_state = str(data.get("status") or "processing")
        if fashn_state in ("starting", "in_queue", "processing"):
            session_obj.status = fashn_state
            self.db.commit()
            return session_obj

        now = datetime.now(timezone.utc)
        created = session_obj.created_at
        if created and created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        duration_ms = int((now - created).total_seconds() * 1000) if created else None

        if fashn_state == "completed" and data.get("output"):
            credits_hdr = resp.headers.get("x-fashn-credits-used")
            credits_used = int(credits_hdr) if credits_hdr and credits_hdr.isdigit() else 1
            session_obj.status = "completed"
            session_obj.result_image_url = data["output"][0]
            session_obj.credits_used = credits_used
            session_obj.duration_ms = duration_ms
            self._log_usage(
                session_obj, "try_on", "completed", session_obj.user_id, session_obj.session_token,
                product_id=session_obj.product_id, variant_id=session_obj.variant_id,
                colour_name=session_obj.colour_name, credits_used=credits_used, duration_ms=duration_ms,
            )
        else:
            err_obj = data.get("error") or {}
            err_name = str(err_obj.get("name", "GenerationFailed")) if isinstance(err_obj, dict) else "GenerationFailed"
            err_msg = str(err_obj.get("message", "Try-on failed.")) if isinstance(err_obj, dict) else str(err_obj)
            session_obj.status = "failed"
            session_obj.duration_ms = duration_ms
            session_obj.error_code = err_name[:80]
            session_obj.error_message = err_msg[:400]
            self._log_usage(
                session_obj, "try_on", "failed", session_obj.user_id, session_obj.session_token,
                product_id=session_obj.product_id, variant_id=session_obj.variant_id,
                colour_name=session_obj.colour_name, duration_ms=duration_ms,
                error_code=err_name[:80], non_sensitive_error=err_msg,
            )
        self.db.commit()
        self.db.refresh(session_obj)
        return session_obj

    def fetch_fashn_credits(self) -> Optional[Dict[str, Any]]:
        if self.provider != "fashn_api" or not self.api_key:
            return None
        try:
            with httpx.Client(timeout=8.0) as client:
                r = client.get(f"{self.base_url}/credits", headers=self._headers())
            if r.status_code == 200:
                return r.json().get("credits")
        except Exception:
            pass
        return None
