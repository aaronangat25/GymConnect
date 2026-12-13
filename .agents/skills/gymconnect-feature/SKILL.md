---
name: gymconnect-feature
description: >-
  Use this skill when implementing a new feature, module, or endpoint in GymConnect
  (IronPulse Fitness) across FastAPI, PostgreSQL/Alembic, and React/TypeScript.
---

# GymConnect Feature Implementation Runbook

Follow this ordered checklist whenever building or extending a GymConnect module so backend contracts, multi-branch isolation, audit logs, and frontend types stay in sync.

## 1. Check the Contract First
1. Read the relevant section in `docs/03-database-schema.md`, `docs/04-api-spec.md`, and `docs/05-ui-ux-spec.md`.
2. Confirm which of the 6 roles (`customer`, `coach`, `front_desk`, `inventory_staff`, `branch_manager`, `super_admin`) can access the feature and whether branch scoping (`branch_id`) applies.

## 2. Backend Implementation (`backend/`)
1. **Model & Migration**: If schema changes are needed, update `app/models/` and generate an explicit Alembic migration (`alembic revision --autogenerate -m "<desc>"`). Inspect the generated migration to verify `NOT NULL`, FKs, `CHECK` constraints, and indexes.
2. **Pydantic v2 Schemas**: Define request/response DTOs in `app/schemas/` with strict field validation (`Field(...)`, enums, `Decimal` for PHP amounts).
3. **Service Layer**: Implement business logic in `app/services/`:
   - Wrap multi-write operations in a single async transaction.
   - Use `SELECT ... FOR UPDATE` for `branch_inventory` stock changes and `memberships` QR scans.
   - Emit `audit_logs` records for high-impact mutations (price edits, stock adjustments, overrides, approvals).
4. **Thin Router**: Wire routes in `app/routers/` using `get_current_user`, `require_roles(...)`, and `require_branch_scope(...)`. Never put SQL or business logic in routers.
5. **Tests**: Add `pytest` async tests in `backend/tests/` covering the happy path, unauthorized role (`403`), cross-branch access denial (`403`), and concurrency/edge cases.

## 3. Frontend Implementation (`frontend/`)
1. **Types & Zod Schemas**: Define typed API response interfaces and Zod form schemas in `src/schemas/` and `src/api/`. Never use `any`.
2. **UI Feature**: Build modular components in `src/features/<domain>/`:
   - Follow the design tokens in `docs/05-ui-ux-spec.md` (dark obsidian landing vs. light operational workspaces, emerald accent, `tabular-nums` for PHP and timers).
   - Provide inline form validation, loading states, and Error/Warning/Supportive feedback messages.
   - Verify mobile (`360px`) and desktop (`1280px`) layouts.

## 4. Verification Gate
Run and confirm all checks pass before reporting completion:
1. `cd backend; ruff check .; pytest`
2. `cd frontend; npx tsc --noEmit; npm run build`
