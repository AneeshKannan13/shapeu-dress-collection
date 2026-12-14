"""Vendor Partner API routes with strict ownership isolation per vendor account."""
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_vendor
from app.core.database import get_db
from app.models.models import (
    Category,
    Collection,
    Product,
    ProductColourRecommendation,
    ProductImage,
    ProductVariant,
    User,
    VendorProfile,
)
from app.services.audit import record_audit_log
from app.services.inventory import adjust_variant_stock
from app.services.product_ops import (
    analyze_preview_photo_bytes,
    attach_product_image_with_ai,
    create_managed_product,
    generate_unique_variant_sku,
    reload_managed_product,
    resolve_valid_fk,
    serialize_managed_product,
)

router = APIRouter(prefix="/vendor", tags=["Vendor Partner Portal"])


class VendorProfileUpdateIn(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    store_name: Optional[str] = Field(default=None, min_length=2, max_length=180)
    contact_phone: Optional[str] = Field(default=None, max_length=20)
    city: Optional[str] = Field(default=None, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    gst_number: Optional[str] = Field(default=None, max_length=40)


class VendorVariantIn(BaseModel):
    sku: Optional[str] = Field(default=None, max_length=100)
    size: str = Field(min_length=1, max_length=30)
    colour_name: str = Field(min_length=2, max_length=80)
    colour_hex: Optional[str] = None
    mrp_paise: int = Field(ge=0)
    selling_price_paise: int = Field(ge=0)
    stock_quantity: int = Field(default=0, ge=0)
    low_stock_threshold: int = Field(default=5, ge=0)
    is_available: bool = True


class VendorVariantUpdateIn(BaseModel):
    size: Optional[str] = None
    colour_name: Optional[str] = None
    colour_hex: Optional[str] = None
    mrp_paise: Optional[int] = Field(default=None, ge=0)
    selling_price_paise: Optional[int] = Field(default=None, ge=0)
    stock_quantity: Optional[int] = Field(default=None, ge=0)
    low_stock_threshold: Optional[int] = Field(default=None, ge=0)
    is_available: Optional[bool] = None


class VendorProductCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    name_ta: Optional[str] = None
    slug: Optional[str] = None
    sku: Optional[str] = Field(default=None, max_length=80)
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
    wash_care: Optional[str] = None
    mrp_paise: int = Field(ge=0)
    selling_price_paise: int = Field(ge=0)
    status: str = Field(default="published", pattern="^(draft|published|archived)$")
    variants: List[VendorVariantIn] = []


class VendorProductUpdateIn(BaseModel):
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
    wash_care: Optional[str] = None
    mrp_paise: Optional[int] = Field(default=None, ge=0)
    selling_price_paise: Optional[int] = Field(default=None, ge=0)
    is_featured: Optional[bool] = None
    is_new_arrival: Optional[bool] = None
    ai_recommendations_enabled: Optional[bool] = None
    status: Optional[str] = Field(default=None, pattern="^(draft|published|archived)$")


class VendorStockAdjustIn(BaseModel):
    variant_id: str
    quantity_delta: int
    notes: Optional[str] = None


def _get_vendor_profile(db: Session, vendor: User) -> VendorProfile:
    vp = db.query(VendorProfile).filter(VendorProfile.user_id == vendor.id).first()
    if not vp:
        vp = VendorProfile(user_id=vendor.id, store_name=f"{vendor.full_name} Boutique", status="active", is_verified=True)
        db.add(vp)
        db.commit()
        db.refresh(vp)
    return vp


def _get_owned_product(db: Session, vendor_id: str, product_id: str) -> Product:
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    if prod.vendor_id != vendor_id:
        raise HTTPException(status_code=403, detail="You may only access and manage your own vendor products.")
    return prod


def _get_owned_variant(db: Session, vendor_id: str, variant_id: str) -> ProductVariant:
    var = (
        db.query(ProductVariant)
        .options(joinedload(ProductVariant.product))
        .filter(ProductVariant.id == variant_id)
        .first()
    )
    if not var:
        raise HTTPException(status_code=404, detail="Product variant not found.")
    if not var.product or var.product.vendor_id != vendor_id:
        raise HTTPException(status_code=403, detail="You may only update quantities for your own products.")
    return var


@router.get("/profile")
def vendor_get_profile(vendor: User = Depends(require_vendor), db: Session = Depends(get_db)):
    vp = _get_vendor_profile(db, vendor)
    return {
        "user_id": vendor.id,
        "email": vendor.email,
        "full_name": vendor.full_name,
        "phone": vendor.phone,
        "store_name": vp.store_name,
        "contact_phone": vp.contact_phone,
        "city": vp.city,
        "state": vp.state,
        "gst_number": vp.gst_number,
        "status": vp.status,
        "is_verified": vp.is_verified,
        "created_at": vp.created_at.isoformat() if vp.created_at else None,
    }


@router.patch("/profile")
def vendor_update_profile(
    payload: VendorProfileUpdateIn,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    vp = _get_vendor_profile(db, vendor)
    if payload.full_name is not None:
        vendor.full_name = payload.full_name.strip()
    if payload.store_name is not None:
        vp.store_name = payload.store_name.strip()
    if payload.contact_phone is not None:
        vp.contact_phone = payload.contact_phone.strip() or None
        vendor.phone = vp.contact_phone
    if payload.city is not None:
        vp.city = payload.city.strip() or None
    if payload.state is not None:
        vp.state = payload.state.strip() or None
    if payload.gst_number is not None:
        vp.gst_number = payload.gst_number.strip() or None
    db.commit()
    return vendor_get_profile(vendor, db)


@router.get("/categories")
def vendor_categories(_v: User = Depends(require_vendor), db: Session = Depends(get_db)):
    rows = db.query(Category).filter(Category.is_active == True).order_by(Category.display_order.asc()).all()
    return [{"id": c.id, "name": c.name, "name_ta": c.name_ta, "slug": c.slug} for c in rows]


@router.get("/collections")
def vendor_collections(_v: User = Depends(require_vendor), db: Session = Depends(get_db)):
    rows = db.query(Collection).filter(Collection.is_active == True).order_by(Collection.display_order.asc()).all()
    return [{"id": c.id, "name": c.name, "name_ta": c.name_ta, "slug": c.slug} for c in rows]


@router.get("/overview")
def vendor_overview(vendor: User = Depends(require_vendor), db: Session = Depends(get_db)):
    vp = _get_vendor_profile(db, vendor)
    prods = (
        db.query(Product)
        .options(joinedload(Product.variants))
        .filter(Product.vendor_id == vendor.id)
        .all()
    )
    variants = [v for p in prods for v in (p.variants or [])]
    total_stock_units = sum(v.stock_quantity or 0 for v in variants)
    total_available = sum(v.available_stock for v in variants if v.is_available)
    low_stock = sum(1 for v in variants if 0 < v.available_stock <= v.low_stock_threshold)
    out_of_stock = sum(1 for v in variants if v.available_stock <= 0)
    return {
        "store_name": vp.store_name,
        "account_status": vp.status,
        "is_verified": vp.is_verified,
        "total_products": len(prods),
        "live_products": sum(1 for p in prods if p.status == "published"),
        "draft_products": sum(1 for p in prods if p.status == "draft"),
        "total_variants": len(variants),
        "total_stock_units": total_stock_units,
        "total_available_units": total_available,
        "low_stock_variants": low_stock,
        "out_of_stock_variants": out_of_stock,
    }


@router.get("/products")
def vendor_list_products(
    status_filter: Optional[str] = None,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.variants),
            joinedload(Product.images),
            joinedload(Product.vendor).joinedload(User.vendor_profile),
        )
        .filter(Product.vendor_id == vendor.id)
        .order_by(Product.created_at.desc())
    )
    if status_filter:
        q = q.filter(Product.status == status_filter)
    return [serialize_managed_product(p) for p in q.all()]


@router.post("/products", status_code=201)
def vendor_create_product(
    payload: VendorProductCreateIn,
    request: Request,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    vp = _get_vendor_profile(db, vendor)
    pdata = payload.model_dump(exclude={"variants"})
    pdata["brand"] = vp.store_name
    pdata["supplier_name"] = vp.store_name
    vlist = [v.model_dump() for v in payload.variants]

    prod = create_managed_product(
        db=db,
        actor=vendor,
        product_data=pdata,
        variants_data=vlist,
        vendor_id=vendor.id,
    )
    record_audit_log(db, vendor.id, "vendor_product_create", "product", prod.id, {"name": prod.name}, request)
    db.commit()
    reloaded = reload_managed_product(db, prod.id)
    return serialize_managed_product(reloaded)


@router.patch("/products/{product_id}")
def vendor_update_product(
    product_id: str,
    payload: VendorProductUpdateIn,
    request: Request,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    prod = _get_owned_product(db, vendor.id, product_id)
    updates = payload.model_dump(exclude_unset=True)
    if "category_id" in updates:
        updates["category_id"] = resolve_valid_fk(db, Category, updates["category_id"])
    if "collection_id" in updates:
        updates["collection_id"] = resolve_valid_fk(db, Collection, updates["collection_id"])
    for k, v in updates.items():
        setattr(prod, k, v)
    if "ai_recommendations_enabled" in updates:
        db.query(ProductColourRecommendation).filter(ProductColourRecommendation.product_id == prod.id).update(
            {"is_enabled": bool(updates["ai_recommendations_enabled"])}
        )
    record_audit_log(db, vendor.id, "vendor_product_update", "product", prod.id, updates, request)
    db.commit()
    return serialize_managed_product(reload_managed_product(db, prod.id))


@router.delete("/products/{product_id}")
def vendor_delete_or_archive_product(
    product_id: str,
    request: Request,
    hard: bool = False,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    prod = _get_owned_product(db, vendor.id, product_id)
    if hard:
        db.delete(prod)
        action = "vendor_product_delete"
    else:
        prod.status = "archived"
        action = "vendor_product_archive"
    record_audit_log(db, vendor.id, action, "product", product_id, request=request)
    db.commit()
    return {"message": "Product removed." if hard else "Product archived."}


@router.post("/ai/preview-colour")
async def vendor_preview_colour(
    file: UploadFile = File(...),
    _vendor: User = Depends(require_vendor),
):
    return await analyze_preview_photo_bytes(file)


@router.post("/products/{product_id}/images", status_code=201)
async def vendor_upload_product_image(
    product_id: str,
    request: Request,
    file: UploadFile = File(...),
    alt_text: Optional[str] = Form(default=None),
    view_type: str = Form(default="front"),
    colour_name: Optional[str] = Form(default=None),
    variant_id: Optional[str] = Form(default=None),
    is_primary: bool = Form(default=False),
    run_ai: bool = Form(default=True),
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    prod = _get_owned_product(db, vendor.id, product_id)
    result = await attach_product_image_with_ai(
        db=db,
        prod=prod,
        file=file,
        alt_text=alt_text,
        view_type=view_type,
        colour_name=colour_name,
        variant_id=variant_id,
        is_primary=is_primary,
        run_ai=run_ai,
    )
    record_audit_log(db, vendor.id, "vendor_product_image_upload", "product_image", result["image"]["id"], {"url": result["image"]["url"]}, request)
    db.commit()
    return result


@router.delete("/products/{product_id}/images/{image_id}")
def vendor_delete_image(
    product_id: str,
    image_id: str,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    _get_owned_product(db, vendor.id, product_id)
    img = db.query(ProductImage).filter(ProductImage.id == image_id, ProductImage.product_id == product_id).first()
    if not img:
        raise HTTPException(status_code=404, detail="Image not found.")
    db.delete(img)
    db.commit()
    return {"message": "Image removed."}


@router.post("/products/{product_id}/variants", status_code=201)
def vendor_add_variant(
    product_id: str,
    payload: VendorVariantIn,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    prod = _get_owned_product(db, vendor.id, product_id)
    v_sku = generate_unique_variant_sku(db, payload.sku, prod.sku, payload.colour_name, payload.size, len(prod.variants or []))
    v_dict = payload.model_dump()
    v_dict["sku"] = v_sku
    var = ProductVariant(product_id=prod.id, **v_dict)
    db.add(var)
    db.commit()
    db.refresh(var)
    return {
        "id": var.id,
        "sku": var.sku,
        "size": var.size,
        "colour_name": var.colour_name,
        "colour_hex": var.colour_hex,
        "mrp_paise": var.mrp_paise,
        "selling_price_paise": var.selling_price_paise,
        "stock_quantity": var.stock_quantity,
        "available_stock": var.available_stock,
        "is_available": var.is_available,
    }


@router.patch("/variants/{variant_id}")
def vendor_update_variant(
    variant_id: str,
    payload: VendorVariantUpdateIn,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    var = _get_owned_variant(db, vendor.id, variant_id)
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
                notes="Updated stock from vendor dashboard",
                performed_by=vendor.id,
            )
    for k, v in updates.items():
        setattr(var, k, v)
    db.commit()
    return {
        "id": var.id,
        "size": var.size,
        "colour_name": var.colour_name,
        "colour_hex": var.colour_hex,
        "mrp_paise": var.mrp_paise,
        "selling_price_paise": var.selling_price_paise,
        "stock_quantity": var.stock_quantity,
        "available_stock": var.available_stock,
        "is_available": var.is_available,
    }


@router.delete("/variants/{variant_id}")
def vendor_delete_variant(
    variant_id: str,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    var = _get_owned_variant(db, vendor.id, variant_id)
    db.delete(var)
    db.commit()
    return {"message": "Variant deleted."}


@router.get("/inventory")
def vendor_inventory_list(vendor: User = Depends(require_vendor), db: Session = Depends(get_db)):
    variants = (
        db.query(ProductVariant)
        .join(Product, Product.id == ProductVariant.product_id)
        .options(joinedload(ProductVariant.product))
        .filter(Product.vendor_id == vendor.id)
        .all()
    )
    return [
        {
            "variant_id": v.id,
            "product_id": v.product_id,
            "product_name": v.product.name if v.product else "",
            "product_status": v.product.status if v.product else "draft",
            "size": v.size,
            "colour_name": v.colour_name,
            "colour_hex": v.colour_hex or "#B89B5E",
            "selling_price_paise": v.selling_price_paise,
            "mrp_paise": v.mrp_paise,
            "stock_quantity": v.stock_quantity,
            "reserved_quantity": v.reserved_quantity,
            "available_stock": v.available_stock,
            "low_stock_threshold": v.low_stock_threshold,
            "is_available": v.is_available,
            "is_low_stock": 0 < v.available_stock <= v.low_stock_threshold,
            "is_out_of_stock": v.available_stock <= 0,
        }
        for v in variants
    ]


@router.post("/inventory/adjust")
def vendor_inventory_adjust(
    payload: VendorStockAdjustIn,
    vendor: User = Depends(require_vendor),
    db: Session = Depends(get_db),
):
    var = _get_owned_variant(db, vendor.id, payload.variant_id)
    tx = adjust_variant_stock(
        db=db,
        variant=var,
        quantity_delta=payload.quantity_delta,
        transaction_type="restock" if payload.quantity_delta > 0 else "adjustment",
        notes=payload.notes or "Vendor stock adjustment",
        performed_by=vendor.id,
    )
    db.commit()
    return {"variant_id": var.id, "stock_after": tx.stock_after, "transaction_id": tx.id}
