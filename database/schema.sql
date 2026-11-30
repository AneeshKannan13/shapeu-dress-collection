-- =============================================================================
-- SHAPE U – Dress Collection | Production PostgreSQL Schema
-- All monetary values stored in integer minor units (INR paise: 100 paise = ₹1)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. USERS
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(20) UNIQUE,
    password_hash VARCHAR(255),
    full_name VARCHAR(150) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    oauth_provider VARCHAR(40),
    oauth_subject VARCHAR(255),
    mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secret VARCHAR(128),
    preferred_language VARCHAR(8) NOT NULL DEFAULT 'en',
    last_login_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);

-- 2. ROLES
CREATE TABLE IF NOT EXISTS roles (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE,
    description TEXT,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. USER_ROLES
CREATE TABLE IF NOT EXISTS user_roles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id VARCHAR(36) NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_by VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, role_id)
);
CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);

-- Refresh & Password Reset Tokens
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    ip_address VARCHAR(64),
    user_agent VARCHAR(512),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. CUSTOMER_PROFILES
CREATE TABLE IF NOT EXISTS customer_profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    date_of_birth DATE,
    preferred_sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
    marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
    analytics_consent BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ADDRESSES
CREATE TABLE IF NOT EXISTS addresses (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(50) NOT NULL DEFAULT 'Home',
    recipient_name VARCHAR(150) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    line1 VARCHAR(255) NOT NULL,
    line2 VARCHAR(255),
    landmark VARCHAR(255),
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    pin_code VARCHAR(12) NOT NULL,
    country VARCHAR(60) NOT NULL DEFAULT 'India',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses(user_id);

-- 6. CATEGORIES
CREATE TABLE IF NOT EXISTS categories (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    name_ta VARCHAR(180),
    slug VARCHAR(140) NOT NULL UNIQUE,
    description TEXT,
    image_url VARCHAR(500),
    parent_id VARCHAR(36) REFERENCES categories(id) ON DELETE SET NULL,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    show_on_homepage BOOLEAN NOT NULL DEFAULT TRUE,
    seo_title VARCHAR(180),
    seo_description VARCHAR(320),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);

-- 7. COLLECTIONS
CREATE TABLE IF NOT EXISTS collections (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(140) NOT NULL,
    name_ta VARCHAR(200),
    slug VARCHAR(160) NOT NULL UNIQUE,
    collection_type VARCHAR(40) NOT NULL DEFAULT 'featured', -- seasonal, festive, featured, custom
    description TEXT,
    banner_image_url VARCHAR(500),
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    display_order INTEGER NOT NULL DEFAULT 0,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    seo_title VARCHAR(180),
    seo_description VARCHAR(320),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_collections_slug ON collections(slug);

-- 12. SIZE_CHARTS (referenced by products)
CREATE TABLE IF NOT EXISTS size_charts (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    unit VARCHAR(16) NOT NULL DEFAULT 'inches',
    columns JSONB NOT NULL DEFAULT '[]'::jsonb,
    rows JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. PRODUCTS
CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    name_ta VARCHAR(260),
    slug VARCHAR(220) NOT NULL UNIQUE,
    sku VARCHAR(80) NOT NULL UNIQUE,
    brand VARCHAR(100) NOT NULL DEFAULT 'SHAPE U',
    category_id VARCHAR(36) REFERENCES categories(id) ON DELETE SET NULL,
    collection_id VARCHAR(36) REFERENCES collections(id) ON DELETE SET NULL,
    size_chart_id VARCHAR(36) REFERENCES size_charts(id) ON DELETE SET NULL,
    short_description TEXT,
    detailed_description TEXT,
    fabric VARCHAR(120),
    pattern VARCHAR(120),
    fit VARCHAR(80),
    sleeve_type VARCHAR(80),
    neck_type VARCHAR(80),
    occasion VARCHAR(120),
    wash_care TEXT,
    mrp_paise INTEGER NOT NULL CHECK (mrp_paise >= 0),
    selling_price_paise INTEGER NOT NULL CHECK (selling_price_paise >= 0),
    cost_price_paise INTEGER CHECK (cost_price_paise >= 0),
    tax_rate_bps INTEGER NOT NULL DEFAULT 500 CHECK (tax_rate_bps >= 0), -- 500 = 5.00% GST
    weight_grams INTEGER NOT NULL DEFAULT 350,
    shipping_details TEXT,
    return_eligible BOOLEAN NOT NULL DEFAULT TRUE,
    return_window_days INTEGER NOT NULL DEFAULT 7,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_new_arrival BOOLEAN NOT NULL DEFAULT TRUE,
    ai_recommendations_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    status VARCHAR(30) NOT NULL DEFAULT 'draft', -- draft, published, archived
    supplier_name VARCHAR(150),
    seo_title VARCHAR(180),
    seo_description VARCHAR(320),
    view_count INTEGER NOT NULL DEFAULT 0,
    sales_count INTEGER NOT NULL DEFAULT 0,
    average_rating NUMERIC(3, 2) NOT NULL DEFAULT 0.00,
    review_count INTEGER NOT NULL DEFAULT 0,
    is_demo_data BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_collection ON products(collection_id);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_products_price ON products(selling_price_paise);

-- 9. PRODUCT_VARIANTS
CREATE TABLE IF NOT EXISTS product_variants (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    sku VARCHAR(100) NOT NULL UNIQUE,
    size VARCHAR(30) NOT NULL,
    colour_name VARCHAR(80) NOT NULL,
    colour_hex VARCHAR(16),
    mrp_paise INTEGER NOT NULL CHECK (mrp_paise >= 0),
    selling_price_paise INTEGER NOT NULL CHECK (selling_price_paise >= 0),
    cost_price_paise INTEGER CHECK (cost_price_paise >= 0),
    stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
    low_stock_threshold INTEGER NOT NULL DEFAULT 5,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    ai_colour_palette JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (product_id, size, colour_name)
);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_variants_colour ON product_variants(colour_name);
CREATE INDEX IF NOT EXISTS idx_variants_size ON product_variants(size);

-- 10. PRODUCT_IMAGES
CREATE TABLE IF NOT EXISTS product_images (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    variant_id VARCHAR(36) REFERENCES product_variants(id) ON DELETE SET NULL,
    url VARCHAR(600) NOT NULL,
    storage_key VARCHAR(400),
    alt_text VARCHAR(255),
    view_type VARCHAR(30) NOT NULL DEFAULT 'front', -- front, back, detail, lifestyle
    colour_name VARCHAR(80),
    display_order INTEGER NOT NULL DEFAULT 0,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    width INTEGER,
    height INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id);

-- 11. PRODUCT_VIDEOS
CREATE TABLE IF NOT EXISTS product_videos (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    url VARCHAR(600) NOT NULL,
    storage_key VARCHAR(400),
    poster_url VARCHAR(600),
    title VARCHAR(180),
    duration_seconds INTEGER,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. INVENTORY_TRANSACTIONS
CREATE TABLE IF NOT EXISTS inventory_transactions (
    id VARCHAR(36) PRIMARY KEY,
    variant_id VARCHAR(36) NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
    transaction_type VARCHAR(40) NOT NULL, -- initial, restock, reserve, release, deduct, cancel_restore, adjustment
    quantity_delta INTEGER NOT NULL,
    stock_after INTEGER NOT NULL,
    reference_type VARCHAR(40),
    reference_id VARCHAR(64),
    supplier_name VARCHAR(150),
    unit_cost_paise INTEGER,
    notes TEXT,
    performed_by VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_inventory_tx_variant ON inventory_transactions(variant_id);

-- 14. SHOPPING_CARTS
CREATE TABLE IF NOT EXISTS shopping_carts (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE CASCADE,
    session_token VARCHAR(128) UNIQUE,
    coupon_code VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_carts_user ON shopping_carts(user_id);

-- 15. CART_ITEMS
CREATE TABLE IF NOT EXISTS cart_items (
    id VARCHAR(36) PRIMARY KEY,
    cart_id VARCHAR(36) NOT NULL REFERENCES shopping_carts(id) ON DELETE CASCADE,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    variant_id VARCHAR(36) NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    saved_for_later BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (cart_id, variant_id, saved_for_later)
);

-- 16. WISHLISTS
CREATE TABLE IF NOT EXISTS wishlists (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    variant_id VARCHAR(36) REFERENCES product_variants(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, product_id)
);

-- 22. COUPONS
CREATE TABLE IF NOT EXISTS coupons (
    id VARCHAR(36) PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    description TEXT,
    discount_type VARCHAR(20) NOT NULL, -- percentage, fixed
    discount_value INTEGER NOT NULL CHECK (discount_value > 0), -- percentage (1-100) or paise
    max_discount_paise INTEGER,
    min_purchase_paise INTEGER NOT NULL DEFAULT 0,
    usage_limit INTEGER,
    usage_count INTEGER NOT NULL DEFAULT 0,
    per_user_limit INTEGER NOT NULL DEFAULT 1,
    starts_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. ORDERS
CREATE TABLE IF NOT EXISTS orders (
    id VARCHAR(36) PRIMARY KEY,
    order_number VARCHAR(40) NOT NULL UNIQUE,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    guest_email VARCHAR(255),
    customer_name VARCHAR(150) NOT NULL,
    customer_phone VARCHAR(20) NOT NULL,
    shipping_address JSONB NOT NULL,
    delivery_instructions TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'Pending Payment',
    payment_method VARCHAR(32) NOT NULL, -- razorpay, cod, whatsapp
    payment_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    subtotal_paise INTEGER NOT NULL,
    discount_paise INTEGER NOT NULL DEFAULT 0,
    shipping_paise INTEGER NOT NULL DEFAULT 0,
    tax_paise INTEGER NOT NULL DEFAULT 0,
    total_paise INTEGER NOT NULL,
    coupon_id VARCHAR(36) REFERENCES coupons(id) ON DELETE SET NULL,
    coupon_code VARCHAR(50),
    idempotency_key VARCHAR(128) UNIQUE,
    internal_notes TEXT,
    cancelled_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);

-- 18. ORDER_ITEMS
CREATE TABLE IF NOT EXISTS order_items (
    id VARCHAR(36) PRIMARY KEY,
    order_id VARCHAR(36) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id VARCHAR(36) REFERENCES products(id) ON DELETE SET NULL,
    variant_id VARCHAR(36) REFERENCES product_variants(id) ON DELETE SET NULL,
    product_name VARCHAR(200) NOT NULL,
    sku VARCHAR(100) NOT NULL,
    size VARCHAR(30) NOT NULL,
    colour_name VARCHAR(80) NOT NULL,
    image_url VARCHAR(600),
    unit_price_paise INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    line_total_paise INTEGER NOT NULL,
    tax_paise INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- 19. PAYMENTS
CREATE TABLE IF NOT EXISTS payments (
    id VARCHAR(36) PRIMARY KEY,
    order_id VARCHAR(36) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    gateway VARCHAR(40) NOT NULL DEFAULT 'razorpay',
    gateway_order_id VARCHAR(120) UNIQUE,
    gateway_payment_id VARCHAR(120) UNIQUE,
    gateway_signature VARCHAR(255),
    amount_paise INTEGER NOT NULL,
    currency VARCHAR(8) NOT NULL DEFAULT 'INR',
    method VARCHAR(40),
    status VARCHAR(32) NOT NULL DEFAULT 'created', -- created, authorized, captured, failed, refunded
    raw_metadata JSONB,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

-- 20. SHIPMENTS
CREATE TABLE IF NOT EXISTS shipments (
    id VARCHAR(36) PRIMARY KEY,
    order_id VARCHAR(36) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    carrier VARCHAR(100),
    tracking_number VARCHAR(120),
    tracking_url VARCHAR(500),
    status VARCHAR(40) NOT NULL DEFAULT 'pending',
    shipped_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. REFUNDS
CREATE TABLE IF NOT EXISTS refunds (
    id VARCHAR(36) PRIMARY KEY,
    order_id VARCHAR(36) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    payment_id VARCHAR(36) REFERENCES payments(id) ON DELETE SET NULL,
    gateway_refund_id VARCHAR(120),
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    reason TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'requested', -- requested, processing, processed, rejected
    processed_by VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 23. REVIEWS (verified real customer reviews only)
CREATE TABLE IF NOT EXISTS reviews (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_id VARCHAR(36) REFERENCES orders(id) ON DELETE SET NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    title VARCHAR(180),
    comment TEXT,
    is_verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
    is_approved BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (product_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);

-- 24. AI_COLOUR_ANALYSES
CREATE TABLE IF NOT EXISTS ai_colour_analyses (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    variant_id VARCHAR(36) REFERENCES product_variants(id) ON DELETE SET NULL,
    source_image_url VARCHAR(600),
    dominant_colour_name VARCHAR(80) NOT NULL,
    dominant_hex VARCHAR(16) NOT NULL,
    dominant_lab JSONB NOT NULL,
    dominant_hsv JSONB NOT NULL,
    colour_temperature VARCHAR(24) NOT NULL, -- warm, cool, neutral
    palette JSONB NOT NULL DEFAULT '[]'::jsonb,
    confidence_score NUMERIC(4, 3) NOT NULL DEFAULT 0.000,
    segmentation_coverage NUMERIC(4, 3) NOT NULL DEFAULT 0.000,
    requires_manual_review BOOLEAN NOT NULL DEFAULT FALSE,
    review_reason TEXT,
    approval_status VARCHAR(24) NOT NULL DEFAULT 'pending', -- pending, approved, rejected, overridden
    manual_overrides JSONB,
    reviewed_by VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    model_version VARCHAR(40) NOT NULL DEFAULT 'shapeu-cv-1.0',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_colour_product ON ai_colour_analyses(product_id);
CREATE INDEX IF NOT EXISTS idx_ai_colour_review ON ai_colour_analyses(requires_manual_review, approval_status);

-- 25. CUSTOMER_COLOUR_PROFILES
CREATE TABLE IF NOT EXISTS customer_colour_profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    session_token VARCHAR(128) UNIQUE,
    skin_tone VARCHAR(32) NOT NULL, -- Fair, Light, Medium, Tan, Deep, Very Deep
    monk_skin_tone INTEGER CHECK (monk_skin_tone BETWEEN 1 AND 10),
    undertone VARCHAR(24) NOT NULL, -- Warm, Cool, Neutral, Olive, Unsure
    contrast_preference VARCHAR(32) NOT NULL DEFAULT 'Balanced', -- Soft, Balanced, Bold
    favourite_colours JSONB NOT NULL DEFAULT '[]'::jsonb,
    preferred_styles JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_method VARCHAR(24) NOT NULL DEFAULT 'manual', -- manual, photo_assisted
    recommended_palette JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 26. PRODUCT_COLOUR_RECOMMENDATIONS
CREATE TABLE IF NOT EXISTS product_colour_recommendations (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES ai_colour_analyses(id) ON DELETE CASCADE,
    recommended_undertones JSONB NOT NULL DEFAULT '[]'::jsonb,
    skin_tone_guidance JSONB NOT NULL DEFAULT '{}'::jsonb,
    contrast_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    styling_explanation TEXT NOT NULL,
    jewellery_colours JSONB NOT NULL DEFAULT '[]'::jsonb,
    footwear_colours JSONB NOT NULL DEFAULT '[]'::jsonb,
    accessory_colours JSONB NOT NULL DEFAULT '[]'::jsonb,
    suggested_occasions JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prod_colour_rec_product ON product_colour_recommendations(product_id);

-- 27. AI_PROCESSING_JOBS
CREATE TABLE IF NOT EXISTS ai_processing_jobs (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    variant_id VARCHAR(36) REFERENCES product_variants(id) ON DELETE SET NULL,
    image_url VARCHAR(600) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'queued', -- queued, processing, completed, failed
    attempts INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    result_analysis_id VARCHAR(36) REFERENCES ai_colour_analyses(id) ON DELETE SET NULL,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_status ON ai_processing_jobs(status);

-- 28. WEBSITE_SETTINGS
CREATE TABLE IF NOT EXISTS website_settings (
    id VARCHAR(36) PRIMARY KEY,
    key VARCHAR(120) NOT NULL UNIQUE,
    value JSONB NOT NULL,
    description TEXT,
    updated_by VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Marketing Banners, Announcements & Curated Instagram Items
CREATE TABLE IF NOT EXISTS marketing_items (
    id VARCHAR(36) PRIMARY KEY,
    item_type VARCHAR(32) NOT NULL, -- announcement, hero_banner, instagram
    title VARCHAR(200),
    title_ta VARCHAR(260),
    subtitle TEXT,
    image_url VARCHAR(600),
    link_url VARCHAR(600),
    cta_label VARCHAR(80),
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 29. ANALYTICS_EVENTS
CREATE TABLE IF NOT EXISTS analytics_events (
    id VARCHAR(36) PRIMARY KEY,
    event_type VARCHAR(60) NOT NULL, -- product_view, search, category_visit, add_to_bag, checkout_start, purchase, whatsapp_click, colour_studio_use, colour_pref_select, ai_rec_click
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    session_id VARCHAR(128),
    product_id VARCHAR(36) REFERENCES products(id) ON DELETE SET NULL,
    category_id VARCHAR(36) REFERENCES categories(id) ON DELETE SET NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_analytics_type_date ON analytics_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_product ON analytics_events(product_id);

-- 30. ADMIN_AUDIT_LOGS
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    actor_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(64),
    changes JSONB,
    ip_address VARCHAR(64),
    user_agent VARCHAR(512),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON admin_audit_logs(actor_user_id);
