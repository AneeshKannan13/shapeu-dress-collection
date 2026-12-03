from decimal import Decimal
from typing import Any, Dict, List, Optional
from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_optional_user
from app.core.database import get_db
from app.models.models import (
    AIColourAnalysis,
    Category,
    Collection,
    CustomerColourProfile,
    MarketingItem,
    Order,
    OrderItem,
    Product,
    ProductColourRecommendation,
    ProductImage,
    ProductVariant,
    Review,
    User,
)
from app.services.ai_client import evaluate_product_for_customer
from app.services.fashn_tryon import FashnTryOnService
from app.services.settings_service import get_all_settings, get_setting

router = APIRouter(tags=["Storefront & Catalogue"])


def _compute_discount_pct(mrp: int, selling: int) -> int:
    if mrp <= 0 or selling >= mrp:
        return 0
    return int(round(((mrp - selling) / mrp) * 100))


def _latest_approved_ai(product: Product) -> Optional[AIColourAnalysis]:
    if not product.ai_recommendations_enabled:
        return None
    analyses = sorted(
        [a for a in (product.ai_analyses or []) if a.approval_status in ("approved", "overridden")],
        key=lambda a: a.created_at or 0,
        reverse=True,
    )
    return analyses[0] if analyses else None


def serialize_product_summary(
    product: Product,
    customer_profile: Optional[CustomerColourProfile] = None,
    include_cost: bool = False,
) -> Dict[str, Any]:
    variants = product.variants or []
    available_variants = [v for v in variants if v.is_available and v.available_stock > 0]
    total_stock = sum(v.available_stock for v in variants if v.is_available)
    prices = [v.selling_price_paise for v in variants if v.is_available] or [product.selling_price_paise]
    min_price = min(prices)
    max_price = max(prices)

    # Distinct colour options
    seen_colours = {}
    for v in variants:
        if v.colour_name not in seen_colours:
            seen_colours[v.colour_name] = v.colour_hex or "#B89B5E"

    images = sorted(product.images or [], key=lambda i: (not i.is_primary, i.display_order))
    front_img = images[0].url if images else None
    back_img = next((i.url for i in images[1:] if i.view_type == "back"), images[1].url if len(images) > 1 else front_img)

    ai = _latest_approved_ai(product)
    personal_match = None
    if ai and customer_profile and ai.dominant_lab:
        personal_match = evaluate_product_for_customer(
            dominant_lab=ai.dominant_lab,
            temperature=ai.colour_temperature,
            customer_skin_tone=customer_profile.skin_tone,
            customer_undertone=customer_profile.undertone,
            customer_contrast=customer_profile.contrast_preference,
        )

    data = {
        "id": product.id,
        "name": product.name,
        "name_ta": product.name_ta,
        "slug": product.slug,
        "sku": product.sku,
        "brand": product.brand,
        "category": {
            "id": product.category.id,
            "name": product.category.name,
            "name_ta": product.category.name_ta,
            "slug": product.category.slug,
        }
        if product.category
        else None,
        "collection": {
            "id": product.collection.id,
            "name": product.collection.name,
            "slug": product.collection.slug,
        }
        if product.collection
        else None,
        "mrp_paise": product.mrp_paise,
        "selling_price_paise": min_price,
        "max_price_paise": max_price,
        "discount_percentage": _compute_discount_pct(product.mrp_paise, min_price),
        "in_stock": total_stock > 0,
        "total_available_stock": total_stock,
        "available_sizes": sorted({v.size for v in available_variants}),
        "colours": [{"name": k, "hex": v} for k, v in seen_colours.items()],
        "primary_image": front_img,
        "secondary_image": back_img,
        "fabric": product.fabric,
        "pattern": product.pattern,
        "fit": product.fit,
        "sleeve_type": product.sleeve_type,
        "neck_type": product.neck_type,
        "occasion": product.occasion,
        "is_featured": product.is_featured,
        "is_new_arrival": product.is_new_arrival,
        "status": product.status,
        "average_rating": float(product.average_rating or 0),
        "review_count": product.review_count,
        "sales_count": product.sales_count,
        "view_count": product.view_count,
        "is_demo_data": product.is_demo_data,
        "virtual_tryon_enabled": bool(getattr(product, "virtual_tryon_enabled", True)),
        "tryon_approved": bool(getattr(product, "tryon_approved", True)),
        "virtual_tryon_eligible": bool(
            getattr(product, "virtual_tryon_enabled", True) and getattr(product, "tryon_approved", True)
        ),
        "fashn_category": getattr(product, "fashn_category", "auto"),
        "garment_photo_type": getattr(product, "garment_photo_type", "auto"),
        "ai_dominant_colour": (
            {"name": ai.dominant_colour_name, "hex": ai.dominant_hex, "temperature": ai.colour_temperature}
            if ai
            else None
        ),
        "personal_colour_match": personal_match,
    }
    if include_cost:
        data["cost_price_paise"] = product.cost_price_paise
    return data


def _build_whatsapp_link(phone: str, product: Product, variant: Optional[ProductVariant], site_url: str, qty: int = 1) -> str:
    digits = "".join(ch for ch in (phone or "+917708970473") if ch.isdigit())
    price_inr = ((variant.selling_price_paise if variant else product.selling_price_paise) or 0) / 100.0
    msg = (
        f"Hello SHAPE U, I would like to order:\n"
        f"Product: {product.name}\n"
        f"SKU: {variant.sku if variant else product.sku}\n"
        f"Size: {variant.size if variant else 'Standard'}\n"
        f"Colour: {variant.colour_name if variant else 'Default'}\n"
        f"Quantity: {qty}\n"
        f"Price: ₹{price_inr:,.2f}\n"
        f"Link: {site_url.rstrip('/')}/products/{product.slug}"
    )
    return f"https://wa.me/{digits}?text={quote(msg)}"


@router.get("/storefront/bootstrap")
def storefront_bootstrap(
    session_token: Optional[str] = None,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    settings_map = get_all_settings(db)
    announcements = (
        db.query(MarketingItem)
        .filter(MarketingItem.item_type == "announcement", MarketingItem.is_active == True)
        .order_by(MarketingItem.display_order.asc())
        .all()
    )
    hero_banners = (
        db.query(MarketingItem)
        .filter(MarketingItem.item_type == "hero_banner", MarketingItem.is_active == True)
        .order_by(MarketingItem.display_order.asc())
        .all()
    )
    instagram_items = (
        db.query(MarketingItem)
        .filter(MarketingItem.item_type == "instagram", MarketingItem.is_active == True)
        .order_by(MarketingItem.display_order.asc())
        .limit(8)
        .all()
    )
    categories = (
        db.query(Category)
        .filter(Category.is_active == True, Category.show_on_homepage == True)
        .order_by(Category.display_order.asc())
        .all()
    )
    collections = (
        db.query(Collection)
        .filter(Collection.is_active == True, Collection.is_featured == True)
        .order_by(Collection.display_order.asc())
        .all()
    )

    profile = None
    if user:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.user_id == user.id).first()
    elif session_token:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.session_token == session_token).first()

    new_arrivals = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.collection),
            joinedload(Product.variants),
            joinedload(Product.images),
            joinedload(Product.ai_analyses),
        )
        .filter(Product.status == "published")
        .order_by(Product.is_new_arrival.desc(), Product.created_at.desc())
        .limit(8)
        .all()
    )

    # Dynamic colour swatches from published variants + approved AI analyses
    swatches_map: Dict[str, str] = {}
    published_variants = (
        db.query(ProductVariant.colour_name, ProductVariant.colour_hex)
        .join(Product, Product.id == ProductVariant.product_id)
        .filter(Product.status == "published")
        .distinct()
        .all()
    )
    for cname, chex in published_variants:
        if cname and cname not in swatches_map:
            swatches_map[cname] = chex or "#B89B5E"

    ai_colours = (
        db.query(AIColourAnalysis.dominant_colour_name, AIColourAnalysis.dominant_hex)
        .join(Product, Product.id == AIColourAnalysis.product_id)
        .filter(Product.status == "published", AIColourAnalysis.approval_status.in_(["approved", "overridden"]))
        .distinct()
        .all()
    )
    for cname, chex in ai_colours:
        if cname and cname not in swatches_map:
            swatches_map[cname] = chex

    return {
        "settings": settings_map,
        "announcements": [
            {"id": m.id, "title": m.title, "title_ta": m.title_ta, "link_url": m.link_url}
            for m in announcements
        ],
        "hero_banners": [
            {
                "id": m.id,
                "title": m.title,
                "title_ta": m.title_ta,
                "subtitle": m.subtitle,
                "image_url": m.image_url,
                "link_url": m.link_url,
                "cta_label": m.cta_label,
            }
            for m in hero_banners
        ],
        "categories": [
            {
                "id": c.id,
                "name": c.name,
                "name_ta": c.name_ta,
                "slug": c.slug,
                "description": c.description,
                "image_url": c.image_url,
            }
            for c in categories
        ],
        "featured_collections": [
            {
                "id": col.id,
                "name": col.name,
                "name_ta": col.name_ta,
                "slug": col.slug,
                "collection_type": col.collection_type,
                "description": col.description,
                "banner_image_url": col.banner_image_url,
            }
            for col in collections
        ],
        "new_arrivals": [serialize_product_summary(p, profile) for p in new_arrivals],
        "colour_swatches": [{"name": k, "hex": v} for k, v in list(swatches_map.items())[:16]],
        "instagram_items": [
            {
                "id": m.id,
                "title": m.title,
                "image_url": m.image_url,
                "link_url": m.link_url or settings_map.get("instagram_url"),
            }
            for m in instagram_items
        ],
    }


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    rows = db.query(Category).filter(Category.is_active == True).order_by(Category.display_order.asc()).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "name_ta": c.name_ta,
            "slug": c.slug,
            "description": c.description,
            "image_url": c.image_url,
            "show_on_homepage": c.show_on_homepage,
        }
        for c in rows
    ]


@router.get("/collections")
def list_collections(db: Session = Depends(get_db)):
    rows = db.query(Collection).filter(Collection.is_active == True).order_by(Collection.display_order.asc()).all()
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
        }
        for c in rows
    ]


@router.get("/products")
def list_products(
    q: Optional[str] = None,
    category: Optional[str] = None,
    collection: Optional[str] = None,
    min_price: Optional[int] = Query(default=None, description="Minimum price in INR"),
    max_price: Optional[int] = Query(default=None, description="Maximum price in INR"),
    size: Optional[str] = None,
    colour: Optional[str] = None,
    fabric: Optional[str] = None,
    pattern: Optional[str] = None,
    sleeve_type: Optional[str] = None,
    neck_type: Optional[str] = None,
    occasion: Optional[str] = None,
    in_stock: Optional[bool] = None,
    undertone: Optional[str] = None,
    contrast: Optional[str] = None,
    new_arrivals: Optional[bool] = None,
    my_palette: Optional[bool] = None,
    session_token: Optional[str] = None,
    sort: str = Query(default="latest", pattern="^(latest|price_asc|price_desc|best_selling|rating)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=16, ge=1, le=60),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.collection),
            joinedload(Product.variants),
            joinedload(Product.images),
            joinedload(Product.ai_analyses).joinedload(AIColourAnalysis.recommendation),
        )
        .filter(Product.status == "published")
    )

    if q:
        term = f"%{q.strip().lower()}%"
        query = query.filter(
            func.lower(Product.name).like(term)
            | func.lower(func.coalesce(Product.short_description, "")).like(term)
            | func.lower(func.coalesce(Product.fabric, "")).like(term)
            | func.lower(Product.sku).like(term)
        )
    if category:
        cat_slugs = [s.strip() for s in category.split(",") if s.strip()]
        query = query.join(Category, Product.category_id == Category.id).filter(Category.slug.in_(cat_slugs))
    if collection:
        query = query.join(Collection, Product.collection_id == Collection.id).filter(Collection.slug == collection)
    if min_price is not None:
        query = query.filter(Product.selling_price_paise >= min_price * 100)
    if max_price is not None:
        query = query.filter(Product.selling_price_paise <= max_price * 100)
    if fabric:
        query = query.filter(func.lower(Product.fabric) == fabric.lower())
    if pattern:
        query = query.filter(func.lower(Product.pattern) == pattern.lower())
    if sleeve_type:
        query = query.filter(func.lower(Product.sleeve_type) == sleeve_type.lower())
    if neck_type:
        query = query.filter(func.lower(Product.neck_type) == neck_type.lower())
    if occasion:
        query = query.filter(func.lower(Product.occasion).like(f"%{occasion.lower()}%"))
    if new_arrivals:
        query = query.filter(Product.is_new_arrival == True)

    if sort == "price_asc":
        query = query.order_by(Product.selling_price_paise.asc())
    elif sort == "price_desc":
        query = query.order_by(Product.selling_price_paise.desc())
    elif sort == "best_selling":
        query = query.order_by(Product.sales_count.desc(), Product.created_at.desc())
    elif sort == "rating":
        query = query.order_by(Product.average_rating.desc(), Product.review_count.desc())
    else:
        query = query.order_by(Product.created_at.desc())

    products = query.all()

    profile = None
    if user:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.user_id == user.id).first()
    elif session_token:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.session_token == session_token).first()

    # Apply variant & AI JSON filters in Python (portable across PostgreSQL & SQLite)
    filtered = []
    for p in products:
        variants = p.variants or []
        if size:
            wanted_sizes = {s.strip().upper() for s in size.split(",") if s.strip()}
            if not any(v.size.upper() in wanted_sizes and v.is_available and v.available_stock > 0 for v in variants):
                continue
        if colour:
            wanted_colour = colour.strip().lower()
            variant_match = any(wanted_colour in (v.colour_name or "").lower() for v in variants)
            ai = _latest_approved_ai(p)
            ai_match = bool(ai and wanted_colour in (ai.dominant_colour_name or "").lower())
            if not (variant_match or ai_match):
                continue
        if in_stock:
            if not any(v.is_available and v.available_stock > 0 for v in variants):
                continue
        if undertone or contrast or (my_palette and profile):
            ai = _latest_approved_ai(p)
            if not ai or not ai.recommendation or not ai.recommendation.is_enabled:
                continue
            rec = ai.recommendation
            if undertone:
                rec_uts = [u.lower() for u in (rec.recommended_undertones or [])]
                if undertone.lower() not in rec_uts:
                    continue
            if contrast:
                tags = [t.lower() for t in (rec.contrast_tags or [])]
                if not any(contrast.lower() in t for t in tags):
                    continue
            if my_palette and profile:
                match = evaluate_product_for_customer(
                    dominant_lab=ai.dominant_lab,
                    temperature=ai.colour_temperature,
                    customer_skin_tone=profile.skin_tone,
                    customer_undertone=profile.undertone,
                    customer_contrast=profile.contrast_preference,
                )
                if match["badge"] not in ("Matches Your Palette", "Soft Contrast", "Bold Contrast"):
                    continue
        filtered.append(p)

    total = len(filtered)
    start = (page - 1) * page_size
    page_items = filtered[start : start + page_size]

    # Collect available facet values from published catalog for filter sidebar
    all_pub = db.query(Product).options(joinedload(Product.variants)).filter(Product.status == "published").all()
    facets = {
        "sizes": sorted({v.size for pr in all_pub for v in pr.variants if v.size}),
        "colours": sorted({v.colour_name for pr in all_pub for v in pr.variants if v.colour_name}),
        "fabrics": sorted({pr.fabric for pr in all_pub if pr.fabric}),
        "patterns": sorted({pr.pattern for pr in all_pub if pr.pattern}),
        "sleeve_types": sorted({pr.sleeve_type for pr in all_pub if pr.sleeve_type}),
        "neck_types": sorted({pr.neck_type for pr in all_pub if pr.neck_type}),
        "occasions": sorted({pr.occasion for pr in all_pub if pr.occasion}),
        "undertones": ["Warm", "Cool", "Neutral", "Olive"],
        "contrasts": ["Soft", "Balanced", "Bold"],
    }

    return {
        "items": [serialize_product_summary(p, profile) for p in page_items],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "facets": facets,
    }


@router.get("/products/{slug_or_id}")
def get_product_detail(
    slug_or_id: str,
    session_token: Optional[str] = None,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    product = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.collection),
            joinedload(Product.size_chart),
            joinedload(Product.variants),
            joinedload(Product.images),
            joinedload(Product.videos),
            joinedload(Product.ai_analyses).joinedload(AIColourAnalysis.recommendation),
        )
        .filter((Product.slug == slug_or_id) | (Product.id == slug_or_id))
        .first()
    )
    if not product or product.status != "published":
        raise HTTPException(status_code=404, detail="Product not found.")

    product.view_count = (product.view_count or 0) + 1
    db.commit()

    profile = None
    if user:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.user_id == user.id).first()
    elif session_token:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.session_token == session_token).first()

    ai = _latest_approved_ai(product)
    ai_block = None
    if ai and ai.recommendation and ai.recommendation.is_enabled:
        rec = ai.recommendation
        personal = (
            evaluate_product_for_customer(
                dominant_lab=ai.dominant_lab,
                temperature=ai.colour_temperature,
                customer_skin_tone=profile.skin_tone,
                customer_undertone=profile.undertone,
                customer_contrast=profile.contrast_preference,
            )
            if profile and ai.dominant_lab
            else None
        )
        ai_block = {
            "analysis_id": ai.id,
            "dominant_colour_name": ai.dominant_colour_name,
            "dominant_hex": ai.dominant_hex,
            "colour_temperature": ai.colour_temperature,
            "palette": ai.palette,
            "recommended_undertones": rec.recommended_undertones,
            "skin_tone_guidance": rec.skin_tone_guidance,
            "contrast_tags": rec.contrast_tags,
            "styling_explanation": rec.styling_explanation,
            "jewellery_colours": rec.jewellery_colours,
            "footwear_colours": rec.footwear_colours,
            "accessory_colours": rec.accessory_colours,
            "suggested_occasions": rec.suggested_occasions,
            "personal_recommendation": personal,
            "guidance_note": "Colour recommendations are optional fashion styling guidance, not strict rules.",
        }

    reviews = (
        db.query(Review)
        .options(joinedload(Review.user))
        .filter(Review.product_id == product.id, Review.is_approved == True)
        .order_by(Review.created_at.desc())
        .all()
    )

    related = (
        db.query(Product)
        .options(joinedload(Product.variants), joinedload(Product.images), joinedload(Product.ai_analyses))
        .filter(
            Product.status == "published",
            Product.id != product.id,
            Product.category_id == product.category_id,
        )
        .limit(4)
        .all()
    )

    whatsapp_number = get_setting(db, "whatsapp_number", "+917708970473")
    site_url = "http://localhost:3000"

    variants_serialized = []
    for v in sorted(product.variants or [], key=lambda x: (x.colour_name, x.size)):
        variants_serialized.append(
            {
                "id": v.id,
                "sku": v.sku,
                "size": v.size,
                "colour_name": v.colour_name,
                "colour_hex": v.colour_hex or "#B89B5E",
                "mrp_paise": v.mrp_paise,
                "selling_price_paise": v.selling_price_paise,
                "discount_percentage": _compute_discount_pct(v.mrp_paise, v.selling_price_paise),
                "available_stock": v.available_stock,
                "is_available": v.is_available and v.available_stock > 0,
                "garment_image_url": v.garment_image_url or FashnTryOnService.resolve_variant_garment_image(product, v)[0],
                "ai_colour_palette": v.ai_colour_palette,
                "whatsapp_order_url": _build_whatsapp_link(whatsapp_number, product, v, site_url),
            }
        )

    summary = serialize_product_summary(product, profile)
    return {
        **summary,
        "short_description": product.short_description,
        "detailed_description": product.detailed_description,
        "wash_care": product.wash_care,
        "shipping_details": product.shipping_details,
        "return_eligible": product.return_eligible,
        "return_window_days": product.return_window_days,
        "tax_rate_bps": product.tax_rate_bps,
        "seo_title": product.seo_title or f"{product.name} | SHAPE U – Dress Collection",
        "seo_description": product.seo_description or (product.short_description or "")[:160],
        "size_chart": (
            {
                "id": product.size_chart.id,
                "name": product.size_chart.name,
                "unit": product.size_chart.unit,
                "columns": product.size_chart.columns,
                "rows": product.size_chart.rows,
                "notes": product.size_chart.notes,
            }
            if product.size_chart
            else None
        ),
        "images": [
            {
                "id": img.id,
                "url": img.url,
                "alt_text": img.alt_text or product.name,
                "view_type": img.view_type,
                "colour_name": img.colour_name,
                "is_primary": img.is_primary,
                "display_order": img.display_order,
            }
            for img in sorted(product.images or [], key=lambda i: (not i.is_primary, i.display_order))
        ],
        "videos": [
            {
                "id": vid.id,
                "url": vid.url,
                "poster_url": vid.poster_url,
                "title": vid.title,
            }
            for vid in (product.videos or [])
        ],
        "variants": variants_serialized,
        "ai_colour_intelligence": ai_block,
        "whatsapp_number": whatsapp_number,
        "default_whatsapp_url": _build_whatsapp_link(
            whatsapp_number, product, product.variants[0] if product.variants else None, site_url
        ),
        "reviews": [
            {
                "id": r.id,
                "rating": r.rating,
                "title": r.title,
                "comment": r.comment,
                "reviewer_name": r.user.full_name if r.user else "Verified Customer",
                "is_verified_purchase": r.is_verified_purchase,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in reviews
        ],
        "related_products": [serialize_product_summary(rp, profile) for rp in related],
    }


class ReviewCreateIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: Optional[str] = Field(default=None, max_length=180)
    comment: Optional[str] = Field(default=None, max_length=2000)


@router.post("/products/{product_id}/reviews", status_code=201)
def create_review(
    product_id: str,
    payload: ReviewCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id, Product.status == "published").first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    if db.query(Review).filter(Review.product_id == product_id, Review.user_id == user.id).first():
        raise HTTPException(status_code=409, detail="You have already reviewed this product.")

    verified_order = (
        db.query(Order)
        .join(OrderItem, OrderItem.order_id == Order.id)
        .filter(
            Order.user_id == user.id,
            OrderItem.product_id == product_id,
            Order.status.in_(["Delivered", "Confirmed", "Shipped"]),
        )
        .first()
    )
    review = Review(
        product_id=product_id,
        user_id=user.id,
        order_id=verified_order.id if verified_order else None,
        rating=payload.rating,
        title=payload.title,
        comment=payload.comment,
        is_verified_purchase=bool(verified_order),
        is_approved=True,
    )
    db.add(review)
    db.flush()

    stats = (
        db.query(func.count(Review.id), func.avg(Review.rating))
        .filter(Review.product_id == product_id, Review.is_approved == True)
        .first()
    )
    product.review_count = int(stats[0] or 0)
    product.average_rating = Decimal(str(round(float(stats[1] or 0.0), 2)))
    db.commit()
    return {
        "id": review.id,
        "rating": review.rating,
        "is_verified_purchase": review.is_verified_purchase,
        "average_rating": float(product.average_rating),
        "review_count": product.review_count,
    }
