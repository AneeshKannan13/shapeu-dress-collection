# REST API Reference — SHAPE U (`/api/v1`)

Interactive OpenAPI/Swagger documentation is automatically served at `GET /docs` and `GET /openapi.json` when the backend is running.

## Authentication & Account
- `POST /api/v1/auth/register` — Register customer account
- `POST /api/v1/auth/login` — Customer or Admin login (supports `mfa_code` & `require_admin`)
- `POST /api/v1/auth/refresh` — Rotate refresh token
- `POST /api/v1/auth/logout` — Revoke refresh token & clear session cookies
- `POST /api/v1/auth/password-reset/request` & `/confirm` — Password recovery
- `GET / PATCH / DELETE /api/v1/auth/me` — Profile read, update & permanent account deletion
- `GET / POST / DELETE /api/v1/auth/addresses` — Multiple delivery addresses
- `POST /api/v1/auth/mfa/setup`, `/enable`, `/disable` — Admin TOTP MFA lifecycle

## Storefront & Catalogue
- `GET /api/v1/storefront/bootstrap` — Settings, announcements, categories, featured collections, new arrivals, colour swatches, Instagram items
- `GET /api/v1/categories`, `GET /api/v1/collections`
- `GET /api/v1/products` — Full faceted catalogue filtering, personalised palette filtering, sorting, pagination
- `GET /api/v1/products/{slug_or_id}` — Product detail, variant pricing/stock, size chart, approved AI colour analysis, WhatsApp order link, verified reviews, related products
- `POST /api/v1/products/{product_id}/reviews` — Verified customer review submission

## AI Colour Studio
- `GET / POST /api/v1/colour-studio/profile` — Retrieve or save customer/guest colour profile & receive recommended products
- `POST /api/v1/colour-studio/selfie-analyze` — Consent-gated ephemeral in-memory selfie colour sampling

## Shopping Bag, Wishlist, Checkout & Orders
- `GET /api/v1/cart`, `POST /api/v1/cart/items`, `PATCH / DELETE /api/v1/cart/items/{id}`
- `POST / DELETE /api/v1/cart/coupon`
- `GET / POST / DELETE /api/v1/wishlist`
- `POST /api/v1/checkout` — Transactional guest/authenticated checkout (Razorpay, COD, WhatsApp) with idempotency key
- `POST /api/v1/payments/razorpay/verify` — Backend HMAC-SHA256 payment verification
- `POST /api/v1/payments/razorpay/webhook` — Signed Razorpay webhook receiver
- `GET /api/v1/orders`, `GET /api/v1/orders/track/{order_number}`, `POST /api/v1/orders/{id}/cancel`

## Administrator Portal (`/api/v1/admin/*`, RBAC-Protected)
- `GET /api/v1/admin/overview` — Real DB metrics with date period filtering
- `GET / POST / PATCH / DELETE /api/v1/admin/products`, `/duplicate`, `/import-csv`, `/export-csv`
- `POST / PATCH /api/v1/admin/products/{id}/variants`, `POST / PATCH /api/v1/admin/products/{id}/images`
- `GET / POST /api/v1/admin/inventory`, `/adjust`, `/transactions`
- `GET / PATCH /api/v1/admin/orders`, `/{id}/status`, `/{id}/invoice`, `/export-csv`
- `GET / POST / DELETE /api/v1/admin/coupons`, `/marketing`
- `GET /api/v1/admin/ai/overview`, `PATCH /api/v1/admin/ai/analyses/{id}`, `POST /api/v1/admin/ai/products/{id}/regenerate`
- `GET / PUT /api/v1/admin/settings`, `POST /api/v1/admin/settings/logo`
- `GET /api/v1/admin/audit-logs`, `POST /api/v1/admin/users`
