from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_optional_user
from app.core.database import get_db
from app.models.models import AnalyticsEvent, Product, ProductVariant, User, VirtualTryOnSession
from app.services.fashn_tryon import FashnTryOnService
from app.services.settings_service import get_all_settings

router = APIRouter(prefix="/try-on", tags=["Virtual Fitting Studio"])


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _assert_session_owner(
    sess: VirtualTryOnSession,
    user: Optional[User],
    session_token: Optional[str],
) -> None:
    """Strictly prevents customers from accessing other customers' try-on sessions or results."""
    if sess.deleted_at is not None:
        raise HTTPException(status_code=404, detail="This virtual try-on session has been deleted.")
    if user and sess.user_id and sess.user_id == user.id:
        return
    if session_token and sess.session_token and sess.session_token == session_token:
        return
    raise HTTPException(status_code=403, detail="You do not have permission to access this try-on session.")


def _serialize_session(s: VirtualTryOnSession, poll_interval: float = 2.0) -> dict:
    return {
        "session_id": s.id,
        "job_id": s.id,
        "prediction_id": s.fashn_prediction_id,
        "status": s.status,
        "product_id": s.product_id,
        "variant_id": s.variant_id,
        "colour_name": s.colour_name,
        "model_name": s.model_name,
        "generation_mode": s.generation_mode,
        "garment_category": s.garment_category,
        "garment_image_url": s.garment_image_url,
        "result_image_url": s.result_image_url if s.deleted_at is None else None,
        "result_saved_privately": s.result_saved_privately,
        "credits_used": s.credits_used,
        "duration_ms": s.duration_ms,
        "error_code": s.error_code,
        "error_message": s.error_message,
        "poll_interval_ms": int(poll_interval * 1000),
        "expires_at": s.expires_at.isoformat() if s.expires_at else None,
        "created_at": s.created_at.isoformat() if s.created_at else None,
        "disclaimer": (
            "AI-generated previews are for visual styling purposes only. "
            "Actual garment appearance, size, fit, fabric and colour may vary."
        ),
    }


@router.get("/quota")
def get_tryon_quota(
    request: Request,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    svc = FashnTryOnService(db)
    ip_hash = svc.hash_ip(_client_ip(request))
    return svc.get_quota_status(user.id if user else None, x_session_token, ip_hash)


@router.post("/generate", status_code=202)
async def generate_virtual_tryon(
    request: Request,
    product_id: str = Form(...),
    variant_id: Optional[str] = Form(default=None),
    consent_confirmed: bool = Form(default=False),
    adult_self_confirmed: bool = Form(default=False),
    file: UploadFile = File(...),
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if not user and not x_session_token:
        raise HTTPException(status_code=400, detail="Session token is required for virtual try-on isolation.")

    prod = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.variants), joinedload(Product.images))
        .filter(Product.id == product_id)
        .first()
    )
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")

    variant: Optional[ProductVariant] = None
    if variant_id:
        variant = next((v for v in (prod.variants or []) if v.id == variant_id), None)
        if not variant:
            raise HTTPException(status_code=404, detail="Selected colour variant not found.")
    elif prod.variants:
        variant = next((v for v in prod.variants if v.is_available and v.available_stock > 0), prod.variants[0])

    raw_photo = await file.read()
    try:
        svc = FashnTryOnService(db)
        session_obj = svc.submit_tryon(
            product=prod,
            variant=variant,
            customer_photo_bytes=raw_photo,
            user_id=user.id if user else None,
            session_token=x_session_token,
            ip_address=_client_ip(request),
            consent_confirmed=consent_confirmed,
            adult_self_confirmed=adult_self_confirmed,
        )
        db.add(
            AnalyticsEvent(
                event_type="tryon_generate",
                user_id=user.id if user else None,
                session_id=x_session_token,
                product_id=prod.id,
                category_id=prod.category_id,
                event_metadata={
                    "tryon_session_id": session_obj.id,
                    "variant_id": variant.id if variant else None,
                    "colour_name": session_obj.colour_name,
                },
            )
        )
        db.commit()
        poll_interval = float(svc.site_settings.get("tryon_poll_interval_seconds") or 2.0)
        return _serialize_session(session_obj, poll_interval=poll_interval)
    finally:
        # Clear in-memory bytes immediately
        del raw_photo


@router.get("/status/{job_id}")
def get_tryon_status(
    job_id: str,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    sess = db.query(VirtualTryOnSession).filter(VirtualTryOnSession.id == job_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Virtual try-on job not found.")
    _assert_session_owner(sess, user, x_session_token)

    svc = FashnTryOnService(db)
    sess = svc.poll_status(sess)
    poll_interval = float(svc.site_settings.get("tryon_poll_interval_seconds") or 2.0)
    return _serialize_session(sess, poll_interval=poll_interval)


@router.post("/session/{session_id}/save")
def save_tryon_look_privately(
    session_id: str,
    save_consent: bool = Form(default=True),
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if not save_consent:
        raise HTTPException(status_code=400, detail="Explicit consent is required to save a look privately.")
    site_settings = get_all_settings(db)
    if not site_settings.get("tryon_allow_save_look", True):
        raise HTTPException(status_code=403, detail="Private look saving is disabled by administrator policy.")

    sess = db.query(VirtualTryOnSession).filter(VirtualTryOnSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Virtual try-on session not found.")
    _assert_session_owner(sess, user, x_session_token)
    if sess.status != "completed" or not sess.result_image_url:
        raise HTTPException(status_code=400, detail="Only completed virtual looks can be saved.")

    sess.result_saved_privately = True
    db.commit()
    return _serialize_session(sess)


@router.post("/session/{session_id}/cancel")
def cancel_tryon_session(
    session_id: str,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    sess = db.query(VirtualTryOnSession).filter(VirtualTryOnSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Virtual try-on session not found.")
    _assert_session_owner(sess, user, x_session_token)
    if sess.status not in ("completed", "failed", "cancelled"):
        sess.status = "cancelled"
        sess.error_code = "CancelledByCustomer"
        sess.error_message = "Generation cancelled by customer."
        db.commit()
    return _serialize_session(sess)


@router.delete("/session/{session_id}")
def delete_tryon_session(
    session_id: str,
    x_session_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    sess = db.query(VirtualTryOnSession).filter(VirtualTryOnSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Virtual try-on session not found.")
    _assert_session_owner(sess, user, x_session_token)

    sess.result_image_url = None
    sess.result_saved_privately = False
    sess.input_hash = None
    sess.deleted_at = datetime.now(timezone.utc)
    sess.status = "cancelled" if sess.status not in ("completed", "failed") else sess.status
    db.commit()
    return {"message": "All temporary photos and generated try-on results for this session have been deleted."}
