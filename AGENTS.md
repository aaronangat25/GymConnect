# GymConnect (IronPulse Fitness) — Workspace Agent Rules

These rules apply to the main agent, every subagent, and every `/teamwork` or `/swarm` worker operating in this repository. Keep this file concise and treat `docs/*.md` as the source of truth.

## 1. Source of Truth Docs
- Product & Multi-Branch Rules: `docs/01-prd.md`
- System Architecture & Diagrams: `docs/02-architecture.md`
- PostgreSQL 16 Schema & Constraints: `docs/03-database-schema.md`
- FastAPI API & Security Spec: `docs/04-api-spec.md`
- Brand, Landing Page & UI/UX Spec: `docs/05-ui-ux-spec.md`
- Phased Build, CI/CD & Free Deployment: `docs/06-build-plan.md`

## 2. Hard Invariants (Never Violate)
- **Brand**: Platform is **GymConnect**, gym brand is **IronPulse Fitness**. Never reference legacy school project names.
- **100% Free Stack**: Never introduce paid APIs, billing-gated map SDKs (use Leaflet + OpenStreetMap), or paid hosting dependencies.
- **Multi-Branch Isolation**: Every staff/manager endpoint (`front_desk`, `inventory_staff`, `branch_manager`) MUST enforce `require_branch_scope`. Never query branch stock, orders, or access logs without scoping by `branch_id` unless the actor is `super_admin`.
- **Concurrency Safety**: Stock deduction (`branch_inventory`) and QR token validation (`memberships`) MUST run inside an async DB transaction with `SELECT ... FOR UPDATE`.
- **Audit Logging**: Price updates, manual door overrides, stock adjustments, discount/refund approvals, and staff role changes MUST write an immutable `audit_logs` record.
- **Demo Reset Guard**: `POST /api/v1/demo/reset` MUST remain disabled unless `DEMO_MODE=true` is explicitly set in environment variables.
- **Secrets**: Never hardcode credentials, tokens, or API keys. Document all env vars in `.env.example`.

## 3. Code Quality Standards
- **Backend (`backend/`)**: Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0 async, Alembic migrations. Type hints everywhere. Strict separation: `routers/` (HTTP only) -> `services/` (business logic & transactions) -> `models/` (ORM). No raw string SQL interpolation.
- **Frontend (`frontend/`)**: React 19, Vite, TypeScript (`strict: true`, no `any`), Tailwind CSS v4, Zod validation for forms and API boundaries. Explicit return types on API helpers.
- **Localization & UX**: Currency in PHP (`₱`, `tabular-nums`), timestamps displayed in `Asia/Manila` (`UTC+8`), accessible contrast and `44x44px` mobile tap targets.

## 4. Multi-Agent Role Ownership (Phases 2–6)
Persistent role definitions live in `.agents/agents/`. When splitting work across subagents or `/teamwork` workers, keep file ownership non-overlapping:
- **Coordinator (Tech Lead)**: Owns shared contracts (`docs/01–04`, `backend/app/models/`, `backend/alembic/`), task delegation, integration, and final verification.
- **UI/UX Designer** (`.agents/agents/ui-ux-designer.md`): Owns `docs/05-ui-ux-spec.md`; read-only design system, editorial quality, accessibility, and mobile ergonomics reviewer.
- **Frontend Engineer** (`.agents/agents/frontend-engineer.md`): Owns `frontend/src/**` and `frontend/index.html`.
- **Backend Engineer** (`.agents/agents/backend-engineer.md`): Owns `backend/app/schemas/`, `backend/app/services/`, `backend/app/routers/`, `backend/app/main.py` router wiring, and `backend/tests/`.
- **QA & Browser Engineer** (`.agents/agents/qa-browser-engineer.md`): Owns E2E verification, browser checks across desktop/mobile viewports (executed via `browser` on `Flash`), error-state audits, and regression reports.
- **DevOps Engineer** (`.agents/agents/devops-engineer.md`): Owns `docker-compose.yml`, `Dockerfile`s, `.github/workflows/`, `vercel.json`, `render.yaml`, `.env.example`, and `docs/06-build-plan.md` deployment configs.
- **Security Auditor** (`.agents/agents/security-auditor.md`): Read-only reviewer auditing RBAC, multi-branch isolation, auth/cookies, QR/stock concurrency, audit logs, secrets, and RA 10173 privacy before phase sign-off or deploys.

## 5. Mandatory Verification Commands
Run the relevant checks before marking any task or phase done:
- Backend lint & tests: `ruff check .` and `pytest` (in `backend/`)
- Frontend typecheck & build: `npx tsc --noEmit` and `npm run build` (in `frontend/`)
