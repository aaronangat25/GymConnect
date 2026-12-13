# 04 — FastAPI REST API & Security Specification

All backend endpoints live under `/api/v1`, validate inputs/outputs with **Pydantic v2**, and return predictable JSON contracts. FastAPI automatically serves interactive OpenAPI docs at `/docs` in development.

## 1. API Conventions

### 1.1 Standard Error Envelope
Every non-2xx response follows one strict shape:

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Only 2 units of Whey Protein 2lb remain at IronPulse Bacoor Flagship.",
    "details": {
      "product_id": "8e31a2f0-...",
      "available_qty": 2
    },
    "request_id": "req_9f82b1c4"
  }
}
```

### 1.2 Standard Pagination Envelope
List endpoints accept `?page=1&page_size=20` (max `100`) and return:

```json
{
  "items": [],
  "total": 42,
  "page": 1,
  "page_size": 20
}
```

## 2. Authentication, RBAC & Branch Scoping

### 2.1 Auth Flow
- **Password Hashing**: `argon2-cffi` (Argon2id).
- **Access Token**: Short-lived JWT (`15 minutes`, HS256) sent via `Authorization: Bearer <token>`. Claims: `sub`, `role`, `branch_id`, `exp`.
- **Refresh Token**: Opaque random token (`7 days`) stored as SHA-256 hash in `refresh_tokens`, delivered in an `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookie, rotated on every refresh.
- **Production Cross-Origin Cookie Strategy**: When deploying React on Vercel/Cloudflare Pages and FastAPI on Render, route frontend API calls through a same-origin `/api/*` rewrite proxy to Render so `HttpOnly` refresh cookies remain first-party (preventing Safari/browser third-party cookie blocking). Fallback env flags `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true` are also supported if calling Render directly.
- **Branch Isolation Dependency**: `require_branch_scope(branch_id)` guarantees `front_desk`, `inventory_staff`, and `branch_manager` can only read or mutate resources belonging to their assigned `branch_id`. `super_admin` may specify any `branch_id` or omit it for consolidated HQ data.

### 2.2 Rate Limits (Sliding Window)

| Endpoint Group | Limit | Key |
| :--- | :--- | :--- |
| `POST /auth/login`, `/auth/register` | 10 req / min | Client IP |
| `POST /ai/chat` | 15 req / min | Client IP or User ID |
| `POST /qr/generate` | 6 req / min | User ID |
| `POST /qr/validate` | 120 req / min | Scanner Branch ID |
| `POST /demo/reset` | 1 req / min | Global (only active when `DEMO_MODE=true`) |

## 3. Endpoint Catalog

### 3.1 Public & Health (No Auth Required)

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Liveness + PostgreSQL connectivity check + `demo_mode` flag |
| `POST` | `/api/v1/demo/reset` | Portfolio-only reset (`403` unless `DEMO_MODE=true`); truncates operational tables inside a transaction and re-runs deterministic 4-branch seed |
| `GET` | `/api/v1/branches` | List active branches with coordinates, hours, amenities, and live occupancy (`inside_count`, `max_capacity`) |
| `GET` | `/api/v1/branches/{slug}` | Detailed branch page data including assigned coaches & branch highlights |
| `GET` | `/api/v1/plans` | Active membership & walk-in plans grouped by `single_branch` and `all_branches` |
| `GET` | `/api/v1/coaches` | Public coaches directory (`?branch_id=&specialty=`) with upcoming open slot counts |
| `GET` | `/api/v1/shop/products` | Public catalog (`?branch_id=&category=&search=`) returning live stock at selected pickup branch |
| `POST` | `/api/v1/ai/chat` | Grounded AI Inquiry Chatbot (`{ message, history[], active_branch_id? }`) returning `{ reply, source: "gemini"|"fallback", suggested_actions[] }` |

### 3.2 Authentication

| Method | Path | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Register `CUSTOMER` account (requires `consent_accepted: true`) |
| `POST` | `/api/v1/auth/login` | Public | Authenticate email/phone + password; returns access JWT + sets refresh cookie |
| `POST` | `/api/v1/auth/refresh` | Cookie | Rotate refresh cookie and issue fresh access JWT |
| `POST` | `/api/v1/auth/logout` | Any Auth | Revoke refresh token and clear cookie |
| `GET` | `/api/v1/auth/me` | Any Auth | Return current user profile, role, assigned branch, and unread notification count |

### 3.3 Memberships, Walk-Ins & Freezes

| Method | Path | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/memberships/me` | `CUSTOMER` | Current active/pending membership, remaining days, freeze status, attendance & payment history |
| `POST` | `/api/v1/memberships/subscribe` | `CUSTOMER` | Create `pending` subscription/renewal (`plan_id`, `home_branch_id`, `payment_method`) |
| `POST` | `/api/v1/memberships/walk-in` | `FRONT_DESK`, `BRANCH_MANAGER` | Issue branch-scoped 1-day walk-in pass with counter cash payment & instant QR slip |
| `GET` | `/api/v1/memberships/lookup` | `FRONT_DESK`, `BRANCH_MANAGER`, `SUPER_ADMIN` | Fast member lookup by name, email, phone, or ID |
| `POST` | `/api/v1/memberships/{id}/freeze` | `CUSTOMER`, `FRONT_DESK` | Request a membership freeze (`start_date`, `end_date`, `reason`) |
| `PATCH` | `/api/v1/memberships/freezes/{freeze_id}` | `FRONT_DESK`, `BRANCH_MANAGER`, `SUPER_ADMIN` | Approve or reject freeze; extends `end_date` upon approval/unfreeze |

### 3.4 QR Entrance Access Control & Offline Sync

| Method | Path | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/qr/generate` | `CUSTOMER` | Generate HMAC-signed 60-second single-use QR token (`{ token, expires_at, ttl_seconds }`) |
| `POST` | `/api/v1/qr/validate` | `FRONT_DESK`, `BRANCH_MANAGER`, `SUPER_ADMIN` | Validate scanned QR at `branch_id` (`entry` or `exit`), enforce branch scope + anti-passback, log `access_logs` |
| `POST` | `/api/v1/qr/override` | `FRONT_DESK`, `BRANCH_MANAGER` | Logged manual door unlock (`branch_id`, `membership_id?`, mandatory `override_reason`) |
| `GET` | `/api/v1/qr/offline-snapshot` | `FRONT_DESK`, `BRANCH_MANAGER` | Download signed compact list of eligible active memberships for branch kiosk offline cache |
| `POST` | `/api/v1/qr/sync` | `FRONT_DESK`, `BRANCH_MANAGER` | Batch-upload queued offline scans (idempotent via `client_event_id`) |
| `GET` | `/api/v1/qr/logs` | `FRONT_DESK`, `BRANCH_MANAGER`, `SUPER_ADMIN` | Live branch entrance feed (`?branch_id=&result=&date=`) |

### 3.5 Payments & Simulated Checkout Gateway

| Method | Path | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/payments/webhook/simulate` | `CUSTOMER` (demo simulator, HMAC-verified) | Simulate GCash/Maya/Card `paid` or `failed` webhook; atomically activates membership or confirms order |
| `GET` | `/api/v1/payments/{id}/receipt` | Owner / Staff / Admin | Structured digital receipt payload (printable / downloadable) |
| `GET` | `/api/v1/payments/approvals` | `BRANCH_MANAGER`, `SUPER_ADMIN` | List pending discount/refund requests |
| `PATCH` | `/api/v1/payments/{id}/approve` | `BRANCH_MANAGER`, `SUPER_ADMIN` | Approve or reject discount/refund; writes immutable `audit_logs` entry |

### 3.6 Personal Coaching

| Method | Path | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/coaching/slots` | Any Auth | Query open or booked slots (`?branch_id=&coach_id=&date=`) |
| `POST` | `/api/v1/coaching/slots` | `COACH` | Publish available slot (`branch_id`, `session_date`, `start_time`, `end_time`); validates no overlap |
| `DELETE` | `/api/v1/coaching/slots/{id}` | `COACH` | Remove an unbooked `available` slot |
| `POST` | `/api/v1/coaching/slots/{id}/book` | `CUSTOMER` | Request booking on an open slot (requires active membership) |
| `PATCH` | `/api/v1/coaching/bookings/{id}/respond` | `COACH` | `accept` or `decline` pending booking; notifies customer |
| `PATCH` | `/api/v1/coaching/bookings/{id}/complete` | `COACH` | Mark `done` or `no_show` and save `progress_notes` |

### 3.7 Online Pickup Shop, POS & Branch Inventory

| Method | Path | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/orders` | `CUSTOMER` | Place pickup order at `branch_id` with atomic row-locked stock reservation |
| `GET` | `/api/v1/orders/my` | `CUSTOMER` | Customer order history & active pickup codes |
| `POST` | `/api/v1/orders/{id}/cancel` | `CUSTOMER` | Cancel `pending` order only; atomically restores branch stock |
| `GET` | `/api/v1/orders/queue` | `INVENTORY_STAFF`, `FRONT_DESK`, `BRANCH_MANAGER`, `SUPER_ADMIN` | Active branch pickup fulfillment queue |
| `PATCH` | `/api/v1/orders/{id}/status` | `INVENTORY_STAFF`, `FRONT_DESK`, `BRANCH_MANAGER` | Transition status (`preparing`, `ready_for_pickup`, `completed`) + notify customer |
| `POST` | `/api/v1/pos/checkout` | `FRONT_DESK`, `BRANCH_MANAGER` | Counter POS checkout (memberships, walk-ins, and/or branch merch, cash tendered/change, optional discount) |
| `GET` | `/api/v1/inventory` | `INVENTORY_STAFF`, `FRONT_DESK`, `BRANCH_MANAGER`, `SUPER_ADMIN` | Branch stock levels, low-stock flags, and supplement expiry alerts |
| `PATCH` | `/api/v1/inventory/{id}/adjust` | `INVENTORY_STAFF`, `BRANCH_MANAGER`, `SUPER_ADMIN` | Stock-in or manual stock adjustment with mandatory `reason` and optional `nearest_expiry_date` |

### 3.8 Notifications, Feedback, Analytics & Admin

| Method | Path | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/notifications` | Any Auth | Fetch user's in-app notifications |
| `PATCH` | `/api/v1/notifications/{id}/read` | Any Auth | Mark notification read |
| `POST` | `/api/v1/feedback` | `CUSTOMER` | Submit branch rating (1–5) & comment |
| `GET` | `/api/v1/reports/summary` | `BRANCH_MANAGER`, `SUPER_ADMIN` | Revenue breakdown, active/expired counts, live occupancy, peak hours, top products (`?branch_id=&from=&to=`) |
| `GET` | `/api/v1/reports/export` | `BRANCH_MANAGER`, `SUPER_ADMIN` | Stream CSV export of sales or attendance logs |
| `GET` | `/api/v1/audit-logs` | `BRANCH_MANAGER`, `SUPER_ADMIN` | Paginated immutable audit trail filtered by branch/action/actor |
| `POST` / `PATCH` | `/api/v1/admin/branches` | `SUPER_ADMIN` | Create or update branches, hours, capacity, coordinates |
| `POST` / `PATCH` | `/api/v1/admin/plans` | `SUPER_ADMIN` | Manage membership plans & pricing (audit-logged) |
| `POST` / `PATCH` | `/api/v1/admin/products` | `SUPER_ADMIN` | Manage global product catalog (audit-logged) |
| `POST` / `PATCH` | `/api/v1/admin/staff` | `BRANCH_MANAGER`, `SUPER_ADMIN` | Create/suspend staff & coach accounts within allowed branch scope |

## 4. Security & Privacy Controls (RA 10173 Compliance)

1. **Consent Tracking**: Registration requires explicit acceptance of the Data Privacy notice, persisted in `users.consent_accepted_at`.
2. **Least Privilege PII**: Coaches only see contact details of clients who have an `accepted` or `pending` booking with them; public APIs never leak member emails or phone numbers.
3. **Immutable Audit Trail**: Every price change, stock adjustment, manual door override, discount/refund approval, and role/status update writes an append-only `audit_logs` entry with `old_value` and `new_value` snapshots.
4. **No Hardcoded Secrets**: `JWT_SECRET`, `QR_HMAC_SECRET`, `DATABASE_URL`, and `GEMINI_API_KEY` load strictly from environment variables via Pydantic `BaseSettings` with `.env.example` documented.
