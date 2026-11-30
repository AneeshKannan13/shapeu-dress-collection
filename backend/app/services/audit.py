from typing import Any, Dict, Optional
from fastapi import Request
from sqlalchemy.orm import Session
from app.models.models import AdminAuditLog, Role
from app.core.security import ROLE_PERMISSIONS


def ensure_default_roles(db: Session) -> None:
    for role_name, perms in ROLE_PERMISSIONS.items():
        existing = db.query(Role).filter(Role.name == role_name).first()
        if not existing:
            db.add(Role(name=role_name, description=f"{role_name} role", permissions=perms))
    db.commit()


def record_audit_log(
    db: Session,
    actor_user_id: Optional[str],
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    changes: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> None:
    ip = request.client.host if (request and request.client) else None
    ua = request.headers.get("user-agent", "")[:500] if request else None
    log = AdminAuditLog(
        actor_user_id=actor_user_id,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id else None,
        changes=changes,
        ip_address=ip,
        user_agent=ua,
    )
    db.add(log)
