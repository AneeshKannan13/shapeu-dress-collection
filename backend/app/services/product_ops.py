"""Shared product serialization, auto-SKU generation, and variant creation helpers for Admin & Vendor portals."""
import io
import re
import secrets
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, UploadFile
from PIL import Image
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.storage import save_validated_image
from app.models.models import (
    Category,
    Collection,
    InventoryTransaction,
    Product,
    ProductImage,
    ProductVariant,
    SizeChart,
    User,
)
from app.services.ai_client import process_product_image_ai, run_garment_analysis_bytes

PRODUCT_STATUS_LABELS: Dict[str, str] = {
    "published": "Live on Store (Visible to Customers)",
    "draft": "Draft (Hidden from Customers)",
    "archived": "Archived (Discontinued)",
}


def slugify_text(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", (text or "").lower()).strip("-")
    return s or "item"


def resolve_valid_fk(db: Session, model: Any, raw_id: Optional[str]) -> Optional[str]:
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


def generate_unique_product_sku(db: Session, requested_sku: Optional[str], name: str) -> str:
    cleaned = (requested_sku or "").strip()
    if cleaned:
        if db.query(Product).filter(Product.sku == cleaned).first():
            raise HTTPException(status_code=409, detail=f"SKU '{cleaned}' already exists. Please use a unique SKU.")
        return cleaned

    prefix = (re.sub(r"[^a-zA-Z0-9]", "", name or "")[:5] or "DRESS").upper()
    for _ in range(12):
        candidate = f"SHU-{prefix}-{secrets.token_hex(2).upper()}"
        if not db.query(Product).filter(Product.sku == candidate).first():
            return candidate
    return f"SHU-{prefix}-{secrets.token_hex(4).upper()}"


def generate_unique_variant_sku(
    db: Session,
    requested_sku: Optional[str],
    product_sku: str,
    colour_name: str,
    size: str,
    idx: int,
) -> str:
    cleaned = (requested_sku or "").strip()
    if not cleaned:
        col_part = (re.sub(r"[^a-zA-Z0-9]", "", colour_name or "")[:3] or "STD").upper()
        sz_part = (re.sub(r"[^a-zA-Z0-9]", "", size or "")[:4] or "M").upper()
        cleaned = f"{product_sku}-{col_part}-{sz_part}-{idx + 1}"
    candidate = cleaned
    suffix = 1
    while db.query(ProductVariant).filter(ProductVariant.sku == candidate).first():
        candidate = f"{cleaned}-{suffix}"
        suffix += 1
    return candidate


def serialize_managed_product(p: Product) -> Dict[str, Any]:
    vendor_user = getattr(p, "vendor", None)
    vendor_profile = getattr(vendor_user, "vendor_profile", None) if vendor_user else None
    vendor_name = (
        vendor_profile.store_name
        if vendor_profile and vendor_profile.store_name
        else (vendor_user.full_name if vendor_user else "SHAPE U House Collection")
    )
    return {
        "id": p.id,
        "name": p.name,
        "name_ta": p.name_ta,
        "slug": p.slug,
        "sku": p.sku,
        "brand": p.brand,
        "vendor_id": p.vendor_id,
        "vendor_name": vendor_name,
        "vendor_email": vendor_user.email if vendor_user else None,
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
        "status_label": PRODUCT_STATUS_LABELS.get(p.status, p.status),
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


def create_managed_product(
    *,
    db: Session,
    actor: User,
    product_data: Dict[str, Any],
    variants_data: List[Dict[str, Any]],
    vendor_id: Optional[str] = None,
) -> Product:
    sku_clean = generate_unique_product_sku(db, product_data.get("sku"), product_data.get("name", ""))
    base_slug = product_data.get("slug") or slugify_text(product_data.get("name", ""))
    slug = base_slug
    counter = 2
    while db.query(Product).filter(Product.slug == slug).first():
        slug = f"{base_slug}-{counter}"
        counter += 1

    data = dict(product_data)
    data["slug"] = slug
    data["sku"] = sku_clean
    data["vendor_id"] = vendor_id
    data["category_id"] = resolve_valid_fk(db, Category, data.get("category_id"))
    data["collection_id"] = resolve_valid_fk(db, Collection, data.get("collection_id"))
    data["size_chart_id"] = resolve_valid_fk(db, SizeChart, data.get("size_chart_id"))

    try:
        prod = Product(**data)
        db.add(prod)
        db.flush()

        for idx, v_raw in enumerate(variants_data):
            v_sku = generate_unique_variant_sku(
                db,
                v_raw.get("sku"),
                sku_clean,
                v_raw.get("colour_name", "Standard"),
                v_raw.get("size", "M"),
                idx,
            )
            v_dict = dict(v_raw)
            v_dict["sku"] = v_sku
            var = ProductVariant(product_id=prod.id, **v_dict)
            db.add(var)
            db.flush()
            if var.stock_quantity > 0:
                db.add(
                    InventoryTransaction(
                        variant_id=var.id,
                        transaction_type="initial",
                        quantity_delta=var.stock_quantity,
                        stock_after=var.stock_quantity,
                        supplier_name=prod.supplier_name,
                        unit_cost_paise=var.cost_price_paise,
                        notes="Initial product creation stock",
                        performed_by=actor.id,
                    )
                )
        db.flush()
        return prod
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Could not save product due to duplicate or invalid reference: {exc.orig}",
        ) from exc


async def analyze_preview_photo_bytes(file: UploadFile) -> Dict[str, Any]:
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


async def attach_product_image_with_ai(
    *,
    db: Session,
    prod: Product,
    file: UploadFile,
    alt_text: Optional[str],
    view_type: str,
    colour_name: Optional[str],
    variant_id: Optional[str],
    is_primary: bool,
    run_ai: bool,
) -> Dict[str, Any]:
    from sqlalchemy import func

    url, key, width, height, cleaned_bytes = await save_validated_image(file, folder="products")
    order_idx = db.query(func.count(ProductImage.id)).filter(ProductImage.product_id == prod.id).scalar() or 0
    if is_primary:
        db.query(ProductImage).filter(ProductImage.product_id == prod.id).update(
            {
                "is_primary": False,
                "display_order": ProductImage.display_order + 1,
            },
            synchronize_session=False,
        )

    img = ProductImage(
        product_id=prod.id,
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


def reload_managed_product(db: Session, product_id: str) -> Optional[Product]:
    return (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.variants),
            joinedload(Product.images),
            joinedload(Product.vendor).joinedload(User.vendor_profile),
        )
        .filter(Product.id == product_id)
        .first()
    )
