import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import jwt
import pyotp
from app.core.config import get_settings

settings = get_settings()

# Role definitions and fine-grained backend permissions
ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "Super Admin": ["*"],
    "Product Manager": [
        "products:read", "products:write", "products:delete",
        "categories:write", "collections:write",
        "inventory:read", "inventory:write",
        "ai:read", "ai:write",
        "media:write",
        "analytics:read",
    ],
    "Order Manager": [
        "orders:read", "orders:write",
        "inventory:read",
        "analytics:read",
    ],
    "Content Manager": [
        "marketing:read", "marketing:write",
        "categories:write", "collections:write",
        "settings:read", "settings:write",
        "media:write",
    ],
    "Analyst": [
        "analytics:read",
        "orders:read",
        "products:read",
        "ai:read",
    ],
    "Vendor": [
        "vendor:self",
        "products:read",
        "products:write",
        "inventory:read",
        "inventory:write",
        "media:write",
    ],
    "Customer": [
        "customer:self",
    ],
}

ADMIN_ROLES = {"Super Admin", "Product Manager", "Order Manager", "Content Manager", "Analyst"}
VENDOR_ROLES = {"Vendor"}


def hash_password(password: str) -> str:
    """Secure PBKDF2-HMAC-SHA256 password hashing with random salt (260k iterations)."""
    salt = secrets.token_hex(16)
    iterations = 260_000
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    return f"pbkdf2_sha256${iterations}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    if not stored_hash or not password:
        return False
    try:
        scheme, iter_str, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(
    subject: str,
    roles: List[str],
    extra: Optional[Dict[str, Any]] = None,
    expires_minutes: Optional[int] = None,
) -> str:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload: Dict[str, Any] = {
        "sub": subject,
        "roles": roles,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token_raw() -> str:
    return secrets.token_urlsafe(48)


def decode_access_token(token: str) -> Dict[str, Any]:
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])


def generate_mfa_secret() -> str:
    return pyotp.random_base32()


def verify_mfa_code(secret: str, code: str) -> bool:
    if not secret or not code:
        return False
    totp = pyotp.TOTP(secret)
    return totp.verify(code.strip(), valid_window=1)


def get_mfa_provisioning_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name="SHAPE U Admin")


def has_permission(user_roles: List[str], required_permission: str) -> bool:
    for role in user_roles:
        perms = ROLE_PERMISSIONS.get(role, [])
        if "*" in perms or required_permission in perms:
            return True
    return False


def is_admin_roles(user_roles: List[str]) -> bool:
    return any(r in ADMIN_ROLES for r in user_roles)


def is_vendor_roles(user_roles: List[str]) -> bool:
    return any(r in VENDOR_ROLES for r in user_roles)
