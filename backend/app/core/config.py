import os
from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

_IS_VERCEL = os.getenv("VERCEL") == "1"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "SHAPE U – Dress Collection"
    APP_ENV: str = "production" if _IS_VERCEL else "development"
    DEBUG: bool = False
    SECRET_KEY: str = "dev-only-change-in-production-shapeu-secret-key-64chars"
    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_URL: str = "http://localhost:8000"
    AI_SERVICE_URL: str = ""
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    AUTO_SEED_DEMO: bool = _IS_VERCEL
    BOOTSTRAP_ADMIN_EMAIL: str = ""
    BOOTSTRAP_ADMIN_PASSWORD: str = ""
    BOOTSTRAP_ADMIN_NAME: str = "SHAPE U Super Admin"

    DATABASE_URL: str = "sqlite:////tmp/shapeu.db" if _IS_VERCEL else "sqlite:///./shapeu_local.db"

    REDIS_URL: str = "redis://localhost:6379/0"
    AI_ASYNC_ENABLED: bool = False

    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    COOKIE_SECURE: bool = _IS_VERCEL
    COOKIE_SAMESITE: str = "lax"
    CSRF_SECRET: str = "dev-csrf-secret-change-in-production"
    RATE_LIMIT_PER_MINUTE: int = 180

    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    OTP_PROVIDER: str = "disabled"
    OTP_API_KEY: str = ""

    STORAGE_BACKEND: str = "local"  # local | s3
    LOCAL_STORAGE_PATH: str = "/tmp/shapeu_uploads" if _IS_VERCEL else "./storage/uploads"
    PUBLIC_STORAGE_BASE_URL: str = "/media" if _IS_VERCEL else "http://localhost:8000/media"
    S3_BUCKET_NAME: str = ""
    S3_REGION: str = "ap-south-1"
    S3_ENDPOINT_URL: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""

    RAZORPAY_MODE: str = "test"  # test | live
    RAZORPAY_KEY_ID: str = "rzp_test_shapeu_demo"
    RAZORPAY_KEY_SECRET: str = "shapeu_test_razorpay_secret"
    RAZORPAY_WEBHOOK_SECRET: str = "shapeu_test_webhook_secret"

    AI_INTERNAL_API_KEY: str = "dev-internal-ai-key"
    AI_CONFIDENCE_REVIEW_THRESHOLD: float = 0.68
    AI_SELFIE_MAX_MB: int = 5

    # Virtual Try-On Provider:
    # - "fashn_vton_1_5" (DEFAULT, 100% Free Apache-2.0 fashn-AI/fashn-vton-1.5 via self-hosted GPU or HF ZeroGPU Spaces)
    # - "fashn_api" (Optional paid FASHN Developer API when FASHN_API_KEY is configured)
    TRYON_PROVIDER: str = "fashn_vton_1_5"
    VTON_SELF_HOSTED_URL: str = ""
    FASHN_VTON_SPACE_URLS: str = (
        "https://merve-fashn-vton-1-5.hf.space,"
        "https://nymbo-fashn-vton-1-5.hf.space,"
        "https://fashn-ai-fashn-vton-1-5.hf.space"
    )
    FASHN_API_KEY: str = ""
    FASHN_API_BASE_URL: str = "https://api.fashn.ai/v1"
    FASHN_MODEL_NAME: str = "fashn-vton-1.5"
    TRYON_MAX_UPLOAD_MB: int = 10
    TRYON_POLL_INTERVAL_SECONDS: float = 2.0
    TRYON_REQUEST_TIMEOUT_SECONDS: float = 55.0
    TRYON_DEFAULT_DAILY_LIMIT: int = 10
    TRYON_ESTIMATED_COST_PER_CREDIT_USD: float = 0.0

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]


@lru_cache()
def get_settings() -> Settings:
    return Settings()
