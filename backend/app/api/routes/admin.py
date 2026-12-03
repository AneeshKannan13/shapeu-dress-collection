import csv
import io
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import PlainTextResponse
from PIL import Image
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_permission, require_roles
from app.core.database import get_db
from app.core.security import ADMIN_ROLES, hash_password
from app.core.storage import read_stored_image_bytes, save_validated_image
from app.models.models import (
    AIColourAnalysis,
    AIProcessingJob,
    AdminAuditLog,
    AnalyticsEvent,
    Category,
    Collection,
    Coupon,
    InventoryTransaction,
    MarketingItem,
    Order,
    OrderItem,
    Product,
    ProductColourRecommendation,
    ProductImage,
    ProductVariant,
    Refund,
    Role,
    Shipment,
    SizeChart,
    User,
    UserRole,
)
from app.services.ai_client import (
    process_product_image_ai,
    rebuild_recommendation_from_override,
    run_garment_analysis_bytes,
)
from app.services.audit import ensure_default_roles, record_audit_log
from app.services.inventory import adjust_variant_stock, restore_stock_on_cancellation
from app.services.settings_service import get_all_settings, upsert_settings

router = APIRouter(prefix="/admin", tags=["Administrator Portal"])

VALID_ORDER_STATUSES = {
    "Pending Payment",
    "Confirmed",
    "Processing",
    "Packed",
    "Shipped",
    "Delivered",
    "Cancelled",
    "Return Requested",
    "Returned",
    "Refunded",
}


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", (text or "").lower()).strip("-")
    return s or "item"


def _parse_date_range(period: str, start_date: Optional[str], end_date: Optional[str]):
    now = datetime.now(timezone.utc)
    if period == "daily":
        return now - timedelta(days=1), now
    if period == "weekly":
        return now - timedelta(days=7), now
    if period == "monthly":
        return now - timedelta(days=30), now
    if period == "custom" and start_date and end_date:
        s = datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
        e = datetime.fromisoformat(end_date).replace(tzinfo=timezone.utc) + timedelta(days=1)
        return s, e
    return None, None


# ---------------------------------------------------------------------------
# Dashboard Overview (100% Real DB Metrics)
# ---------------------------------------------------------------------------
@router.get("/overview")
def admin_overview(
    period: str = Query(default="all", pattern="^(all|daily|weekly|monthly|custom)$"),
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    _user: User = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
):
    since, until = _parse_date_range(period, start_date, end_date)
    order_q = db.query(Order)
    event_q = db.query(AnalyticsEvent)
    if since and until:
        order_q = order_q.filter(Order.created_at >= since, Order.created_at <= until)
        event_q = event_q.filter(AnalyticsEvent.created_at >= since, AnalyticsEvent.created_at <= until)

    orders = order_q.all()
    valid_revenue_orders = [o for o in orders if o.status not in ("Cancelled", "Refunded", "Pending Payment")]
    total_revenue_paise = sum(o.total_paise for o in valid_revenue_orders)
    total_orders = len(orders)
    pending_orders = sum(1 for o in orders if o.status in ("Pending Payment", "Confirmed", "Processing", "Packed"))
    completed_orders = sum(1 for o in orders if o.status == "Delivered")
    cancelled_orders = sum(1 for o in orders if o.status in ("Cancelled", "Returned", "Refunded"))
    aov_paise = int(round(total_revenue_paise / len(valid_revenue_orders))) if valid_revenue_orders else 0

    # Returning customers (users or guest emails with >= 2 orders)
    customer_counts: Dict[str, int] = {}
    for o in orders:
        key = o.user_id or (o.guest_email or o.customer_phone)
        if key:
            customer_counts[key] = customer_counts.get(key, 0) + 1
    returning_customers = sum(1 for c in customer_counts.values() if c >= 2)

    total_products = db.query(func.count(Product.id)).scalar() or 0
    variants = db.query(ProductVariant).all()
    low_stock_variants = sum(1 for v in variants if 0 < v.available_stock <= v.low_stock_threshold)
    out_of_stock_variants = sum(1 for v in variants if v.available_stock <= 0)

    best_selling = (
        db.query(Product)
        .filter(Product.sales_count > 0)
        .order_by(Product.sales_count.desc())
        .limit(5)
        .all()
    )
    most_viewed = (
        db.query(Product)
        .filter(Product.view_count > 0)
        .order_by(Product.view_count.desc())
        .limit(5)
        .all()
    )

    events = event_q.all()
    event_counts: Dict[str, int] = {}
    for ev in events:
        event_counts[ev.event_type] = event_counts.get(ev.event_type, 0) + 1

    views_ev = event_counts.get("product_view", 0)
    purchases_ev = event_counts.get("purchase", 0)
    conversion_rate = round((purchases_ev / views_ev) * 100, 2) if views_ev > 0 else 0.0

    return {
        "period": period,
        "total_revenue_paise": total_revenue_paise,
        "total_orders": total_orders,
        "pending_orders": pending_orders,
        "completed_orders": completed_orders,
        "cancelled_orders": cancelled_orders,
        "average_order_value_paise": aov_paise,
        "returning_customers": returning_customers,
        "total_products": total_products,
        "low_stock_variants": low_stock_variants,
        "out_of_stock_variants": out_of_stock_variants,
        "colour_studio_usage": event_counts.get("colour_studio_use", 0),
        "whatsapp_order_clicks": event_counts.get("whatsapp_click", 0),
        "ai_recommendation_clicks": event_counts.get("ai_rec_click", 0),
        "conversion_rate_pct": conversion_rate,
        "event_breakdown": event_counts,
        "best_selling_products": [
            {"id": p.id, "name": p.name, "sku": p.sku, "sales_count": p.sales_count}
            for p in best_selling
        ],
        "most_viewed_products": [
            {"id": p.id, "name": p.name, "sku": p.sku, "view_count": p.view_count}
            for p in most_viewed
        ],
    }


# ---------------------------------------------------------------------------
# Categories & Collections
# ---------------------------------------------------------------------------
class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    name_ta: Optional[str] = None
    slug: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    display_order: int = 0
    is_active: bool = True
    show_on_homepage: bool = True
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None


@router.get("/categories")
def admin_list_categories(_u: User = Depends(require_permission("products:read")), db: Session = Depends(get_db)):
    rows = db.query(Category).order_by(Category.display_order.asc(), Category.name.asc()).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "name_ta": c.name_ta,
            "slug": c.slug,
            "description": c.description,
            "image_url": c.image_url,
            "display_order": c.display_order,
            "is_active": c.is_active,
            "show_on_homepage": c.show_on_homepage,
        }
        for c in rows
    ]


@router.post("/categories", status_code=201)
def admin_create_category(
    payload: CategoryIn,
    request: Request,
    actor: User = Depends(require_permission("categories:write")),
    db: Session = Depends(get_db),
):
    slug = payload.slug or _slugify(payload.name)
    if db.query(Category).filter(Category.slug == slug).first():
        raise HTTPException(status_code=409, detail="Category slug already exists.")
    cat = Category(**{**payload.model_dump(), "slug": slug})
    db.add(cat)
    db.flush()
    record_audit_log(db, actor.id, "category_create", "category", cat.id, {"name": cat.name}, request)
    db.commit()
    return {"id": cat.id, "slug": cat.slug, "name": cat.name}


@router.patch("/categories/{cat_id}")
def admin_update_category(
    cat_id: str,
    payload: CategoryIn,
    request: Request,
    actor: User = Depends(require_permission("categories:write")),
    db: Session = Depends(get_db),
):
    cat = db.query(Category).filter(Category.id == cat_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(cat, k, v)
    record_audit_log(db, actor.id, "category_update", "category", cat.id, payload.model_dump(exclude_unset=True), request)
    db.commit()
    return {"id": cat.id, "slug": cat.slug, "name": cat.name}


class CollectionIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    name_ta: Optional[str] = None
    slug: Optional[str] = None
    collection_type: str = "featured"
    description: Optional[str] = None
    banner_image_url: Optional[str] = None
    is_featured: bool = True
    is_active: bool = True
    display_order: int = 0


@router.get("/collections")
def admin_list_collections(_u: User = Depends(require_permission("products:read")), db: Session = Depends(get_db)):
    rows = db.query(Collection).order_by(Collection.display_order.asc()).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "name_ta": c.name_ta,
            "slug": c.slug,
            "collection_type": c.collection_type,
            "description": c.description,
            "banner_image_url": c.banner_image_url,
            "is_featured": c.is_featured,
            "is_active": c.is_active,
        }
        for c in rows
    ]


@router.post("/collections", status_code=201)
def admin_create_collection(
    payload: CollectionIn,
    request: Request,
    actor: User = Depends(require_permission("collections:write")),
    db: Session = Depends(get_db),
):
    slug = payload.slug or _slugify(payload.name)
    if db.query(Collection).filter(Collection.slug == slug).first():
        raise HTTPException(status_code=409, detail="Collection slug already exists.")
    col = Collection(**{**payload.model_dump(), "slug": slug})
    db.add(col)
    db.flush()
    record_audit_log(db, actor.id, "collection_create", "collection", col.id, {"name": col.name}, request)
    db.commit()
    return {"id": col.id, "slug": col.slug, "name": col.name}


@router.delete("/categories/{cat_id}")
def admin_delete_category(
    cat_id: str,
    request: Request,
    actor: User = Depends(require_permission("categories:write")),
    db: Session = Depends(get_db),
):
    cat = db.query(Category).filter(Category.id == cat_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    db.delete(cat)
    record_audit_log(db, actor.id, "category_delete", "category", cat_id, request=request)
    db.commit()
    return {"message": "Category deleted."}


@router.patch("/collections/{col_id}")
def admin_update_collection(
    col_id: str,
    payload: CollectionIn,
    request: Request,
    actor: User = Depends(require_permission("collections:write")),
    db: Session = Depends(get_db),
):
    col = db.query(Collection).filter(Collection.id == col_id).first()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(col, k, v)
    record_audit_log(db, actor.id, "collection_update", "collection", col.id, payload.model_dump(exclude_unset=True), request)
    db.commit()
    return {"id": col.id, "slug": col.slug, "name": col.name}


@router.delete("/collections/{col_id}")
def admin_delete_collection(
    col_id: str,
    request: Request,
    actor: User = Depends(require_permission("collections:write")),
    db: Session = Depends(get_db),
):
    col = db.query(Collection).filter(Collection.id == col_id).first()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found.")
    db.delete(col)
    record_audit_log(db, actor.id, "collection_delete", "collection", col_id, request=request)
    db.commit()
    return {"message": "Collection deleted."}


# ---------------------------------------------------------------------------
# Products & Variants Management
# ---------------------------------------------------------------------------
class VariantIn(BaseModel):
    sku: str = Field(min_length=2, max_length=100)
    size: str = Field(min_length=1, max_length=30)
    colour_name: str = Field(min_length=2, max_length=80)
    colour_hex: Optional[str] = None
    mrp_paise: int = Field(ge=0)
    selling_price_paise: int = Field(ge=0)
    cost_price_paise: Optional[int] = Field(default=None, ge=0)
    stock_quantity: int = Field(default=0, ge=0)
    low_stock_threshold: int = Field(default=5, ge=0)
    is_available: bool = True


class ProductCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    name_ta: Optional[str] = None
    slug: Optional[str] = None
    sku: str = Field(min_length=2, max_length=80)
    brand: str = "SHAPE U"
    category_id: Optional[str] = None
    collection_id: Optional[str] = None
    size_chart_id: Optional[str] = None
    short_description: Optional[str] = None
    detailed_description: Optional[str] = None
    fabric: Optional[str] = None
    pattern: Optional[str] = None
    fit: Optional[str] = None
    sleeve_type: Optional[str] = None
    neck_type: Optional[str] = None
    occasion: Optional[str] = None
    wash_care: Optional[str] = None
    mrp_paise: int = Field(ge=0)
    selling_price_paise: int = Field(ge=0)
    cost_price_paise: Optional[int] = Field(default=None, ge=0)
    tax_rate_bps: int = Field(default=500, ge=0)
    weight_grams: int = Field(default=350, ge=0)
    shipping_details: Optional[str] = None
    return_eligible: bool = True
    return_window_days: int = 7
    is_featured: bool = False
    is_new_arrival: bool = True
    ai_recommendations_enabled: bool = True
    status: str = Field(default="draft", pattern="^(draft|published|archived)$")
    supplier_name: Optional[str] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    variants: List[VariantIn] = []


class ProductUpdateIn(BaseModel):
    name: Optional[str] = None
    name_ta: Optional[str] = None
    category_id: Optional[str] = None
    collection_id: Optional[str] = None
    short_description: Optional[str] = None
    detailed_description: Optional[str] = None
    fabric: Optional[str] = None
    pattern: Optional[str] = None
    fit: Optional[str] = None
    sleeve_type: Optional[str] = None
    neck_type: Optional[str] = None
    occasion: Optional[str] = None
    wash_care: Optional[str] = None
    mrp_paise: Optional[int] = Field(default=None, ge=0)
    selling_price_paise: Optional[int] = Field(default=None, ge=0)
    cost_price_paise: Optional[int] = Field(default=None, ge=0)
    tax_rate_bps: Optional[int] = Field(default=None, ge=0)
    shipping_details: Optional[str] = None
    return_eligible: Optional[bool] = None
    is_featured: Optional[bool] = None
    is_new_arrival: Optional[bool] = None
    ai_recommendations_enabled: Optional[bool] = None
    status: Optional[str] = Field(default=None, pattern="^(draft|published|archived)$")
    supplier_name: Optional[str] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None


def _serialize_admin_product(p: Product) -> Dict[str, Any]:
    return {
        "id": p.id,
        "name": p.name,
        "name_ta": p.name_ta,
        "slug": p.slug,
        "sku": p.sku,
        "brand": p.brand,
        "category_id": p.category_id,
        "category_name": p.category.name if p.category else None,
        "collection_id": p.collection_id,
        "short_description": p.short_description,
        "detailed_description": p.detailed_description,
        "fabric": p.fabric,
        "pattern": p.pattern,
        "fit": p.fit,
        "sleeve_type": p.sleeve_type,
        "neck_type": p.neck_type,
        "occasion": p.occasion,
        "wash_care": p.wash_care,
        "mrp_paise": p.mrp_paise,
        "selling_price_paise": p.selling_price_paise,
        "cost_price_paise": p.cost_price_paise,
        "tax_rate_bps": p.tax_rate_bps,
        "is_featured": p.is_featured,
        "is_new_arrival": p.is_new_arrival,
        "ai_recommendations_enabled": p.ai_recommendations_enabled,
        "status": p.status,
        "supplier_name": p.supplier_name,
        "seo_title": p.seo_title,
        "seo_description": p.seo_description,
        "sales_count": p.sales_count,
        "view_count": p.view_count,
        "is_demo_data": p.is_demo_data,
        "virtual_tryon_enabled": bool(getattr(p, "virtual_tryon_enabled", True)),
        "tryon_approved": bool(getattr(p, "tryon_approved", True)),
        "fashn_category": getattr(p, "fashn_category", "auto"),
        "garment_photo_type": getattr(p, "garment_photo_type", "auto"),
        "images": [
            {
                "id": img.id,
                "url": img.url,
                "alt_text": img.alt_text,
                "view_type": img.view_type,
                "colour_name": img.colour_name,
                "display_order": img.display_order,
                "is_primary": img.is_primary,
            }
            for img in sorted(p.images or [], key=lambda i: (not i.is_primary, i.display_order))
        ],
        "variants": [
            {
                "id": v.id,
                "sku": v.sku,
                "size": v.size,
                "colour_name": v.colour_name,
                "colour_hex": v.colour_hex,
                "mrp_paise": v.mrp_paise,
                "selling_price_paise": v.selling_price_paise,
                "cost_price_paise": v.cost_price_paise,
                "stock_quantity": v.stock_quantity,
                "reserved_quantity": v.reserved_quantity,
                "available_stock": v.available_stock,
                "low_stock_threshold": v.low_stock_threshold,
                "is_available": v.is_available,
                "garment_image_url": v.garment_image_url,
            }
            for v in (p.variants or [])
        ],
    }


@router.get("/products")
def admin_list_products(
    status_filter: Optional[str] = None,
    q: Optional[str] = None,
    _u: User = Depends(require_permission("products:read")),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.variants), joinedload(Product.images))
        .order_by(Product.created_at.desc())
    )
    if status_filter:
        query = query.filter(Product.status == status_filter)
    if q:
        term = f"%{q.lower()}%"
        query = query.filter(func.lower(Product.name).like(term) | func.lower(Product.sku).like(term))
    return [_serialize_admin_product(p) for p in query.all()]


def _resolve_valid_fk(db: Session, model: Any, raw_id: Optional[str]) -> Optional[str]:
    if not raw_id or not str(raw_id).strip():
        return None
    val = str(raw_id).strip()
    found = db.query(model).filter(model.id == val).first()
    if found:
        return found.id
    if hasattr(model, "slug"):
        by_slug = db.query(model).filter(model.slug == val).first()
        if by_slug:
            return by_slug.id
    return None


@router.post("/products", status_code=201)
def admin_create_product(
    payload: ProductCreateIn,
    request: Request,
    actor: User = Depends(require_permission("products:write")),
    db: Session = Depends(get_db),
):
    sku_clean = payload.sku.strip()
    if db.query(Product).filter(Product.sku == sku_clean).first():
        raise HTTPException(status_code=409, detail=f"SKU '{sku_clean}' already exists. Please use a unique SKU.")

    base_slug = payload.slug or _slugify(payload.name)
    slug = base_slug
    counter = 2
    while db.query(Product).filter(Product.slug == slug).first():
        slug = f"{base_slug}-{counter}"
        counter += 1

    data = payload.model_dump(exclude={"variants"})
    data["slug"] = slug
    data["sku"] = sku_clean
    data["category_id"] = _resolve_valid_fk(db, Category, data.get("category_id"))
    data["collection_id"] = _resolve_valid_fk(db, Collection, data.get("collection_id"))
    data["size_chart_id"] = _resolve_valid_fk(db, SizeChart, data.get("size_chart_id"))

    try:
        prod = Product(**data)
        db.add(prod)
        db.flush()

        for idx, v in enumerate(payload.variants):
            v_sku = v.sku.strip()
            suffix = 1
            while db.query(ProductVariant).filter(ProductVariant.sku == v_sku).first():
                v_sku = f"{v.sku.strip()}-{idx + 1}-{suffix}"
                suffix += 1
            var = ProductVariant(product_id=prod.id, **{**v.model_dump(), "sku": v_sku})
            db.add(var)
            db.flush()
            if v.stock_quantity > 0:
                db.add(
                    InventoryTransaction(
                        variant_id=var.id,
                        transaction_type="initial",
                        quantity_delta=v.stock_quantity,
                        stock_after=v.stock_quantity,
                        supplier_name=prod.supplier_name,
                        unit_cost_paise=v.cost_price_paise,
                        notes="Initial product creation stock",
                        performed_by=actor.id,
                    )
                )

        record_audit_log(db, actor.id, "product_create", "product", prod.id, {"name": prod.name, "sku": prod.sku}, request)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Could not save product due to duplicate or invalid reference: {exc.orig}")
    prod = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.variants), joinedload(Product.images))
        .filter(Product.id == prod.id)
        .first()
    )
    return _serialize_admin_product(prod)


@router.patch("/products/{product_id}")
def admin_update_product(
    product_id: str,
    payload: ProductUpdateIn,
    request: Request,
    actor: User = Depends(require_permission("products:write")),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "category_id" in updates:
        updates["category_id"] = _resolve_valid_fk(db, Category, updates["category_id"])
    if "collection_id" in updates:
        updates["collection_id"] = _resolve_valid_fk(db, Collection, updates["collection_id"])
    if "size_chart_id" in updates:
        updates["size_chart_id"] = _resolve_valid_fk(db, SizeChart, updates["size_chart_id"])
    for k, v in updates.items():
        setattr(prod, k, v)
    if "ai_recommendations_enabled" in updates:
        db.query(ProductColourRecommendation).filter(ProductColourRecommendation.product_id == prod.id).update(
            {"is_enabled": bool(updates["ai_recommendations_enabled"])}
        )
    record_audit_log(db, actor.id, "product_update", "product", prod.id, updates, request)
    db.commit()
    prod = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.variants), joinedload(Product.images))
        .filter(Product.id == prod.id)
        .first()
    )
    return _serialize_admin_product(prod)


@router.delete("/products/{product_id}")
def admin_archive_or_delete_product(
    product_id: str,
    request: Request,
    hard: bool = False,
    actor: User = Depends(require_permission("products:delete")),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    if hard:
        db.delete(prod)
        action = "product_delete"
    else:
        prod.status = "archived"
        action = "product_archive"
    record_audit_log(db, actor.id, action, "product", product_id, request=request)
    db.commit()
    return {"message": "Product removed." if hard else "Product archived."}


@router.post("/products/{product_id}/duplicate", status_code=201)
def admin_duplicate_product(
    product_id: str,
    request: Request,
    actor: User = Depends(require_permission("products:write")),
    db: Session = Depends(get_db),
):
    src = db.query(Product).options(joinedload(Product.variants)).filter(Product.id == product_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Product not found.")
    suffix = datetime.now(timezone.utc).strftime("%H%M%S")
    dup = Product(
        name=f"{src.name} (Copy)",
        name_ta=src.name_ta,
        slug=f"{src.slug}-copy-{suffix}",
        sku=f"{src.sku}-COPY-{suffix}",
        brand=src.brand,
        category_id=src.category_id,
        collection_id=src.collection_id,
        size_chart_id=src.size_chart_id,
        short_description=src.short_description,
        detailed_description=src.detailed_description,
        fabric=src.fabric,
        pattern=src.pattern,
        fit=src.fit,
        sleeve_type=src.sleeve_type,
        neck_type=src.neck_type,
        occasion=src.occasion,
        wash_care=src.wash_care,
        mrp_paise=src.mrp_paise,
        selling_price_paise=src.selling_price_paise,
        cost_price_paise=src.cost_price_paise,
        tax_rate_bps=src.tax_rate_bps,
        status="draft",
    )
    db.add(dup)
    db.flush()
    for v in src.variants:
        db.add(
            ProductVariant(
                product_id=dup.id,
                sku=f"{v.sku}-C{suffix}",
                size=v.size,
                colour_name=v.colour_name,
                colour_hex=v.colour_hex,
                mrp_paise=v.mrp_paise,
                selling_price_paise=v.selling_price_paise,
                cost_price_paise=v.cost_price_paise,
                stock_quantity=0,
                low_stock_threshold=v.low_stock_threshold,
            )
        )
    record_audit_log(db, actor.id, "product_duplicate", "product", dup.id, {"source_id": src.id}, request)
    db.commit()
    return {"id": dup.id, "slug": dup.slug, "sku": dup.sku}


@router.post("/products/{product_id}/variants", status_code=201)
def admin_add_variant(
    product_id: str,
    payload: VariantIn,
    request: Request,
    actor: User = Depends(require_permission("products:write")),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    if db.query(ProductVariant).filter(ProductVariant.sku == payload.sku).first():
        raise HTTPException(status_code=409, detail="Variant SKU already exists.")
    var = ProductVariant(product_id=product_id, **payload.model_dump())
    db.add(var)
    db.flush()
    record_audit_log(db, actor.id, "variant_create", "product_variant", var.id, payload.model_dump(), request)
    db.commit()
    return {"id": var.id, **payload.model_dump()}


class VariantUpdateIn(BaseModel):
    sku: Optional[str] = None
    size: Optional[str] = None
    colour_name: Optional[str] = None
    mrp_paise: Optional[int] = Field(default=None, ge=0)
    selling_price_paise: Optional[int] = Field(default=None, ge=0)
    cost_price_paise: Optional[int] = Field(default=None, ge=0)
    stock_quantity: Optional[int] = Field(default=None, ge=0)
    colour_hex: Optional[str] = None
    low_stock_threshold: Optional[int] = Field(default=None, ge=0)
    is_available: Optional[bool] = None


@router.patch("/variants/{variant_id}")
def admin_update_variant(
    variant_id: str,
    payload: VariantUpdateIn,
    request: Request,
    actor: User = Depends(require_permission("products:write")),
    db: Session = Depends(get_db),
):
    var = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not var:
        raise HTTPException(status_code=404, detail="Variant not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "stock_quantity" in updates and updates["stock_quantity"] is not None:
        new_stock = updates.pop("stock_quantity")
        delta = new_stock - (var.stock_quantity or 0)
        if delta != 0:
            adjust_variant_stock(
                db=db,
                variant=var,
                quantity_delta=delta,
                transaction_type="adjustment",
                notes="Updated stock from product editor",
                performed_by=actor.id,
            )
    for k, v in updates.items():
        setattr(var, k, v)
    record_audit_log(db, actor.id, "variant_update", "product_variant", var.id, payload.model_dump(exclude_unset=True), request)
    db.commit()
    return {
        "id": var.id,
        "sku": var.sku,
        "size": var.size,
        "colour_name": var.colour_name,
        "colour_hex": var.colour_hex,
        "mrp_paise": var.mrp_paise,
        "selling_price_paise": var.selling_price_paise,
        "cost_price_paise": var.cost_price_paise,
        "stock_quantity": var.stock_quantity,
        "available_stock": var.available_stock,
        "is_available": var.is_available,
    }


@router.delete("/variants/{variant_id}")
def admin_delete_variant(
    variant_id: str,
    request: Request,
    actor: User = Depends(require_permission("products:write")),
    db: Session = Depends(get_db),
):
    var = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not var:
        raise HTTPException(status_code=404, detail="Variant not found.")
    db.delete(var)
    record_audit_log(db, actor.id, "variant_delete", "product_variant", variant_id, request=request)
    db.commit()
    return {"message": "Variant deleted."}


@router.delete("/products/{product_id}/images/{image_id}")
def admin_delete_product_image(
    product_id: str,
    image_id: str,
    request: Request,
    actor: User = Depends(require_permission("media:write")),
    db: Session = Depends(get_db),
):
    img = (
        db.query(ProductImage)
        .filter(ProductImage.id == image_id, ProductImage.product_id == product_id)
        .first()
    )
    if not img:
        raise HTTPException(status_code=404, detail="Image not found.")
    db.delete(img)
    record_audit_log(db, actor.id, "product_image_delete", "product_image", image_id, request=request)
    db.commit()
    return {"message": "Image removed."}


# Instant AI Colour Preview when Admin Selects a Garment Image (before saving product)
@router.post("/ai/preview-colour")
async def admin_preview_image_colour(
    file: UploadFile = File(...),
    _actor: User = Depends(require_permission("products:write")),
):
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image exceeds 10 MB limit.")
    try:
        with Image.open(io.BytesIO(raw)) as img:
            img = img.convert("RGB")
            img.thumbnail((960, 960))
            buf = io.BytesIO()
            img.save(buf, format="WEBP", quality=88)
            cleaned_bytes = buf.getvalue()
    except Exception:
        raise HTTPException(status_code=400, detail="Please upload a valid JPG, PNG, or WebP garment photo.")

    result = run_garment_analysis_bytes(cleaned_bytes)
    return {
        "dominant_colour_name": result.get("dominant_colour_name", "Neutral"),
        "dominant_hex": result.get("dominant_hex", "#B89B5E"),
        "colour_temperature": result.get("colour_temperature", "neutral"),
        "confidence_score": float(result.get("confidence_score", 0.0)),
        "palette": result.get("palette", []),
        "recommended_undertones": result.get("recommendations", {}).get("recommended_undertones", []),
        "styling_explanation": result.get("recommendations", {}).get("styling_explanation", ""),
    }


# Product Image Upload + Automatic Real AI Colour Extraction
@router.post("/products/{product_id}/images", status_code=201)
async def admin_upload_product_image(
    product_id: str,
    request: Request,
    file: UploadFile = File(...),
    alt_text: Optional[str] = Form(default=None),
    view_type: str = Form(default="front"),
    colour_name: Optional[str] = Form(default=None),
    variant_id: Optional[str] = Form(default=None),
    is_primary: bool = Form(default=False),
    run_ai: bool = Form(default=True),
    actor: User = Depends(require_permission("media:write")),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")

    url, key, width, height, cleaned_bytes = await save_validated_image(file, folder="products")
    order_idx = db.query(func.count(ProductImage.id)).filter(ProductImage.product_id == product_id).scalar() or 0
    if is_primary:
        db.query(ProductImage).filter(ProductImage.product_id == product_id).update(
            {
                "is_primary": False,
                "display_order": ProductImage.display_order + 1,
            },
            synchronize_session=False,
        )

    img = ProductImage(
        product_id=product_id,
        variant_id=variant_id,
        url=url,
        storage_key=key,
        alt_text=alt_text or prod.name,
        view_type=view_type,
        colour_name=colour_name,
        display_order=0 if is_primary else int(order_idx),
        is_primary=is_primary or order_idx == 0,
        width=width,
        height=height,
    )
    db.add(img)
    db.flush()
    record_audit_log(db, actor.id, "product_image_upload", "product_image", img.id, {"url": url}, request)
    db.commit()

    ai_summary = None
    if run_ai:
        variant = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first() if variant_id else None
        analysis = process_product_image_ai(db, prod, cleaned_bytes, url, variant=variant)
        ai_summary = {
            "analysis_id": analysis.id,
            "dominant_colour_name": analysis.dominant_colour_name,
            "dominant_hex": analysis.dominant_hex,
            "colour_temperature": analysis.colour_temperature,
            "confidence_score": float(analysis.confidence_score),
            "requires_manual_review": analysis.requires_manual_review,
            "approval_status": analysis.approval_status,
        }

    return {
        "image": {
            "id": img.id,
            "url": img.url,
            "alt_text": img.alt_text,
            "view_type": img.view_type,
            "is_primary": img.is_primary,
        },
        "ai_analysis": ai_summary,
    }


class ImageReorderItem(BaseModel):
    id: str
    display_order: int
    alt_text: Optional[str] = None
    is_primary: Optional[bool] = None


@router.patch("/products/{product_id}/images/reorder")
def admin_reorder_images(
    product_id: str,
    items: List[ImageReorderItem],
    actor: User = Depends(require_permission("media:write")),
    db: Session = Depends(get_db),
):
    for it in items:
        img = db.query(ProductImage).filter(ProductImage.id == it.id, ProductImage.product_id == product_id).first()
        if img:
            img.display_order = it.display_order
            if it.alt_text is not None:
                img.alt_text = it.alt_text
            if it.is_primary is not None:
                img.is_primary = it.is_primary
    db.commit()
    return {"updated": len(items)}


# CSV Export & Import for Products
@router.get("/products/export-csv", response_class=PlainTextResponse)
def admin_export_products_csv(
    _u: User = Depends(require_permission("products:read")),
    db: Session = Depends(get_db),
):
    products = db.query(Product).options(joinedload(Product.variants), joinedload(Product.category)).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["sku", "name", "category", "fabric", "mrp_inr", "selling_price_inr", "status", "variant_sku", "size", "colour", "stock"])
    for p in products:
        if p.variants:
            for v in p.variants:
                writer.writerow([
                    p.sku, p.name, p.category.name if p.category else "", p.fabric or "",
                    p.mrp_paise / 100, v.selling_price_paise / 100, p.status,
                    v.sku, v.size, v.colour_name, v.stock_quantity,
                ])
        else:
            writer.writerow([p.sku, p.name, p.category.name if p.category else "", p.fabric or "", p.mrp_paise / 100, p.selling_price_paise / 100, p.status, "", "", "", 0])
    return buf.getvalue()


@router.post("/products/import-csv")
async def admin_import_products_csv(
    file: UploadFile = File(...),
    actor: User = Depends(require_permission("products:write")),
    db: Session = Depends(get_db),
):
    content = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))
    created = 0
    for row in reader:
        sku = (row.get("sku") or "").strip()
        name = (row.get("name") or "").strip()
        if not sku or not name:
            continue
        if db.query(Product).filter(Product.sku == sku).first():
            continue
        mrp = int(round(float(row.get("mrp_inr") or 0) * 100))
        selling = int(round(float(row.get("selling_price_inr") or 0) * 100))
        prod = Product(
            name=name,
            slug=f"{_slugify(name)}-{sku.lower()}",
            sku=sku,
            fabric=row.get("fabric") or None,
            mrp_paise=mrp,
            selling_price_paise=selling,
            status=row.get("status") if row.get("status") in ("draft", "published") else "draft",
        )
        db.add(prod)
        created += 1
    db.commit()
    return {"imported_products": created}


# ---------------------------------------------------------------------------
# Inventory Management
# ---------------------------------------------------------------------------
class StockAdjustIn(BaseModel):
    variant_id: str
    quantity_delta: int
    transaction_type: str = Field(default="adjustment", pattern="^(restock|adjustment)$")
    supplier_name: Optional[str] = None
    unit_cost_paise: Optional[int] = None
    notes: Optional[str] = None


@router.get("/inventory")
def admin_inventory_list(_u: User = Depends(require_permission("inventory:read")), db: Session = Depends(get_db)):
    variants = db.query(ProductVariant).options(joinedload(ProductVariant.product)).all()
    return [
        {
            "variant_id": v.id,
            "product_id": v.product_id,
            "product_name": v.product.name if v.product else "",
            "sku": v.sku,
            "size": v.size,
            "colour_name": v.colour_name,
            "stock_quantity": v.stock_quantity,
            "reserved_quantity": v.reserved_quantity,
            "available_stock": v.available_stock,
            "low_stock_threshold": v.low_stock_threshold,
            "is_low_stock": 0 < v.available_stock <= v.low_stock_threshold,
            "is_out_of_stock": v.available_stock <= 0,
            "cost_price_paise": v.cost_price_paise,
        }
        for v in variants
    ]


@router.post("/inventory/adjust")
def admin_inventory_adjust(
    payload: StockAdjustIn,
    request: Request,
    actor: User = Depends(require_permission("inventory:write")),
    db: Session = Depends(get_db),
):
    variant = db.query(ProductVariant).filter(ProductVariant.id == payload.variant_id).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Variant not found.")
    tx = adjust_variant_stock(
        db=db,
        variant=variant,
        quantity_delta=payload.quantity_delta,
        transaction_type=payload.transaction_type,
        supplier_name=payload.supplier_name,
        unit_cost_paise=payload.unit_cost_paise,
        notes=payload.notes,
        performed_by=actor.id,
    )
    record_audit_log(db, actor.id, "inventory_adjust", "product_variant", variant.id, payload.model_dump(), request)
    db.commit()
    return {"variant_id": variant.id, "stock_after": tx.stock_after, "transaction_id": tx.id}


@router.get("/inventory/transactions")
def admin_inventory_history(_u: User = Depends(require_permission("inventory:read")), db: Session = Depends(get_db)):
    rows = db.query(InventoryTransaction).order_by(InventoryTransaction.created_at.desc()).limit(100).all()
    return [
        {
            "id": r.id,
            "variant_id": r.variant_id,
            "transaction_type": r.transaction_type,
            "quantity_delta": r.quantity_delta,
            "stock_after": r.stock_after,
            "supplier_name": r.supplier_name,
            "notes": r.notes,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@router.get("/availability-by-style")
def admin_availability_by_style(
    _u: User = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    """Cloth style (category)-wise stock and size availability summary for the Admin Dashboard."""
    categories = db.query(Category).order_by(Category.display_order.asc(), Category.name.asc()).all()
    products = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.variants), joinedload(Product.images))
        .order_by(Product.created_at.desc())
        .all()
    )

    groups: Dict[str, Dict[str, Any]] = {}
    for c in categories:
        groups[c.id] = {
            "category_id": c.id,
            "style_name": c.name,
            "style_name_ta": c.name_ta,
            "slug": c.slug,
            "product_count": 0,
            "published_count": 0,
            "total_stock": 0,
            "total_reserved": 0,
            "total_available": 0,
            "low_stock_variants": 0,
            "out_of_stock_variants": 0,
            "size_breakdown": {},
            "items": [],
        }

    uncat_key = "__uncategorized__"
    for p in products:
        key = p.category_id if (p.category_id and p.category_id in groups) else uncat_key
        if key == uncat_key and uncat_key not in groups:
            groups[uncat_key] = {
                "category_id": None,
                "style_name": "Other Styles",
                "style_name_ta": "மற்ற ஆடை வகைகள்",
                "slug": "other",
                "product_count": 0,
                "published_count": 0,
                "total_stock": 0,
                "total_reserved": 0,
                "total_available": 0,
                "low_stock_variants": 0,
                "out_of_stock_variants": 0,
                "size_breakdown": {},
                "items": [],
            }
        g = groups[key]
        g["product_count"] += 1
        if p.status == "published":
            g["published_count"] += 1
        primary_img = p.images[0].url if p.images else None
        for v in p.variants or []:
            avail = v.available_stock if v.is_available else 0
            g["total_stock"] += v.stock_quantity or 0
            g["total_reserved"] += v.reserved_quantity or 0
            g["total_available"] += avail
            if avail <= 0 or not v.is_available:
                g["out_of_stock_variants"] += 1
            elif avail <= v.low_stock_threshold:
                g["low_stock_variants"] += 1
            g["size_breakdown"][v.size] = g["size_breakdown"].get(v.size, 0) + avail
            g["items"].append(
                {
                    "product_id": p.id,
                    "product_name": p.name,
                    "product_status": p.status,
                    "image_url": primary_img,
                    "fabric": p.fabric,
                    "fit": p.fit,
                    "variant_id": v.id,
                    "sku": v.sku,
                    "size": v.size,
                    "colour_name": v.colour_name,
                    "colour_hex": v.colour_hex or "#B89B5E",
                    "selling_price_paise": v.selling_price_paise,
                    "stock_quantity": v.stock_quantity,
                    "reserved_quantity": v.reserved_quantity,
                    "available_stock": avail,
                    "low_stock_threshold": v.low_stock_threshold,
                    "is_available": v.is_available,
                }
            )

    return list(groups.values())


# ---------------------------------------------------------------------------
# Order Management
# ---------------------------------------------------------------------------
@router.get("/orders")
def admin_list_orders(
    status_filter: Optional[str] = None,
    q: Optional[str] = None,
    _u: User = Depends(require_permission("orders:read")),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.shipments), joinedload(Order.payments))
        .order_by(Order.created_at.desc())
    )
    if status_filter:
        query = query.filter(Order.status == status_filter)
    if q:
        term = f"%{q.lower()}%"
        query = query.filter(
            func.lower(Order.order_number).like(term)
            | func.lower(Order.customer_name).like(term)
            | func.lower(Order.customer_phone).like(term)
        )
    orders = query.all()
    return [
        {
            "id": o.id,
            "order_number": o.order_number,
            "customer_name": o.customer_name,
            "customer_phone": o.customer_phone,
            "guest_email": o.guest_email,
            "shipping_address": o.shipping_address,
            "delivery_instructions": o.delivery_instructions,
            "coupon_code": o.coupon_code,
            "status": o.status,
            "payment_method": o.payment_method,
            "payment_status": o.payment_status,
            "subtotal_paise": o.subtotal_paise,
            "discount_paise": o.discount_paise,
            "shipping_paise": o.shipping_paise,
            "tax_paise": o.tax_paise,
            "total_paise": o.total_paise,
            "internal_notes": o.internal_notes,
            "created_at": o.created_at.isoformat() if o.created_at else None,
            "items": [
                {
                    "product_name": it.product_name,
                    "sku": it.sku,
                    "size": it.size,
                    "colour_name": it.colour_name,
                    "quantity": it.quantity,
                    "unit_price_paise": it.unit_price_paise,
                    "line_total_paise": it.line_total_paise,
                }
                for it in o.items
            ],
            "shipments": [
                {
                    "carrier": s.carrier,
                    "tracking_number": s.tracking_number,
                    "tracking_url": s.tracking_url,
                    "status": s.status,
                }
                for s in o.shipments
            ],
        }
        for o in orders
    ]


class OrderStatusUpdateIn(BaseModel):
    status: str
    carrier: Optional[str] = None
    tracking_number: Optional[str] = None
    tracking_url: Optional[str] = None
    internal_notes: Optional[str] = None
    refund_reason: Optional[str] = None


@router.patch("/orders/{order_id}/status")
def admin_update_order_status(
    order_id: str,
    payload: OrderStatusUpdateIn,
    request: Request,
    actor: User = Depends(require_permission("orders:write")),
    db: Session = Depends(get_db),
):
    if payload.status not in VALID_ORDER_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {sorted(VALID_ORDER_STATUSES)}")
    order = db.query(Order).options(joinedload(Order.items), joinedload(Order.shipments), joinedload(Order.payments)).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    prev_status = order.status
    order.status = payload.status
    if payload.internal_notes is not None:
        order.internal_notes = payload.internal_notes

    # Restore stock on cancellation if previously active
    if payload.status == "Cancelled" and prev_status not in ("Cancelled", "Returned", "Refunded"):
        was_deducted = prev_status not in ("Pending Payment",)
        for item in order.items:
            if item.variant_id:
                restore_stock_on_cancellation(db, item.variant_id, item.quantity, order.id, was_deducted, actor_id=actor.id)

    # Shipment tracking
    if payload.tracking_number or payload.status in ("Shipped", "Delivered"):
        ship = order.shipments[0] if order.shipments else Shipment(order_id=order.id)
        if not order.shipments:
            db.add(ship)
        if payload.carrier:
            ship.carrier = payload.carrier
        if payload.tracking_number:
            ship.tracking_number = payload.tracking_number
        if payload.tracking_url:
            ship.tracking_url = payload.tracking_url
        ship.status = payload.status.lower()
        if payload.status == "Shipped" and not ship.shipped_at:
            ship.shipped_at = datetime.now(timezone.utc)
        if payload.status == "Delivered" and not ship.delivered_at:
            ship.delivered_at = datetime.now(timezone.utc)

    # Refund record
    if payload.status == "Refunded":
        payment = order.payments[0] if order.payments else None
        db.add(
            Refund(
                order_id=order.id,
                payment_id=payment.id if payment else None,
                amount_paise=order.total_paise,
                reason=payload.refund_reason or "Refunded by administrator",
                status="processed",
                processed_by=actor.id,
            )
        )
        order.payment_status = "refunded"

    record_audit_log(
        db, actor.id, "order_status_update", "order", order.id, {"from": prev_status, "to": payload.status}, request
    )
    db.commit()
    return {"id": order.id, "order_number": order.order_number, "status": order.status}


@router.get("/orders/{order_id}/invoice")
def admin_order_invoice(
    order_id: str,
    _u: User = Depends(require_permission("orders:read")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).options(joinedload(Order.items)).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    store = get_all_settings(db)
    return {
        "invoice_number": f"INV-{order.order_number}",
        "issued_at": datetime.now(timezone.utc).isoformat(),
        "seller": {
            "brand": f"{store.get('brand_name')} – {store.get('brand_subtitle')}",
            "whatsapp": store.get("whatsapp_number"),
            "address": store.get("store_address"),
        },
        "buyer": {
            "name": order.customer_name,
            "phone": order.customer_phone,
            "email": order.guest_email,
            "shipping_address": order.shipping_address,
        },
        "order_number": order.order_number,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "items": [
            {
                "name": it.product_name,
                "sku": it.sku,
                "variant": f"{it.colour_name} / {it.size}",
                "qty": it.quantity,
                "unit_price_inr": it.unit_price_paise / 100,
                "line_total_inr": it.line_total_paise / 100,
            }
            for it in order.items
        ],
        "totals": {
            "subtotal_inr": order.subtotal_paise / 100,
            "discount_inr": order.discount_paise / 100,
            "shipping_inr": order.shipping_paise / 100,
            "tax_inr": order.tax_paise / 100,
            "grand_total_inr": order.total_paise / 100,
        },
    }


@router.get("/orders/export-csv", response_class=PlainTextResponse)
def admin_export_orders_csv(_u: User = Depends(require_permission("orders:read")), db: Session = Depends(get_db)):
    orders = db.query(Order).order_by(Order.created_at.desc()).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["order_number", "date", "customer_name", "phone", "status", "payment_method", "payment_status", "total_inr"])
    for o in orders:
        w.writerow([
            o.order_number, o.created_at.isoformat() if o.created_at else "",
            o.customer_name, o.customer_phone, o.status, o.payment_method, o.payment_status, o.total_paise / 100,
        ])
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Marketing (Coupons, Announcements, Banners, Instagram)
# ---------------------------------------------------------------------------
class CouponIn(BaseModel):
    code: str = Field(min_length=2, max_length=50)
    description: Optional[str] = None
    discount_type: str = Field(pattern="^(percentage|fixed)$")
    discount_value: int = Field(gt=0)
    max_discount_paise: Optional[int] = None
    min_purchase_paise: int = 0
    usage_limit: Optional[int] = None
    expires_at: Optional[datetime] = None
    is_active: bool = True


@router.get("/coupons")
def admin_list_coupons(_u: User = Depends(require_permission("marketing:read")), db: Session = Depends(get_db)):
    rows = db.query(Coupon).order_by(Coupon.created_at.desc()).all()
    return [
        {
            "id": c.id,
            "code": c.code,
            "description": c.description,
            "discount_type": c.discount_type,
            "discount_value": c.discount_value,
            "max_discount_paise": c.max_discount_paise,
            "min_purchase_paise": c.min_purchase_paise,
            "usage_limit": c.usage_limit,
            "usage_count": c.usage_count,
            "expires_at": c.expires_at.isoformat() if c.expires_at else None,
            "is_active": c.is_active,
        }
        for c in rows
    ]


@router.post("/coupons", status_code=201)
def admin_create_coupon(
    payload: CouponIn,
    request: Request,
    actor: User = Depends(require_permission("marketing:write")),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    if db.query(Coupon).filter(Coupon.code == code).first():
        raise HTTPException(status_code=409, detail="Coupon code already exists.")
    c = Coupon(**{**payload.model_dump(), "code": code})
    db.add(c)
    db.flush()
    record_audit_log(db, actor.id, "coupon_create", "coupon", c.id, {"code": code}, request)
    db.commit()
    return {"id": c.id, "code": c.code}


class MarketingItemIn(BaseModel):
    item_type: str = Field(pattern="^(announcement|hero_banner|instagram)$")
    title: Optional[str] = None
    title_ta: Optional[str] = None
    subtitle: Optional[str] = None
    image_url: Optional[str] = None
    link_url: Optional[str] = None
    cta_label: Optional[str] = None
    display_order: int = 0
    is_active: bool = True


@router.get("/marketing")
def admin_list_marketing(_u: User = Depends(require_permission("marketing:read")), db: Session = Depends(get_db)):
    rows = db.query(MarketingItem).order_by(MarketingItem.item_type.asc(), MarketingItem.display_order.asc()).all()
    return [
        {
            "id": m.id,
            "item_type": m.item_type,
            "title": m.title,
            "title_ta": m.title_ta,
            "subtitle": m.subtitle,
            "image_url": m.image_url,
            "link_url": m.link_url,
            "cta_label": m.cta_label,
            "display_order": m.display_order,
            "is_active": m.is_active,
        }
        for m in rows
    ]


@router.post("/marketing", status_code=201)
def admin_create_marketing(
    payload: MarketingItemIn,
    request: Request,
    actor: User = Depends(require_permission("marketing:write")),
    db: Session = Depends(get_db),
):
    item = MarketingItem(**payload.model_dump())
    db.add(item)
    db.flush()
    record_audit_log(db, actor.id, "marketing_create", "marketing_item", item.id, payload.model_dump(), request)
    db.commit()
    return {"id": item.id, **payload.model_dump()}


@router.delete("/marketing/{item_id}")
def admin_delete_marketing(
    item_id: str,
    actor: User = Depends(require_permission("marketing:write")),
    db: Session = Depends(get_db),
):
    item = db.query(MarketingItem).filter(MarketingItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")
    db.delete(item)
    db.commit()
    return {"message": "Deleted."}


# ---------------------------------------------------------------------------
# AI Colour Intelligence Management Dashboard
# ---------------------------------------------------------------------------
@router.get("/ai/overview")
def admin_ai_overview(_u: User = Depends(require_permission("ai:read")), db: Session = Depends(get_db)):
    analyses = db.query(AIColourAnalysis).options(joinedload(AIColourAnalysis.product), joinedload(AIColourAnalysis.recommendation)).order_by(AIColourAnalysis.created_at.desc()).all()
    jobs = db.query(AIProcessingJob).order_by(AIProcessingJob.created_at.desc()).limit(50).all()

    return {
        "stats": {
            "products_analysed": len({a.product_id for a in analyses}),
            "pending_jobs": sum(1 for j in jobs if j.status in ("queued", "processing")),
            "failed_jobs": sum(1 for j in jobs if j.status == "failed"),
            "requiring_manual_review": sum(1 for a in analyses if a.requires_manual_review and a.approval_status == "pending"),
            "approved_recommendations": sum(1 for a in analyses if a.approval_status in ("approved", "overridden")),
        },
        "analyses": [
            {
                "id": a.id,
                "product_id": a.product_id,
                "product_name": a.product.name if a.product else "",
                "source_image_url": a.source_image_url,
                "dominant_colour_name": a.dominant_colour_name,
                "dominant_hex": a.dominant_hex,
                "colour_temperature": a.colour_temperature,
                "palette": a.palette,
                "confidence_score": float(a.confidence_score),
                "segmentation_coverage": float(a.segmentation_coverage),
                "requires_manual_review": a.requires_manual_review,
                "review_reason": a.review_reason,
                "approval_status": a.approval_status,
                "styling_explanation": a.recommendation.styling_explanation if a.recommendation else "",
                "recommended_undertones": a.recommendation.recommended_undertones if a.recommendation else [],
                "is_enabled": a.recommendation.is_enabled if a.recommendation else False,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in analyses
        ],
        "jobs": [
            {
                "id": j.id,
                "product_id": j.product_id,
                "status": j.status,
                "attempts": j.attempts,
                "error_message": j.error_message,
                "created_at": j.created_at.isoformat() if j.created_at else None,
            }
            for j in jobs
        ],
    }


class AIOverrideIn(BaseModel):
    dominant_colour_name: Optional[str] = None
    dominant_hex: Optional[str] = Field(default=None, pattern="^#[0-9A-Fa-f]{6}$")
    palette: Optional[list] = None
    styling_explanation: Optional[str] = None
    approval_status: Optional[str] = Field(default=None, pattern="^(approved|rejected|overridden|pending)$")
    is_enabled: Optional[bool] = None


@router.patch("/ai/analyses/{analysis_id}")
def admin_update_ai_analysis(
    analysis_id: str,
    payload: AIOverrideIn,
    request: Request,
    actor: User = Depends(require_permission("ai:write")),
    db: Session = Depends(get_db),
):
    analysis = (
        db.query(AIColourAnalysis)
        .options(joinedload(AIColourAnalysis.recommendation))
        .filter(AIColourAnalysis.id == analysis_id)
        .first()
    )
    if not analysis:
        raise HTTPException(status_code=404, detail="AI analysis record not found.")

    rec = analysis.recommendation
    if rec and (payload.dominant_colour_name or payload.dominant_hex or payload.styling_explanation or payload.palette is not None):
        rebuild_recommendation_from_override(
            analysis,
            rec,
            dominant_name=payload.dominant_colour_name,
            dominant_hex=payload.dominant_hex,
            styling_explanation=payload.styling_explanation,
            palette=payload.palette,
        )
        analysis.manual_overrides = payload.model_dump(exclude_unset=True)
        analysis.approval_status = payload.approval_status or "overridden"
        analysis.requires_manual_review = False
    elif payload.approval_status:
        analysis.approval_status = payload.approval_status
        if payload.approval_status in ("approved", "rejected"):
            analysis.requires_manual_review = False

    if rec and payload.is_enabled is not None:
        rec.is_enabled = payload.is_enabled

    analysis.reviewed_by = actor.id
    analysis.reviewed_at = datetime.now(timezone.utc)
    record_audit_log(db, actor.id, "ai_analysis_review", "ai_colour_analysis", analysis.id, payload.model_dump(exclude_unset=True), request)
    db.commit()
    return {
        "id": analysis.id,
        "dominant_colour_name": analysis.dominant_colour_name,
        "dominant_hex": analysis.dominant_hex,
        "approval_status": analysis.approval_status,
        "styling_explanation": rec.styling_explanation if rec else "",
        "is_enabled": rec.is_enabled if rec else False,
    }


@router.post("/ai/products/{product_id}/regenerate")
def admin_regenerate_ai(
    product_id: str,
    request: Request,
    actor: User = Depends(require_permission("ai:write")),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).options(joinedload(Product.images)).filter(Product.id == product_id).first()
    if not prod or not prod.images:
        raise HTTPException(status_code=404, detail="Product or product image not found.")
    primary = sorted(prod.images, key=lambda i: (not i.is_primary, i.display_order))[0]
    try:
        raw = read_stored_image_bytes(primary.storage_key or primary.url)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not load image file for regeneration: {exc}") from exc

    analysis = process_product_image_ai(db, prod, raw, primary.url)
    record_audit_log(db, actor.id, "ai_regenerate", "product", prod.id, {"analysis_id": analysis.id}, request)
    db.commit()
    return {
        "analysis_id": analysis.id,
        "dominant_colour_name": analysis.dominant_colour_name,
        "dominant_hex": analysis.dominant_hex,
        "confidence_score": float(analysis.confidence_score),
        "requires_manual_review": analysis.requires_manual_review,
    }


# ---------------------------------------------------------------------------
# Website Settings & Audit Logs & Admin Users
# ---------------------------------------------------------------------------
@router.get("/settings")
def admin_get_settings(_u: User = Depends(require_permission("settings:read")), db: Session = Depends(get_db)):
    return get_all_settings(db)


@router.put("/settings")
def admin_update_settings(
    updates: Dict[str, Any],
    request: Request,
    actor: User = Depends(require_permission("settings:write")),
    db: Session = Depends(get_db),
):
    merged = upsert_settings(db, updates, actor.id)
    record_audit_log(db, actor.id, "settings_update", "website_settings", None, {"keys": list(updates.keys())}, request)
    db.commit()
    return merged


@router.post("/settings/logo")
async def admin_upload_logo(
    request: Request,
    file: UploadFile = File(...),
    actor: User = Depends(require_permission("settings:write")),
    db: Session = Depends(get_db),
):
    url, _key, _w, _h, _raw = await save_validated_image(file, folder="brand")
    upsert_settings(db, {"logo_url": url}, actor.id)
    record_audit_log(db, actor.id, "logo_upload", "website_settings", "logo_url", {"logo_url": url}, request)
    db.commit()
    return {"logo_url": url}


@router.get("/audit-logs")
def admin_audit_logs(_u: User = Depends(require_roles(["Super Admin", "Analyst"])), db: Session = Depends(get_db)):
    logs = db.query(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "actor_user_id": l.actor_user_id,
            "action": l.action,
            "resource_type": l.resource_type,
            "resource_id": l.resource_id,
            "changes": l.changes,
            "ip_address": l.ip_address,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in logs
    ]


class AdminUserCreateIn(BaseModel):
    email: str
    full_name: str
    password: str = Field(min_length=8)
    role: str


@router.post("/users", status_code=201)
def admin_create_staff_user(
    payload: AdminUserCreateIn,
    request: Request,
    actor: User = Depends(require_roles(["Super Admin"])),
    db: Session = Depends(get_db),
):
    if payload.role not in ADMIN_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid admin role. Choose from: {sorted(ADMIN_ROLES)}")
    ensure_default_roles(db)
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="Email already registered.")
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        is_active=True,
        is_email_verified=True,
    )
    db.add(user)
    db.flush()
    role = db.query(Role).filter(Role.name == payload.role).first()
    db.add(UserRole(user_id=user.id, role_id=role.id, assigned_by=actor.id))
    record_audit_log(db, actor.id, "staff_create", "user", user.id, {"role": payload.role}, request)
    db.commit()
    return {"id": user.id, "email": user.email, "role": payload.role}
