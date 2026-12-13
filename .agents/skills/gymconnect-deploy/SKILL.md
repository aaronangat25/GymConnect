---
name: gymconnect-deploy
description: >-
  Use this skill when configuring CI/CD, Dockerfiles, or deploying GymConnect
  to the 100% free production stack (GitHub Actions, Neon/Supabase Postgres,
  Render FastAPI, and Vercel/Cloudflare Pages React).
---

# GymConnect Free-Tier Deployment Runbook

Use this procedure to configure, verify, and deploy GymConnect with zero paid tiers and reliable cross-origin authentication.

## 1. Pre-Deployment Security & Auth Checklist
1. **Same-Origin Cookie Proxy (Critical)**:
   - Because the frontend (`*.vercel.app` or `*.pages.dev`) and backend (`*.onrender.com`) live on different root domains, configure a reverse proxy rewrite (`/api/*` -> `https://<render-service>.onrender.com/api/*`) on Vercel (`vercel.json`) or Cloudflare Pages (`functions/api/[[path]].ts`).
   - This keeps `HttpOnly` refresh cookies first-party so Safari and Chrome never block them.
   - If not proxying, you must explicitly set `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`, and exact `CORS_ORIGINS`.
2. **Secrets & Demo Mode**:
   - Generate strong 32+ byte random secrets for `JWT_SECRET` and `QR_HMAC_SECRET`.
   - Set `DEMO_MODE=true` only for portfolio demo deployments so `POST /api/v1/demo/reset` is available (and rate-limited). Set `DEMO_MODE=false` for any real gym deployment.
   - Verify `.env` is gitignored and `.env.example` contains placeholders only.

## 2. Database Setup (Neon Free or Supabase Free)
1. Provision a PostgreSQL 16 database and copy its SSL connection string.
2. Convert the driver scheme to `postgresql+asyncpg://...` (with `?ssl=require` for Neon/Supabase) in `DATABASE_URL`.
3. Run migrations and initial seed:
   - `alembic upgrade head`
   - `python scripts/seed.py`

## 3. Backend Deployment (Render Free Web Service)
1. Connect the GitHub repository and point Render to `backend/Dockerfile` (or `render.yaml` Blueprint).
2. Configure environment variables: `DATABASE_URL`, `JWT_SECRET`, `QR_HMAC_SECRET`, `CORS_ORIGINS`, `DEMO_MODE=true`, and optional `GEMINI_API_KEY`.
3. Set Health Check Path to `/api/v1/health`.
4. Confirm Render auto-deploy on `main` is enabled only after GitHub Actions CI passes.

## 4. Frontend Deployment (Vercel Hobby or Cloudflare Pages)
1. Connect the GitHub repository with root directory `frontend/`.
2. Set build command `npm run build` and output directory `dist`.
3. Configure SPA fallback (`/*` -> `/index.html`) and `/api/*` rewrite pointing to the Render backend URL.
4. Set `VITE_API_BASE_URL=/api/v1` (when using the rewrite proxy).

## 5. Post-Deploy Smoke Verification
1. `GET https://<frontend-domain>/api/v1/health` returns `200` with `database: "ok"`.
2. Open the deployed landing page: verify 4 branches render on the Leaflet map with live occupancy badges.
3. Test AI Chatbot response (live Gemini or deterministic fallback).
4. Log in via Demo Quick-Fill as `member.alex@ironpulse.ph`, refresh page (verifies `HttpOnly` refresh cookie persists), and generate a 60-second QR pass.
5. Trigger `Reset Demo Data` and confirm seeded records restore cleanly.
