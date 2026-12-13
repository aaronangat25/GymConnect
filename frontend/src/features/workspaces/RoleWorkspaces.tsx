import { useAuth } from "../../context/AuthContext";
import { WorkspaceShell } from "./WorkspaceShell";

export { CoachWorkspacePage } from "../coach/CoachWorkspacePage";
export { FrontDeskWorkspacePage } from "../desk/FrontDeskWorkspacePage";
export { InventoryWorkspacePage } from "../inventory/InventoryWorkspacePage";
export { MemberPortalPage } from "../portal/MemberPortalPage";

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
