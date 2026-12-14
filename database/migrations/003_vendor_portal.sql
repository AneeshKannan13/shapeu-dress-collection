-- Migration 003: Multi-Vendor Partner Profiles & Product Ownership

CREATE TABLE IF NOT EXISTS vendor_profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    store_name VARCHAR(180) NOT NULL,
    contact_phone VARCHAR(20),
    city VARCHAR(100),
    state VARCHAR(100),
    gst_number VARCHAR(40),
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS vendor_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_products_vendor_id ON products(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_profiles_status ON vendor_profiles(status);
