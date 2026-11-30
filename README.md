# SHAPE U – Dress Collection

> **Elegance in Every Outfit** · *Your Style. Your Statement.*
> Full-stack fashion e-commerce platform, RBAC Administrator Portal, and **SHAPE U Colour Intelligence** computer vision engine.
> Developed by **SAGBAG INFOTECH**.

---

## Architecture Overview

| Layer | Technology | Location |
|---|---|---|
| **Customer Storefront & Admin UI** | Next.js (App Router, TypeScript), Tailwind CSS, GSAP + ScrollTrigger, Framer Motion, EN & தமிழ் i18n | `frontend/` |
| **Commerce & Admin API** | FastAPI, Python, SQLAlchemy 2.0, Pydantic v2, Alembic | `backend/` |
| **AI Colour Intelligence Service** | Dedicated FastAPI CV microservice (OpenCV, NumPy, Pillow, Scikit-learn K-Means, CIEDE2000) | `ai_service/` |
| **Database Schema** | Production PostgreSQL DDL (30+ normalized tables, integer INR paise monetary units) | `database/schema.sql`, `backend/alembic/` |
| **Container Orchestration** | Docker Compose (PostgreSQL 16, Redis 7, AI Service, FastAPI Backend, Next.js Frontend) | `docker-compose.yml` |

### Official SHAPE U Logo Placement

No logo file was supplied in the repository workspace at build time. A minimal typographic placeholder slot is placed at `frontend/public/brand/shapeu-logo.svg`.
To install the official supplied **SHAPE U** logo without modifying code:
1. Upload it directly inside `/admin` → **Settings → Official Brand Logo**, **or**
2. Place the supplied asset in `frontend/public/brand/` and point `logo_url` in Admin Settings to it.

---

## Local Installation & Quick Start

### Option A: Docker Compose (Recommended for Full Production Parity)

```bash
cp .env.example .env
# Edit .env with strong SECRET_KEY, database password, and Razorpay keys
docker compose up --build
```

Services start on:
- Frontend Storefront: `http://localhost:3000`
- Admin Portal: `http://localhost:3000/admin`
- Backend API & OpenAPI Docs: `http://localhost:8000/docs`
- AI Colour Intelligence Service: `http://localhost:8001/docs`

### Option B: Local Development (Python + Node.js)

1. **Backend & AI Engine**
   ```bash
   python -m venv .venv
   # Windows PowerShell:
   .\.venv\Scripts\Activate.ps1
   # macOS/Linux:
   # source .venv/bin/activate

   pip install -r backend/requirements.txt
   cd backend
   # Run database migrations (defaults to SQLite locally if PostgreSQL DATABASE_URL is not set)
   alembic upgrade head

   # Create initial Super Admin securely (never hardcoded)
   python -m scripts.create_admin --email admin@shapeu.in --name "SHAPE U Admin" --role "Super Admin"

   # Optional: load clearly marked demonstration products & run real CV colour extraction
   python -m scripts.seed_demo

   # Start FastAPI server
   uvicorn app.main:app --reload --port 8000
   ```

2. **Optional Standalone AI Microservice**
   ```bash
   cd ai_service
   uvicorn app.main:app --reload --port 8001
   ```
   *(If `AI_SERVICE_URL` is unset in `.env`, the backend runs the exact same OpenCV/K-Means/CIEDE2000 engine in-process.)*

3. **Frontend (Next.js)**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

---

## Running Automated Tests

```bash
# Backend + AI Colour Intelligence unit, integration, RBAC, payment, and inventory tests
.\.venv\Scripts\python.exe -m pytest backend/tests -v

# Frontend TypeScript check & production build verification
cd frontend
npm run typecheck
npm run build
```

---

## Documentation Suite

- [Production Deployment Guide](docs/DEPLOYMENT.md)
- [Administrator User Manual](docs/ADMIN_MANUAL.md)
- [AI Colour Intelligence Model Documentation](docs/AI_COLOUR_MODEL.md)
- [Security & Privacy Architecture](docs/SECURITY_AND_PRIVACY.md)
- [REST API Reference](docs/API_REFERENCE.md)
