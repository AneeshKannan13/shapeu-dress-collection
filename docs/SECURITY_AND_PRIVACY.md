# Security & Privacy Architecture — SHAPE U

## Authentication & Authorization
- **Password Hashing**: PBKDF2-HMAC-SHA256 with 260,000 iterations and per-user cryptographic salt.
- **Session Management**: Short-lived signed JWT access tokens + rotating hashed refresh tokens (`HttpOnly`, `SameSite`, `Secure` in production) with full revocation on logout or password reset.
- **Backend RBAC**: Every `/api/v1/admin/*` route enforces fine-grained permissions via FastAPI dependencies (`require_permission`, `require_roles`), never relying on frontend hiding.
- **Admin MFA**: Built-in RFC 6238 TOTP Multi-Factor Authentication (`pyotp`) for administrator accounts.
- **No Hardcoded Credentials**: Administrators are provisioned solely via `scripts/create_admin.py` or by an authenticated Super Admin.

## Application & API Security
- **Input Validation & SQL Injection Prevention**: Strict Pydantic v2 schemas and parameterized SQLAlchemy 2.0 ORM queries across all endpoints.
- **Rate Limiting & Security Headers**: Sliding-window per-IP rate limiting (stricter on `/auth/*`) plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and production HSTS.
- **Secure Media Uploads**: Strict magic-byte Pillow verification (`img.verify()`), max byte size & resolution caps, and full WebP re-encoding to strip EXIF metadata and neutralize polyglot payloads.
- **Payment Security**: Raw card data never touches SHAPE U servers. Razorpay checkout verifications and webhooks enforce constant-time `hmac.compare_digest` SHA-256 signature verification and idempotent order state transitions.
- **Transactional Inventory**: Stock reservation, confirmation deduction, and cancellation restoration use transactional database locking (`SELECT ... FOR UPDATE` on PostgreSQL) to prevent overselling.
- **Immutable Audit Logs**: Every admin login and state-changing admin action is logged in `admin_audit_logs` with actor ID, action, resource, diff payload, IP, and User-Agent.

## Customer Privacy
- **Ephemeral Selfie Processing**: Optional selfies in the AI Colour Studio are never persisted to disk, database, or object storage and require explicit consent.
- **Analytics Consent**: Storefront tracking honours explicit user consent (`Allow Analytics` vs `Essential Only`) and avoids third-party ad networks.
- **Account Deletion**: Customers can permanently delete and anonymize their accounts directly from `/account`.
