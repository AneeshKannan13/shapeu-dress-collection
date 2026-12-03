"""Default configurable store settings — zero invented policies or hardcoded contacts."""
from typing import Any, Dict
from sqlalchemy.orm import Session
from app.models.models import WebsiteSetting

DEFAULT_SETTINGS: Dict[str, Any] = {
    "brand_name": "SHAPE U",
    "brand_subtitle": "Dress Collection",
    "tagline": "Elegance in Every Outfit",
    "secondary_tagline": "Your Style. Your Statement.",
    "developed_by": "SAGBAG INFOTECH",
    "logo_url": "/brand/shapeu-logo.webp",
    "instagram_url": "https://www.instagram.com/the_shapeu/",
    "whatsapp_number": "+917708970473",
    "support_email": "",
    "store_address": "",
    "currency": "INR",
    "currency_symbol": "₹",
    "shipping_charge_paise": 9900,
    "free_shipping_threshold_paise": 199900,
    "cod_enabled": True,
    "whatsapp_ordering_enabled": True,
    "razorpay_enabled": True,
    "hero_headline": "Wear What Makes You, You.",
    "hero_subheading": "Discover elegant collections and colours that complement your unique style.",
    "about_text": "SHAPE U – Dress Collection curates refined women's silhouettes designed for effortless poise in every occasion. Configure your full brand story from the Administrator Dashboard.",
    "shipping_policy": "Shipping timelines, dispatch schedules, and courier partners are configurable in Admin Settings.",
    "return_policy": "Return and exchange eligibility terms are configurable in Admin Settings.",
    "privacy_policy": "Customer privacy terms, consent controls, and ephemeral selfie processing commitments are configurable in Admin Settings.",
    "terms_and_conditions": "Terms and conditions of sale are configurable in Admin Settings.",
    # AI Fashion Studio (Virtual Try-On & Colour Intelligence) Global Controls
    "ai_features_enabled": True,
    "virtual_tryon_global_enabled": True,
    "tryon_provider": "fashn_vton_1_5",  # fashn_vton_1_5 (free open-source) | fashn_api (paid key)
    "fashn_vton_space_url": "",
    "fashn_model_name": "fashn-v1.5",
    "fashn_generation_mode": "balanced",  # performance | balanced | quality
    "tryon_daily_limit_per_customer": 10,
    "tryon_max_upload_mb": 10,
    "tryon_daily_spend_limit_usd": 10.0,
    "tryon_monthly_spend_limit_usd": 100.0,
    "tryon_spend_alert_threshold_pct": 80,
    "tryon_allow_save_look": True,
    "tryon_retention_hours": 24,
    "tryon_concurrency_per_user": 2,
    "tryon_poll_interval_seconds": 2.0,
}


def get_all_settings(db: Session) -> Dict[str, Any]:
    merged = dict(DEFAULT_SETTINGS)
    rows = db.query(WebsiteSetting).all()
    for row in rows:
        merged[row.key] = row.value
    return merged


def get_setting(db: Session, key: str, default: Any = None) -> Any:
    row = db.query(WebsiteSetting).filter(WebsiteSetting.key == key).first()
    if row is not None:
        return row.value
    return DEFAULT_SETTINGS.get(key, default)


def upsert_settings(db: Session, updates: Dict[str, Any], actor_id: str) -> Dict[str, Any]:
    for key, val in updates.items():
        row = db.query(WebsiteSetting).filter(WebsiteSetting.key == key).first()
        if row:
            row.value = val
            row.updated_by = actor_id
        else:
            db.add(WebsiteSetting(key=key, value=val, updated_by=actor_id))
    db.commit()
    return get_all_settings(db)
