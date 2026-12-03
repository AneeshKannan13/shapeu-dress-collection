from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import require_permission
from app.core.database import get_db
from app.core.storage import save_validated_image
from app.models.models import (
    AIUsageLog,
    AnalyticsEvent,
    Order,
    OrderItem,
    Product,
    ProductImage,
    ProductVariant,
    User,
    VirtualTryOnSession,
)
from app.services.audit import record_audit_log
from app.services.fashn_tryon import FashnTryOnService
from app.services.settings_service import get_all_settings, upsert_settings

router = APIRouter(prefix="/admin", tags=["Administrator AI Fashion Studio"])

AI_CONFIG_KEYS = [
    "ai_features_enabled",
    "virtual_tryon_global_enabled",
    "tryon_provider",
    "fashn_vton_space_url",
    "fashn_model_name",
    "fashn_generation_mode",
    "tryon_daily_limit_per_customer",
    "tryon_max_upload_mb",
    "tryon_daily_spend_limit_usd",
    "tryon_monthly_spend_limit_usd",
    "tryon_spend_alert_threshold_pct",
    "tryon_allow_save_look",
    "tryon_retention_hours",
    "tryon_concurrency_per_user",
    "tryon_poll_interval_seconds",
]


@router.get("/ai/settings")
def admin_get_ai_settings(
    _u: User = Depends(require_permission("ai:read")),
    db: Session = Depends(get_db),
):
    all_cfg = get_all_settings(db)
    svc = FashnTryOnService(db)
    out = {k: all_cfg.get(k) for k in AI_CONFIG_KEYS}
    out["fashn_api_configured"] = (svc.provider == "fashn_vton_1_5") or bool(svc.api_key)
    out["fashn_credits"] = svc.fetch_fashn_credits()
    return out


class AISettingsPatchIn(BaseModel):
    ai_features_enabled: Optional[bool] = None
    virtual_tryon_global_enabled: Optional[bool] = None
    tryon_provider: Optional[str] = Field(default=None, pattern="^(fashn_vton_1_5|fashn_api)$")
    fashn_vton_space_url: Optional[str] = None
    fashn_model_name: Optional[str] = Field(default=None, pattern="^(fashn-v1\\.5|tryon-v1\\.6|tryon-max)$")
    fashn_generation_mode: Optional[str] = Field(default=None, pattern="^(performance|balanced|quality)$")
    tryon_daily_limit_per_customer: Optional[int] = Field(default=None, ge=0, le=100)
    tryon_max_upload_mb: Optional[int] = Field(default=None, ge=1, le=25)
    tryon_daily_spend_limit_usd: Optional[float] = Field(default=None, ge=0.0, le=5000.0)
    tryon_monthly_spend_limit_usd: Optional[float] = Field(default=None, ge=0.0, le=50000.0)
    tryon_spend_alert_threshold_pct: Optional[int] = Field(default=None, ge=10, le=100)
    tryon_allow_save_look: Optional[bool] = None
    tryon_retention_hours: Optional[int] = Field(default=None, ge=1, le=168)


@router.patch("/ai/settings")
def admin_update_ai_settings(
    payload: AISettingsPatchIn,
    request: Request,
    actor: User = Depends(require_permission("ai:write")),
    db: Session = Depends(get_db),
):
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    if not updates:
        return admin_get_ai_settings(actor, db)
    upsert_settings(db, updates, actor.id)
    record_audit_log(db, actor.id, "ai_settings_update", "website_settings", "ai_fashion_studio", updates, request)
    return admin_get_ai_settings(actor, db)


class ProductTryOnConfigIn(BaseModel):
    virtual_tryon_enabled: Optional[bool] = None
    tryon_approved: Optional[bool] = None
    fashn_category: Optional[str] = Field(default=None, pattern="^(auto|tops|bottoms|one-pieces)$")
    garment_photo_type: Optional[str] = Field(default=None, pattern="^(auto|flat-lay|model)$")


@router.patch("/products/{product_id}/try-on")
def admin_update_product_tryon(
    product_id: str,
    payload: ProductTryOnConfigIn,
    request: Request,
    actor: User = Depends(require_permission("ai:write")),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        if v is not None:
            setattr(prod, k, v)
    record_audit_log(db, actor.id, "product_tryon_update", "product", prod.id, updates, request)
    db.commit()
    return {
        "id": prod.id,
        "name": prod.name,
        "virtual_tryon_enabled": prod.virtual_tryon_enabled,
        "tryon_approved": prod.tryon_approved,
        "fashn_category": prod.fashn_category,
        "garment_photo_type": prod.garment_photo_type,
    }


@router.post("/variants/{variant_id}/garment-image", status_code=201)
async def admin_upload_variant_garment_image(
    variant_id: str,
    request: Request,
    file: UploadFile = File(...),
    actor: User = Depends(require_permission("media:write")),
    db: Session = Depends(get_db),
):
    var = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not var:
        raise HTTPException(status_code=404, detail="Product variant not found.")
    url, key, width, height, _raw = await save_validated_image(file, folder="garments")
    var.garment_image_url = url
    db.add(
        ProductImage(
            product_id=var.product_id,
            variant_id=var.id,
            url=url,
            storage_key=key,
            alt_text=f"{var.colour_name} garment view",
            view_type="front",
            colour_name=var.colour_name,
            display_order=1,
            is_primary=False,
            width=width,
            height=height,
        )
    )
    record_audit_log(db, actor.id, "variant_garment_image_upload", "product_variant", var.id, {"url": url}, request)
    db.commit()
    return {"variant_id": var.id, "colour_name": var.colour_name, "garment_image_url": url}


@router.get("/ai/analytics")
def admin_get_ai_analytics(
    _u: User = Depends(require_permission("ai:read")),
    db: Session = Depends(get_db),
):
    """
    Returns actual system metrics without exposing private customer photographs or fabricating metrics.
    """
    now = datetime.now(timezone.utc)
    day_start = now - timedelta(hours=24)
    month_start = now - timedelta(days=30)

    sessions = db.query(VirtualTryOnSession).all()
    total_requests = len(sessions)
    succeeded = sum(1 for s in sessions if s.status == "completed")
    failed = sum(1 for s in sessions if s.status == "failed")
    durations = [s.duration_ms for s in sessions if s.duration_ms is not None and s.status == "completed"]
    avg_duration_ms = int(sum(durations) / len(durations)) if durations else 0

    credits_consumed = int(
        db.query(func.coalesce(func.sum(AIUsageLog.credits_used), 0))
        .filter(AIUsageLog.action_type == "try_on")
        .scalar()
        or 0
    )
    est_cost_total = float(
        db.query(func.coalesce(func.sum(AIUsageLog.estimated_cost_usd), 0))
        .filter(AIUsageLog.action_type == "try_on")
        .scalar()
        or 0
    )
    daily_spend = float(
        db.query(func.coalesce(func.sum(AIUsageLog.estimated_cost_usd), 0))
        .filter(AIUsageLog.action_type == "try_on", AIUsageLog.created_at >= day_start)
        .scalar()
        or 0
    )
    monthly_spend = float(
        db.query(func.coalesce(func.sum(AIUsageLog.estimated_cost_usd), 0))
        .filter(AIUsageLog.action_type == "try_on", AIUsageLog.created_at >= month_start)
        .scalar()
        or 0
    )

    # Most frequently tried products & colours (metadata only, zero customer images)
    prod_counts: Dict[str, int] = {}
    colour_counts: Dict[str, int] = {}
    tried_product_ids = set()
    tried_user_or_sessions = set()

    for s in sessions:
        tried_product_ids.add(s.product_id)
        prod_counts[s.product_id] = prod_counts.get(s.product_id, 0) + 1
        cname = s.colour_name or "Unspecified"
        colour_counts[cname] = colour_counts.get(cname, 0) + 1
        if s.user_id:
            tried_user_or_sessions.add(f"u:{s.user_id}")
        elif s.session_token:
            tried_user_or_sessions.add(f"s:{s.session_token}")

    prod_map = {}
    if prod_counts:
        for p in db.query(Product).filter(Product.id.in_(list(prod_counts.keys()))).all():
            prod_map[p.id] = p.name

    top_products = [
        {"product_id": pid, "product_name": prod_map.get(pid, pid), "count": cnt}
        for pid, cnt in sorted(prod_counts.items(), key=lambda x: -x[1])[:6]
    ]
    top_colours = [
        {"colour_name": cname, "count": cnt}
        for cname, cnt in sorted(colour_counts.items(), key=lambda x: -x[1])[:6]
    ]

    # Actual try-on conversion rates computed purely from real events & orders
    tryon_atc_count = (
        db.query(func.count(AnalyticsEvent.id))
        .filter(AnalyticsEvent.event_type == "tryon_add_to_bag")
        .scalar()
        or 0
    )
    purchased_after_tryon = 0
    if tried_product_ids:
        purchased_after_tryon = (
            db.query(func.count(func.distinct(Order.id)))
            .join(OrderItem, OrderItem.order_id == Order.id)
            .filter(OrderItem.product_id.in_(list(tried_product_ids)), Order.status != "Cancelled")
            .scalar()
            or 0
        )

    atc_rate_pct = round((tryon_atc_count / succeeded) * 100, 2) if succeeded > 0 else 0.0
    purchase_rate_pct = round((purchased_after_tryon / succeeded) * 100, 2) if succeeded > 0 else 0.0

    cfg = get_all_settings(db)
    daily_limit_usd = float(cfg.get("tryon_daily_spend_limit_usd") or 10.0)
    monthly_limit_usd = float(cfg.get("tryon_monthly_spend_limit_usd") or 100.0)
    alert_pct = float(cfg.get("tryon_spend_alert_threshold_pct") or 80)

    spending_alert = None
    if daily_limit_usd > 0 and (daily_spend / daily_limit_usd) * 100 >= alert_pct:
        spending_alert = f"Daily spending is at {round((daily_spend / daily_limit_usd) * 100, 1)}% of the ${daily_limit_usd:.2f} daily limit."
    elif monthly_limit_usd > 0 and (monthly_spend / monthly_limit_usd) * 100 >= alert_pct:
        spending_alert = f"Monthly spending is at {round((monthly_spend / monthly_limit_usd) * 100, 1)}% of the ${monthly_limit_usd:.2f} monthly limit."

    svc = FashnTryOnService(db)
    return {
        "total_requests": total_requests,
        "successful_generations": succeeded,
        "failed_generations": failed,
        "average_duration_ms": avg_duration_ms,
        "credits_consumed": credits_consumed,
        "estimated_cost_usd": round(est_cost_total, 4),
        "daily_spend_usd": round(daily_spend, 4),
        "monthly_spend_usd": round(monthly_spend, 4),
        "daily_spend_limit_usd": daily_limit_usd,
        "monthly_spend_limit_usd": monthly_limit_usd,
        "spending_alert": spending_alert,
        "fashn_api_configured": (svc.provider == "fashn_vton_1_5") or bool(svc.api_key),
        "provider": svc.provider,
        "fashn_credits": svc.fetch_fashn_credits(),
        "most_tried_products": top_products,
        "most_tried_colours": top_colours,
        "tryon_to_cart_conversion_pct": atc_rate_pct,
        "tryon_to_purchase_conversion_pct": purchase_rate_pct,
    }
