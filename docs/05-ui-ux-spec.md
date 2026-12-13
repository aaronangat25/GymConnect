# 05 — UI/UX Design & Sitemap Specification

## 1. Brand Identity & Design System

- **Brand**: **IronPulse Fitness** (powered by **GymConnect**)
- **Visual Direction**: Industrial editorial minimalism alternating warm alabaster light sections with deep obsidian dark sections, driven by art-directed architectural gym photography and restrained typography.
  - **Light Editorial Surfaces**: Warm alabaster canvas (`#F4F4F2` / `#F5F5F4`), pure white rounded cards (`#FFFFFF`, `16px` radius), near-black ink (`#111111`), neutral gray body (`#5F5F5C`), crisp hairline dividers (`#E2E2DF`).
  - **Dark Technology & Location Surfaces**: Deep obsidian black (`#0A0A0A`), flat dark charcoal cards (`#141414`, `16px` radius), hairline borders (`rgba(255,255,255,0.08)`), pure white ink (`#FFFFFF`), muted silver copy (`#9E9E9E`).
  - **Signature Pill Buttons (`rounded-full`)**: White fill (`#FFFFFF`) with dark ink and a circular black arrow badge (`→`) on dark/photo surfaces; solid near-black fill (`#0A0A0A`) with white ink and circular white arrow badge (`→`) on light surfaces.
  - **Disciplined Single Signal Accent**: Warm amber-orange (`#FF5A1F`) reserved sparingly for live announcement pills, active map indicators, and hardware accents.
  - **Operational Workspaces Theme** (Member Portal, Coach, Front Desk, Inventory, Admin): Warm alabaster canvas (`#F5F5F4`) with crisp white `#FFFFFF` rounded-2xl cards, `#111111` ink, and `#0A0A0A` pill CTAs so staff screens stay cohesive and zero-fatigue.
- **Typography**:
  - Primary UI & Display Sans: `Inter` (regular/medium/semibold, tight `-0.03em` display tracking, mixed case).
  - Editorial Italic Serif Accent: `Instrument Serif` (italic) applied selectively to headline accent phrases and section index numerals (`01`, `02`, `03`).
  - Understated parenthetical section eyebrows: `(About IronPulse)`, `(Locations)`, `(Smart Access)`, `(Membership)`, `(Coaches & Gear)`, `(Get in Touch)`.
  - Numeric / Data (`tabular-nums`): Crisp tabular numerals for PHP prices (`₱3,200`), 60-second QR countdown timers, order codes, and occupancy counts.
- **Semantic Status Tokens** (never color alone; always paired with icon + text label):
  - **Success / Supportive**: Forest Green (`#15803D`) + Check icon
  - **Warning / Low Stock / Offline**: Warm Amber-Orange (`#D97706` / `#FF5A1F`) + Alert triangle
  - **Error / Access Denied / Expired**: Crimson (`#DC2626`) + Ban/X icon
  - **Info / Pending**: Neutral Slate (`#475569`) + Clock/Info icon

## 2. Public Landing Page Blueprint (Brand Showcase)

The landing page acts as an engaging introduction to **IronPulse Fitness** rather than a bare form:

1. **Sticky Navigation Bar**:
   - Brand mark (`IronPulse Fitness` + subtle `GymConnect` badge), links (`Services`, `Branches`, `Membership`, `Coaches`, `Shop`), `Log In`, and primary emerald CTA `Join Now`.
2. **Hero Section (Gym Introduction)**:
   - Bold headline introducing the brand ("Train Without Friction Across Four Flagship Clubs"), concise value proposition (modern equipment, certified coaches, 60-second smart QR entry, and click-and-collect gear), dual CTAs (`Explore Plans`, `Find Nearest Branch`), and live metric strip (`4 Metro & Cavite Clubs`, `24/7 Flagship Access`, `< 1s Smart QR Entry`, `100% Real-Time Occupancy`).
3. **What We Offer (Services & Facilities Grid)**:
   - 5 visually rich service cards:
     - **Strength & Conditioning Floors** (calibrated racks, Olympic platforms, turf zones)
     - **1-on-1 Personal Coaching** (goal-based programming, live slot booking, progress logs)
     - **Smart QR Contactless Entry** (instant mobile pass, zero physical cards, multi-branch roaming)
     - **Supplement & Gear Bar** (order online, pick up at your branch counter)
     - **Executive Lockers & Recovery** (showers, stretching zones, towel service at flagship clubs)
4. **Interactive Multi-Branch Locator ("Our Locations")**:
   - Split 2-column layout (stacked on mobile):
     - **Left**: Interactive **Leaflet + OpenStreetMap** map with custom emerald pins for Bacoor Flagship, Alabang Town, Makati CBD, and BGC High Street. Clicking a pin highlights the card and flies smoothly to the branch.
     - **Right**: Branch cards displaying address, operating hours, amenities chips, **Live Occupancy Badge** (e.g. `23 / 80 inside — Moderate`), and quick actions (`View Branch Stock`, `See Coaches Here`, `Get Directions`).
5. **Membership Plans & Pricing Comparison**:
   - Toggle pill: **Single-Branch Access** vs. **All-Branch Pro** (+ Walk-In Pass highlight card).
   - Clear savings badges (`Save ₱400 vs. monthly`), inclusions checklist, and `Subscribe Online` button that pre-fills the chosen plan in registration/checkout.
6. **How GymConnect Works (3-Step Strip)**:
   - `1. Pick Your Plan & Branch` -> `2. Pay via GCash, Maya, Card, or Counter` -> `3. Generate 60s QR Pass & Walk Right In`.
7. **Featured Coaches Preview**:
   - Branch filter tabs + coach cards showing specialty, home branches, and next open slot.
8. **Floating AI Inquiry Chatbot Widget**:
   - Bottom-right launcher button (`Ask IronPulse AI`) with subtle pulse indicator.
   - Slide-over chat panel with 4 starter prompt chips:
     - `"Which branch is open 24/7?"`
     - `"Compare single-branch vs all-branch plans"`
     - `"Is Whey Protein in stock in Bacoor?"`
     - `"How does QR entrance work?"`
   - Renders concise markdown answers plus clickable navigation chips (e.g. jumps straight to a branch card or pricing tier).

## 3. Application Sitemap & Role Workspaces

| Route | Access | Primary Views & Key Workflows |
| :--- | :--- | :--- |
| `/` | Public | Full IronPulse Fitness landing page, services, interactive branch map, plans, coaches, AI chatbot |
| `/shop` | Public / Customer | Multi-branch pickup catalog with branch selector, category/price filters, nutrition facts modal, and pickup cart |
| `/login` & `/register` | Public | Tabbed auth modal/page with RA 10173 privacy consent checkbox + **Portfolio Demo Quick-Fill** selector for all 6 roles |
| Global Demo Bar | When `DEMO_MODE=true` | Subtle top utility strip for portfolio reviewers: current active role badge, quick link to Demo Role Switcher, cold-start wake-up status if Render is spinning up, and **Reset Demo Data** button (with confirmation dialog calling `POST /api/v1/demo/reset`) |
| `/portal` | `CUSTOMER` | **My QR Pass** (60s live countdown + single-use token + Simulate Scan shortcut), active subscription card, remaining days, freeze request modal, attendance/payment history, feedback form |
| `/portal/coaching` | `CUSTOMER` | Filter open coach slots by branch/date, book session, view upcoming bookings & coach progress notes |
| `/portal/orders` | `CUSTOMER` | Active pickup codes (`Ready for Pickup` banner), cancel `pending` orders, view downloadable receipts |
| `/coach` | `COACH` | Pending booking approvals (`Accept` / `Decline`), upcoming schedule with client contact details, `Mark Done` / `No-Show` + progress notes editor, `Publish Open Slot` form (branch-aware) |
| `/desk` | `FRONT_DESK` | Split workspace: Member lookup + Freeze/Renew actions, One-Day Walk-In Pass issuer, Live Branch Entrance Reader Feed, and `Manual Door Override` modal (requires reason) |
| `/desk/pos` | `FRONT_DESK` | Fast counter POS terminal: tap memberships, walk-ins, or branch shop items -> cash tendered + instant change due -> print/view receipt |
| `/kiosk` | `FRONT_DESK`, `BRANCH_MANAGER`, `SUPER_ADMIN` | **Branch Entrance QR Scanner & Simulator**: live webcam QR reader (`html5-qrcode`) + paste/test token button + **Offline Mode Toggle** showing cached member count & queued offline logs syncing live |
| `/inventory` | `INVENTORY_STAFF`, `BRANCH_MANAGER` | Low-stock & near-expiry alert banners, Online Store Pickup Queue (`Preparing` -> `Ready for Pickup` -> `Complete`), Branch Stock & Expiry table with `+ Record Stock-In / Adjust` modal |
| `/admin` | `BRANCH_MANAGER`, `SUPER_ADMIN` | KPI cards (Gross Revenue, Active Members, Live Branch Occupancy, Pending Approvals), Branch filter (`SUPER_ADMIN` sees `All Branches` or single branch), Recharts/SVG revenue & peak-hour charts, Pending Discount/Refund Approvals, Immutable Audit Trail table + CSV Export |
| `/admin/manage` | `SUPER_ADMIN` | CRUD tabs for Branches, Membership Plans, Global Products, and Staff/Coach Accounts |

## 4. Validation, Feedback & Accessibility Standards

### 4.1 Client & Server Validation (Zod + Pydantic v2)
- Inline validation on blur and submit; submit buttons show loading spinners and disable double-clicks.
- Date/time validation blocks past dates and `end_time <= start_time` on coach slot creation.
- High-impact actions (`Manual Door Override`, `Stock Adjustment`, `Discount/Refund`) enforce a non-empty reason field and an explicit confirmation summary before submitting.
- Cash POS blocks checkout if `cash_tendered < total_amount`.

### 4.2 Standardized Feedback Dialogs & Banners
- **Error**: Explains exact cause and next action (e.g., `Access Denied: Single-branch plan is valid at Bacoor Flagship only` with `Upgrade Plan` / `Buy Walk-In Pass` actions).
- **Warning**: Highlights operational risks (e.g., `Low Stock: 3 units remaining`, `Offline Mode Active: 2 scans queued for sync`).
- **Supportive**: Confirms completed actions with clear next steps (e.g., `Temporary Entrance Pass Ready — valid for 60 seconds`, `Order #IP-BAC-1042 Ready for Pickup`).

### 4.3 Mobile & Accessibility Checklist
- Responsive breakpoints: `360px` mobile (bottom nav / compact drawer for Member QR Pass), `768px` tablet, `1280px+` desktop (full-width staff POS & tables).
- Minimum `44x44px` tap targets on mobile buttons and QR controls.
- Keyboard-accessible modals, ARIA labels on icon buttons and map controls, and WCAG AA contrast ratios across both dark landing and light dashboard surfaces.
