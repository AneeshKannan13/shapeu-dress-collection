from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import admin, analytics, auth, cart_checkout, catalog, colour_studio
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.middleware import InMemoryRateLimitMiddleware, SecurityHeadersMiddleware
from app.services.audit import ensure_default_roles

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Path(settings.LOCAL_STORAGE_PATH).mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_default_roles(db)
        if settings.AUTO_SEED_DEMO:
            from app.models.models import Product
            if db.query(Product).count() == 0:
                from scripts.seed_demo import seed_demo
                seed_demo()
    finally:
        db.close()
    yield


app = FastAPI(
    title="SHAPE U – Dress Collection API",
    version="1.0.0",
    description=(
        "Production fashion e-commerce backend, inventory/order engine, RBAC administrator API, "
        "and SHAPE U Colour Intelligence integration."
    ),
    lifespan=lifespan,
)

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
app.include_router(analytics.router, prefix=API_PREFIX)
app.include_router(admin.router, prefix=API_PREFIX)


@app.get("/health")
@app.get(f"{API_PREFIX}/health")
def health_check():
    return {"status": "ok", "app": settings.APP_NAME, "env": settings.APP_ENV}
