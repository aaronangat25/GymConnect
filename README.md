# GymConnect — IronPulse Fitness Multi-Branch Platform

**GymConnect** is a full-stack multi-branch gym management, QR access control, personal coaching, pickup e-commerce, and AI inquiry platform built for **IronPulse Fitness**, a fictional multi-branch fitness chain across Cavite and Metro Manila.

This repository starts with a complete engineering specification before implementation so every architectural, database, security, and UI decision is locked in up front.

## Tech Stack (100% Free-Tier Friendly)

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| Frontend | React 19, Vite, TypeScript, Tailwind CSS v4, Zod | Public brand landing page, interactive branch locator, member portal, AI chatbot, and role dashboards |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), Alembic | Modular REST API, RBAC + branch-scoped authorization, QR token signing, webhook processing, and AI chat endpoint |
| Database | PostgreSQL 16 | Multi-branch relational data store with row-level locking, indexes, and immutable audit logs |
| Maps | Leaflet + OpenStreetMap | Free interactive multi-branch location map with zero API billing |
| AI Chatbot | Google Gemini API (Free Tier) + Grounded Fallback | Live inquiry assistant backed by live branch, plan, service, and coach data |
| QR Access | `html5-qrcode` + HMAC-signed 60s single-use tokens + Offline Queue | Browser camera scanner and entrance kiosk simulator with anti-passback and offline sync |
| Local Dev | Docker Compose | One-command Postgres + FastAPI + Vite React setup |
| Free Hosting | Cloudflare Pages / Vercel (FE) + Render Free (BE) + Neon / Supabase Free (DB) | Zero-cost portfolio deployment |

## Documentation Index

| Document | Scope |
| :--- | :--- |
| [01-prd.md](./docs/01-prd.md) | Product vision, multi-branch business rules, unified RBAC roles, functional & non-functional requirements, and PDF gap resolutions |
| [02-architecture.md](./docs/02-architecture.md) | System architecture, component interfaces, multi-branch network topology, Mermaid sequence diagrams, AI chatbot pipeline, and free-tier deployment |
| [03-database-schema.md](./docs/03-database-schema.md) | Normalized multi-branch PostgreSQL schema, Mermaid ERD, constraints, indexing, concurrency locking, and seed data plan |
| [04-api-spec.md](./docs/04-api-spec.md) | FastAPI route catalog, Pydantic v2 contracts, JWT auth & branch-scoping matrix, error format, and security controls |
| [05-ui-ux-spec.md](./docs/05-ui-ux-spec.md) | IronPulse Fitness brand system, high-converting landing page layout, interactive branch map, AI chat UX, and 6 role-based workspaces |
| [06-build-plan.md](./docs/06-build-plan.md) | Iterative 6-phase implementation roadmap, target folder layout, verification gates, and free-tier deployment checklist |

## Planned Repository Structure

```text
GymConnect/
├── docs/                      # Complete system planning & design documentation
├── frontend/                  # React + Vite + TypeScript + Tailwind CSS
├── backend/                   # FastAPI + SQLAlchemy 2.0 + Alembic + Pytest
├── docker-compose.yml         # Local Postgres 16 + Mailpit + Backend + Frontend
└── .env.example               # Environment template (no secrets committed)
```
