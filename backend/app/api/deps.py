from typing import Callable, List, Optional
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, joinedload
from app.core.database import get_db
from app.core.security import decode_access_token, has_permission, is_admin_roles, is_vendor_roles
from app.models.models import User, UserRole, VendorProfile

bearer_scheme = HTTPBearer(auto_error=False)


def _extract_token(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials],
) -> Optional[str]:
    if credentials and credentials.credentials:
        return credentials.credentials
    return request.cookies.get("shapeu_access_token")


def get_optional_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    token = _extract_token(request, credentials)
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        user_id = payload.get("sub")
        user_email = payload.get("email")
        if not user_id and not user_email:
            return None
    except jwt.PyJWTError:
        return None
    user = None
    if user_id:
        user = (
            db.query(User)
            .options(joinedload(User.user_roles).joinedload(UserRole.role))
            .filter(User.id == user_id, User.is_active == True, User.deleted_at.is_(None))
            .first()
        )
    if not user and user_email:
        user = (
            db.query(User)
            .options(joinedload(User.user_roles).joinedload(UserRole.role))
            .filter(User.email == user_email.lower(), User.is_active == True, User.deleted_at.is_(None))
            .first()
        )
    return user


def get_current_user(
    user: Optional[User] = Depends(get_optional_user),
) -> User:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not is_admin_roles(user.role_names):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required.",
        )
    return user


def require_permission(permission: str) -> Callable:
    def _checker(user: User = Depends(require_admin)) -> User:
        if not has_permission(user.role_names, permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission: {permission}",
            )
        return user

    return _checker


def require_roles(allowed_roles: List[str]) -> Callable:
    def _checker(user: User = Depends(get_current_user)) -> User:
        if not any(r in allowed_roles for r in user.role_names):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role privileges.",
            )
        return user

    return _checker


def require_vendor(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
    if not is_vendor_roles(user.role_names):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vendor partner access required.",
        )
    vp = db.query(VendorProfile).filter(VendorProfile.user_id == user.id).first()
    if vp and vp.status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your vendor account is currently paused. Please contact SHAPE U support.",
        )
    return user
