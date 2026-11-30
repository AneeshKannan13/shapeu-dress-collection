from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_optional_user
from app.core.database import get_db
from app.models.models import AnalyticsEvent, User

router = APIRouter(prefix="/analytics", tags=["Privacy-Conscious Analytics"])

ALLOWED_EVENTS = {
    "product_view",
    "search",
    "category_visit",
    "add_to_bag",
    "checkout_start",
    "purchase",
    "whatsapp_click",
    "colour_studio_use",
    "colour_pref_select",
    "ai_rec_click",
}


class TrackEventIn(BaseModel):
    event_type: str
    product_id: Optional[str] = None
    category_id: Optional[str] = None
    metadata: Dict[str, Any] = {}
    consent_granted: bool = True


@router.post("/events", status_code=202)
def track_event(
    payload: TrackEventIn,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if payload.event_type not in ALLOWED_EVENTS:
        raise HTTPException(status_code=400, detail="Unsupported analytics event type.")
    if not payload.consent_granted:
        return {"recorded": False, "reason": "consent_not_granted"}

    db.add(
        AnalyticsEvent(
            event_type=payload.event_type,
            user_id=user.id if user else None,
            session_id=x_session_token,
            product_id=payload.product_id,
            category_id=payload.category_id,
            event_metadata=payload.metadata,
        )
    )
    db.commit()
    return {"recorded": True}
