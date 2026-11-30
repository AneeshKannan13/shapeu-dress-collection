import secrets
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_optional_user
from app.api.routes.catalog import serialize_product_summary
from app.core.database import get_db
from app.models.models import (
    AIColourAnalysis,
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

router = APIRouter(prefix="/colour-studio", tags=["AI Colour Studio"])

VALID_SKIN_TONES = {"Fair", "Light", "Medium", "Tan", "Deep", "Very Deep"}
VALID_UNDERTONES = {"Warm", "Cool", "Neutral", "Olive", "Unsure"}
VALID_CONTRASTS = {"Soft", "Balanced", "Bold"}


class ColourProfileIn(BaseModel):
    skin_tone: str
    monk_skin_tone: Optional[int] = Field(default=None, ge=1, le=10)
    undertone: str
    contrast_preference: str = "Balanced"
    favourite_colours: List[str] = []
    preferred_styles: List[str] = []
    source_method: str = "manual"


def _recommended_products_for_profile(db: Session, profile: CustomerColourProfile, limit: int = 8) -> List[dict]:
    products = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.collection),
            joinedload(Product.variants),
            joinedload(Product.images),
            joinedload(Product.ai_analyses).joinedload(AIColourAnalysis.recommendation),
        )
        .filter(Product.status == "published", Product.ai_recommendations_enabled == True)
        .all()
    )
    ranked = []
    priority = {
        "Matches Your Palette": 0,
        "Soft Contrast": 1,
        "Bold Contrast": 1,
        "Explore Similar Colours": 2,
    }
    for p in products:
        approved = [a for a in (p.ai_analyses or []) if a.approval_status in ("approved", "overridden")]
        if not approved:
            continue
        ai = sorted(approved, key=lambda a: a.created_at or 0, reverse=True)[0]
        if not ai.dominant_lab:
            continue
        match = evaluate_product_for_customer(
            dominant_lab=ai.dominant_lab,
            temperature=ai.colour_temperature,
            customer_skin_tone=profile.skin_tone,
            customer_undertone=profile.undertone,
            customer_contrast=profile.contrast_preference,
        )
        ranked.append((priority.get(match["badge"], 3), serialize_product_summary(p, profile)))
    ranked.sort(key=lambda pair: pair[0])
    return [item for _, item in ranked[:limit]]


@router.get("/profile")
def get_colour_profile(
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    profile = None
    if user:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.user_id == user.id).first()
    elif x_session_token:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.session_token == x_session_token).first()

    if not profile:
        return {"profile": None, "recommended_products": []}

    return {
        "profile": {
            "id": profile.id,
            "session_token": profile.session_token,
            "skin_tone": profile.skin_tone,
            "monk_skin_tone": profile.monk_skin_tone,
            "undertone": profile.undertone,
            "contrast_preference": profile.contrast_preference,
            "favourite_colours": profile.favourite_colours,
            "preferred_styles": profile.preferred_styles,
            "source_method": profile.source_method,
            "recommended_palette": profile.recommended_palette,
        },
        "recommended_products": _recommended_products_for_profile(db, profile),
    }


@router.post("/profile")
def save_colour_profile(
    payload: ColourProfileIn,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if payload.skin_tone not in VALID_SKIN_TONES:
        raise HTTPException(status_code=400, detail=f"Invalid skin tone. Choose from: {sorted(VALID_SKIN_TONES)}")
    if payload.undertone not in VALID_UNDERTONES:
        raise HTTPException(status_code=400, detail=f"Invalid undertone. Choose from: {sorted(VALID_UNDERTONES)}")
    if payload.contrast_preference not in VALID_CONTRASTS:
        raise HTTPException(status_code=400, detail=f"Invalid contrast preference. Choose from: {sorted(VALID_CONTRASTS)}")

    palette = generate_personal_colour_palette(
        skin_tone=payload.skin_tone,
        undertone=payload.undertone,
        contrast_preference=payload.contrast_preference,
        favourite_colours=payload.favourite_colours,
        preferred_styles=payload.preferred_styles,
    )

    session_tok = x_session_token or (None if user else secrets.token_urlsafe(24))
    profile = None
    if user:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.user_id == user.id).first()
    elif session_tok:
        profile = db.query(CustomerColourProfile).filter(CustomerColourProfile.session_token == session_tok).first()

    if profile:
        profile.skin_tone = payload.skin_tone
        profile.monk_skin_tone = payload.monk_skin_tone or palette["monk_skin_tone"]
        profile.undertone = payload.undertone
        profile.contrast_preference = payload.contrast_preference
        profile.favourite_colours = payload.favourite_colours
        profile.preferred_styles = payload.preferred_styles
        profile.source_method = payload.source_method
        profile.recommended_palette = palette
    else:
        profile = CustomerColourProfile(
            user_id=user.id if user else None,
            session_token=None if user else session_tok,
            skin_tone=payload.skin_tone,
            monk_skin_tone=payload.monk_skin_tone or palette["monk_skin_tone"],
            undertone=payload.undertone,
            contrast_preference=payload.contrast_preference,
            favourite_colours=payload.favourite_colours,
            preferred_styles=payload.preferred_styles,
            source_method=payload.source_method,
            recommended_palette=palette,
        )
        db.add(profile)

    db.add(
        AnalyticsEvent(
            event_type="colour_studio_use",
            user_id=user.id if user else None,
            session_id=session_tok,
            event_metadata={
                "skin_tone": payload.skin_tone,
                "undertone": payload.undertone,
                "contrast": payload.contrast_preference,
                "method": payload.source_method,
            },
        )
    )
    db.commit()
    db.refresh(profile)

    return {
        "profile": {
            "id": profile.id,
            "session_token": profile.session_token,
            "skin_tone": profile.skin_tone,
            "monk_skin_tone": profile.monk_skin_tone,
            "undertone": profile.undertone,
            "contrast_preference": profile.contrast_preference,
            "favourite_colours": profile.favourite_colours,
            "preferred_styles": profile.preferred_styles,
            "source_method": profile.source_method,
            "recommended_palette": profile.recommended_palette,
        },
        "recommended_products": _recommended_products_for_profile(db, profile),
    }


@router.post("/selfie-analyze")
async def selfie_analyze(
    file: UploadFile = File(...),
    consent_confirmed: bool = Form(...),
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """
    Strictly ephemeral optional selfie colour analysis:
    - Requires explicit consent_confirmed=true.
    - Never writes the selfie to disk or object storage.
    - Discards raw image bytes immediately after computing approximate skin tone & undertone.
    """
    if not consent_confirmed:
        raise HTTPException(
            status_code=400,
            detail="Explicit consent is required before processing your photo. You can always use manual selection instead.",
        )
    raw_bytes = await file.read()
    try:
        estimate = run_ephemeral_selfie_analysis(raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        # Immediately release reference to customer photo bytes
        del raw_bytes

    db.add(
        AnalyticsEvent(
            event_type="colour_studio_use",
            user_id=user.id if user else None,
            session_id=x_session_token,
            event_metadata={"method": "photo_assisted_ephemeral"},
        )
    )
    db.commit()
    return estimate
