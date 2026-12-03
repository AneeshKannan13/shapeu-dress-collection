"""Add Virtual Try-On sessions, AI usage logs, and garment try-on metadata.

Revision ID: 002_virtual_tryon
Revises: 0001_initial_schema
Create Date: 2026-12-01
"""
from alembic import op
import sqlalchemy as sa

revision = "002_virtual_tryon"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("products", sa.Column("virtual_tryon_enabled", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("products", sa.Column("tryon_approved", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("products", sa.Column("fashn_category", sa.String(32), nullable=False, server_default="auto"))
    op.add_column("products", sa.Column("garment_photo_type", sa.String(24), nullable=False, server_default="auto"))

    op.add_column("product_variants", sa.Column("garment_image_url", sa.String(600), nullable=True))

    op.add_column("customer_colour_profiles", sa.Column("confidence_level", sa.String(32), nullable=True, server_default="medium"))
    op.add_column("customer_colour_profiles", sa.Column("customer_overridden", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("customer_colour_profiles", sa.Column("consent_saved", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("customer_colour_profiles", sa.Column("lighting_note", sa.Text(), nullable=True))

    op.create_table(
        "virtual_tryon_sessions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("session_token", sa.String(128), nullable=True),
        sa.Column("ip_hash", sa.String(64), nullable=True),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
        sa.Column("variant_id", sa.String(36), sa.ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True),
        sa.Column("colour_name", sa.String(80), nullable=True),
        sa.Column("fashn_prediction_id", sa.String(128), nullable=True),
        sa.Column("status", sa.String(32), nullable=False, server_default="queued"),
        sa.Column("model_name", sa.String(40), nullable=False, server_default="tryon-v1.6"),
        sa.Column("generation_mode", sa.String(24), nullable=False, server_default="balanced"),
        sa.Column("garment_category", sa.String(32), nullable=False, server_default="auto"),
        sa.Column("garment_photo_type", sa.String(24), nullable=False, server_default="auto"),
        sa.Column("garment_image_url", sa.String(600), nullable=True),
        sa.Column("input_hash", sa.String(64), nullable=True),
        sa.Column("result_image_url", sa.Text(), nullable=True),
        sa.Column("result_saved_privately", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("consent_confirmed", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("credits_used", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("error_code", sa.String(80), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("idx_tryon_user_created", "virtual_tryon_sessions", ["user_id", "created_at"])
    op.create_index("idx_tryon_sess_created", "virtual_tryon_sessions", ["session_token", "created_at"])

    op.create_table(
        "ai_usage_logs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("tryon_session_id", sa.String(36), sa.ForeignKey("virtual_tryon_sessions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("anon_session_token", sa.String(128), nullable=True),
        sa.Column("action_type", sa.String(32), nullable=False),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("variant_id", sa.String(36), sa.ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True),
        sa.Column("colour_name", sa.String(80), nullable=True),
        sa.Column("model_name", sa.String(40), nullable=True),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("credits_used", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("estimated_cost_usd", sa.Numeric(10, 4), nullable=False, server_default="0.0000"),
        sa.Column("error_code", sa.String(80), nullable=True),
        sa.Column("non_sensitive_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("idx_ai_usage_action_created", "ai_usage_logs", ["action_type", "created_at"])


def downgrade() -> None:
    op.drop_index("idx_ai_usage_action_created", table_name="ai_usage_logs")
    op.drop_table("ai_usage_logs")
    op.drop_index("idx_tryon_sess_created", table_name="virtual_tryon_sessions")
    op.drop_index("idx_tryon_user_created", table_name="virtual_tryon_sessions")
    op.drop_table("virtual_tryon_sessions")
    op.drop_column("customer_colour_profiles", "lighting_note")
    op.drop_column("customer_colour_profiles", "consent_saved")
    op.drop_column("customer_colour_profiles", "customer_overridden")
    op.drop_column("customer_colour_profiles", "confidence_level")
    op.drop_column("product_variants", "garment_image_url")
    op.drop_column("products", "garment_photo_type")
    op.drop_column("products", "fashn_category")
    op.drop_column("products", "tryon_approved")
    op.drop_column("products", "virtual_tryon_enabled")
