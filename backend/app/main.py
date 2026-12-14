import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import anyio
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.routes import admin, admin_ai, analytics, auth, cart_checkout, catalog, colour_module, colour_studio, tryon, vendor
from app.core.blob_db_sync import is_blob_db_sync_enabled, pull_db_if_newer, push_db_snapshot
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine, ensure_schema_extensions
from app.core.middleware import InMemoryRateLimitMiddleware, SecurityHeadersMiddleware
from app.services.audit import ensure_default_roles

settings = get_settings()


def _bootstrap_database():
    Path(settings.LOCAL_STORAGE_PATH).mkdir(parents=True, exist_ok=True)
    pulled_existing = pull_db_if_newer(force=True)
    Base.metadata.create_all(bind=engine)
    ensure_schema_extensions()
    db = SessionLocal()
    seeded_fresh = False
    try:
        ensure_default_roles(db)
        if settings.BOOTSTRAP_ADMIN_EMAIL and settings.BOOTSTRAP_ADMIN_PASSWORD:
            from app.core.security import hash_password
            from app.models.models import Role, User, UserRole

            admin_email = settings.BOOTSTRAP_ADMIN_EMAIL.lower().strip()
            deterministic_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"shapeu-admin:{admin_email}"))
            admin_user = db.query(User).filter(User.email == admin_email).first()
            if not admin_user:
                admin_user = User(
                    id=deterministic_id,
                    email=admin_email,
                    full_name=settings.BOOTSTRAP_ADMIN_NAME,
                    password_hash=hash_password(settings.BOOTSTRAP_ADMIN_PASSWORD),
                    is_active=True,
                    is_email_verified=True,
                )
                db.add(admin_user)
                db.flush()
            else:
                admin_user.password_hash = hash_password(settings.BOOTSTRAP_ADMIN_PASSWORD)
                admin_user.is_active = True

            super_role = db.query(Role).filter(Role.name == "Super Admin").first()
            if super_role:
                linked = (
                    db.query(UserRole)
                    .filter(UserRole.user_id == admin_user.id, UserRole.role_id == super_role.id)
                    .first()
                )
                if not linked:
                    db.add(UserRole(user_id=admin_user.id, role_id=super_role.id))
            db.commit()

        if settings.AUTO_SEED_DEMO:
            from app.models.models import Product
            if db.query(Product).count() == 0:
                from scripts.seed_demo import seed_demo
                seed_demo()
                seeded_fresh = True
    finally:
        db.close()

    if seeded_fresh or (not pulled_existing and is_blob_db_sync_enabled()):
        push_db_snapshot()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _bootstrap_database()
    yield


# Ensure DB & bootstrap admin exist on Vercel serverless cold starts
if os.getenv("VERCEL") == "1":
    _bootstrap_database()


app = FastAPI(
    title="SHAPE U – Dress Collection API",
    version="1.0.0",
    description=(
        "Production fashion e-commerce backend, inventory/order engine, RBAC administrator API, "
        "and SHAPE U Colour Intelligence integration."
    ),
    lifespan=lifespan,
)

class BlobDBSyncAndCacheMiddleware(BaseHTTPMiddleware):
    """Keeps SQLite consistent across Vercel serverless containers and prevents stale API caching."""

    SKIP_PUSH_SUFFIXES = (
        "/ai/preview-colour",
        "/colour-studio/selfie-analyze",
        "/analytics/events",
        "/auth/login",
    )

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        is_api = path.startswith("/api/")
        is_write = request.method in ("POST", "PATCH", "PUT", "DELETE")

        if is_api and is_blob_db_sync_enabled():
            await anyio.to_thread.run_sync(pull_db_if_newer, is_write)

        response = await call_next(request)

        if is_api:
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
            if (
                is_write
                and response.status_code < 400
                and is_blob_db_sync_enabled()
                and not any(path.endswith(s) for s in self.SKIP_PUSH_SUFFIXES)
            ):
                await anyio.to_thread.run_sync(push_db_snapshot)

        return response


app.add_middleware(BlobDBSyncAndCacheMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(InMemoryRateLimitMiddleware, max_requests_per_minute=settings.RATE_LIMIT_PER_MINUTE)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve locally uploaded media files cleanly when STORAGE_BACKEND=local
media_path = Path(settings.LOCAL_STORAGE_PATH)
media_path.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=str(media_path)), name="media")

API_PREFIX = "/api/v1"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(catalog.router, prefix=API_PREFIX)
app.include_router(cart_checkout.router, prefix=API_PREFIX)
app.include_router(colour_studio.router, prefix=API_PREFIX)
app.include_router(colour_module.router, prefix=API_PREFIX)
app.include_router(tryon.router, prefix=API_PREFIX)
app.include_router(analytics.router, prefix=API_PREFIX)
app.include_router(admin.router, prefix=API_PREFIX)
app.include_router(admin_ai.router, prefix=API_PREFIX)
app.include_router(vendor.router, prefix=API_PREFIX)

# Literal /api/* aliases so exact documented paths (/api/try-on/..., /api/colour/..., /api/admin/...) also resolve
app.include_router(tryon.router, prefix="/api")
app.include_router(colour_module.router, prefix="/api")
app.include_router(admin_ai.router, prefix="/api")
app.include_router(vendor.router, prefix="/api")


@app.get("/health")
@app.get(f"{API_PREFIX}/health")
def health_check():
    return {"status": "ok", "app": settings.APP_NAME, "env": settings.APP_ENV}
