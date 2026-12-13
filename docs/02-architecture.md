# 02 — System Architecture

This document completes the missing Chapter 4 (Architectural Design) from the original draft and upgrades it to a multi-branch, full-stack web architecture built entirely on free-tier tools.

## 1. High-Level Architecture Overview

```mermaid
flowchart LR
    subgraph Clients["Client Layer (Responsive Web)"]
        LP["Public Landing Page\n& Branch Locator"]
        MP["Customer Portal\n& QR Pass"]
        ST["Staff & Coach\nWorkspaces"]
        AD["Branch Manager &\nHQ Admin Console"]
        KIOSK["Entrance QR Kiosk\n(Webcam + Offline Cache)"]
    end

    subgraph Edge["Frontend Hosting (Free Tier)"]
        SPA["React 19 + Vite + TS\n(Cloudflare Pages / Vercel)"]
    end

    subgraph API["Backend API (Render Free / Docker)"]
        GW["FastAPI App\nAuth + RBAC + Rate Limiter"]
        SVC_MEM["Membership &\nFreeze Service"]
        SVC_QR["QR Access &\nOffline Sync Service"]
        SVC_PAY["Payment &\nWebhook Service"]
        SVC_COACH["Coaching\nService"]
        SVC_SHOP["Shop, POS &\nInventory Service"]
        SVC_AI["AI Inquiry\nChatbot Service"]
        SVC_RPT["Reports &\nAudit Service"]
    end

    subgraph Data["Data & External Services (Free Tier)"]
        PG["PostgreSQL 16\n(Neon / Supabase / Docker)"]
        GEMINI["Google Gemini API\n(Free Tier + Fallback)"]
        OSM["OpenStreetMap Tiles\n(Leaflet Map)"]
        MAIL["Mailpit (Local) /\nResend Free (Prod)"]
    end

    Clients --> SPA
    SPA -->|"HTTPS JSON + Cookies"| GW
    LP -.->|"Map Tiles"| OSM
    KIOSK -.->|"Offline Snapshot & Queue"| KIOSK

    GW --> SVC_MEM
    GW --> SVC_QR
    GW --> SVC_PAY
    GW --> SVC_COACH
    GW --> SVC_SHOP
    GW --> SVC_AI
    GW --> SVC_RPT

    SVC_MEM --> PG
    SVC_QR --> PG
    SVC_PAY --> PG
    SVC_COACH --> PG
    SVC_SHOP --> PG
    SVC_RPT --> PG
    SVC_AI --> PG
    SVC_AI --> GEMINI
    SVC_PAY --> MAIL
    SVC_MEM --> MAIL
```

## 2. Backend Layered Structure (FastAPI)

The backend strictly separates HTTP routing, business logic, and database persistence:

```text
backend/app/
├── main.py                # FastAPI app factory, CORS, lifespan, exception handlers
├── core/
│   ├── config.py          # Pydantic Settings loaded from .env
│   ├── security.py        # Argon2id hashing, JWT access/refresh, HMAC QR signing
│   ├── dependencies.py    # get_current_user, require_roles, require_branch_scope
│   └── rate_limit.py      # In-memory / Redis-optional sliding window limiter
├── db/
│   ├── session.py         # Async SQLAlchemy engine & AsyncSession dependency
│   └── base.py            # Declarative Base & timestamp mixins
├── models/                # SQLAlchemy 2.0 ORM models (15 normalized tables)
├── schemas/               # Pydantic v2 request/response DTOs
├── routers/               # Thin HTTP routers (auth, branches, memberships, qr, coaching, shop, pos, payments, ai, reports, audit)
├── services/              # Pure domain logic, transactions, row locks, audit writes
└── tasks/                 # Lightweight background jobs (24h unpaid order sweeper, EOD anti-passback reset, expiry reminders)
```

## 3. Multi-Branch Physical & Network Topology

```mermaid
flowchart TB
    subgraph Cloud["Cloud Platform (Free Tier)"]
        FE["Static CDN Frontend\n(Cloudflare Pages / Vercel)"]
        BE["FastAPI Application Server\n(HTTPS / TLS)"]
        DB["Managed PostgreSQL 16\n(Daily Backups)"]
    end

    subgraph B1["Branch 1: Bacoor Flagship"]
        B1_FD["Front Desk PC\n(POS + Pickup + Override)"]
        B1_QR["Entrance Tablet / USB 2D Scanner\n(Kiosk Mode + IndexedDB Cache)"]
        B1_NET["Fiber Router + Cellular Failover"]
    end

    subgraph B2["Branch 2: Makati CBD / Other Branches"]
        B2_FD["Front Desk PC\n(POS + Pickup + Override)"]
        B2_QR["Entrance Tablet / USB 2D Scanner\n(Kiosk Mode + IndexedDB Cache)"]
        B2_NET["Fiber Router + Cellular Failover"]
    end

    subgraph Users["Members & Visitors (BYOD)"]
        MOB["Smartphones & Laptops\n(Landing, Portal, QR Pass, Shop)"]
    end

    B1_FD --> B1_NET
    B1_QR --> B1_NET
    B2_FD --> B2_NET
    B2_QR --> B2_NET

    B1_NET -->|"HTTPS"| FE
    B1_NET -->|"HTTPS API"| BE
    B2_NET -->|"HTTPS"| FE
    B2_NET -->|"HTTPS API"| BE
    MOB -->|"HTTPS"| FE
    MOB -->|"HTTPS API"| BE
    BE --> DB
```

## 4. Core Sequence Diagrams

### 4.1 Multi-Branch Temporary QR Generation, Scan & Offline Failover

```mermaid
sequenceDiagram
    actor Member
    participant Portal as Customer Portal
    participant API as FastAPI Backend
    participant DB as PostgreSQL
    participant Kiosk as Branch Entrance Kiosk
    participant Cache as Local IndexedDB Cache

    Note over Member,DB: Step 1 - Generate Single-Use 60s QR Token
    Member->>Portal: Click "Generate Entrance QR"
    Portal->>API: POST /api/v1/qr/generate
    API->>DB: Verify active membership & is_inside = false
    API->>API: Sign HMAC token (sub, membership_id, scope, home_branch, exp=+60s, jti)
    API->>DB: Store current_qr_token & qr_expires_at
    API-->>Portal: Return signed token + 60s countdown
    Portal-->>Member: Render QR code & live timer

    Note over Member,Cache: Step 2 - Entrance Scan at Target Branch
    Member->>Kiosk: Present QR code at Branch X
    alt Online Mode (Internet Available)
        Kiosk->>API: POST /api/v1/qr/validate (token, branch_id, scan_type=entry)
        API->>DB: Lock membership row (FOR UPDATE)
        API->>API: Verify HMAC, TTL, single-use match, branch eligibility, anti-passback
        alt Valid Access
            API->>DB: Clear current_qr_token, set is_inside=true, current_branch_id=X
            API->>DB: Insert access_logs (ALLOW)
            API-->>Kiosk: 200 ALLOW + Member Name & Plan
            Kiosk-->>Member: Green Welcome & Unlock Signal
        else Invalid / Expired / Wrong Branch / Already Inside
            API->>DB: Insert access_logs (DENY + deny_reason)
            API-->>Kiosk: 200 DENY + Reason
            Kiosk-->>Member: Red Deny Alert + Action Guidance
        end
    else Offline Mode (Internet Unavailable)
        Kiosk->>Cache: Verify token signature (branch public/shared kiosk key) & cached member status
        alt Valid In Cache
            Kiosk->>Cache: Mark jti used locally & queue offline access_log
            Kiosk-->>Member: Amber Offline ALLOW
        else Invalid / Expired / Already Used Locally
            Kiosk-->>Member: Red Offline DENY
        end
        Note over Kiosk,API: Upon Reconnection
        Kiosk->>API: POST /api/v1/qr/sync (queued offline logs)
        API->>DB: Deduplicate by client_event_id, insert access_logs (synced_at=NOW)
        API-->>Kiosk: 200 Synced count + refreshed branch member snapshot
    end
```

### 4.2 Online Membership Subscription & Simulated Payment Webhook

```mermaid
sequenceDiagram
    actor Customer
    participant Web as React Frontend
    participant API as FastAPI Backend
    participant DB as PostgreSQL
    participant SimGW as Simulated Gateway UI

    Customer->>Web: Choose Plan & Home Branch -> Subscribe
    Web->>API: POST /api/v1/memberships/subscribe
    API->>DB: Create membership (status=pending) & payment (status=pending)
    API-->>Web: Return payment_id & simulated checkout URL
    Web->>SimGW: Display GCash / Maya / Card Simulator
    Customer->>SimGW: Click "Confirm Payment"
    SimGW->>API: POST /api/v1/payments/webhook/simulate (signed payload)
    API->>DB: BEGIN TX -> Mark payment=paid, activate membership, compute start/end dates
    API->>DB: Insert notification (receipt) & audit_log
    API-->>SimGW: 200 OK
    Web->>API: GET /api/v1/memberships/me
    API-->>Web: Active membership + QR Pass unlocked
```

### 4.3 Multi-Branch Shop Order, Atomic Stock Deduction & Counter Pickup

```mermaid
sequenceDiagram
    actor Customer
    participant Shop as Online Shop UI
    participant API as FastAPI Backend
    participant DB as PostgreSQL
    actor Staff as Branch Inventory / Front Desk

    Customer->>Shop: Select Pickup Branch, Add Items, Checkout
    Shop->>API: POST /api/v1/orders
    API->>DB: BEGIN TX -> SELECT branch_inventory FOR UPDATE
    alt Sufficient Stock at Pickup Branch
        API->>DB: Decrement stock_qty, insert order & order_items, create payment
        API->>DB: If stock_qty <= low_stock_threshold -> create low_stock notification
        API-->>Shop: 201 Created + Order Code (e.g. IP-MAK-1042)
    else Insufficient Stock
        API-->>Shop: 409 Conflict (Out of stock at selected branch)
    end
    Staff->>API: PATCH /api/v1/orders/{id}/status (preparing -> ready_for_pickup)
    API->>DB: Update status + notify customer
    Customer->>Staff: Present Order Code at branch counter
    Staff->>API: PATCH /api/v1/orders/{id}/status (completed)
    API->>DB: Update status + write audit_log
```

## 5. AI Inquiry Chatbot Architecture

```mermaid
flowchart LR
    Q["Visitor / Member\nMessage"] --> API["POST /api/v1/ai/chat\n(Rate Limited)"]
    API --> CTX["Live Grounding Builder\n(Queries Cached Branches,\nPlans, Coaches, Shop Stock)"]
    CTX --> ROUTER{"GEMINI_API_KEY\nConfigured & Under Quota?"}
    ROUTER -->|"Yes"| GEM["Google Gemini API\n(gemini-2.5-flash, Free Tier)"]
    GEM -->|"Success"| FMT["Response Formatter\n(Answer + Suggested Links)"]
    GEM -->|"Timeout / 429 Error"| FB["Deterministic Grounded\nFallback Responder"]
    ROUTER -->|"No"| FB
    FB --> FMT
    FMT --> UI["Chat Widget UI\n(Markdown + Action Chips)"]
```

- **Prompt Grounding**: Every request injects a concise, structured snapshot of live branches (hours, addresses, live occupancy), active membership plans, services, coaches, and in-stock catalog summary, cached in memory for 60 seconds to minimize DB load.
- **Safety Boundaries**: The chatbot is strictly read-only for public gym inquiries. It never accesses private user PII, never executes mutations, and sanitizes user input length (max 500 chars) and history window (last 6 turns).

## 6. 100% Free-Tier Deployment Strategy

| Component | Recommended Free Provider | Limits & Mitigation |
| :--- | :--- | :--- |
| Frontend SPA | Cloudflare Pages or Vercel Hobby | Unlimited static bandwidth on Cloudflare Pages; SPA fallback routing configured |
| Backend API | Render Free Web Service | Spins down after 15 min idle (~30–50s cold start); frontend shows a friendly wake-up banner on first load and `/health` check |
| PostgreSQL DB | Neon Free Tier (or Supabase Free) | 0.5 GB storage, branching support, SSL enforced; easily fits thousands of demo records |
| AI Chatbot | Google AI Studio Gemini Free Tier | Free RPM/RPD quota; deterministic fallback guarantees 100% uptime during portfolio demos |
| Maps | Leaflet + OpenStreetMap | No API key or billing account required |
| Local Dev | Docker Compose | Runs Postgres 16 + Mailpit + FastAPI + Vite locally with zero cloud dependency |
