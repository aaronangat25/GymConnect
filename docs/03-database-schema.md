# 03 — Multi-Branch PostgreSQL Database Schema

This schema upgrades the legacy 10-table single-branch design into a normalized 18-table PostgreSQL 16 model supporting multi-branch access tiers, per-branch inventory, branch-scoped RBAC, offline QR sync deduplication, concurrency-safe stock locking, and immutable audit trails.

## 1. Design Conventions

- **Primary Keys**: `UUID` (`gen_random_uuid()`) across all operational tables to prevent ID enumeration in public URLs and QR payloads.
- **Timestamps**: `TIMESTAMPTZ` stored in UTC; formatted to `Asia/Manila` (`UTC+8`) at the presentation/report layer.
- **Money**: `NUMERIC(10, 2)` in Philippine Pesos (`PHP`). Never use floating-point types for prices or totals.
- **Migrations**: Managed strictly via **Alembic** with explicit `NOT NULL`, `CHECK`, `UNIQUE`, and foreign key constraints.
- **Queries**: Parameterized SQLAlchemy 2.0 async queries only.

## 2. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    branches ||--o{ users : "employs"
    branches ||--o{ memberships : "home_branch"
    branches ||--o{ access_logs : "records_at"
    branches ||--o{ coach_branches : "hosts"
    branches ||--o{ coach_bookings : "scheduled_at"
    branches ||--o{ branch_inventory : "stocks"
    branches ||--o{ orders : "fulfilled_at"
    branches ||--o{ payments : "collected_at"
    branches ||--o{ member_feedback : "receives"

    users ||--o{ refresh_tokens : "holds"
    users ||--o{ memberships : "subscribes"
    users ||--o| coach_profiles : "has_profile"
    users ||--o{ coach_bookings : "books_or_coaches"
    users ||--o{ orders : "places_or_processes"
    users ||--o{ payments : "pays_or_approves"
    users ||--o{ notifications : "receives"
    users ||--o{ member_feedback : "submits"
    users ||--o{ audit_logs : "performs"

    membership_plans ||--o{ memberships : "defines"
    memberships ||--o{ membership_freezes : "freezes"
    memberships ||--o{ access_logs : "logs_scans"

    coach_profiles ||--o{ coach_branches : "assigned_to"

    products ||--o{ branch_inventory : "stocked_in"
    products ||--o{ order_items : "line_item"
    orders ||--|{ order_items : "contains"
```

## 3. PostgreSQL Enum Types

```sql
CREATE TYPE user_role AS ENUM (
    'customer', 'coach', 'front_desk', 'inventory_staff', 'branch_manager', 'super_admin'
);
CREATE TYPE user_status AS ENUM ('pending_verification', 'active', 'suspended');
CREATE TYPE access_scope AS ENUM ('single_branch', 'all_branches');
CREATE TYPE membership_status AS ENUM ('pending', 'active', 'frozen', 'expired', 'cancelled');
CREATE TYPE freeze_status AS ENUM ('pending', 'approved', 'rejected', 'completed');
CREATE TYPE entry_method AS ENUM ('qr_entry', 'qr_exit', 'manual_override');
CREATE TYPE scan_result AS ENUM ('allow', 'deny');
CREATE TYPE booking_status AS ENUM ('available', 'pending', 'accepted', 'declined', 'done', 'no_show', 'cancelled');
CREATE TYPE product_category AS ENUM ('supplement', 'apparel', 'accessory');
CREATE TYPE order_type AS ENUM ('online_pickup', 'pos_counter');
CREATE TYPE order_status AS ENUM ('pending', 'paid', 'preparing', 'ready_for_pickup', 'completed', 'cancelled');
CREATE TYPE payment_method AS ENUM ('gcash', 'maya', 'card', 'cash');
CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');
CREATE TYPE payment_ref_type AS ENUM ('membership', 'order', 'pos_bundle');
```

## 4. Table Definitions

### 4.1 `branches`
Stores physical IronPulse Fitness locations, coordinates for the Leaflet map, operating hours, and occupancy capacity.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Default `gen_random_uuid()` |
| `code` | `VARCHAR(16)` | `UNIQUE NOT NULL` | e.g. `IP-BAC`, `IP-MAK` |
| `name` | `VARCHAR(120)` | `NOT NULL` | Display name |
| `slug` | `VARCHAR(80)` | `UNIQUE NOT NULL` | URL-safe slug |
| `address` | `TEXT` | `NOT NULL` | Full street address |
| `city` | `VARCHAR(80)` | `NOT NULL` | City filter on landing page |
| `latitude` | `NUMERIC(9,6)` | `NOT NULL` | Leaflet pin coordinate |
| `longitude` | `NUMERIC(9,6)` | `NOT NULL` | Leaflet pin coordinate |
| `phone` | `VARCHAR(32)` | `NOT NULL` | Branch hotline |
| `email` | `VARCHAR(120)` | `NOT NULL` | Branch contact email |
| `opening_hours_json` | `JSONB` | `NOT NULL` | Structured daily schedule or 24/7 flag |
| `amenities_json` | `JSONB` | `NOT NULL DEFAULT '[]'` | e.g. `["Turf Track","Recovery Lounge","24/7"]` |
| `max_capacity` | `INTEGER` | `NOT NULL CHECK (max_capacity > 0)` | Used for live occupancy meter |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft-disable branch |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamps |

### 4.2 `users` & `refresh_tokens`
- **`users`**: `id (PK)`, `full_name (VARCHAR 120, NOT NULL)`, `email (VARCHAR 160, UNIQUE NOT NULL)`, `phone (VARCHAR 32, UNIQUE)`, `password_hash (TEXT, NOT NULL)`, `role (user_role, NOT NULL)`, `branch_id (FK -> branches.id, NULLABLE)`, `status (user_status, NOT NULL DEFAULT 'active')`, `consent_accepted_at (TIMESTAMPTZ, NOT NULL)`, `created_at`, `updated_at`.
  - Check constraint: `front_desk`, `inventory_staff`, and `branch_manager` MUST have `branch_id IS NOT NULL`.
- **`refresh_tokens`**: `id (PK)`, `user_id (FK -> users.id ON DELETE CASCADE)`, `token_hash (TEXT, UNIQUE NOT NULL)`, `expires_at (TIMESTAMPTZ, NOT NULL)`, `revoked_at (TIMESTAMPTZ)`, `user_agent (VARCHAR 255)`, `created_at`.

### 4.3 `membership_plans`, `memberships`, & `membership_freezes`
- **`membership_plans`**: `id (PK)`, `code (VARCHAR 32, UNIQUE NOT NULL)`, `name (VARCHAR 100, NOT NULL)`, `description (TEXT, NOT NULL)`, `duration_days (INTEGER, CHECK > 0)`, `price_php (NUMERIC(10,2), CHECK >= 0)`, `access_scope (access_scope, NOT NULL)`, `is_walk_in (BOOLEAN, NOT NULL DEFAULT FALSE)`, `features_json (JSONB, NOT NULL DEFAULT '[]')`, `is_active (BOOLEAN, NOT NULL DEFAULT TRUE)`, `created_at`.
- **`memberships`**:
  - `id (PK)`, `user_id (FK -> users.id, NULLABLE for counter walk-in)`, `plan_id (FK -> membership_plans.id, NOT NULL)`, `home_branch_id (FK -> branches.id, NOT NULL)`.
  - `client_name (VARCHAR 120)`, `client_contact (VARCHAR 32)` (populated for counter walk-ins).
  - `start_date (DATE, NOT NULL)`, `end_date (DATE, NOT NULL, CHECK end_date >= start_date)`.
  - `status (membership_status, NOT NULL DEFAULT 'pending')`.
  - `current_qr_token (VARCHAR 128, UNIQUE)` — single-use token JTI/hash; cleared immediately on valid scan.
  - `qr_expires_at (TIMESTAMPTZ)` — 60s TTL for members, end-of-day for walk-ins.
  - `is_inside (BOOLEAN, NOT NULL DEFAULT FALSE)` — anti-passback flag.
  - `current_branch_id (FK -> branches.id, NULLABLE)` — tracks which branch the member is currently inside for live occupancy counts.
  - `created_at`, `updated_at`.
- **`membership_freezes`**: `id (PK)`, `membership_id (FK -> memberships.id, NOT NULL)`, `requested_by (FK -> users.id, NOT NULL)`, `approved_by (FK -> users.id)`, `start_date (DATE, NOT NULL)`, `end_date (DATE, NOT NULL, CHECK end_date >= start_date)`, `reason (TEXT, NOT NULL)`, `status (freeze_status, NOT NULL DEFAULT 'pending')`, `created_at`.

### 4.4 `access_logs`
Immutable entrance audit & attendance ledger.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | |
| `membership_id` | `UUID` | `FK -> memberships.id` | Nullable only if QR payload was forged/unknown |
| `branch_id` | `UUID` | `FK -> branches.id NOT NULL` | Branch where scan or override occurred |
| `entry_method` | `entry_method` | `NOT NULL` | `qr_entry`, `qr_exit`, or `manual_override` |
| `scan_result` | `scan_result` | `NOT NULL` | `allow` or `deny` |
| `deny_reason` | `VARCHAR(80)` | `NULLABLE` | e.g. `EXPIRED`, `ALREADY_INSIDE`, `BRANCH_NOT_INCLUDED`, `TOKEN_REUSED` |
| `scanned_at` | `TIMESTAMPTZ` | `NOT NULL` | Device timestamp (preserved during offline sync) |
| `synced_at` | `TIMESTAMPTZ` | `NULLABLE` | Populated when queued offline scans sync |
| `override_by` | `UUID` | `FK -> users.id` | Required when `entry_method = 'manual_override'` |
| `override_reason` | `TEXT` | `NULLABLE` | Check constraint: non-empty if `manual_override` |
| `client_event_id` | `UUID` | `UNIQUE NULLABLE` | Prevents duplicate rows on offline sync retries |

### 4.5 `coach_profiles`, `coach_branches`, & `coach_bookings`
- **`coach_profiles`**: `id (PK)`, `user_id (FK -> users.id, UNIQUE NOT NULL)`, `specialty (VARCHAR 120, NOT NULL)`, `bio (TEXT, NOT NULL)`, `certifications (VARCHAR 255)`, `hourly_rate_php (NUMERIC(10,2), NOT NULL)`, `avatar_url (TEXT)`, `is_active (BOOLEAN, NOT NULL DEFAULT TRUE)`.
- **`coach_branches`**: `coach_profile_id (FK -> coach_profiles.id ON DELETE CASCADE)`, `branch_id (FK -> branches.id ON DELETE CASCADE)`, `is_primary (BOOLEAN, NOT NULL DEFAULT FALSE)`, `PRIMARY KEY (coach_profile_id, branch_id)`.
- **`coach_bookings`**: `id (PK)`, `coach_id (FK -> users.id, NOT NULL)`, `customer_id (FK -> users.id, NULLABLE until booked)`, `branch_id (FK -> branches.id, NOT NULL)`, `session_date (DATE, NOT NULL)`, `start_time (TIME, NOT NULL)`, `end_time (TIME, NOT NULL, CHECK end_time > start_time)`, `status (booking_status, NOT NULL DEFAULT 'available')`, `progress_notes (TEXT)`, `created_at`, `updated_at`.
  - Overlap protection: Enforced via PostgreSQL `EXCLUDE USING gist` or service-level `SELECT ... FOR UPDATE` on coach slots for the same `session_date`.

### 4.6 `products`, `branch_inventory`, `orders`, & `order_items`
- **`products`**: `id (PK)`, `sku (VARCHAR 40, UNIQUE NOT NULL)`, `name (VARCHAR 140, NOT NULL)`, `category (product_category, NOT NULL)`, `variant_label (VARCHAR 60)` (e.g. `Large`, `Chocolate 2lb`), `description (TEXT, NOT NULL)`, `nutrition_facts_json (JSONB)`, `price_php (NUMERIC(10,2), CHECK >= 0)`, `image_url (TEXT)`, `is_active (BOOLEAN, NOT NULL DEFAULT TRUE)`, `created_at`.
- **`branch_inventory`**: `id (PK)`, `branch_id (FK -> branches.id, NOT NULL)`, `product_id (FK -> products.id, NOT NULL)`, `stock_qty (INTEGER, NOT NULL CHECK (stock_qty >= 0))`, `low_stock_threshold (INTEGER, NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0))`, `nearest_expiry_date (DATE, NULLABLE)`, `updated_at`.
  - `UNIQUE (branch_id, product_id)`.
- **`orders`**: `id (PK)`, `order_code (VARCHAR 24, UNIQUE NOT NULL)`, `branch_id (FK -> branches.id, NOT NULL)`, `customer_id (FK -> users.id, NULLABLE for anonymous POS)`, `processed_by (FK -> users.id, NULLABLE)`, `order_type (order_type, NOT NULL)`, `total_amount_php (NUMERIC(10,2), NOT NULL CHECK >= 0)`, `order_status (order_status, NOT NULL DEFAULT 'pending')`, `expires_at (TIMESTAMPTZ, NULLABLE)`, `created_at`, `updated_at`.
- **`order_items`**: `id (PK)`, `order_id (FK -> orders.id ON DELETE CASCADE, NOT NULL)`, `product_id (FK -> products.id, NOT NULL)`, `quantity (INTEGER, NOT NULL CHECK > 0)`, `unit_price_php (NUMERIC(10,2), NOT NULL)`, `subtotal_php (NUMERIC(10,2), NOT NULL)`.

### 4.7 `payments`, `notifications`, `member_feedback`, & `audit_logs`
- **`payments`**: `id (PK)`, `receipt_number (VARCHAR 32, UNIQUE NOT NULL)`, `branch_id (FK -> branches.id, NOT NULL)`, `user_id (FK -> users.id, NULLABLE)`, `reference_type (payment_ref_type, NOT NULL)`, `reference_id (UUID, NOT NULL)`, `amount_php (NUMERIC(10,2), NOT NULL CHECK >= 0)`, `discount_amount_php (NUMERIC(10,2), NOT NULL DEFAULT 0 CHECK >= 0)`, `discount_reason (TEXT)`, `approved_by (FK -> users.id, NULLABLE)`, `payment_method (payment_method, NOT NULL)`, `gateway_ref (VARCHAR 80, UNIQUE NULLABLE)`, `status (payment_status, NOT NULL DEFAULT 'pending')`, `paid_at (TIMESTAMPTZ)`, `created_at`.
- **`notifications`**: `id (PK)`, `user_id (FK -> users.id ON DELETE CASCADE, NOT NULL)`, `branch_id (FK -> branches.id, NULLABLE)`, `channel (VARCHAR 16, NOT NULL DEFAULT 'in_app')`, `type (VARCHAR 40, NOT NULL)`, `title (VARCHAR 140, NOT NULL)`, `body (TEXT, NOT NULL)`, `is_read (BOOLEAN, NOT NULL DEFAULT FALSE)`, `sent_at (TIMESTAMPTZ)`, `created_at`.
- **`member_feedback`**: `id (PK)`, `user_id (FK -> users.id, NOT NULL)`, `branch_id (FK -> branches.id, NOT NULL)`, `rating (SMALLINT, NOT NULL CHECK (rating BETWEEN 1 AND 5))`, `comment (TEXT, NOT NULL)`, `created_at`.
- **`audit_logs`**: `id (PK)`, `actor_id (FK -> users.id, NULLABLE)`, `branch_id (FK -> branches.id, NULLABLE)`, `action (VARCHAR 64, NOT NULL)`, `target_table (VARCHAR 64, NOT NULL)`, `target_id (VARCHAR 64, NOT NULL)`, `old_value (JSONB)`, `new_value (JSONB)`, `ip_address (VARCHAR 45)`, `created_at (TIMESTAMPTZ, NOT NULL DEFAULT NOW())`.
  - Append-only by application policy (no `UPDATE` or `DELETE` endpoints).

## 5. Indexing & Concurrency Strategy

| Index | Table & Columns | Purpose |
| :--- | :--- | :--- |
| `ix_memberships_user_status` | `memberships (user_id, status, end_date)` | Fast member portal status & expiry checks |
| `ix_memberships_inside_branch` | `memberships (current_branch_id) WHERE is_inside = TRUE` | Instant live occupancy count per branch |
| `ix_access_logs_branch_time` | `access_logs (branch_id, scanned_at DESC)` | Live entrance reader feed & peak-hour analytics |
| `ix_branch_inv_low_stock` | `branch_inventory (branch_id, stock_qty)` | Low-stock alert queries |
| `ix_orders_branch_status` | `orders (branch_id, order_status, created_at DESC)` | Inventory pickup queue & 24h expiry sweeper |
| `ix_bookings_branch_date` | `coach_bookings (branch_id, session_date, status)` | Public/member open-slot filtering |
| `ix_audit_logs_branch_time` | `audit_logs (branch_id, created_at DESC)` | Manager & HQ audit log filtering |

### Row-Level Locking Rules
1. **Shop & POS Checkout**: Lock matching `branch_inventory` rows in ascending `product_id` order using `SELECT ... FOR UPDATE` to guarantee deadlock-free atomic stock deduction.
2. **QR Validation**: Lock the target `memberships` row with `SELECT ... FOR UPDATE` before verifying `current_qr_token` and `is_inside`, preventing race conditions from two simultaneous scans of the same QR code.

## 6. Seed Data Plan (Portfolio Demo Ready)

A deterministic `backend/scripts/seed.py` script will populate:
- **4 Branches**: Bacoor Flagship, Alabang Town, Makati CBD, BGC High Street (with real Cavite/Metro Manila coordinates).
- **6 Membership Plans**: Walk-In, Single-Branch Monthly/Quarterly/Annual, All-Branch Monthly/Quarterly.
- **Demo Accounts** (one-click role switcher credentials shown on the login modal for portfolio reviewers):
  - `admin@ironpulse.ph` (`super_admin`)
  - `manager.bacoor@ironpulse.ph` (`branch_manager`, Bacoor)
  - `desk.bacoor@ironpulse.ph` (`front_desk`, Bacoor)
  - `inventory.bacoor@ironpulse.ph` (`inventory_staff`, Bacoor)
  - `coach.marco@ironpulse.ph` (`coach`, Bacoor & Alabang)
  - `member.alex@ironpulse.ph` (`customer`, Active Quarterly All-Branch)
- **8 Products** across Supplements (with expiry dates), Apparel (sizes S/M/L/XL), and Accessories with realistic per-branch stock (including low-stock items to showcase alerts).
- **Sample Historical Data**: 30 days of access logs, revenue records, coach slots, pickup orders, and audit trail entries so charts and dashboards look rich immediately on first boot.
