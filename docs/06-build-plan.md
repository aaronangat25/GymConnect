# 06 — Phased Build Plan & Free-Tier Deployment Guide

GymConnect will be built using the **Iterative and Incremental Model** across 6 verifiable phases so every layer works end-to-end before adding the next module.

## 1. Target Repository Layout

```text
GymConnect/
├── AGENTS.md                      # Shared workspace rules for all agents & workers
├── .agents/skills/                # Project-specific Antigravity skills (feature + deploy)
├── .github/workflows/ci.yml       # GitHub Actions: ruff, pytest, tsc --noEmit, npm build
├── docs/                          # Planning & architecture documentation (complete)
├── backend/
│   ├── alembic/                   # Explicit PostgreSQL migrations
│   ├── app/
│   │   ├── core/                  # Config, Argon2/JWT/HMAC security, RBAC & branch deps
│   │   ├── db/                    # Async SQLAlchemy engine & session
│   │   ├── models/                # 18 normalized ORM models
│   │   ├── schemas/               # Pydantic v2 request/response schemas
│   │   ├── routers/               # Domain routers (/api/v1/*)
│   │   ├── services/              # Transactional services, locks, AI grounding, audit logs
│   │   └── main.py                # FastAPI entrypoint
│   ├── scripts/seed.py            # Deterministic 4-branch demo seed script
│   ├── tests/                     # Pytest async integration & concurrency tests
│   ├── Dockerfile                 # Multi-stage slim Python 3.12 image
│   └── pyproject.toml             # Ruff, Pytest, dependencies
├── frontend/
│   ├── src/
│   │   ├── api/                   # Typed fetch client + auto refresh handling
│   │   ├── components/            # Shared UI, Leaflet map, QR widget, AI Chatbot drawer
│   │   ├── features/              # Landing, Portal, Shop, Coach, Desk/POS, Kiosk, Inventory, Admin
│   │   ├── schemas/               # Zod form & API schemas
│   │   └── routes/                # Role-guarded React Router setup
│   ├── vercel.json                # SPA fallback + /api/* reverse proxy rewrite to Render
│   ├── Dockerfile                 # Multi-stage Node build + Nginx static serve
│   └── package.json
├── render.yaml                    # Optional Render Free Blueprint for FastAPI
├── docker-compose.yml             # Local PostgreSQL 16 + Mailpit + Backend + Frontend
└── .env.example                   # Template environment variables (zero secrets)
```

## 2. Multi-Agent Team Execution Plan

To avoid merge conflicts on shared scaffolding while giving you hands-on multi-agent experience:

- **Phase 1 (Coordinator-Led Foundation)**: Built cleanly in one pass so Git, Docker Compose, GitHub Actions CI, all 18 SQLAlchemy models, Alembic migration, seed script, and API/frontend scaffolds are locked as shared contracts.
- **Phases 2–6 (Parallel Role-Based Agents via Subagents or `/teamwork`)**:
  1. **Coordinator (Tech Lead)**: Reviews PR/diff boundaries, owns schema migrations and shared contracts, integrates outputs, and runs final verification.
  2. **Backend Engineer**: Implements FastAPI schemas, services, routers, RBAC + branch-scoping guards, and `pytest` suites under `backend/app/` and `backend/tests/`.
  3. **Frontend Engineer**: Implements React views, Zod forms, Leaflet map, QR scanner/kiosk UI, and AI chat drawer under `frontend/src/`.
  4. **QA & Browser Engineer**: Verifies running app flows in a real browser across desktop (`1280px`) and mobile (`360px`), checks console/network cleanliness, and validates edge cases (expired QR, wrong branch, concurrent checkout, demo reset).

## 3. Iterative Implementation Phases

### Phase 1 — Foundation, CI, Database & Seed Data
- Initialize clean Git repo inside `GymConnect/`, `.gitignore`, `.env.example`, `.github/workflows/ci.yml` (runs `ruff`, `pytest` against a Postgres 16 service container, `tsc --noEmit`, and `npm run build` on push/PR), `render.yaml`, `frontend/vercel.json`, and `docker-compose.yml`.
- Scaffold FastAPI (`pyproject.toml`, `ruff`, `pytest`) and React + Vite + TypeScript + Tailwind CSS v4.
- Implement all 18 SQLAlchemy 2.0 models, initial Alembic migration with all constraints/indexes, `scripts/seed.py`, and `POST /api/v1/demo/reset` (guarded by `DEMO_MODE=true`).
- **Verification Gate**: `alembic upgrade head`, `python scripts/seed.py`, `GET /api/v1/health` returns `200`, `ruff check`, `pytest`, and `tsc --noEmit` pass.

### Phase 2 — Auth, RBAC, Multi-Branch APIs & Public Brand Landing Page
- Implement Argon2id auth, JWT access + HttpOnly rotating refresh cookies, `require_roles`, and `require_branch_scope`.
- Build public endpoints (`/branches`, `/plans`, `/coaches`, `/shop/products`).
- Build the **IronPulse Fitness** landing page: Hero gym intro, Services & Facilities grid, Interactive Leaflet + OpenStreetMap multi-branch locator with live occupancy badges, Pricing comparison (Single vs. All-Branch), Coaches preview, and Login/Register with Portfolio Demo Quick-Fill.
- **Verification Gate**: Auth & branch-scoping `pytest` suite passes; landing page & map verified across desktop and mobile viewports.

### Phase 3 — Memberships, Simulated Payments, Freezes & Customer Portal
- Build subscription checkout, simulated GCash/Maya/Card gateway modal, signed internal webhook activation, digital receipts, membership freezes, notifications inbox, and member feedback.
- Build Customer Portal (`/portal`) displaying active subscription, days remaining, payment/attendance history, and freeze request workflow.
- **Verification Gate**: End-to-end subscription -> simulated webhook -> active membership -> receipt test passes.

### Phase 4 — QR Entrance Access Control, Anti-Passback & Offline Kiosk
- Implement HMAC-signed 60-second single-use QR generation (`/qr/generate`) and row-locked validation (`/qr/validate`) enforcing expiry, single-use, branch scope, and `is_inside` anti-passback.
- Implement Front Desk manual door override (mandatory reason + audit log), Walk-In pass issuer, and live entrance feed.
- Build `/kiosk` with webcam scanning (`html5-qrcode`), token test simulator, **Offline Mode toggle** (`IndexedDB` cached branch snapshot + local queue), and idempotent `/qr/sync`.
- **Verification Gate**: Automated tests verify valid scan, token reuse rejection, wrong-branch denial, anti-passback denial, manual override audit trail, and offline queue deduplication.

### Phase 5 — Coaching, Multi-Branch Pickup Shop, POS & Branch Inventory
- Implement Coach slot publishing (with overlap prevention), customer booking requests, coach accept/decline, completion, and progress notes (`/coach` & `/portal/coaching`).
- Implement branch-aware Online Pickup Shop (`/shop`), atomic `SELECT ... FOR UPDATE` stock deduction, pending-order cancellation with stock restoration, 24h unpaid order sweeper, Front Desk POS counter checkout (`/desk/pos`), and Branch Inventory & Pickup Queue (`/inventory`).
- **Verification Gate**: Concurrent checkout `pytest` confirms zero overselling; stock restoration on cancel and low-stock alert triggers pass.

### Phase 6 — Grounded Gemini AI Chatbot, Analytics, Audit Trail & Polish
- Implement `POST /api/v1/ai/chat` using `google-genai` (`gemini-2.5-flash` free tier) grounded on live cached DB snapshots, plus deterministic fallback when no key or rate-limited.
- Build the floating AI Chatbot widget with starter chips and clickable action links.
- Build Branch Manager & Super Admin analytics (`/admin`), HQ CRUD (`/admin/manage`), immutable audit trail viewer, and CSV export.
- Run full regression suite (`ruff`, `pytest`, `tsc --noEmit`, `npm run build`) and browser UI walkthrough across all 6 roles.
- **Verification Gate**: All automated checks green, zero console/network errors, responsive mobile/desktop audit complete.

## 4. Environment Variables (`.env.example`)

```env
# Database
DATABASE_URL=postgresql+asyncpg://gymconnect:gymconnect@localhost:5432/gymconnect

# Security (replace with strong random values in production)
JWT_SECRET=change-me-in-production-min-32-chars
QR_HMAC_SECRET=change-me-in-production-min-32-chars
CORS_ORIGINS=http://localhost:5173
COOKIE_SAMESITE=lax
COOKIE_SECURE=false

# Portfolio Demo Controls (set false for a real gym deployment)
DEMO_MODE=true

# AI Inquiry Chatbot (optional — deterministic fallback runs automatically if omitted)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash

# Email (local Mailpit default; optional Resend key for production)
SMTP_HOST=localhost
SMTP_PORT=1025
RESEND_API_KEY=

# Frontend (use /api/v1 in prod when using Vercel/Cloudflare reverse proxy rewrite)
VITE_API_BASE_URL=http://localhost:8000/api/v1
```

## 5. 100% Free-Tier Production Deployment & CI/CD Checklist

1. **GitHub Repository & CI (`.github/workflows/ci.yml`)**: Push to GitHub; every push and PR runs PostgreSQL-backed `pytest`, `ruff check`, `tsc --noEmit`, and `npm run build` automatically.
2. **PostgreSQL (Neon Free or Supabase Free)**: Create project, copy SSL connection string (`postgresql+asyncpg://...?ssl=require`) into `DATABASE_URL`, run `alembic upgrade head` and `python scripts/seed.py`.
3. **Backend API (Render Free Web Service)**: Connect GitHub repo with `render.yaml` / `backend/Dockerfile`, enable auto-deploy on `main`, set `DATABASE_URL`, `JWT_SECRET`, `QR_HMAC_SECRET`, `CORS_ORIGINS`, `DEMO_MODE=true`, and optional `GEMINI_API_KEY`. Set health check path to `/api/v1/health`.
4. **Frontend SPA (Vercel Hobby or Cloudflare Pages)**: Connect GitHub repo (`frontend/` root, `npm run build`, output `dist`), enable auto-deploy on `main`, configure `/api/*` reverse-proxy rewrite to Render (keeping `HttpOnly` refresh cookies first-party across Safari/Chrome), and set `VITE_API_BASE_URL=/api/v1`.
5. **Portfolio Cold-Start & Demo Reset**: Because Render Free spins down after 15 minutes idle, the frontend pings `/api/v1/health` on load with a clean non-blocking wake-up notice, and the Demo Utility Bar exposes a rate-limited **Reset Demo Data** button (`POST /api/v1/demo/reset`).
