# Production Deployment Guide — SHAPE U

## 1. Infrastructure Topology

- **Frontend (`frontend/`)**: Deploy on **Vercel** (Next.js App Router).
- **Backend API (`backend/`)**: Deploy via Docker on **Render**, **Railway**, or **Google Cloud Run**.
- **AI Colour Intelligence (`ai_service/`)**: Deploy as an internal private Docker service reachable from the backend via `AI_SERVICE_URL` with shared `AI_INTERNAL_API_KEY`.
- **Database**: Managed **PostgreSQL 16** (Supabase, Neon, RDS, or Railway Postgres).
- **Cache / Queue**: Managed **Redis 7** (Upstash or Render Redis).
- **Object Storage**: **Supabase Storage** or **AWS S3 / Cloudflare R2** (`STORAGE_BACKEND=s3`). Never store product images inside PostgreSQL.

## 2. Database Migration & Initial Admin Setup

1. Set `DATABASE_URL=postgresql+psycopg://<user>:<pass>@<host>:5432/<db>` in your backend secret manager.
2. Run Alembic migrations:
   ```bash
   cd backend
   alembic upgrade head
   ```
   *(Alternatively, execute `database/schema.sql` directly on a fresh PostgreSQL database.)*
3. Provision the initial Super Admin via CLI (never hardcode production credentials):
   ```bash
   python -m scripts.create_admin --email owner@shapeu.in --name "SHAPE U Owner" --role "Super Admin"
   ```
4. Immediately sign in at `/admin` and enable TOTP Multi-Factor Authentication via `/api/v1/auth/mfa/setup`.

## 3. Razorpay Production Checklist

1. Configure `RAZORPAY_MODE=live`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in backend environment variables.
2. Register webhook endpoint `https://api.yourdomain.com/api/v1/payments/razorpay/webhook` in the Razorpay Dashboard for `payment.captured` events.
3. Verify `COOKIE_SECURE=true`, `APP_ENV=production`, and exact `ALLOWED_ORIGINS` (HTTPS domain only).

## 4. Backup & Disaster Recovery

- Enable automated daily point-in-time recovery (PITR) snapshots on Managed PostgreSQL (minimum 14-day retention).
- Enable versioning on the S3/Supabase product media bucket.
- Test restoring a staging database snapshot quarterly.
