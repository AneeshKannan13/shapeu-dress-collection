# SHAPE U – My Virtual Fitting Studio & AI Colour Intelligence Documentation

## 1. Architecture Overview
- **Frontend (`frontend/`)**: Next.js App Router + TypeScript + Tailwind CSS + Framer Motion.
  - `ProductCard.tsx`: Subtle `Virtual Try-On` badge + quick `Try It On Me` button on eligible products.
  - `shop/page.tsx`: Dedicated **"See How These Dresses Look When You Wear Them · My Virtual Fitting Studio"** section at the end of the dress listing.
  - `products/[slug]/page.tsx`: Prominent **Try It On Me** button below colour & size selection near Add to Bag, plus the independent **My Colour Palette** (`Will this colour suit me?`) module and **Garment Palette** inspector.
  - `VirtualFittingStudioModal.tsx`: Responsive virtual fitting room with 3 signature Framer Motion animations (curtain entrance, fabric scanning shimmer with honest state labels, and draggable before-and-after comparison slider).
  - `AdminFashionStudioTab.tsx`: **AI Fashion Studio** tab in `/admin/dashboard` for per-product Try-On approval & FASHN category mapping, variant image assignment, global limits/spending caps, and real non-fabricated analytics.
- **Backend (`backend/`)**: FastAPI + SQLAlchemy (PostgreSQL in production / SQLite for local testing).
  - `FashnTryOnService` (`backend/app/services/fashn_tryon.py`): Integrates official `POST https://api.fashn.ai/v1/run` (`tryon-v1.6`), `GET https://api.fashn.ai/v1/status/{id}`, and `GET https://api.fashn.ai/v1/credits`.
  - Upgraded Facial Skin ROI & Lighting CV Pipeline (`backend/app/services/colour_engine/engine.py`): Extracts cheek & forehead regions via OpenCV face detection, excludes eyes/lips/hair/shadows, estimates ambient lighting colour cast, converts RGB -> CIELAB/HSV, and computes inclusive Monk Skin Tone / undertone guidance.

## 2. Environment Variables & Setup
Add `FASHN_API_KEY` strictly on the server (`.env` locally or Vercel Dashboard -> Project Settings -> Environment Variables as **Sensitive**). Never place `FASHN_API_KEY` in `NEXT_PUBLIC_*` variables or client code.

```env
FASHN_API_KEY=your_fashn_api_key_here
FASHN_API_BASE_URL=https://api.fashn.ai/v1
FASHN_MODEL_NAME=tryon-v1.6
TRYON_MAX_UPLOAD_MB=10
TRYON_POLL_INTERVAL_SECONDS=2.0
TRYON_REQUEST_TIMEOUT_SECONDS=30.0
TRYON_DEFAULT_DAILY_LIMIT=3
TRYON_ESTIMATED_COST_PER_CREDIT_USD=0.075
```

### Database Migrations
Run the SQL migration (`database/migrations/002_virtual_tryon_and_colour_studio.sql`) or Alembic (`alembic upgrade head`). On app startup, `ensure_schema_extensions()` in `backend/app/core/database.py` also safely applies any missing columns automatically.

## 3. API Routes Reference
| Endpoint | Auth / Isolation | Description |
| --- | --- | --- |
| `POST /api/try-on/generate` | User or `X-Session-Token` | Validates JPG/PNG/WebP photo (<= 10 MB), strips EXIF, checks quotas/budgets, submits FASHN `tryon-v1.6` run |
| `GET /api/try-on/status/:jobId` | Session/User Ownership Verified | Polls FASHN status (`starting`, `in_queue`, `processing`, `completed`, `failed`, `cancelled`) |
| `DELETE /api/try-on/session/:sessionId` | Session/User Ownership Verified | Deletes session output & clears temporary references |
| `POST /api/try-on/session/:sessionId/save` | Consent Required | Marks completed preview as privately saved for the session |
| `POST /api/colour/analyse` | Consent Required for Photo | Runs facial ROI & lighting CV analysis or manual override + returns palette & dress harmony |
| `GET /api/colour/recommendations` | Optional User / Session | Returns recommended shades & in-stock variants |
| `GET /api/admin/ai/analytics` | Admin RBAC (`ai:read`) | Returns aggregate counts, spend, FASHN credit balance, conversion rates (zero customer photos) |
| `GET / PATCH /api/admin/ai/settings` | Admin RBAC (`ai:read`/`ai:write`) | Updates global model, quality mode, daily limits, spending limits, retention |
| `PATCH /api/admin/products/:id/try-on` | Admin RBAC (`ai:write`) | Controls per-product Try-On eligibility, boutique testing approval, and FASHN category |

## 4. Security, Responsible AI & Cost Controls
- **Zero Fake AI Results**: When `FASHN_API_KEY` is missing, credits are exhausted (`429 OutOfCredits`), or `PoseError`/`ImageLoadError` occurs, honest errors are returned and logged.
- **Privacy & Ownership**: Customer uploads are resized, EXIF-stripped, and transmitted directly over HTTPS as base64 data URIs without saving raw photos by default. Cross-session access returns `403 Forbidden`.
- **Category Safety**: Layered ethnic garments (`three-piece-sets`, sarees, lehengas, dupatta ensembles) default to `tryon_approved = false` until store admins test and explicitly approve them in **AI Fashion Studio**.
- **Cost Optimisation**: 3 free generations per user/session per day (configurable), IP abuse caps, concurrency limit (2), duplicate photo+product+variant caching, `num_samples=1`, `moderation_level="conservative"`, and daily/monthly USD spend circuit breakers.

## 5. Deployment Checklist
1. Set `FASHN_API_KEY` in Vercel Environment Variables (`Sensitive`) for `production` & `preview`.
2. Ensure Vercel Postgres (`DATABASE_URL`) and Vercel Blob (`BLOB_READ_WRITE_TOKEN`) are connected for persistent production data.
3. Run tests locally before push:
   - `cd frontend && npm run typecheck`
   - `.\.venv\Scripts\python.exe -m pytest backend\tests -q`
