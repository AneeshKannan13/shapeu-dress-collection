import time
from collections import defaultdict, deque
from typing import Deque, Dict
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from app.core.config import get_settings

settings = get_settings()


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
        if settings.APP_ENV == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response


class InMemoryRateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window per-IP rate limiter (Redis-backed recommended for multi-worker production)."""

    def __init__(self, app, max_requests_per_minute: int = 180):
        super().__init__(app)
        self.max_requests = max_requests_per_minute
        self.hits: Dict[str, Deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        # Skip health and static media checks from strict throttling
        if request.url.path in ("/health", "/api/v1/health") or request.url.path.startswith("/media/"):
            return await call_next(request)

        client_ip = request.client.host if request.client else "unknown"
        is_auth = request.url.path.startswith("/api/v1/auth/")
        bucket_key = f"{client_ip}:auth" if is_auth else client_ip
        now = time.time()
        window_start = now - 60.0
        bucket = self.hits[bucket_key]
        while bucket and bucket[0] < window_start:
            bucket.popleft()

        # Stricter rate limit on auth login/reset endpoints (isolated per-IP auth bucket)
        limit = 30 if is_auth else self.max_requests
        if len(bucket) >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Please try again shortly."},
            )
        bucket.append(now)
        return await call_next(request)
