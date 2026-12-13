import { useAuth } from "../../context/AuthContext";
import { WorkspaceShell } from "./WorkspaceShell";

export function MemberPortalPage() {
  const { user } = useAuth();

  return (
    <WorkspaceShell
      workspaceTitle="Member Portal"
      workspaceCode="PORTAL"
      subtitle="Contactless 60-second QR entry, membership lifecycle, coaching sessions, and counter pickup orders."
      navItems={[
        { id: "overview", label: "Overview & Profile", phase: "Live", active: true },
        { id: "qr", label: "My 60s QR Pass", phase: "Phase 3" },
        { id: "membership", label: "Membership & Freeze", phase: "Phase 3" },
        { id: "coaching", label: "Book a Coach", phase: "Phase 4" },
        { id: "orders", label: "Pickup Orders", phase: "Phase 4" },
      ]}
      kpis={[
        {
          label: "Home Club",
          value: user?.branch_name ?? "Unassigned",
          detail: "Default turnstile & pickup branch",
        },
        {
          label: "QR Pass Window",
          value: "60 sec",
          detail: "Single-use cryptographic token rotation",
        },
        {
          label: "Unread Alerts",
          value: String(user?.unread_notifications_count ?? 0),
          detail: "Booking confirmations & order updates",
        },
        {
          label: "Account Status",
          value: (user?.status ?? "active").toUpperCase(),
          detail: "RA 10173 consent recorded",
        },
      ]}
      roadmapModules={[
        {
          phase: "Phase 3",
          title: "60-Second Contactless QR Entrance Pass",
          endpointHint: "POST /api/v1/access/qr-token",
          description:
            "Generate rotating single-use QR entrance tokens with a live 60-second countdown, branch-scope validation, and instant front-desk scan simulator.",
          statusLabel: "Next Sprint",
        },
        {
          phase: "Phase 3",
          title: "Online Subscription Checkout & Freeze Requests",
          endpointHint: "POST /api/v1/memberships/checkout",
          description:
            "Activate or upgrade Single-Branch and All-Branch Pro plans via GCash, Maya, Card, or Counter payment, plus self-service freeze scheduling.",
          statusLabel: "Next Sprint",
        },
        {
          phase: "Phase 4",
          title: "1-on-1 Coach Slot Booking & Progress Notes",
          endpointHint: "POST /api/v1/bookings",
          description:
            "Reserve open slots with branch-assigned coaches, track approval status, and review structured workout progress notes after completed sessions.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 4",
          title: "Click-and-Collect Supplement Orders",
          endpointHint: "POST /api/v1/shop/orders",
          description:
            "Reserve whey, creatine, and training gear directly against branch inventory and track counter pickup codes (e.g. IP-BAC-1042).",
          statusLabel: "Planned",
        },
      ]}
    />
  );
}

export function CoachWorkspacePage() {
  const { user } = useAuth();

  return (
    <WorkspaceShell
      workspaceTitle="Coach Operations Workspace"
      workspaceCode="COACH"
      subtitle="Publish branch-aware open slots, approve client bookings, and log post-session training notes."
      navItems={[
        { id: "overview", label: "Roster & Schedule", phase: "Live", active: true },
        { id: "slots", label: "Publish Open Slots", phase: "Phase 4" },
        { id: "approvals", label: "Booking Approvals", phase: "Phase 4" },
        { id: "notes", label: "Client Progress Logs", phase: "Phase 4" },
      ]}
      kpis={[
        {
          label: "Primary Club",
          value: user?.branch_name ?? "Multi-Branch",
          detail: "Branch-scoped session scheduling",
        },
        {
          label: "Booking Policy",
          value: "No Overlap",
          detail: "Transactional slot locking enforced",
        },
        {
          label: "Unread Requests",
          value: String(user?.unread_notifications_count ?? 0),
          detail: "Pending member session alerts",
        },
        {
          label: "Role Scope",
          value: "COACH",
          detail: "Certified IronPulse specialist",
        },
      ]}
      roadmapModules={[
        {
          phase: "Phase 4",
          title: "Branch-Aware Slot Publisher",
          endpointHint: "POST /api/v1/coach/slots",
          description:
            "Publish open 1-on-1 training blocks at assigned IronPulse branches with strict validation preventing past dates or overlapping slots.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 4",
          title: "Pending Booking Approval Queue",
          endpointHint: "PATCH /api/v1/coach/bookings/:id",
          description:
            "Accept or decline incoming member booking requests with instant notification dispatch and client contact details.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 4",
          title: "Session Completion & Progress Notes",
          endpointHint: "POST /api/v1/coach/bookings/:id/notes",
          description:
            "Mark sessions Completed or No-Show and record structured lift benchmarks, mobility metrics, and next-session cues.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 6",
          title: "AI Member Coaching Q&A Context",
          endpointHint: "POST /api/v1/ai/chat",
          description:
            "Surface live coach availability and specialties automatically inside the public IronPulse AI inquiry assistant.",
          statusLabel: "Planned",
        },
      ]}
    />
  );
}

export function FrontDeskWorkspacePage() {
  const { user } = useAuth();

  return (
    <WorkspaceShell
      workspaceTitle="Front Desk & Turnstile Operations"
      workspaceCode="DESK"
      subtitle="Branch-scoped member lookup, walk-in pass issuance, counter POS, and live QR turnstile monitoring."
      navItems={[
        { id: "overview", label: "Desk Overview", phase: "Live", active: true },
        { id: "kiosk", label: "QR Scanner & Offline Queue", phase: "Phase 3" },
        { id: "members", label: "Member Lookup & Override", phase: "Phase 3" },
        { id: "pos", label: "Counter Cash POS", phase: "Phase 4" },
      ]}
      kpis={[
        {
          label: "Assigned Branch",
          value: user?.branch_name ?? "All Branches",
          detail: "require_branch_scope enforced",
        },
        {
          label: "QR Replay Guard",
          value: "FOR UPDATE",
          detail: "Atomic single-use turnstile check",
        },
        {
          label: "Audit Compliance",
          value: "Mandatory",
          detail: "Manual overrides require reason log",
        },
        {
          label: "Currency / Timezone",
          value: "PHP / UTC+8",
          detail: "Asia/Manila counter receipts",
        },
      ]}
      roadmapModules={[
        {
          phase: "Phase 3",
          title: "Branch Entrance QR Scanner & Offline Kiosk",
          endpointHint: "POST /api/v1/access/scan • POST /api/v1/access/offline-sync",
          description:
            "Validate 60-second member QR passes via webcam or token simulator, with an offline-resilient queue that reconciles logs once connectivity resumes.",
          statusLabel: "Next Sprint",
        },
        {
          phase: "Phase 3",
          title: "Member Lookup & Audited Manual Door Override",
          endpointHint: "POST /api/v1/access/manual-override",
          description:
            "Search branch members, issue One-Day Walk-In passes, and execute audited manual door overrides with a mandatory reason entry.",
          statusLabel: "Next Sprint",
        },
        {
          phase: "Phase 4",
          title: "Counter Cash POS & Instant Change Calculator",
          endpointHint: "POST /api/v1/pos/checkout",
          description:
            "Ring up memberships, walk-in passes, and branch shop items with real-time stock locking, cash tendered validation, and printable receipts.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 5",
          title: "End-of-Shift Cash Drawer Reconciliation",
          endpointHint: "GET /api/v1/analytics/branch-summary",
          description:
            "Review daily counter payment totals and hand off variance-free shift summaries to the Branch Manager.",
          statusLabel: "Planned",
        },
      ]}
    />
  );
}

export function InventoryWorkspacePage() {
  const { user } = useAuth();

  return (
    <WorkspaceShell
      workspaceTitle="Branch Inventory & Pickup Fulfillment"
      workspaceCode="INVENTORY"
      subtitle="Manage branch stock batches, FEFO expiry alerts, low-stock thresholds, and online click-and-collect pickups."
      navItems={[
        { id: "overview", label: "Inventory Overview", phase: "Live", active: true },
        { id: "pickups", label: "Online Pickup Queue", phase: "Phase 4" },
        { id: "stock", label: "Branch Stock & Batches", phase: "Phase 4" },
        { id: "expiry", label: "Low-Stock & Expiry Alerts", phase: "Phase 4" },
      ]}
      kpis={[
        {
          label: "Assigned Warehouse",
          value: user?.branch_name ?? "All Branches",
          detail: "Isolated branch inventory ledger",
        },
        {
          label: "Stock Deduction",
          value: "Locked TX",
          detail: "SELECT ... FOR UPDATE safety",
        },
        {
          label: "Batch Policy",
          value: "FEFO",
          detail: "First-Expired, First-Out alerts",
        },
        {
          label: "Audit Trail",
          value: "Immutable",
          detail: "Every stock adjustment logged",
        },
      ]}
      roadmapModules={[
        {
          phase: "Phase 4",
          title: "Click-and-Collect Counter Pickup Queue",
          endpointHint: "PATCH /api/v1/inventory/orders/:id/status",
          description:
            "Advance paid member supplement orders through Preparing -> Ready for Pickup -> Completed while dispatching instant member pickup notifications.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 4",
          title: "Stock-In & Audited Adjustment Console",
          endpointHint: "POST /api/v1/inventory/adjust",
          description:
            "Record supplier restocks, damaged write-offs, and cycle counts with mandatory reason codes persisted to immutable audit_logs.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 4",
          title: "Low-Stock & Near-Expiry FEFO Alerts",
          endpointHint: "GET /api/v1/inventory/alerts",
          description:
            "Flag SKUs dipping below threshold and supplement lots approaching expiry within 30 days across the assigned club.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 5",
          title: "Branch Inventory Valuation Export",
          endpointHint: "GET /api/v1/admin/audit-logs/export",
          description:
            "Generate branch-scoped stock movement reports for monthly reconciliation and manager review.",
          statusLabel: "Planned",
        },
      ]}
    />
  );
}

export function AdminWorkspacePage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";

  return (
    <WorkspaceShell
      workspaceTitle={isSuperAdmin ? "Executive Multi-Branch Console" : "Branch Manager Console"}
      workspaceCode={isSuperAdmin ? "SUPER ADMIN" : "MANAGER"}
      subtitle={
        isSuperAdmin
          ? "Cross-branch revenue telemetry, staff RBAC governance, pricing management, and immutable audit trails across all 4 IronPulse clubs."
          : "Branch-scoped KPI telemetry, discount & refund approvals, peak occupancy analytics, and immutable audit trail."
      }
      navItems={[
        { id: "overview", label: "Executive KPIs", phase: "Live", active: true },
        { id: "analytics", label: "Revenue & Peak Hours", phase: "Phase 5" },
        { id: "approvals", label: "Discount & Refund Queue", phase: "Phase 5" },
        { id: "audit", label: "Immutable Audit Trail", phase: "Phase 5" },
        ...(isSuperAdmin
          ? [{ id: "crud", label: "Branches, Plans & Staff", phase: "Phase 5" }]
          : []),
      ]}
      kpis={[
        {
          label: "Governance Scope",
          value: isSuperAdmin ? "4 Clubs" : (user?.branch_name ?? "Branch"),
          detail: isSuperAdmin ? "Unrestricted network visibility" : "Scoped to assigned club",
        },
        {
          label: "RBAC Isolation",
          value: "Enforced",
          detail: "Server-side JWT + branch guard",
        },
        {
          label: "Audit Retention",
          value: "Immutable",
          detail: "Price, stock, override & role logs",
        },
        {
          label: "Unread Alerts",
          value: String(user?.unread_notifications_count ?? 0),
          detail: "Pending manager approvals",
        },
      ]}
      roadmapModules={[
        {
          phase: "Phase 5",
          title: "Multi-Branch Revenue & Peak-Hour Telemetry",
          endpointHint: "GET /api/v1/admin/analytics",
          description:
            "Inspect gross PHP revenue by channel (Memberships, Coaching, Shop POS), live club occupancy, and hourly check-in heatmaps.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 5",
          title: "Discount & Refund Approval Workflow",
          endpointHint: "POST /api/v1/admin/approvals/:id/decision",
          description:
            "Approve or reject front-desk discount and refund requests with mandatory rationale written directly to audit_logs.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 5",
          title: "Immutable Audit Log Viewer & CSV Export",
          endpointHint: "GET /api/v1/admin/audit-logs",
          description:
            "Filter every sensitive action by actor, branch, entity type, and date range in Asia/Manila time with one-click CSV export.",
          statusLabel: "Planned",
        },
        {
          phase: "Phase 5",
          title: isSuperAdmin
            ? "Network CRUD: Branches, Plans, Products & Staff"
            : "Branch Member Feedback & Retention Insights",
          endpointHint: isSuperAdmin ? "/api/v1/admin/manage/*" : "GET /api/v1/admin/feedback",
          description: isSuperAdmin
            ? "Create or update IronPulse clubs, membership pricing tiers, global catalog SKUs, and staff role assignments."
            : "Review member ratings, attendance streaks, and churn-risk alerts strictly scoped to your club.",
          statusLabel: "Planned",
        },
      ]}
    />
  );
}
