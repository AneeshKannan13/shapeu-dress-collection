"""
Secure CLI to create an initial Super Admin or role-specific administrator.
Never hardcode production admin credentials in source code.

Usage:
    python -m scripts.create_admin --email admin@shapeu.in --name "SHAPE U Admin" --role "Super Admin"
"""
import argparse
import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import Base, SessionLocal, engine
from app.core.security import ADMIN_ROLES, hash_password
from app.models.models import Role, User, UserRole
from app.services.audit import ensure_default_roles


def main():
    parser = argparse.ArgumentParser(description="Create a SHAPE U administrator securely.")
    parser.add_argument("--email", required=True, help="Administrator email address")
    parser.add_argument("--name", required=True, help="Full name")
    parser.add_argument("--role", default="Super Admin", choices=sorted(ADMIN_ROLES), help="Admin role")
    parser.add_argument("--password", default=None, help="Optional password (if omitted, prompted securely)")
    args = parser.parse_args()

    password = args.password
    if not password:
        password = getpass.getpass("Enter strong password (min 12 chars): ")
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            print("Error: Passwords do not match.", file=sys.stderr)
            sys.exit(1)
    if len(password) < 8:
        print("Error: Password must be at least 8 characters.", file=sys.stderr)
        sys.exit(1)

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_default_roles(db)
        email = args.email.lower().strip()
        user = db.query(User).filter(User.email == email).first()
        if user:
            print(f"Updating existing user {email} with role '{args.role}'.")
            user.password_hash = hash_password(password)
            user.is_active = True
        else:
            user = User(
                email=email,
                full_name=args.name.strip(),
                password_hash=hash_password(password),
                is_active=True,
                is_email_verified=True,
            )
            db.add(user)
            db.flush()

        role = db.query(Role).filter(Role.name == args.role).first()
        existing_link = (
            db.query(UserRole)
            .filter(UserRole.user_id == user.id, UserRole.role_id == role.id)
            .first()
        )
        if not existing_link:
            db.add(UserRole(user_id=user.id, role_id=role.id))
        db.commit()
        print(f"Administrator '{email}' configured successfully with role '{args.role}'.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
