"""
Backend bridge to SHAPE U Colour Intelligence service.
- If AI_SERVICE_URL is configured (e.g., Docker Compose / production microservice), calls FastAPI AI service over HTTP.
- Otherwise invokes the real OpenCV / K-Means / CIEDE2000 engine from ai_service directly in-process.
"""
from __future__ import annotations

import sys
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Dict, Optional
import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.models import (
    AIColourAnalysis,
    AIProcessingJob,
    Product,
    ProductColourRecommendation,
    ProductVariant,
)

try:
    # Prefer repo-root ai_service when present (monorepo / local dev)
    _REPO_ROOT = Path(__file__).resolve().parents[3]
    if str(_REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(_REPO_ROOT))
    from ai_service.app.colour_science import (  # noqa: E402
        build_product_colour_recommendations,
        evaluate_product_for_customer,
        generate_personal_colour_palette,
        hex_to_rgb,
        rgb_to_hsv,
        rgb_to_lab,
        classify_colour_temperature,
    )
    from ai_service.app.engine import analyze_ephemeral_selfie, analyze_garment_image  # noqa: E402
except ImportError:
    # Self-contained fallback when backend/ is deployed as an isolated service root (e.g. Vercel Services)
    from app.services.colour_engine.colour_science import (  # noqa: E402
        build_product_colour_recommendations,
        evaluate_product_for_customer,
        generate_personal_colour_palette,
        hex_to_rgb,
        rgb_to_hsv,
        rgb_to_lab,
        classify_colour_temperature,
    )
    from app.services.colour_engine.engine import analyze_ephemeral_selfie, analyze_garment_image  # noqa: E402

settings = get_settings()


def run_garment_analysis_bytes(image_bytes: bytes) -> Dict[str, Any]:
    if settings.AI_SERVICE_URL:
        try:
            with httpx.Client(timeout=20.0) as client:
                res = client.post(
                    f"{settings.AI_SERVICE_URL.rstrip('/')}/analyze-garment",
                    headers={"x-ai-key": settings.AI_INTERNAL_API_KEY},
                    files={"file": ("garment.webp", image_bytes, "image/webp")},
                )
                if res.status_code == 200:
                    return res.json()
        except Exception:
            pass
    return analyze_garment_image(image_bytes, confidence_threshold=settings.AI_CONFIDENCE_REVIEW_THRESHOLD)


def run_ephemeral_selfie_analysis(image_bytes: bytes) -> Dict[str, Any]:
    if settings.AI_SERVICE_URL:
        try:
            with httpx.Client(timeout=20.0) as client:
                res = client.post(
                    f"{settings.AI_SERVICE_URL.rstrip('/')}/analyze-selfie",
                    headers={"x-ai-key": settings.AI_INTERNAL_API_KEY},
                    data={"consent_confirmed": "true"},
                    files={"file": ("selfie.jpg", image_bytes, "image/jpeg")},
                )
                if res.status_code == 200:
                    return res.json()
        except Exception:
            pass
    return analyze_ephemeral_selfie(image_bytes, max_mb=settings.AI_SELFIE_MAX_MB)


def process_product_image_ai(
    db: Session,
    product: Product,
    image_bytes: bytes,
    source_image_url: str,
    variant: Optional[ProductVariant] = None,
) -> AIColourAnalysis:
    """Create AI processing job, run computer vision analysis, store analysis & recommendations."""
    now = datetime.now(timezone.utc)
    job = AIProcessingJob(
        product_id=product.id,
        variant_id=variant.id if variant else None,
        image_url=source_image_url,
        status="processing",
        attempts=1,
        started_at=now,
    )
    db.add(job)
    db.flush()

    try:
        result = run_garment_analysis_bytes(image_bytes)
        analysis = AIColourAnalysis(
            product_id=product.id,
            variant_id=variant.id if variant else None,
            source_image_url=source_image_url,
            dominant_colour_name=result["dominant_colour_name"],
            dominant_hex=result["dominant_hex"],
            dominant_lab=result["dominant_lab"],
            dominant_hsv=result["dominant_hsv"],
            colour_temperature=result["colour_temperature"],
            palette=result["palette"],
            confidence_score=Decimal(str(result["confidence_score"])),
            segmentation_coverage=Decimal(str(result["segmentation_coverage"])),
            requires_manual_review=bool(result["requires_manual_review"]),
            review_reason=result.get("review_reason"),
            approval_status="pending" if result["requires_manual_review"] else "approved",
            model_version=result.get("model_version", "shapeu-cv-1.0"),
        )
        db.add(analysis)
        db.flush()

        rec_data = result["recommendations"]
        rec = ProductColourRecommendation(
            product_id=product.id,
            analysis_id=analysis.id,
            recommended_undertones=rec_data["recommended_undertones"],
            skin_tone_guidance=rec_data["skin_tone_guidance"],
            contrast_tags=rec_data["contrast_tags"],
            styling_explanation=rec_data["styling_explanation"],
            jewellery_colours=rec_data["jewellery_colours"],
            footwear_colours=rec_data["footwear_colours"],
            accessory_colours=rec_data["accessory_colours"],
            suggested_occasions=rec_data["suggested_occasions"],
            is_enabled=product.ai_recommendations_enabled,
        )
        db.add(rec)

        if variant:
            variant.ai_colour_palette = result["palette"]
            if not variant.colour_hex:
                variant.colour_hex = result["dominant_hex"]

        job.status = "completed"
        job.result_analysis_id = analysis.id
        job.completed_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(analysis)
        return analysis
    except Exception as exc:
        job.status = "failed"
        job.error_message = str(exc)[:500]
        job.completed_at = datetime.now(timezone.utc)
        db.commit()
        raise


def rebuild_recommendation_from_override(
    analysis: AIColourAnalysis,
    rec: ProductColourRecommendation,
    dominant_name: Optional[str] = None,
    dominant_hex: Optional[str] = None,
    styling_explanation: Optional[str] = None,
    palette: Optional[list] = None,
) -> None:
    if dominant_hex:
        rgb = hex_to_rgb(dominant_hex)
        analysis.dominant_hex = dominant_hex.upper()
        analysis.dominant_lab = rgb_to_lab(rgb)
        analysis.dominant_hsv = rgb_to_hsv(rgb)
        analysis.colour_temperature = classify_colour_temperature(analysis.dominant_lab, analysis.dominant_hsv)
    if dominant_name:
        analysis.dominant_colour_name = dominant_name
    if palette is not None:
        analysis.palette = palette

    rebuilt = build_product_colour_recommendations(
        dominant_name=analysis.dominant_colour_name,
        dominant_hex=analysis.dominant_hex,
        dominant_lab=analysis.dominant_lab,
        dominant_hsv=analysis.dominant_hsv,
        temperature=analysis.colour_temperature,
        secondary_names=[c.get("name", "") for c in (analysis.palette or [])[1:] if c.get("name")],
    )
    rec.recommended_undertones = rebuilt["recommended_undertones"]
    rec.skin_tone_guidance = rebuilt["skin_tone_guidance"]
    rec.contrast_tags = rebuilt["contrast_tags"]
    rec.jewellery_colours = rebuilt["jewellery_colours"]
    rec.footwear_colours = rebuilt["footwear_colours"]
    rec.accessory_colours = rebuilt["accessory_colours"]
    rec.suggested_occasions = rebuilt["suggested_occasions"]
    rec.styling_explanation = styling_explanation or rebuilt["styling_explanation"]


__all__ = [
    "run_garment_analysis_bytes",
    "run_ephemeral_selfie_analysis",
    "process_product_image_ai",
    "rebuild_recommendation_from_override",
    "generate_personal_colour_palette",
    "evaluate_product_for_customer",
]
