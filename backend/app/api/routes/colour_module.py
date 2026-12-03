from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_optional_user
from app.api.routes.catalog import serialize_product_summary
from app.core.database import get_db
from app.models.models import (
    AIColourAnalysis,
    AIUsageLog,
    AnalyticsEvent,
    CustomerColourProfile,
    Product,
    User,
)
from app.services.ai_client import (
    evaluate_product_for_customer,
    generate_personal_colour_palette,
    run_ephemeral_selfie_analysis,
)

router = APIRouter(prefix="/colour", tags=["My Colour Palette"])

VALID_SKIN_TONES = {"Fair", "Light", "Medium", "Tan", "Deep", "Very Deep"}
UNDERTONE_MAP = {
    "Warm": "Warm",
    "Cool": "Cool",
    "Neutral": "Neutral",
    "Olive": "Olive",
    "Uncertain": "Unsure",
    "Unsure": "Unsure",
}


def _map_recommendation_label(badge: str, contrast_pref: str) -> str:
    if badge == "Matches Your Palette":
        return "Recommended shade"
    if badge == "Soft Contrast":
        return "Soft contrast"
    if badge == "Bold Contrast":
        return "Bold contrast"
    if contrast_pref == "Soft":
        return "Soft contrast"
    return "Explore this colour"


def _colour_recommendations_payload(
    db: Session,
    skin_tone: str,
    undertone: str,
    contrast_preference: str,
    product_id: Optional[str] = None,
) -> Dict[str, Any]:
    internal_ut = UNDERTONE_MAP.get(undertone, "Neutral")
    display_ut = "Uncertain" if internal_ut == "Unsure" else internal_ut
    palette_data = generate_personal_colour_palette(skin_tone, internal_ut, contrast_preference)

    products = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.collection),
            joinedload(Product.variants),
            joinedload(Product.images),
            joinedload(Product.ai_analyses).joinedload(AIColourAnalysis.recommendation),
        )
        .filter(Product.status == "published")
        .all()
    )

    temp_profile = CustomerColourProfile(
        skin_tone=skin_tone,
        undertone=internal_ut,
        contrast_preference=contrast_preference,
    )

    selected_dress_analysis = None
    recommended_variants: List[Dict[str, Any]] = []
    recommended_products: List[Dict[str, Any]] = []

    for prod in products:
        in_stock_variants = [v for v in (prod.variants or []) if v.is_available and v.available_stock > 0]
        if not in_stock_variants and prod.id != product_id:
            continue

        approved = [a for a in (prod.ai_analyses or []) if a.approval_status in ("approved", "overridden")]
        ai = sorted(approved, key=lambda a: a.created_at or 0, reverse=True)[0] if approved else None

        if ai and ai.dominant_lab:
            eval_res = evaluate_product_for_customer(
                dominant_lab=ai.dominant_lab,
                temperature=ai.colour_temperature,
                customer_skin_tone=skin_tone,
                customer_undertone=internal_ut,
                customer_contrast=contrast_preference,
            )
            label = _map_recommendation_label(eval_res["badge"], contrast_preference)
            reason = eval_res["reason"]
            shade_name = ai.dominant_colour_name
            shade_hex = ai.dominant_hex
        else:
            label = "Explore this colour"
            shade_name = in_stock_variants[0].colour_name if in_stock_variants else "Curated Shade"
            shade_hex = (in_stock_variants[0].colour_hex if in_stock_variants else None) or "#B89B5E"
            reason = "A versatile boutique shade—choose whichever finish expresses your personal preference."

        if prod.id == product_id:
            selected_dress_analysis = {
                "product_id": prod.id,
                "product_name": prod.name,
                "dominant_colour_name": shade_name,
                "dominant_hex": shade_hex,
                "label": label,
                "explanation": reason,
                "alternative_variants": [
                    {
                        "variant_id": v.id,
                        "colour_name": v.colour_name,
                        "colour_hex": v.colour_hex or "#B89B5E",
                        "size": v.size,
                        "selling_price_paise": v.selling_price_paise,
                        "available_stock": v.available_stock,
                        "garment_image_url": v.garment_image_url,
                        "label": "Personal preference"
                        if v.colour_name.lower() == shade_name.lower()
                        else "Explore this colour",
                    }
                    for v in in_stock_variants
                ],
            }

        if in_stock_variants:
            summary = serialize_product_summary(prod, temp_profile)
            summary["colour_guidance_label"] = label
            summary["colour_guidance_reason"] = reason
            priority = 0 if label == "Recommended shade" else 1 if label in ("Soft contrast", "Bold contrast") else 2
            recommended_products.append((priority, summary))
            if len(recommended_variants) < 8:
                v0 = in_stock_variants[0]
                recommended_variants.append(
                    {
                        "product_id": prod.id,
                        "product_slug": prod.slug,
                        "product_name": prod.name,
                        "variant_id": v0.id,
                        "colour_name": v0.colour_name,
                        "colour_hex": v0.colour_hex or shade_hex,
                        "size": v0.size,
                        "selling_price_paise": v0.selling_price_paise,
                        "primary_image": summary.get("primary_image"),
                        "label": label,
                        "reason": reason,
                    }
                )

    recommended_products.sort(key=lambda item: item[0])
    return {
        "skin_tone": skin_tone,
        "estimated_undertone": display_ut,
        "contrast_preference": contrast_preference,
        "suggested_palette": palette_data.get("complementary_clothing_colours", []),
        "neutral_suggestions": palette_data.get("neutral_suggestions", []),
        "jewellery_suggestions": palette_data.get("jewellery_suggestions", []),
        "styling_note": palette_data.get("styling_note", ""),
        "selected_dress_analysis": selected_dress_analysis,
        "recommended_variants": recommended_variants,
        "recommended_products": [p for _, p in recommended_products[:8]],
        "guidance_disclaimer": (
            "Optional fashion styling guidance only. We encourage choosing any colour you love regardless of contrast notes."
        ),
    }


@router.post("/analyse")
async def analyse_my_colour_palette(
    product_id: Optional[str] = Form(default=None),
    skin_tone: Optional[str] = Form(default=None),
    undertone: Optional[str] = Form(default=None),
    contrast_preference: str = Form(default="Balanced"),
    consent_confirmed: bool = Form(default=False),
    save_profile: bool = Form(default=False),
    customer_overridden: bool = Form(default=False),
    file: Optional[UploadFile] = File(default=None),
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if contrast_preference not in ("Soft", "Balanced", "Bold"):
        contrast_preference = "Balanced"

    cv_result = None
    if file is not None:
        if not consent_confirmed:
            raise HTTPException(
                status_code=400,
                detail="Please confirm consent before analysing your photograph in memory.",
            )
        raw = await file.read()
        try:
            cv_result = run_ephemeral_selfie_analysis(raw)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        finally:
            del raw

    resolved_skin_tone = skin_tone if skin_tone in VALID_SKIN_TONES else (
        cv_result["approximate_skin_tone"] if cv_result else "Medium"
    )
    resolved_ut = UNDERTONE_MAP.get(undertone or "", None) or (
        cv_result["approximate_undertone"] if cv_result else "Neutral"
    )
    display_ut = "Uncertain" if resolved_ut == "Unsure" else resolved_ut

    recs = _colour_recommendations_payload(
        db,
        skin_tone=resolved_skin_tone,
        undertone=resolved_ut,
        contrast_preference=contrast_preference,
        product_id=product_id,
    )

    if save_profile and consent_confirmed:
        profile = None
        if user:
            profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.user_id == user.id).first()
        elif x_session_token:
            profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.session_token == x_session_token).first()

        palette_obj = generate_personal_colour_palette(resolved_skin_tone, resolved_ut, contrast_preference)
        if not profile:
            profile = CustomerColourProfile(
                user_id=user.id if user else None,
                session_token=None if user else (x_session_token or "guest"),
                skin_tone=resolved_skin_tone,
                monk_skin_tone=cv_result["approximate_monk_skin_tone"] if cv_result else None,
                undertone=resolved_ut,
                contrast_preference=contrast_preference,
                source_method="photo_assisted" if cv_result else "manual",
                confidence_level=cv_result.get("confidence_level", "medium") if cv_result else "manual",
                customer_overridden=customer_overridden,
                consent_saved=True,
                lighting_note=cv_result.get("lighting_notice") if cv_result else None,
                recommended_palette=palette_obj,
            )
            db.add(profile)
        else:
            profile.skin_tone = resolved_skin_tone
            profile.undertone = resolved_ut
            profile.contrast_preference = contrast_preference
            profile.customer_overridden = customer_overridden
            profile.consent_saved = True
            profile.confidence_level = cv_result.get("confidence_level", "medium") if cv_result else "manual"
            profile.lighting_note = cv_result.get("lighting_notice") if cv_result else profile.lighting_note
            profile.recommended_palette = palette_obj

    db.add(
        AIUsageLog(
            user_id=user.id if user else None,
            anon_session_token=x_session_token,
            action_type="colour_analyse",
            product_id=product_id,
            model_name="shapeu-cv-1.0",
            status="completed",
            credits_used=0,
        )
    )
    db.add(
        AnalyticsEvent(
            event_type="colour_studio_use",
            user_id=user.id if user else None,
            session_id=x_session_token,
            product_id=product_id,
            event_metadata={"undertone": display_ut, "method": "photo" if cv_result else "manual"},
        )
    )
    db.commit()

    return {
        **recs,
        "photo_analysis": {
            "sampled_hex": cv_result["sampled_hex"],
            "lighting_quality": cv_result.get("lighting_quality", "balanced"),
            "confidence_level": cv_result.get("confidence_level", "medium"),
            "lighting_notice": cv_result["lighting_notice"],
            "privacy_notice": cv_result["privacy_notice"],
            "low_signal_warning": cv_result.get("low_signal_warning", False),
        }
        if cv_result
        else None,
        "saved_with_consent": bool(save_profile and consent_confirmed),
    }


@router.get("/recommendations")
def get_colour_recommendations(
    product_id: Optional[str] = Query(default=None),
    skin_tone: Optional[str] = Query(default=None),
    undertone: Optional[str] = Query(default=None),
    contrast: str = Query(default="Balanced"),
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    profile = None
    if user:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.user_id == user.id).first()
    elif x_session_token:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.session_token == x_session_token).first()

    st = skin_tone if skin_tone in VALID_SKIN_TONES else (profile.skin_tone if profile else "Medium")
    ut = undertone or (profile.undertone if profile else "Neutral")
    ct = contrast if contrast in ("Soft", "Balanced", "Bold") else (profile.contrast_preference if profile else "Balanced")

    return _colour_recommendations_payload(
        db,
        skin_tone=st,
        undertone=ut,
        contrast_preference=ct,
        product_id=product_id,
    )
