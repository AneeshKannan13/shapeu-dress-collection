import uuid
from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.core.database import Base


def gen_uuid() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# 1. Users
class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    email = Column(String(255), unique=True, nullable=False, index=True)
    phone = Column(String(20), unique=True, nullable=True, index=True)
    password_hash = Column(String(255), nullable=True)
    full_name = Column(String(150), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    is_email_verified = Column(Boolean, default=False, nullable=False)
    is_phone_verified = Column(Boolean, default=False, nullable=False)
    oauth_provider = Column(String(40), nullable=True)
    oauth_subject = Column(String(255), nullable=True)
    mfa_enabled = Column(Boolean, default=False, nullable=False)
    mfa_secret = Column(String(128), nullable=True)
    preferred_language = Column(String(8), default="en", nullable=False)
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user_roles = relationship("UserRole", foreign_keys="UserRole.user_id", back_populates="user", cascade="all, delete-orphan")
    customer_profile = relationship("CustomerProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    vendor_profile = relationship("VendorProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    addresses = relationship("Address", back_populates="user", cascade="all, delete-orphan")
    colour_profile = relationship("CustomerColourProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")

    @property
    def role_names(self):
        return [ur.role.name for ur in self.user_roles if ur.role]


# 2. Roles
class Role(Base):
    __tablename__ = "roles"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String(60), unique=True, nullable=False)
    description = Column(Text, nullable=True)
    permissions = Column(JSON, default=list, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


# 3. User Roles
class UserRole(Base):
    __tablename__ = "user_roles"
    __table_args__ = (UniqueConstraint("user_id", "role_id", name="uq_user_role"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role_id = Column(String(36), ForeignKey("roles.id", ondelete="CASCADE"), nullable=False)
    assigned_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", foreign_keys=[user_id], back_populates="user_roles")
    role = relationship("Role")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(512), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token_hash = Column(String(128), unique=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


# 4. Customer Profiles
class CustomerProfile(Base):
    __tablename__ = "customer_profiles"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    date_of_birth = Column(Date, nullable=True)
    preferred_sizes = Column(JSON, default=list, nullable=False)
    marketing_opt_in = Column(Boolean, default=False, nullable=False)
    analytics_consent = Column(Boolean, default=False, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="customer_profile")


# 5. Addresses
class Address(Base):
    __tablename__ = "addresses"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String(50), default="Home", nullable=False)
    recipient_name = Column(String(150), nullable=False)
    phone = Column(String(20), nullable=False)
    line1 = Column(String(255), nullable=False)
    line2 = Column(String(255), nullable=True)
    landmark = Column(String(255), nullable=True)
    city = Column(String(100), nullable=False)
    state = Column(String(100), nullable=False)
    pin_code = Column(String(12), nullable=False)
    country = Column(String(60), default="India", nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="addresses")


# 6. Categories
class Category(Base):
    __tablename__ = "categories"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String(120), nullable=False)
    name_ta = Column(String(180), nullable=True)
    slug = Column(String(140), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    parent_id = Column(String(36), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    show_on_homepage = Column(Boolean, default=True, nullable=False)
    seo_title = Column(String(180), nullable=True)
    seo_description = Column(String(320), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# 7. Collections
class Collection(Base):
    __tablename__ = "collections"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String(140), nullable=False)
    name_ta = Column(String(200), nullable=True)
    slug = Column(String(160), unique=True, nullable=False, index=True)
    collection_type = Column(String(40), default="featured", nullable=False)
    description = Column(Text, nullable=True)
    banner_image_url = Column(String(500), nullable=True)
    is_featured = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    display_order = Column(Integer, default=0, nullable=False)
    starts_at = Column(DateTime(timezone=True), nullable=True)
    ends_at = Column(DateTime(timezone=True), nullable=True)
    seo_title = Column(String(180), nullable=True)
    seo_description = Column(String(320), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# 12. Size Charts
class SizeChart(Base):
    __tablename__ = "size_charts"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String(120), unique=True, nullable=False)
    unit = Column(String(16), default="inches", nullable=False)
    columns = Column(JSON, default=list, nullable=False)
    rows = Column(JSON, default=list, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# 8. Products
class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("mrp_paise >= 0", name="ck_product_mrp"),
        CheckConstraint("selling_price_paise >= 0", name="ck_product_selling"),
    )

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String(200), nullable=False)
    name_ta = Column(String(260), nullable=True)
    slug = Column(String(220), unique=True, nullable=False, index=True)
    sku = Column(String(80), unique=True, nullable=False)
    brand = Column(String(100), default="SHAPE U", nullable=False)
    category_id = Column(String(36), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True, index=True)
    collection_id = Column(String(36), ForeignKey("collections.id", ondelete="SET NULL"), nullable=True, index=True)
    size_chart_id = Column(String(36), ForeignKey("size_charts.id", ondelete="SET NULL"), nullable=True)
    short_description = Column(Text, nullable=True)
    detailed_description = Column(Text, nullable=True)
    fabric = Column(String(120), nullable=True)
    pattern = Column(String(120), nullable=True)
    fit = Column(String(80), nullable=True)
    sleeve_type = Column(String(80), nullable=True)
    neck_type = Column(String(80), nullable=True)
    occasion = Column(String(120), nullable=True)
    wash_care = Column(Text, nullable=True)
    mrp_paise = Column(Integer, nullable=False)
    selling_price_paise = Column(Integer, nullable=False, index=True)
    cost_price_paise = Column(Integer, nullable=True)
    tax_rate_bps = Column(Integer, default=500, nullable=False)
    weight_grams = Column(Integer, default=350, nullable=False)
    shipping_details = Column(Text, nullable=True)
    return_eligible = Column(Boolean, default=True, nullable=False)
    return_window_days = Column(Integer, default=7, nullable=False)
    is_featured = Column(Boolean, default=False, nullable=False)
    is_new_arrival = Column(Boolean, default=True, nullable=False)
    ai_recommendations_enabled = Column(Boolean, default=True, nullable=False)
    virtual_tryon_enabled = Column(Boolean, default=True, nullable=False)
    tryon_approved = Column(Boolean, default=True, nullable=False)
    fashn_category = Column(String(32), default="auto", nullable=False)  # auto | tops | bottoms | one-pieces
    garment_photo_type = Column(String(24), default="auto", nullable=False)  # auto | flat-lay | model
    status = Column(String(30), default="draft", nullable=False, index=True)
    supplier_name = Column(String(150), nullable=True)
    vendor_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    seo_title = Column(String(180), nullable=True)
    seo_description = Column(String(320), nullable=True)
    view_count = Column(Integer, default=0, nullable=False)
    sales_count = Column(Integer, default=0, nullable=False)
    average_rating = Column(Numeric(3, 2), default=Decimal("0.00"), nullable=False)
    review_count = Column(Integer, default=0, nullable=False)
    is_demo_data = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    category = relationship("Category")
    collection = relationship("Collection")
    size_chart = relationship("SizeChart")
    vendor = relationship("User", foreign_keys=[vendor_id])
    variants = relationship("ProductVariant", back_populates="product", cascade="all, delete-orphan")
    images = relationship("ProductImage", back_populates="product", order_by="ProductImage.display_order", cascade="all, delete-orphan")
    videos = relationship("ProductVideo", back_populates="product", order_by="ProductVideo.display_order", cascade="all, delete-orphan")
    ai_analyses = relationship("AIColourAnalysis", back_populates="product", cascade="all, delete-orphan")
    ai_recommendations = relationship("ProductColourRecommendation", back_populates="product", cascade="all, delete-orphan")


# 9. Product Variants
class ProductVariant(Base):
    __tablename__ = "product_variants"
    __table_args__ = (
        UniqueConstraint("product_id", "size", "colour_name", name="uq_variant_prod_size_colour"),
        CheckConstraint("stock_quantity >= 0", name="ck_variant_stock"),
        CheckConstraint("reserved_quantity >= 0", name="ck_variant_reserved"),
    )

    id = Column(String(36), primary_key=True, default=gen_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    sku = Column(String(100), unique=True, nullable=False)
    size = Column(String(30), nullable=False, index=True)
    colour_name = Column(String(80), nullable=False, index=True)
    colour_hex = Column(String(16), nullable=True)
    mrp_paise = Column(Integer, nullable=False)
    selling_price_paise = Column(Integer, nullable=False)
    cost_price_paise = Column(Integer, nullable=True)
    stock_quantity = Column(Integer, default=0, nullable=False)
    reserved_quantity = Column(Integer, default=0, nullable=False)
    low_stock_threshold = Column(Integer, default=5, nullable=False)
    is_available = Column(Boolean, default=True, nullable=False)
    garment_image_url = Column(String(600), nullable=True)
    ai_colour_palette = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    product = relationship("Product", back_populates="variants")

    @property
    def available_stock(self) -> int:
        return max(0, (self.stock_quantity or 0) - (self.reserved_quantity or 0))


# 10. Product Images
class ProductImage(Base):
    __tablename__ = "product_images"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    url = Column(String(600), nullable=False)
    storage_key = Column(String(400), nullable=True)
    alt_text = Column(String(255), nullable=True)
    view_type = Column(String(30), default="front", nullable=False)
    colour_name = Column(String(80), nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    is_primary = Column(Boolean, default=False, nullable=False)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    product = relationship("Product", back_populates="images")


# 11. Product Videos
class ProductVideo(Base):
    __tablename__ = "product_videos"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    url = Column(String(600), nullable=False)
    storage_key = Column(String(400), nullable=True)
    poster_url = Column(String(600), nullable=True)
    title = Column(String(180), nullable=True)
    duration_seconds = Column(Integer, nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    product = relationship("Product", back_populates="videos")


# 13. Inventory Transactions
class InventoryTransaction(Base):
    __tablename__ = "inventory_transactions"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="CASCADE"), nullable=False, index=True)
    transaction_type = Column(String(40), nullable=False)
    quantity_delta = Column(Integer, nullable=False)
    stock_after = Column(Integer, nullable=False)
    reference_type = Column(String(40), nullable=True)
    reference_id = Column(String(64), nullable=True)
    supplier_name = Column(String(150), nullable=True)
    unit_cost_paise = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    performed_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


# 14. Shopping Carts
class ShoppingCart(Base):
    __tablename__ = "shopping_carts"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    session_token = Column(String(128), unique=True, nullable=True)
    coupon_code = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    items = relationship("CartItem", back_populates="cart", cascade="all, delete-orphan")


# 15. Cart Items
class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (UniqueConstraint("cart_id", "variant_id", "saved_for_later", name="uq_cart_variant_saved"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    cart_id = Column(String(36), ForeignKey("shopping_carts.id", ondelete="CASCADE"), nullable=False)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="CASCADE"), nullable=False)
    quantity = Column(Integer, nullable=False)
    saved_for_later = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    cart = relationship("ShoppingCart", back_populates="items")
    product = relationship("Product")
    variant = relationship("ProductVariant")


# 16. Wishlists
class Wishlist(Base):
    __tablename__ = "wishlists"
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_wishlist_user_prod"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    product = relationship("Product")


# 22. Coupons
class Coupon(Base):
    __tablename__ = "coupons"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    code = Column(String(50), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)
    discount_type = Column(String(20), nullable=False)  # percentage | fixed
    discount_value = Column(Integer, nullable=False)
    max_discount_paise = Column(Integer, nullable=True)
    min_purchase_paise = Column(Integer, default=0, nullable=False)
    usage_limit = Column(Integer, nullable=True)
    usage_count = Column(Integer, default=0, nullable=False)
    per_user_limit = Column(Integer, default=1, nullable=False)
    starts_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# 17. Orders
class Order(Base):
    __tablename__ = "orders"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    order_number = Column(String(40), unique=True, nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    guest_email = Column(String(255), nullable=True)
    customer_name = Column(String(150), nullable=False)
    customer_phone = Column(String(20), nullable=False)
    shipping_address = Column(JSON, nullable=False)
    delivery_instructions = Column(Text, nullable=True)
    status = Column(String(32), default="Pending Payment", nullable=False, index=True)
    payment_method = Column(String(32), nullable=False)
    payment_status = Column(String(32), default="pending", nullable=False)
    subtotal_paise = Column(Integer, nullable=False)
    discount_paise = Column(Integer, default=0, nullable=False)
    shipping_paise = Column(Integer, default=0, nullable=False)
    tax_paise = Column(Integer, default=0, nullable=False)
    total_paise = Column(Integer, nullable=False)
    coupon_id = Column(String(36), ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True)
    coupon_code = Column(String(50), nullable=True)
    idempotency_key = Column(String(128), unique=True, nullable=True)
    internal_notes = Column(Text, nullable=True)
    cancelled_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="order", cascade="all, delete-orphan")
    shipments = relationship("Shipment", back_populates="order", cascade="all, delete-orphan")
    refunds = relationship("Refund", back_populates="order", cascade="all, delete-orphan")


# 18. Order Items
class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    product_name = Column(String(200), nullable=False)
    sku = Column(String(100), nullable=False)
    size = Column(String(30), nullable=False)
    colour_name = Column(String(80), nullable=False)
    image_url = Column(String(600), nullable=True)
    unit_price_paise = Column(Integer, nullable=False)
    quantity = Column(Integer, nullable=False)
    line_total_paise = Column(Integer, nullable=False)
    tax_paise = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    order = relationship("Order", back_populates="items")


# 19. Payments
class Payment(Base):
    __tablename__ = "payments"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    gateway = Column(String(40), default="razorpay", nullable=False)
    gateway_order_id = Column(String(120), unique=True, nullable=True)
    gateway_payment_id = Column(String(120), unique=True, nullable=True)
    gateway_signature = Column(String(255), nullable=True)
    amount_paise = Column(Integer, nullable=False)
    currency = Column(String(8), default="INR", nullable=False)
    method = Column(String(40), nullable=True)
    status = Column(String(32), default="created", nullable=False)
    raw_metadata = Column(JSON, nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    order = relationship("Order", back_populates="payments")


# 20. Shipments
class Shipment(Base):
    __tablename__ = "shipments"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    carrier = Column(String(100), nullable=True)
    tracking_number = Column(String(120), nullable=True)
    tracking_url = Column(String(500), nullable=True)
    status = Column(String(40), default="pending", nullable=False)
    shipped_at = Column(DateTime(timezone=True), nullable=True)
    delivered_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    order = relationship("Order", back_populates="shipments")


# 21. Refunds
class Refund(Base):
    __tablename__ = "refunds"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    payment_id = Column(String(36), ForeignKey("payments.id", ondelete="SET NULL"), nullable=True)
    gateway_refund_id = Column(String(120), nullable=True)
    amount_paise = Column(Integer, nullable=False)
    reason = Column(Text, nullable=True)
    status = Column(String(32), default="requested", nullable=False)
    processed_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    order = relationship("Order", back_populates="refunds")


# 23. Reviews
class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (
        UniqueConstraint("product_id", "user_id", name="uq_review_prod_user"),
        CheckConstraint("rating >= 1 AND rating <= 5", name="ck_review_rating"),
    )

    id = Column(String(36), primary_key=True, default=gen_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True)
    rating = Column(Integer, nullable=False)
    title = Column(String(180), nullable=True)
    comment = Column(Text, nullable=True)
    is_verified_purchase = Column(Boolean, default=False, nullable=False)
    is_approved = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User")


# 24. AI Colour Analyses
class AIColourAnalysis(Base):
    __tablename__ = "ai_colour_analyses"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    source_image_url = Column(String(600), nullable=True)
    dominant_colour_name = Column(String(80), nullable=False)
    dominant_hex = Column(String(16), nullable=False)
    dominant_lab = Column(JSON, nullable=False)
    dominant_hsv = Column(JSON, nullable=False)
    colour_temperature = Column(String(24), nullable=False)
    palette = Column(JSON, default=list, nullable=False)
    confidence_score = Column(Numeric(4, 3), default=Decimal("0.000"), nullable=False)
    segmentation_coverage = Column(Numeric(4, 3), default=Decimal("0.000"), nullable=False)
    requires_manual_review = Column(Boolean, default=False, nullable=False)
    review_reason = Column(Text, nullable=True)
    approval_status = Column(String(24), default="pending", nullable=False)
    manual_overrides = Column(JSON, nullable=True)
    reviewed_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    model_version = Column(String(40), default="shapeu-cv-1.0", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    product = relationship("Product", back_populates="ai_analyses")
    recommendation = relationship("ProductColourRecommendation", back_populates="analysis", uselist=False, cascade="all, delete-orphan")


# 25. Customer Colour Profiles
class CustomerColourProfile(Base):
    __tablename__ = "customer_colour_profiles"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=True)
    session_token = Column(String(128), unique=True, nullable=True)
    skin_tone = Column(String(32), nullable=False)
    monk_skin_tone = Column(Integer, nullable=True)
    undertone = Column(String(24), nullable=False)
    contrast_preference = Column(String(32), default="Balanced", nullable=False)
    favourite_colours = Column(JSON, default=list, nullable=False)
    preferred_styles = Column(JSON, default=list, nullable=False)
    source_method = Column(String(24), default="manual", nullable=False)
    confidence_level = Column(String(32), default="medium", nullable=True)
    customer_overridden = Column(Boolean, default=False, nullable=False)
    consent_saved = Column(Boolean, default=True, nullable=False)
    lighting_note = Column(Text, nullable=True)
    recommended_palette = Column(JSON, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="colour_profile")


# 26. Product Colour Recommendations
class ProductColourRecommendation(Base):
    __tablename__ = "product_colour_recommendations"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    analysis_id = Column(String(36), ForeignKey("ai_colour_analyses.id", ondelete="CASCADE"), nullable=False)
    recommended_undertones = Column(JSON, default=list, nullable=False)
    skin_tone_guidance = Column(JSON, default=dict, nullable=False)
    contrast_tags = Column(JSON, default=list, nullable=False)
    styling_explanation = Column(Text, nullable=False)
    jewellery_colours = Column(JSON, default=list, nullable=False)
    footwear_colours = Column(JSON, default=list, nullable=False)
    accessory_colours = Column(JSON, default=list, nullable=False)
    suggested_occasions = Column(JSON, default=list, nullable=False)
    is_enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    product = relationship("Product", back_populates="ai_recommendations")
    analysis = relationship("AIColourAnalysis", back_populates="recommendation")


# 27. AI Processing Jobs
class AIProcessingJob(Base):
    __tablename__ = "ai_processing_jobs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    image_url = Column(String(600), nullable=False)
    status = Column(String(24), default="queued", nullable=False, index=True)
    attempts = Column(Integer, default=0, nullable=False)
    error_message = Column(Text, nullable=True)
    result_analysis_id = Column(String(36), ForeignKey("ai_colour_analyses.id", ondelete="SET NULL"), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


# 28. Website Settings
class WebsiteSetting(Base):
    __tablename__ = "website_settings"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    key = Column(String(120), unique=True, nullable=False, index=True)
    value = Column(JSON, nullable=False)
    description = Column(Text, nullable=True)
    updated_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class MarketingItem(Base):
    __tablename__ = "marketing_items"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    item_type = Column(String(32), nullable=False, index=True)  # announcement, hero_banner, instagram
    title = Column(String(200), nullable=True)
    title_ta = Column(String(260), nullable=True)
    subtitle = Column(Text, nullable=True)
    image_url = Column(String(600), nullable=True)
    link_url = Column(String(600), nullable=True)
    cta_label = Column(String(80), nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# 29. Analytics Events
class AnalyticsEvent(Base):
    __tablename__ = "analytics_events"
    __table_args__ = (Index("idx_analytics_type_created", "event_type", "created_at"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    event_type = Column(String(60), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    session_id = Column(String(128), nullable=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True)
    category_id = Column(String(36), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    event_metadata = Column("metadata", JSON, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


# 30. Admin Audit Logs
class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    actor_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action = Column(String(100), nullable=False)
    resource_type = Column(String(80), nullable=False)
    resource_id = Column(String(64), nullable=True)
    changes = Column(JSON, nullable=True)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(512), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


# 31. Virtual Try-On Sessions (Ephemeral & Consent-Gated)
class VirtualTryOnSession(Base):
    __tablename__ = "virtual_tryon_sessions"
    __table_args__ = (
        Index("idx_tryon_user_created", "user_id", "created_at"),
        Index("idx_tryon_sess_created", "session_token", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    session_token = Column(String(128), nullable=True, index=True)
    ip_hash = Column(String(64), nullable=True, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    colour_name = Column(String(80), nullable=True)
    fashn_prediction_id = Column(String(128), nullable=True, index=True)
    status = Column(String(32), default="queued", nullable=False, index=True)
    model_name = Column(String(40), default="tryon-v1.6", nullable=False)
    generation_mode = Column(String(24), default="balanced", nullable=False)
    garment_category = Column(String(32), default="auto", nullable=False)
    garment_photo_type = Column(String(24), default="auto", nullable=False)
    garment_image_url = Column(String(600), nullable=True)
    input_hash = Column(String(64), nullable=True, index=True)
    result_image_url = Column(Text, nullable=True)
    result_saved_privately = Column(Boolean, default=False, nullable=False)
    consent_confirmed = Column(Boolean, default=True, nullable=False)
    credits_used = Column(Integer, default=0, nullable=False)
    duration_ms = Column(Integer, nullable=True)
    error_code = Column(String(80), nullable=True)
    error_message = Column(Text, nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    product = relationship("Product")
    variant = relationship("ProductVariant")


# 32. AI Usage & Spending Logs (Never stores customer photographs or API keys)
class AIUsageLog(Base):
    __tablename__ = "ai_usage_logs"
    __table_args__ = (Index("idx_ai_usage_action_created", "action_type", "created_at"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tryon_session_id = Column(String(36), ForeignKey("virtual_tryon_sessions.id", ondelete="SET NULL"), nullable=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    anon_session_token = Column(String(128), nullable=True)
    action_type = Column(String(32), nullable=False)  # try_on | colour_analyse
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    colour_name = Column(String(80), nullable=True)
    model_name = Column(String(40), nullable=True)
    status = Column(String(32), nullable=False)  # started | completed | failed | cancelled | blocked
    duration_ms = Column(Integer, nullable=True)
    credits_used = Column(Integer, default=0, nullable=False)
    estimated_cost_usd = Column(Numeric(10, 4), default=Decimal("0.0000"), nullable=False)
    error_code = Column(String(80), nullable=True)
    non_sensitive_error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


# 33. Vendor Partner Profiles
class VendorProfile(Base):
    __tablename__ = "vendor_profiles"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    store_name = Column(String(180), nullable=False)
    contact_phone = Column(String(20), nullable=True)
    city = Column(String(100), nullable=True)
    state = Column(String(100), nullable=True)
    gst_number = Column(String(40), nullable=True)
    status = Column(String(30), default="active", nullable=False, index=True)  # active | pending | suspended
    is_verified = Column(Boolean, default=True, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="vendor_profile")
