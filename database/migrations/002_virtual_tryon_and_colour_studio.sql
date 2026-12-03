-- SHAPE U Virtual Fitting Studio (FASHN tryon-v1.6) & My Colour Palette Schema Extension

ALTER TABLE products ADD COLUMN IF NOT EXISTS virtual_tryon_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS tryon_approved BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS fashn_category VARCHAR(32) NOT NULL DEFAULT 'auto';
ALTER TABLE products ADD COLUMN IF NOT EXISTS garment_photo_type VARCHAR(24) NOT NULL DEFAULT 'auto';

ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS garment_image_url VARCHAR(600);

ALTER TABLE customer_colour_profiles ADD COLUMN IF NOT EXISTS confidence_level VARCHAR(32) DEFAULT 'medium';
ALTER TABLE customer_colour_profiles ADD COLUMN IF NOT EXISTS customer_overridden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE customer_colour_profiles ADD COLUMN IF NOT EXISTS consent_saved BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE customer_colour_profiles ADD COLUMN IF NOT EXISTS lighting_note TEXT;

CREATE TABLE IF NOT EXISTS virtual_tryon_sessions (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    session_token VARCHAR(128),
    ip_hash VARCHAR(64),
    product_id VARCHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    variant_id VARCHAR(36) REFERENCES product_variants(id) ON DELETE SET NULL,
    colour_name VARCHAR(80),
    fashn_prediction_id VARCHAR(128),
    status VARCHAR(32) NOT NULL DEFAULT 'queued',
    model_name VARCHAR(40) NOT NULL DEFAULT 'tryon-v1.6',
    generation_mode VARCHAR(24) NOT NULL DEFAULT 'balanced',
    garment_category VARCHAR(32) NOT NULL DEFAULT 'auto',
    garment_photo_type VARCHAR(24) NOT NULL DEFAULT 'auto',
    garment_image_url VARCHAR(600),
    input_hash VARCHAR(64),
    result_image_url TEXT,
    result_saved_privately BOOLEAN NOT NULL DEFAULT FALSE,
    consent_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
    credits_used INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER,
    error_code VARCHAR(80),
    error_message TEXT,
    expires_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tryon_user_created ON virtual_tryon_sessions(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tryon_sess_created ON virtual_tryon_sessions(session_token, created_at);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
    id VARCHAR(36) PRIMARY KEY,
    tryon_session_id VARCHAR(36) REFERENCES virtual_tryon_sessions(id) ON DELETE SET NULL,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    anon_session_token VARCHAR(128),
    action_type VARCHAR(32) NOT NULL,
    product_id VARCHAR(36) REFERENCES products(id) ON DELETE SET NULL,
    variant_id VARCHAR(36) REFERENCES product_variants(id) ON DELETE SET NULL,
    colour_name VARCHAR(80),
    model_name VARCHAR(40),
    status VARCHAR(32) NOT NULL,
    duration_ms INTEGER,
    credits_used INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(10, 4) NOT NULL DEFAULT 0.0000,
    error_code VARCHAR(80),
    non_sensitive_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_action_created ON ai_usage_logs(action_type, created_at);
