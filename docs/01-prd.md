# 01 — Product Requirements Document (PRD)

## 1. Product Vision & Brand Identity

- **Platform Name**: GymConnect
- **Brand**: IronPulse Fitness (fictional multi-branch gym network replacing all legacy school-project naming)
- **Objective**: Deliver a unified, mobile-responsive web system that combines a high-converting public gym showcase and branch locator with full operational workflows: multi-branch membership management, single-use QR entrance access control with offline failover, personal coaching, pickup-only e-commerce, front-desk POS, branch inventory, AI customer inquiry chat, and audit-logged analytics.
- **Currency & Timezone**: Philippine Pesos (`PHP`, `₱`) and Philippine Standard Time (`Asia/Manila`, `UTC+8`).
- **Cost Constraint**: Every library, external API, dev tool, and deployment target must operate on a 100% free tier with zero paid subscriptions or credit-card-gated services.

## 2. Resolutions of Legacy PDF Gaps

The original academic draft had several gaps and inconsistencies that this specification resolves:

| Legacy Draft Issue | Resolution in GymConnect |
| :--- | :--- |
| Single-branch scope only | Full multi-branch data model with per-branch stock, staff assignments, check-ins, coaches, and branch-tiered memberships |
| Role mismatch (5 roles in Ch. 3 vs. 4 roles in Ch. 5) | Unified 6-role RBAC hierarchy separating `BRANCH_MANAGER` and `SUPER_ADMIN` while preserving `CUSTOMER`, `COACH`, `FRONT_DESK`, and `INVENTORY_STAFF` |
| Empty Chapter 4 (Architectural Design) | Fully specified in [02-architecture.md](./02-architecture.md) with component, network, AI, and sequence diagrams |
| Barebones landing page | Brand-first landing page introducing IronPulse Fitness, services, facilities, interactive multi-branch map, pricing comparison, coach showcase, and AI chatbot |
| Hardcoded single-gym brand name | Rebranded to IronPulse Fitness with clean brand config so gym metadata is data-driven |
| Hardware & merchant account blockers | Browser webcam/simulator QR Entrance Kiosk with offline cache/sync toggle, plus realistic simulated GCash, Maya, and Card checkout with webhook triggers |

## 3. Multi-Branch Business Model

### 3.1 Seeded Demo Branches

| Code | Branch Name | City | Operating Hours | Highlights |
| :--- | :--- | :--- | :--- | :--- |
| `IP-BAC` | IronPulse Bacoor Flagship | Bacoor City, Cavite | 06:00 – 22:00 | Strength zone, turf track, recovery lounge, supplement bar |
| `IP-ALA` | IronPulse Alabang Town | Muntinlupa City | 05:30 – 23:00 | Olympic lifting platforms, cardio deck, personal coaching studio |
| `IP-MAK` | IronPulse Makati CBD | Makati City | 05:00 – 23:00 | Executive locker suites, express HIIT zone, protein pickup counter |
| `IP-BGC` | IronPulse BGC High Street | Taguig City | 24/7 Access | Flagship 24/7 floor, biomechanics coaching, full apparel flagship |

### 3.2 Multi-Branch Access & Inventory Rules

1. **Membership Access Scopes**:
   - **Single-Branch Plans** (`access_scope = 'single_branch'`): Valid only at the member's selected `home_branch_id`. Scanning at another branch returns `DENY` with reason `BRANCH_NOT_INCLUDED` and a prompt to upgrade or buy a walk-in pass.
   - **All-Branch Plans** (`access_scope = 'all_branches'`): Valid at any active IronPulse Fitness branch. Attendance logs record the exact `branch_id` where the member checked in.
   - **One-Day Walk-In Pass**: Issued online or at the counter for a specific `branch_id`, valid until 23:59 PST on the issued date.
2. **Per-Branch Inventory & Pickup**:
   - Product catalog definitions (name, category, variants, base price, nutritional facts) are managed centrally by HQ.
   - Stock quantities, low-stock thresholds, and supplement batch expiry dates are tracked per branch in `branch_inventory`.
   - Online pickup orders are bound to a customer-selected `pickup_branch_id`, reserve stock immediately at that branch, and must be claimed at that branch counter.
3. **Branch-Scoped Staff & Coaches**:
   - `FRONT_DESK`, `INVENTORY_STAFF`, and `BRANCH_MANAGER` operate strictly within their assigned `branch_id`.
   - `COACH` users have a primary branch and may be assigned to multiple branches via `coach_branches`, specifying the branch on each published availability slot.
   - `SUPER_ADMIN` has cross-branch visibility and can filter dashboards by a single branch or view consolidated HQ metrics.

## 4. User Roles & Permissions (RBAC)

| Role | Scope | Core Capabilities |
| :--- | :--- | :--- |
| Public Visitor | Unauthenticated | Browse landing page, gym services, interactive branch map, membership plans, coaches, shop catalog (per branch), and ask the AI Inquiry Chatbot |
| `CUSTOMER` | Own records | Subscribe/upgrade/renew plans, choose home branch, generate 60s single-use QR pass, view attendance & payment history, request membership freeze, book coaches, order pickup merch, cancel `pending` orders, submit feedback |
| `COACH` | Assigned branches | Publish/delete open training slots by branch, accept/decline client requests, view booked client contact details, mark sessions `done` or `no_show`, write progress notes |
| `FRONT_DESK` | Assigned branch | Member lookup, issue one-day walk-in passes, record cash POS sales (memberships + merch), toggle member freeze (subject to policy), perform logged manual door overrides, verify & release pickup orders, monitor live entrance scan feed |
| `INVENTORY_STAFF` | Assigned branch | Manage branch stock-in/adjustments (with required reason), track supplement expiry dates, respond to low-stock alerts, transition pickup orders (`paid` -> `preparing` -> `ready_for_pickup` -> `completed`) |
| `BRANCH_MANAGER` | Assigned branch | Manage branch staff/coaches, approve branch discounts, refunds, and override reviews, configure branch hours/capacity, view & export branch revenue, attendance, and audit reports |
| `SUPER_ADMIN` | All branches (HQ) | Create/edit branches, global membership plans, global product catalog, manage Branch Managers, view cross-branch analytics, inspect immutable global audit trail |

## 5. Functional Requirements by Module

### 5.1 Public Brand Showcase & Multi-Branch Landing Page
- **Gym Introduction**: High-impact hero section introducing IronPulse Fitness, brand ethos, live stats (branches, equipment zones, certified coaches), and primary CTAs (`Explore Plans`, `Find a Branch`, `Member Portal`).
- **Services & Facilities Showcase**: Structured cards detailing Strength & Conditioning, Personal Coaching, QR Smart Access, Supplement & Gear Bar, and Recovery/Locker amenities.
- **Interactive Multi-Branch Locator**:
  - Branch cards with address, operating hours, live occupancy indicator (derived from `is_inside` count vs. branch capacity), amenities tags, and contact number.
  - Interactive Leaflet + OpenStreetMap map with clickable branch markers synced to the branch list.
  - Branch selector filter that previews branch-specific coaches and shop stock availability.
- **Membership Plans Comparison**: Clear side-by-side comparison of Walk-In Pass, Single-Branch Monthly/Quarterly/Annual, and All-Branch Pro tiers with savings callouts.
- **Featured Coaches Preview**: Filterable by branch and specialty.

### 5.2 AI Inquiry Chatbot
- Floating chat widget accessible from the landing page and member portal.
- Answers natural-language questions about:
  - Membership pricing, inclusions, freeze policies, and single-branch vs. all-branch access.
  - Branch locations, addresses, operating hours, amenities, and current live occupancy.
  - Available coaches by branch and specialty.
  - Shop products, prices, and real-time stock availability per branch.
  - How QR entrance, walk-in passes, and online pickup work.
- **Grounded Responses**: Backend injects live, compact database context (branches, active plans, services, coaches, top products) into the Gemini system prompt so the bot never hallucinates prices or hours.
- **Actionable Chips & Deep Links**: Returns quick-reply suggestions and direct links (e.g., `View Makati Branch`, `Subscribe to Quarterly All-Branch`, `Open Shop`).
- **Zero-Failure Fallback**: If `GEMINI_API_KEY` is unset or the free-tier rate limit is hit, the service transparently falls back to a deterministic keyword/intent engine querying the same live DB facts so the portfolio demo always responds accurately.

### 5.3 Membership, Walk-In & Freeze Management
- Tiers:
  - One-Day Walk-In (`₱150`, 1 day, single branch)
  - Monthly Standard (`₱1,200`, 30 days, single branch)
  - Quarterly Standard (`₱3,200`, 90 days, single branch)
  - Annual Standard (`₱11,500`, 365 days, single branch)
  - Monthly All-Branch Pro (`₱1,800`, 30 days, all branches)
  - Quarterly All-Branch Pro (`₱4,900`, 90 days, all branches)
- Automatic `start_date` and `end_date` calculation upon payment confirmation; renewals extend from current `end_date` if still active.
- Membership freeze workflow: Customer submits freeze request with reason and date range; Front Desk or Branch Manager approves; expiration date extends by frozen days upon unfreeze.

### 5.4 QR Entrance Access Control & Offline Failover
- Active members generate a **temporary single-use HMAC-signed QR token** with a **60-second TTL** and live countdown.
- Walk-in customers receive a branch-scoped **one-day QR slip** (printable/displayable).
- Entrance validation checks in order:
  1. Cryptographic signature & expiry (`qr_expires_at`).
  2. Single-use token match against `current_qr_token`.
  3. Membership status (`active`, not `expired` or `frozen`).
  4. Branch eligibility (`all_branches` or `home_branch_id == scanner_branch_id`).
  5. Anti-passback rule (`is_inside == false` for check-in; checkout scan sets `is_inside = false`, plus automated end-of-day reset job for unclosed sessions).
- **Browser Entrance Kiosk Mode**: Supports webcam scanning (`html5-qrcode`) and one-click token simulation, plus an **Offline Mode toggle** that validates against locally cached signed member snapshots in `IndexedDB` and queues scan logs until reconnection syncs them to the backend (`synced_at` populated).
- **Manual Door Override**: Front Desk can trigger an override only after entering a mandatory `override_reason`; writes both `access_logs` and `audit_logs`.

### 5.5 Payments & Checkout Simulation
- Supports **GCash**, **Maya**, **Credit/Debit Card**, and **Cash (Counter)**.
- Online checkout creates a `pending` payment + membership/order record, opens a realistic **Simulated Payment Gateway** screen (allowing instant test of `Success`, `Delayed`, or `Failed` outcomes), and fires a signed internal webhook endpoint to activate the membership or confirm the order atomically.
- Generates downloadable/printable digital receipts with unique reference numbers.
- Front Desk Cash POS supports mixed baskets (e.g., renewal + whey protein), cash tendered, automatic change calculation, and discount requests (discounts above threshold require `BRANCH_MANAGER` approval).

### 5.6 Personal Coaching Module
- Coaches publish open time slots tied to a specific `branch_id`, `session_date`, `start_time`, and `end_time` (non-overlapping validation enforced).
- Active members filter open slots by branch and coach, and submit booking requests.
- Coaches accept or decline requests, view booked client contact details, mark completed sessions as `done` or `no_show`, and log private/shared progress notes.

### 5.7 Online Shop, Branch Inventory & Pickup Fulfillment
- Categories: Supplements (tracks `expiry_date` and nutritional facts), Apparel (tracks `size` variants), Accessories.
- Online orders are **in-store pickup only** at the chosen branch.
- Stock is atomically decremented using PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) to prevent overselling under concurrent checkouts.
- Order lifecycle: `pending` -> `paid` -> `preparing` -> `ready_for_pickup` -> `completed` (or `cancelled`).
- Customers may cancel while `pending`; stock is automatically restored.
- Unpaid over-the-counter pickup reservations expire automatically after 24 hours via a background sweeper, restoring stock.
- Low-stock alerts trigger whenever `stock_qty <= low_stock_threshold`; expiry warnings highlight supplement batches within 30 days of expiration.

### 5.8 Notifications, Analytics & Immutable Audit Trail
- **In-App Notification Center** + optional email delivery (Mailpit locally / Resend free tier in prod) for receipts, membership expiry reminders (7 days and 1 day prior), booking status updates, pickup readiness, and low-stock alerts.
- **Reports & Analytics**: Revenue breakdown (memberships vs. POS vs. online pickup), active vs. expired/frozen members, live occupancy by branch, busiest check-in hours heatmap, top-selling products, and CSV export.
- **Immutable Audit Logs**: Append-only `audit_logs` table recording actor, branch, action, target table/ID, old/new JSON diffs, IP/user-agent metadata, and timestamp.

## 6. Non-Functional Requirements

| Category | Target |
| :--- | :--- |
| Performance | QR validation API `< 300ms` p95 (`< 1s` end-to-end); general dashboard/API reads `< 500ms` p95 (`< 2s` UI render) |
| Concurrency | Safe stock deduction and single-use QR consumption under concurrent requests via PostgreSQL transactions and row locks |
| Security | Argon2id password hashing, short-lived JWT access tokens + HttpOnly refresh cookies, strict RBAC + branch-scoping dependencies, Pydantic v2 input validation, CORS allowlist, rate limiting on auth/QR/AI endpoints |
| Data Privacy | Alignment with Philippine Data Privacy Act of 2012 (RA 10173): explicit registration consent record, data minimization, role-restricted PII access, no stored payment card/wallet credentials |
| Accessibility & UX | Mobile-first responsive design (360px to 1440px+), WCAG AA contrast, semantic HTML, keyboard navigation, tabular numerals for prices/timers |
| Maintainability | Clean 3-layer FastAPI architecture (`routers -> services -> repositories/models`), Alembic migrations, strict TypeScript (`no any`), automated `pytest`, `ruff`, `tsc --noEmit`, and Playwright/Vitest checks |
