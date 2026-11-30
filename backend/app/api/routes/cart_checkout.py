import hashlib
import hmac
import secrets
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_optional_user
from app.core.config import get_settings
from app.core.database import get_db
from app.models.models import (
    AnalyticsEvent,
    CartItem,
    Coupon,
    Order,
    OrderItem,
    Payment,
    Product,
    ProductVariant,
    ShoppingCart,
    User,
    Wishlist,
)
from app.services.inventory import (
    finalize_reserved_stock,
    reserve_stock_for_order,
    restore_stock_on_cancellation,
)
from app.services.settings_service import get_setting

router = APIRouter(tags=["Shopping Bag, Wishlist, Checkout & Orders"])
settings = get_settings()


def _get_or_create_cart(db: Session, user: Optional[User], session_token: Optional[str]) -> ShoppingCart:
    cart = None
    if user:
        cart = (
            db.query(ShoppingCart)
            .options(joinedload(ShoppingCart.items).joinedload(CartItem.variant), joinedload(ShoppingCart.items).joinedload(CartItem.product).joinedload(Product.images))
            .filter(ShoppingCart.user_id == user.id)
            .first()
        )
        if not cart:
            cart = ShoppingCart(user_id=user.id)
            db.add(cart)
            db.commit()
            db.refresh(cart)
    else:
        if not session_token:
            session_token = secrets.token_urlsafe(24)
        cart = (
            db.query(ShoppingCart)
            .options(joinedload(ShoppingCart.items).joinedload(CartItem.variant), joinedload(ShoppingCart.items).joinedload(CartItem.product).joinedload(Product.images))
            .filter(ShoppingCart.session_token == session_token)
            .first()
        )
        if not cart:
            cart = ShoppingCart(session_token=session_token)
            db.add(cart)
            db.commit()
            db.refresh(cart)
    return cart


def _validate_coupon(db: Session, code: str, subtotal_paise: int) -> Coupon:
    coupon = db.query(Coupon).filter(Coupon.code == code.strip().upper(), Coupon.is_active == True).first()
    if not coupon:
        raise HTTPException(status_code=400, detail="Invalid or inactive coupon code.")
    now = datetime.now(timezone.utc)
    if coupon.starts_at:
        starts = coupon.starts_at if coupon.starts_at.tzinfo else coupon.starts_at.replace(tzinfo=timezone.utc)
        if now < starts:
            raise HTTPException(status_code=400, detail="This coupon is not active yet.")
    if coupon.expires_at:
        exp = coupon.expires_at if coupon.expires_at.tzinfo else coupon.expires_at.replace(tzinfo=timezone.utc)
        if now > exp:
            raise HTTPException(status_code=400, detail="This coupon has expired.")
    if coupon.usage_limit is not None and coupon.usage_count >= coupon.usage_limit:
        raise HTTPException(status_code=400, detail="This coupon has reached its usage limit.")
    if subtotal_paise < (coupon.min_purchase_paise or 0):
        min_inr = (coupon.min_purchase_paise or 0) / 100.0
        raise HTTPException(status_code=400, detail=f"Minimum purchase of ₹{min_inr:,.2f} required for this coupon.")
    return coupon


def _calculate_discount_paise(coupon: Optional[Coupon], subtotal_paise: int) -> int:
    if not coupon or subtotal_paise <= 0:
        return 0
    if coupon.discount_type == "percentage":
        disc = int(round(subtotal_paise * (coupon.discount_value / 100.0)))
        if coupon.max_discount_paise:
            disc = min(disc, coupon.max_discount_paise)
        return min(disc, subtotal_paise)
    return min(coupon.discount_value, subtotal_paise)


def _compute_cart_summary(db: Session, cart: ShoppingCart) -> Dict[str, Any]:
    active_items = []
    saved_items = []
    subtotal_paise = 0
    tax_paise = 0
    stock_issues = []

    for item in cart.items or []:
        variant = item.variant
        product = item.product
        if not variant or not product:
            continue
        imgs = sorted(product.images or [], key=lambda i: (not i.is_primary, i.display_order))
        img_url = imgs[0].url if imgs else None
        line_total = variant.selling_price_paise * item.quantity
        # Tax inclusive or additive: compute GST component clearly
        line_tax = int(round(line_total * (product.tax_rate_bps / 10000.0)))
        avail = variant.available_stock if variant.is_available else 0
        out_of_stock = avail < item.quantity

        serialized = {
            "id": item.id,
            "product_id": product.id,
            "product_name": product.name,
            "product_slug": product.slug,
            "variant_id": variant.id,
            "sku": variant.sku,
            "size": variant.size,
            "colour_name": variant.colour_name,
            "colour_hex": variant.colour_hex or "#B89B5E",
            "image_url": img_url,
            "unit_price_paise": variant.selling_price_paise,
            "mrp_paise": variant.mrp_paise,
            "quantity": item.quantity,
            "line_total_paise": line_total,
            "available_stock": avail,
            "stock_sufficient": not out_of_stock,
            "saved_for_later": item.saved_for_later,
        }
        if item.saved_for_later:
            saved_items.append(serialized)
        else:
            active_items.append(serialized)
            subtotal_paise += line_total
            tax_paise += line_tax
            if out_of_stock:
                stock_issues.append(f"{product.name} ({variant.colour_name}/{variant.size}): only {avail} available.")

    discount_paise = 0
    applied_coupon = None
    if cart.coupon_code and subtotal_paise > 0:
        try:
            coupon = _validate_coupon(db, cart.coupon_code, subtotal_paise)
            discount_paise = _calculate_discount_paise(coupon, subtotal_paise)
            applied_coupon = {"code": coupon.code, "description": coupon.description}
        except HTTPException:
            cart.coupon_code = None
            db.commit()

    shipping_charge = int(get_setting(db, "shipping_charge_paise", 9900))
    free_threshold = int(get_setting(db, "free_shipping_threshold_paise", 199900))
    net_after_discount = max(0, subtotal_paise - discount_paise)
    shipping_paise = 0 if (subtotal_paise == 0 or net_after_discount >= free_threshold) else shipping_charge
    total_paise = net_after_discount + shipping_paise + tax_paise

    return {
        "cart_id": cart.id,
        "session_token": cart.session_token,
        "items": active_items,
        "saved_for_later": saved_items,
        "item_count": sum(i["quantity"] for i in active_items),
        "subtotal_paise": subtotal_paise,
        "discount_paise": discount_paise,
        "shipping_paise": shipping_paise,
        "free_shipping_threshold_paise": free_threshold,
        "tax_paise": tax_paise,
        "total_paise": total_paise,
        "coupon": applied_coupon,
        "stock_issues": stock_issues,
        "can_checkout": len(active_items) > 0 and len(stock_issues) == 0,
    }


class CartAddIn(BaseModel):
    product_id: str
    variant_id: str
    quantity: int = Field(default=1, ge=1, le=20)


class CartUpdateIn(BaseModel):
    quantity: Optional[int] = Field(default=None, ge=1, le=20)
    saved_for_later: Optional[bool] = None


class ApplyCouponIn(BaseModel):
    code: str = Field(min_length=2, max_length=50)


@router.get("/cart")
def get_cart(
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_session_token)
    return _compute_cart_summary(db, cart)


@router.post("/cart/items")
def add_to_cart(
    payload: CartAddIn,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    variant = (
        db.query(ProductVariant)
        .filter(ProductVariant.id == payload.variant_id, ProductVariant.product_id == payload.product_id)
        .first()
    )
    if not variant or not variant.is_available:
        raise HTTPException(status_code=404, detail="Selected variant is unavailable.")
    if variant.available_stock < payload.quantity:
        raise HTTPException(
            status_code=409,
            detail=f"Only {variant.available_stock} item(s) available in stock for this variant.",
        )

    cart = _get_or_create_cart(db, user, x_session_token)
    existing = (
        db.query(CartItem)
        .filter(
            CartItem.cart_id == cart.id,
            CartItem.variant_id == variant.id,
            CartItem.saved_for_later == False,
        )
        .first()
    )
    if existing:
        new_qty = existing.quantity + payload.quantity
        if variant.available_stock < new_qty:
            raise HTTPException(
                status_code=409,
                detail=f"Maximum available quantity ({variant.available_stock}) reached for this variant.",
            )
        existing.quantity = new_qty
    else:
        db.add(
            CartItem(
                cart_id=cart.id,
                product_id=payload.product_id,
                variant_id=variant.id,
                quantity=payload.quantity,
                saved_for_later=False,
            )
        )
    db.commit()
    cart = _get_or_create_cart(db, user, cart.session_token)
    return _compute_cart_summary(db, cart)


@router.patch("/cart/items/{item_id}")
def update_cart_item(
    item_id: str,
    payload: CartUpdateIn,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_session_token)
    item = db.query(CartItem).filter(CartItem.id == item_id, CartItem.cart_id == cart.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found.")

    if payload.quantity is not None:
        if item.variant.available_stock < payload.quantity:
            raise HTTPException(status_code=409, detail=f"Only {item.variant.available_stock} unit(s) available.")
        item.quantity = payload.quantity

    if payload.saved_for_later is not None and payload.saved_for_later != item.saved_for_later:
        duplicate = (
            db.query(CartItem)
            .filter(
                CartItem.cart_id == cart.id,
                CartItem.variant_id == item.variant_id,
                CartItem.saved_for_later == payload.saved_for_later,
                CartItem.id != item.id,
            )
            .first()
        )
        if duplicate:
            duplicate.quantity += item.quantity
            db.delete(item)
        else:
            item.saved_for_later = payload.saved_for_later

    db.commit()
    cart = _get_or_create_cart(db, user, cart.session_token)
    return _compute_cart_summary(db, cart)


@router.delete("/cart/items/{item_id}")
def remove_cart_item(
    item_id: str,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_session_token)
    item = db.query(CartItem).filter(CartItem.id == item_id, CartItem.cart_id == cart.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found.")
    db.delete(item)
    db.commit()
    cart = _get_or_create_cart(db, user, cart.session_token)
    return _compute_cart_summary(db, cart)


@router.post("/cart/coupon")
def apply_coupon(
    payload: ApplyCouponIn,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_session_token)
    summary = _compute_cart_summary(db, cart)
    coupon = _validate_coupon(db, payload.code, summary["subtotal_paise"])
    cart.coupon_code = coupon.code
    db.commit()
    cart = _get_or_create_cart(db, user, cart.session_token)
    return _compute_cart_summary(db, cart)


@router.delete("/cart/coupon")
def remove_coupon(
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_session_token)
    cart.coupon_code = None
    db.commit()
    cart = _get_or_create_cart(db, user, cart.session_token)
    return _compute_cart_summary(db, cart)


# Wishlist endpoints
@router.get("/wishlist")
def get_wishlist(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(Wishlist)
        .options(joinedload(Wishlist.product).joinedload(Product.images), joinedload(Wishlist.product).joinedload(Product.variants))
        .filter(Wishlist.user_id == user.id)
        .order_by(Wishlist.created_at.desc())
        .all()
    )
    out = []
    for w in rows:
        p = w.product
        if not p:
            continue
        imgs = sorted(p.images or [], key=lambda i: (not i.is_primary, i.display_order))
        out.append(
            {
                "id": w.id,
                "product_id": p.id,
                "name": p.name,
                "slug": p.slug,
                "selling_price_paise": p.selling_price_paise,
                "mrp_paise": p.mrp_paise,
                "primary_image": imgs[0].url if imgs else None,
                "in_stock": any(v.is_available and v.available_stock > 0 for v in (p.variants or [])),
            }
        )
    return out


class WishlistAddIn(BaseModel):
    product_id: str
    variant_id: Optional[str] = None


@router.post("/wishlist", status_code=201)
def add_wishlist(payload: WishlistAddIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    existing = db.query(Wishlist).filter(Wishlist.user_id == user.id, Wishlist.product_id == payload.product_id).first()
    if existing:
        return {"id": existing.id, "product_id": existing.product_id}
    w = Wishlist(user_id=user.id, product_id=payload.product_id, variant_id=payload.variant_id)
    db.add(w)
    db.commit()
    return {"id": w.id, "product_id": w.product_id}


@router.delete("/wishlist/{product_id}")
def remove_wishlist(product_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(Wishlist).filter(Wishlist.user_id == user.id, Wishlist.product_id == product_id).first()
    if row:
        db.delete(row)
        db.commit()
    return {"message": "Removed from wishlist."}


# Checkout & Payment Verification
class CheckoutAddressIn(BaseModel):
    line1: str = Field(min_length=3, max_length=255)
    line2: Optional[str] = None
    landmark: Optional[str] = None
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    pin_code: str = Field(min_length=4, max_length=12)
    country: str = "India"


class CheckoutIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=150)
    customer_phone: str = Field(min_length=8, max_length=20)
    email: EmailStr
    shipping_address: CheckoutAddressIn
    delivery_instructions: Optional[str] = None
    payment_method: str = Field(pattern="^(razorpay|cod|whatsapp)$")
    coupon_code: Optional[str] = None
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


def _generate_order_number() -> str:
    stamp = datetime.now(timezone.utc).strftime("%y%m%d")
    return f"SHU-{stamp}-{secrets.token_hex(3).upper()}"


def _serialize_order(order: Order) -> Dict[str, Any]:
    return {
        "id": order.id,
        "order_number": order.order_number,
        "customer_name": order.customer_name,
        "customer_phone": order.customer_phone,
        "guest_email": order.guest_email,
        "shipping_address": order.shipping_address,
        "delivery_instructions": order.delivery_instructions,
        "status": order.status,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "subtotal_paise": order.subtotal_paise,
        "discount_paise": order.discount_paise,
        "shipping_paise": order.shipping_paise,
        "tax_paise": order.tax_paise,
        "total_paise": order.total_paise,
        "coupon_code": order.coupon_code,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "items": [
            {
                "id": it.id,
                "product_id": it.product_id,
                "variant_id": it.variant_id,
                "product_name": it.product_name,
                "sku": it.sku,
                "size": it.size,
                "colour_name": it.colour_name,
                "image_url": it.image_url,
                "unit_price_paise": it.unit_price_paise,
                "quantity": it.quantity,
                "line_total_paise": it.line_total_paise,
            }
            for it in (order.items or [])
        ],
        "shipments": [
            {
                "carrier": s.carrier,
                "tracking_number": s.tracking_number,
                "tracking_url": s.tracking_url,
                "status": s.status,
                "shipped_at": s.shipped_at.isoformat() if s.shipped_at else None,
                "delivered_at": s.delivered_at.isoformat() if s.delivered_at else None,
            }
            for s in (order.shipments or [])
        ],
    }


@router.post("/checkout", status_code=201)
def create_checkout_order(
    payload: CheckoutIn,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if payload.idempotency_key:
        existing_order = (
            db.query(Order)
            .options(joinedload(Order.items), joinedload(Order.payments), joinedload(Order.shipments))
            .filter(Order.idempotency_key == payload.idempotency_key)
            .first()
        )
        if existing_order:
            pay = existing_order.payments[0] if existing_order.payments else None
            return {
                "order": _serialize_order(existing_order),
                "razorpay": (
                    {
                        "mode": settings.RAZORPAY_MODE,
                        "key_id": settings.RAZORPAY_KEY_ID,
                        "order_id": pay.gateway_order_id,
                        "amount_paise": pay.amount_paise,
                        "currency": "INR",
                    }
                    if pay and existing_order.payment_method == "razorpay"
                    else None
                ),
            }

    if payload.payment_method == "cod" and not bool(get_setting(db, "cod_enabled", True)):
        raise HTTPException(status_code=400, detail="Cash on Delivery is currently disabled.")

    cart = _get_or_create_cart(db, user, x_session_token)
    active_cart_items = [ci for ci in (cart.items or []) if not ci.saved_for_later]
    if not active_cart_items:
        raise HTTPException(status_code=400, detail="Your shopping bag is empty.")

    subtotal_paise = 0
    tax_paise = 0
    for ci in active_cart_items:
        line_total = ci.variant.selling_price_paise * ci.quantity
        subtotal_paise += line_total
        tax_paise += int(round(line_total * (ci.product.tax_rate_bps / 10000.0)))

    coupon = None
    discount_paise = 0
    code = payload.coupon_code or cart.coupon_code
    if code:
        coupon = _validate_coupon(db, code, subtotal_paise)
        discount_paise = _calculate_discount_paise(coupon, subtotal_paise)

    shipping_charge = int(get_setting(db, "shipping_charge_paise", 9900))
    free_threshold = int(get_setting(db, "free_shipping_threshold_paise", 199900))
    net = max(0, subtotal_paise - discount_paise)
    shipping_paise = 0 if net >= free_threshold else shipping_charge
    total_paise = net + shipping_paise + tax_paise

    initial_status = "Confirmed" if payload.payment_method == "cod" else "Pending Payment"
    initial_payment_status = "cod_pending" if payload.payment_method == "cod" else "pending"

    order = Order(
        order_number=_generate_order_number(),
        user_id=user.id if user else None,
        guest_email=payload.email.lower().strip(),
        customer_name=payload.customer_name.strip(),
        customer_phone=payload.customer_phone.strip(),
        shipping_address=payload.shipping_address.model_dump(),
        delivery_instructions=payload.delivery_instructions,
        status=initial_status,
        payment_method=payload.payment_method,
        payment_status=initial_payment_status,
        subtotal_paise=subtotal_paise,
        discount_paise=discount_paise,
        shipping_paise=shipping_paise,
        tax_paise=tax_paise,
        total_paise=total_paise,
        coupon_id=coupon.id if coupon else None,
        coupon_code=coupon.code if coupon else None,
        idempotency_key=payload.idempotency_key,
    )
    db.add(order)
    db.flush()

    # Reserve stock transactionally for every item
    for ci in active_cart_items:
        variant = reserve_stock_for_order(db, ci.variant_id, ci.quantity, order.id)
        imgs = sorted(ci.product.images or [], key=lambda i: (not i.is_primary, i.display_order))
        line_total = variant.selling_price_paise * ci.quantity
        line_tax = int(round(line_total * (ci.product.tax_rate_bps / 10000.0)))
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=ci.product_id,
                variant_id=variant.id,
                product_name=ci.product.name,
                sku=variant.sku,
                size=variant.size,
                colour_name=variant.colour_name,
                image_url=imgs[0].url if imgs else None,
                unit_price_paise=variant.selling_price_paise,
                quantity=ci.quantity,
                line_total_paise=line_total,
                tax_paise=line_tax,
            )
        )
        # For COD orders, immediately convert reservation to permanent deduction
        if payload.payment_method == "cod":
            finalize_reserved_stock(db, variant.id, ci.quantity, order.id)
            ci.product.sales_count = (ci.product.sales_count or 0) + ci.quantity

    if coupon:
        coupon.usage_count = (coupon.usage_count or 0) + 1

    razorpay_payload = None
    if payload.payment_method == "razorpay":
        gw_order_id = f"order_{secrets.token_hex(8)}"
        payment = Payment(
            order_id=order.id,
            gateway="razorpay",
            gateway_order_id=gw_order_id,
            amount_paise=total_paise,
            currency="INR",
            status="created",
            raw_metadata={"mode": settings.RAZORPAY_MODE},
        )
        db.add(payment)
        razorpay_payload = {
            "mode": settings.RAZORPAY_MODE,
            "key_id": settings.RAZORPAY_KEY_ID,
            "order_id": gw_order_id,
            "amount_paise": total_paise,
            "currency": "INR",
        }
    else:
        db.add(
            Payment(
                order_id=order.id,
                gateway=payload.payment_method,
                amount_paise=total_paise,
                currency="INR",
                status="pending",
            )
        )

    # Record purchase analytics event for COD immediately (Razorpay records upon verification)
    if payload.payment_method == "cod":
        db.add(
            AnalyticsEvent(
                event_type="purchase",
                user_id=user.id if user else None,
                session_id=x_session_token,
                event_metadata={"order_number": order.order_number, "total_paise": total_paise, "method": "cod"},
            )
        )

    # Clear active cart items
    for ci in active_cart_items:
        db.delete(ci)
    cart.coupon_code = None

    db.commit()
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.shipments))
        .filter(Order.id == order.id)
        .first()
    )
    return {"order": _serialize_order(order), "razorpay": razorpay_payload}


class RazorpayVerifyIn(BaseModel):
    order_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    method: Optional[str] = "upi"


def _confirm_order_payment_idempotent(
    db: Session,
    order: Order,
    payment: Payment,
    gateway_payment_id: str,
    signature: str,
    method: Optional[str] = None,
) -> Order:
    if payment.status == "captured" and order.payment_status == "paid":
        return order

    payment.gateway_payment_id = gateway_payment_id
    payment.gateway_signature = signature
    payment.method = method or payment.method
    payment.status = "captured"
    payment.verified_at = datetime.now(timezone.utc)

    order.payment_status = "paid"
    if order.status == "Pending Payment":
        order.status = "Confirmed"

    for item in order.items:
        if item.variant_id:
            finalize_reserved_stock(db, item.variant_id, item.quantity, order.id)
        if item.product_id:
            prod = db.query(Product).filter(Product.id == item.product_id).first()
            if prod:
                prod.sales_count = (prod.sales_count or 0) + item.quantity

    db.add(
        AnalyticsEvent(
            event_type="purchase",
            user_id=order.user_id,
            event_metadata={"order_number": order.order_number, "total_paise": order.total_paise, "method": "razorpay"},
        )
    )
    db.commit()
    return order


@router.post("/payments/razorpay/verify")
def verify_razorpay_payment(payload: RazorpayVerifyIn, db: Session = Depends(get_db)):
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.payments), joinedload(Order.shipments))
        .filter(Order.id == payload.order_id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    payment = next((p for p in order.payments if p.gateway_order_id == payload.razorpay_order_id), None)
    if not payment:
        raise HTTPException(status_code=400, detail="Payment record does not match order.")

    expected = hmac.new(
        settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
        f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected, payload.razorpay_signature):
        payment.status = "failed"
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid Razorpay payment signature.")

    _confirm_order_payment_idempotent(
        db, order, payment, payload.razorpay_payment_id, payload.razorpay_signature, payload.method
    )
    return {"verified": True, "order": _serialize_order(order)}


@router.post("/payments/razorpay/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    body = await request.body()
    if not x_razorpay_signature:
        raise HTTPException(status_code=400, detail="Missing webhook signature header.")

    expected = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode("utf-8"),
        body,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected, x_razorpay_signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature.")

    data = await request.json()
    event = data.get("event")
    if event == "payment.captured":
        entity = data.get("payload", {}).get("payment", {}).get("entity", {})
        gw_order_id = entity.get("order_id")
        gw_pay_id = entity.get("id")
        payment = db.query(Payment).filter(Payment.gateway_order_id == gw_order_id).first()
        if payment:
            order = (
                db.query(Order)
                .options(joinedload(Order.items), joinedload(Order.payments), joinedload(Order.shipments))
                .filter(Order.id == payment.order_id)
                .first()
            )
            if order:
                _confirm_order_payment_idempotent(
                    db, order, payment, gw_pay_id, x_razorpay_signature, entity.get("method")
                )
    return {"received": True}


@router.get("/orders")
def list_my_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.shipments))
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return [_serialize_order(o) for o in orders]


@router.get("/orders/track/{order_number}")
def track_order(order_number: str, email: Optional[str] = None, db: Session = Depends(get_db)):
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.shipments))
        .filter(Order.order_number == order_number.strip().upper())
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if email and order.guest_email and order.guest_email.lower() != email.strip().lower():
        raise HTTPException(status_code=404, detail="Order not found for provided email.")
    return _serialize_order(order)


class CancelOrderIn(BaseModel):
    reason: Optional[str] = "Cancelled by customer"


@router.post("/orders/{order_id}/cancel")
def cancel_my_order(
    order_id: str,
    payload: CancelOrderIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == order_id, Order.user_id == user.id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if order.status not in ("Pending Payment", "Confirmed", "Processing"):
        raise HTTPException(status_code=400, detail=f"Orders in '{order.status}' status cannot be self-cancelled.")

    was_deducted = order.status in ("Confirmed", "Processing")
    for item in order.items:
        if item.variant_id:
            restore_stock_on_cancellation(db, item.variant_id, item.quantity, order.id, was_deducted, actor_id=user.id)

    order.status = "Cancelled"
    order.cancelled_reason = payload.reason
    db.commit()
    return _serialize_order(order)
