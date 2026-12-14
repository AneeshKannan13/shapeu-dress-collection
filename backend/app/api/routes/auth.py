import secrets
from datetime import datetime, timedelta, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session, joinedload
from app.api.deps import get_current_user, require_admin
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    create_refresh_token_raw,
    generate_mfa_secret,
    get_mfa_provisioning_uri,
    hash_password,
    hash_token,
    is_admin_roles,
    is_vendor_roles,
    verify_mfa_code,
    verify_password,
)
from app.models.models import (
    Address,
    CustomerProfile,
    PasswordResetToken,
    RefreshToken,
    Role,
    User,
    UserRole,
    VendorProfile,
)
from app.services.audit import ensure_default_roles, record_audit_log

router = APIRouter(prefix="/auth", tags=["Authentication & Account"])
settings = get_settings()


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=20)
    preferred_language: str = Field(default="en", pattern="^(en|ta)$")
    account_type: str = Field(default="customer", pattern="^(customer|vendor)$")
    store_name: Optional[str] = Field(default=None, max_length=180)
    city: Optional[str] = Field(default=None, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    gst_number: Optional[str] = Field(default=None, max_length=40)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    mfa_code: Optional[str] = None
    require_admin: bool = False
    require_vendor: bool = False


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = None


class PasswordResetRequestIn(BaseModel):
    email: EmailStr


class PasswordResetConfirmIn(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class ProfileUpdateIn(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=20)
    preferred_language: Optional[str] = Field(default=None, pattern="^(en|ta)$")
    marketing_opt_in: Optional[bool] = None
    analytics_consent: Optional[bool] = None
    preferred_sizes: Optional[List[str]] = None


class AddressIn(BaseModel):
    label: str = "Home"
    recipient_name: str = Field(min_length=2, max_length=150)
    phone: str = Field(min_length=8, max_length=20)
    line1: str = Field(min_length=3, max_length=255)
    line2: Optional[str] = None
    landmark: Optional[str] = None
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    pin_code: str = Field(min_length=4, max_length=12)
    country: str = "India"
    is_default: bool = False


class MfaVerifyIn(BaseModel):
    code: str = Field(min_length=6, max_length=8)


def _serialize_user(user: User) -> dict:
    vp = user.vendor_profile
    return {
        "id": user.id,
        "email": user.email,
        "phone": user.phone,
        "full_name": user.full_name,
        "roles": user.role_names,
        "is_admin": is_admin_roles(user.role_names),
        "is_vendor": is_vendor_roles(user.role_names),
        "mfa_enabled": user.mfa_enabled,
        "preferred_language": user.preferred_language,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "profile": {
            "preferred_sizes": user.customer_profile.preferred_sizes if user.customer_profile else [],
            "marketing_opt_in": user.customer_profile.marketing_opt_in if user.customer_profile else False,
            "analytics_consent": user.customer_profile.analytics_consent if user.customer_profile else False,
        },
        "vendor_profile": (
            {
                "id": vp.id,
                "store_name": vp.store_name,
                "contact_phone": vp.contact_phone,
                "city": vp.city,
                "state": vp.state,
                "gst_number": vp.gst_number,
                "status": vp.status,
                "is_verified": vp.is_verified,
            }
            if vp
            else None
        ),
    }


def _issue_session(db: Session, user: User, request: Request, response: Response) -> dict:
    roles = user.role_names
    access_token = create_access_token(subject=user.id, roles=roles, extra={"email": user.email})
    raw_refresh = create_refresh_token_raw()
    refresh_obj = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent", "")[:500],
    )
    db.add(refresh_obj)
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()

    response.set_cookie(
        key="shapeu_access_token",
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )
    response.set_cookie(
        key="shapeu_refresh_token",
        value=raw_refresh,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )
    return {
        "access_token": access_token,
        "refresh_token": raw_refresh,
        "token_type": "bearer",
        "user": _serialize_user(user),
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    ensure_default_roles(db)
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    if payload.phone and db.query(User).filter(User.phone == payload.phone.strip()).first():
        raise HTTPException(status_code=409, detail="An account with this phone number already exists.")

    user = User(
        email=email,
        phone=payload.phone.strip() if payload.phone else None,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        preferred_language=payload.preferred_language,
    )
    db.add(user)
    db.flush()

    if payload.account_type == "vendor":
        vendor_role = db.query(Role).filter(Role.name == "Vendor").first()
        db.add(UserRole(user_id=user.id, role_id=vendor_role.id))
        store_title = (payload.store_name or "").strip() or f"{user.full_name} Boutique"
        db.add(
            VendorProfile(
                user_id=user.id,
                store_name=store_title,
                contact_phone=user.phone,
                city=(payload.city or "").strip() or None,
                state=(payload.state or "").strip() or None,
                gst_number=(payload.gst_number or "").strip() or None,
                status="active",
                is_verified=True,
            )
        )
    else:
        customer_role = db.query(Role).filter(Role.name == "Customer").first()
        db.add(UserRole(user_id=user.id, role_id=customer_role.id))
        db.add(CustomerProfile(user_id=user.id))
    db.commit()

    user = (
        db.query(User)
        .options(
            joinedload(User.user_roles).joinedload(UserRole.role),
            joinedload(User.customer_profile),
            joinedload(User.vendor_profile),
        )
        .filter(User.id == user.id)
        .first()
    )
    return _issue_session(db, user, request, response)


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    user = (
        db.query(User)
        .options(
            joinedload(User.user_roles).joinedload(UserRole.role),
            joinedload(User.customer_profile),
            joinedload(User.vendor_profile),
        )
        .filter(User.email == email, User.deleted_at.is_(None))
        .first()
    )
    if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    if payload.require_admin and not is_admin_roles(user.role_names):
        raise HTTPException(status_code=403, detail="Administrator credentials required.")

    if payload.require_vendor and not is_vendor_roles(user.role_names) and not is_admin_roles(user.role_names):
        raise HTTPException(
            status_code=403,
            detail="This portal is for registered Vendor Partner accounts. Please switch to Customer Login or register as a Vendor.",
        )

    if is_vendor_roles(user.role_names) and user.vendor_profile and user.vendor_profile.status == "suspended":
        raise HTTPException(
            status_code=403,
            detail="Your vendor partner account has been paused by SHAPE U administration.",
        )

    if user.mfa_enabled:
        if not payload.mfa_code:
            raise HTTPException(status_code=428, detail="MFA verification code required.")
        if not verify_mfa_code(user.mfa_secret, payload.mfa_code):
            raise HTTPException(status_code=401, detail="Invalid MFA verification code.")

    if is_admin_roles(user.role_names):
        record_audit_log(db, user.id, "admin_login", "user", user.id, request=request)

    return _issue_session(db, user, request, response)


@router.post("/refresh")
def refresh_session(payload: RefreshRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    raw = payload.refresh_token or request.cookies.get("shapeu_refresh_token")
    if not raw:
        raise HTTPException(status_code=401, detail="Refresh token missing.")

    token_row = (
        db.query(RefreshToken)
        .filter(RefreshToken.token_hash == hash_token(raw), RefreshToken.revoked_at.is_(None))
        .first()
    )
    now = datetime.now(timezone.utc)
    if not token_row:
        raise HTTPException(status_code=401, detail="Invalid or revoked refresh token.")

    exp = token_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=401, detail="Refresh token expired.")

    token_row.revoked_at = now
    user = (
        db.query(User)
        .options(
            joinedload(User.user_roles).joinedload(UserRole.role),
            joinedload(User.customer_profile),
            joinedload(User.vendor_profile),
        )
        .filter(User.id == token_row.user_id, User.is_active == True, User.deleted_at.is_(None))
        .first()
    )
    if not user:
        raise HTTPException(status_code=401, detail="User no longer active.")

    return _issue_session(db, user, request, response)


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    raw = request.cookies.get("shapeu_refresh_token")
    if raw:
        token_row = db.query(RefreshToken).filter(RefreshToken.token_hash == hash_token(raw)).first()
        if token_row and not token_row.revoked_at:
            token_row.revoked_at = datetime.now(timezone.utc)
            db.commit()
    response.delete_cookie("shapeu_access_token")
    response.delete_cookie("shapeu_refresh_token")
    return {"message": "Logged out successfully."}


@router.post("/password-reset/request")
def request_password_reset(payload: PasswordResetRequestIn, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email, User.deleted_at.is_(None)).first()
    # Always respond identically to avoid account enumeration
    reset_token_dev = None
    if user:
        raw_token = secrets.token_urlsafe(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
            )
        )
        db.commit()
        if settings.APP_ENV == "development":
            reset_token_dev = raw_token
    resp = {"message": "If an account matches this email, password reset instructions have been sent."}
    if reset_token_dev:
        resp["dev_reset_token"] = reset_token_dev
    return resp


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirmIn, db: Session = Depends(get_db)):
    token_row = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == hash_token(payload.token), PasswordResetToken.used_at.is_(None))
        .first()
    )
    now = datetime.now(timezone.utc)
    if not token_row:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token.")
    exp = token_row.expires_at if token_row.expires_at.tzinfo else token_row.expires_at.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=400, detail="Reset token has expired.")

    user = db.query(User).filter(User.id == token_row.user_id).first()
    if not user:
        raise HTTPException(status_code=400, detail="User not found.")
    user.password_hash = hash_password(payload.new_password)
    token_row.used_at = now
    # Revoke active refresh tokens
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None)).update(
        {"revoked_at": now}
    )
    db.commit()
    return {"message": "Password updated successfully. Please sign in again."}


@router.get("/providers")
def auth_providers():
    return {
        "email_password": True,
        "google_oauth": bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET),
        "mobile_otp": settings.OTP_PROVIDER != "disabled" and bool(settings.OTP_API_KEY),
    }


@router.get("/me")
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(
            joinedload(User.user_roles).joinedload(UserRole.role),
            joinedload(User.customer_profile),
            joinedload(User.vendor_profile),
        )
        .filter(User.id == user.id)
        .first()
    )
    return _serialize_user(user)


@router.patch("/me")
def update_me(payload: ProfileUpdateIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        cleaned = payload.phone.strip() or None
        if cleaned and db.query(User).filter(User.phone == cleaned, User.id != user.id).first():
            raise HTTPException(status_code=409, detail="Phone number already in use.")
        user.phone = cleaned
    if payload.preferred_language is not None:
        user.preferred_language = payload.preferred_language

    profile = db.query(CustomerProfile).filter(CustomerProfile.user_id == user.id).first()
    if not profile:
        profile = CustomerProfile(user_id=user.id)
        db.add(profile)
    if payload.marketing_opt_in is not None:
        profile.marketing_opt_in = payload.marketing_opt_in
    if payload.analytics_consent is not None:
        profile.analytics_consent = payload.analytics_consent
    if payload.preferred_sizes is not None:
        profile.preferred_sizes = payload.preferred_sizes
    db.commit()
    db.refresh(user)
    return _serialize_user(user)


@router.delete("/me")
def delete_my_account(response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if is_admin_roles(user.role_names):
        raise HTTPException(status_code=400, detail="Admin accounts must be deactivated by a Super Admin.")
    now = datetime.now(timezone.utc)
    user.is_active = False
    user.deleted_at = now
    user.email = f"deleted-{user.id}@anonymized.shapeu.local"
    user.phone = None
    user.full_name = "Deleted Customer"
    user.password_hash = None
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id).update({"revoked_at": now})
    db.commit()
    response.delete_cookie("shapeu_access_token")
    response.delete_cookie("shapeu_refresh_token")
    return {"message": "Your account has been permanently deleted."}


# Addresses CRUD
@router.get("/addresses")
def list_addresses(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Address).filter(Address.user_id == user.id).order_by(Address.is_default.desc(), Address.created_at.desc()).all()
    return [
        {
            "id": a.id,
            "label": a.label,
            "recipient_name": a.recipient_name,
            "phone": a.phone,
            "line1": a.line1,
            "line2": a.line2,
            "landmark": a.landmark,
            "city": a.city,
            "state": a.state,
            "pin_code": a.pin_code,
            "country": a.country,
            "is_default": a.is_default,
        }
        for a in rows
    ]


@router.post("/addresses", status_code=status.HTTP_201_CREATED)
def create_address(payload: AddressIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.is_default:
        db.query(Address).filter(Address.user_id == user.id).update({"is_default": False})
    addr = Address(user_id=user.id, **payload.model_dump())
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return {"id": addr.id, **payload.model_dump()}


@router.delete("/addresses/{address_id}")
def delete_address(address_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    addr = db.query(Address).filter(Address.id == address_id, Address.user_id == user.id).first()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found.")
    db.delete(addr)
    db.commit()
    return {"message": "Address removed."}


# Admin MFA endpoints
@router.post("/mfa/setup")
def setup_mfa(user: User = Depends(require_admin), db: Session = Depends(get_db)):
    secret = generate_mfa_secret()
    user.mfa_secret = secret
    db.commit()
    return {
        "secret": secret,
        "provisioning_uri": get_mfa_provisioning_uri(secret, user.email),
    }


@router.post("/mfa/enable")
def enable_mfa(payload: MfaVerifyIn, request: Request, user: User = Depends(require_admin), db: Session = Depends(get_db)):
    if not user.mfa_secret or not verify_mfa_code(user.mfa_secret, payload.code):
        raise HTTPException(status_code=400, detail="Invalid authenticator code.")
    user.mfa_enabled = True
    record_audit_log(db, user.id, "mfa_enabled", "user", user.id, request=request)
    db.commit()
    return {"mfa_enabled": True}


@router.post("/mfa/disable")
def disable_mfa(payload: MfaVerifyIn, request: Request, user: User = Depends(require_admin), db: Session = Depends(get_db)):
    if not user.mfa_secret or not verify_mfa_code(user.mfa_secret, payload.code):
        raise HTTPException(status_code=400, detail="Invalid authenticator code.")
    user.mfa_enabled = False
    user.mfa_secret = None
    record_audit_log(db, user.id, "mfa_disabled", "user", user.id, request=request)
    db.commit()
    return {"mfa_enabled": False}
