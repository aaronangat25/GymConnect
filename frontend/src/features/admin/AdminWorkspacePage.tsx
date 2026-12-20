import { Building2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../../api/client";
import {
  fetchAdminAnalytics,
  fetchAdminFeedback,
  fetchPendingPaymentApprovals,
} from "../../api/phase6";
import { fetchBranches } from "../../api/public";
import { useAuth } from "../../context/AuthContext";
import { addDaysIso, formatPhp, getTodayManilaIso } from "../../lib/format";
import type {
  AdminAnalyticsResponse,
  PaymentApprovalItem,
} from "../../schemas/phase6";
import type { FeedbackItem } from "../../schemas/portal";
import type { Branch } from "../../schemas/public";
import { WorkspaceShell } from "../workspaces/WorkspaceShell";
import { AdminAnalyticsPanel } from "./AdminAnalyticsPanel";
import { AdminApprovalsPanel } from "./AdminApprovalsPanel";
import { AdminAuditTrailPanel } from "./AdminAuditTrailPanel";
import { AdminHqCrudPanel } from "./AdminHqCrudPanel";

export type AdminTabId = "analytics" | "approvals" | "audit" | "crud";

export interface AdminWorkspacePageProps {
  initialTab?: AdminTabId;
}

export function AdminWorkspacePage({
  initialTab = "analytics",
}: AdminWorkspacePageProps) {
  const { user, accessToken } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";

  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    isSuperAdmin ? "" : (user?.branch_id ?? ""),
  );

  const todayManila = useMemo(() => getTodayManilaIso(), []);
  const [dateFrom, setDateFrom] = useState<string>(() =>
    addDaysIso(getTodayManilaIso(), -29),
  );
  const [dateTo, setDateTo] = useState<string>(todayManila);

  const [analytics, setAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState<boolean>(true);

  const [approvals, setApprovals] = useState<PaymentApprovalItem[]>([]);
  const [approvalsLoading, setApprovalsLoading] = useState<boolean>(true);
  const [approvalsError, setApprovalsError] = useState<string | null>(null);

  const [feedbackItems, setFeedbackItems] = useState<FeedbackItem[]>([]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setSelectedBranchId(user?.branch_id ?? "");
      return;
    }
    let active = true;
    void fetchBranches()
      .then((list) => {
        if (active) setBranches(list);
      })
      .catch(() => {
        // Branch list falls back cleanly
      });
    return () => {
      active = false;
    };
  }, [isSuperAdmin, user?.branch_id]);

  const scopedBranchId = isSuperAdmin
    ? selectedBranchId || undefined
    : user?.branch_id ?? undefined;

  const loadExecutiveData = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    setAnalyticsLoading(true);
    setApprovalsLoading(true);
    setAnalyticsError(null);
    setApprovalsError(null);

    const [branchRes, analyticsRes, approvalsRes, feedbackRes] =
      await Promise.allSettled([
        fetchBranches(),
        fetchAdminAnalytics(accessToken, {
          branch_id: scopedBranchId,
          from: dateFrom || undefined,
          to: dateTo || undefined,
        }),
        fetchPendingPaymentApprovals(accessToken, scopedBranchId),
        fetchAdminFeedback(accessToken, {
          branch_id: scopedBranchId,
          page_size: 12,
        }),
      ]);

    if (branchRes.status === "fulfilled") {
      setBranches(branchRes.value);
    }

    if (analyticsRes.status === "fulfilled") {
      setAnalytics(analyticsRes.value);
    } else {
      const err = analyticsRes.reason;
      setAnalyticsError(
        err instanceof ApiError
          ? err.message
          : "Unable to load analytics summary.",
      );
    }
    setAnalyticsLoading(false);

    if (approvalsRes.status === "fulfilled") {
      setApprovals(approvalsRes.value);
    } else {
      const err = approvalsRes.reason;
      setApprovalsError(
        err instanceof ApiError
          ? err.message
          : "Unable to load pending discount & refund approvals.",
      );
    }
    setApprovalsLoading(false);

    if (feedbackRes.status === "fulfilled") {
      setFeedbackItems(feedbackRes.value.items);
    }
  }, [accessToken, scopedBranchId, dateFrom, dateTo]);

  useEffect(() => {
    void loadExecutiveData();
  }, [loadExecutiveData]);

  const fallbackOccupancy = useMemo(() => {
    const visible = scopedBranchId
      ? branches.filter((b) => b.id === scopedBranchId)
      : branches;
    return visible.reduce(
      (acc, b) => ({
        inside: acc.inside + b.inside_count,
        max: acc.max + b.max_capacity,
      }),
      { inside: 0, max: 0 },
    );
  }, [branches, scopedBranchId]);

  const liveInside = analytics?.kpis.live_inside_count ?? fallbackOccupancy.inside;
  const liveMax = analytics?.kpis.total_capacity ?? fallbackOccupancy.max;

  const activeBranchLabel = useMemo(() => {
    if (!scopedBranchId) return "All 4 IronPulse Clubs";
    return (
      branches.find((b) => b.id === scopedBranchId)?.name ??
      user?.branch_name ??
      "Assigned Club"
    );
  }, [branches, scopedBranchId, user?.branch_name]);

  const navItems = [
    { id: "analytics", label: "Revenue & Peak Hours", phase: "Live" },
    {
      id: "approvals",
      label: "Discount & Refund Queue",
      phase: "Live",
      badge: approvals.length,
    },
    { id: "audit", label: "Immutable Audit Trail", phase: "Live" },
    ...(isSuperAdmin
      ? [{ id: "crud", label: "HQ Manage (CRUD)", phase: "Live" }]
      : []),
  ];

  return (
    <WorkspaceShell
      workspaceTitle={
        isSuperAdmin ? "Executive Multi-Branch Console" : "Branch Manager Console"
      }
      workspaceCode={isSuperAdmin ? "SUPER ADMIN" : "MANAGER"}
      subtitle={
        isSuperAdmin
          ? "Consolidated PHP revenue telemetry, discount & refund approvals, immutable audit logs, and HQ catalog governance."
          : "Branch-scoped revenue & peak-hour analytics, discount approvals, freeze queue, and audit trail."
      }
      showSessionBanner={false}
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as AdminTabId)}
      kpis={[
        {
          label: "Gross Revenue",
          value: analytics ? formatPhp(analytics.kpis.gross_revenue_php) : "—",
          detail: `${dateFrom} to ${dateTo}`,
        },
        {
          label: "Active Memberships",
          value: analytics ? String(analytics.kpis.active_memberships_count) : "—",
          detail: analytics
            ? `${analytics.kpis.expired_memberships_count} expired · ${analytics.kpis.frozen_memberships_count} frozen`
            : "Loading membership counts",
        },
        {
          label: "Live Floor Occupancy",
          value: liveMax > 0 ? `${liveInside} / ${liveMax}` : String(liveInside),
          detail: activeBranchLabel,
        },
        {
          label: "Pending Approvals",
          value: String(approvals.length),
          detail: analytics
            ? `${analytics.kpis.pending_freezes_count} freeze requests · ${analytics.kpis.low_stock_alerts_count} low stock`
            : "Discounts, refunds & overrides",
        },
      ]}
      extraContent={
        <div className="min-w-0 space-y-6">
          {/* Executive Scope & Quick Switch Bar */}
          <section
            aria-label="Admin branch filter and shortcuts"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E2DF] bg-white px-5 py-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              {isSuperAdmin ? (
                <label className="flex items-center gap-2 text-xs font-medium text-[#111111]">
                  <Building2
                    className="h-4 w-4 text-[#FF5A1F]"
                    aria-hidden="true"
                  />
                  <span>Scope:</span>
                  <select
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="min-h-10 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#111111]"
                  >
                    <option value="">All 4 Branches (HQ)</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-xs text-[#5F5F5C]">
                  Analytics &amp; approvals scoped to{" "}
                  <strong className="font-medium text-[#111111]">
                    {activeBranchLabel}
                  </strong>
                  .
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/desk"
                className="inline-flex min-h-10 items-center rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
              >
                Front Desk
              </Link>
              <Link
                to="/inventory"
                className="inline-flex min-h-10 items-center rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
              >
                Inventory
              </Link>
              <button
                type="button"
                disabled={analyticsLoading || approvalsLoading}
                onClick={() => void loadExecutiveData()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${analyticsLoading ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Sync telemetry
              </button>
            </div>
          </section>

          {/* Mobile Tab Switcher */}
          <div
            role="tablist"
            aria-label="Admin console sections"
            className="flex flex-wrap gap-2 lg:hidden"
          >
            {navItems.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id as AdminTabId)}
                  className={`min-h-11 rounded-full px-4 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-[#0A0A0A] text-white"
                      : "border border-[#E2E2DF] bg-white text-[#5F5F5C]"
                  }`}
                >
                  {tab.label}
                  {tab.badge !== undefined && tab.badge > 0 ? ` (${tab.badge})` : ""}
                </button>
              );
            })}
          </div>

          {accessToken ? (
            <>
              {activeTab === "analytics" ? (
                <AdminAnalyticsPanel
                  accessToken={accessToken}
                  isSuperAdmin={isSuperAdmin}
                  scopedBranchId={scopedBranchId}
                  branches={branches}
                  analytics={analytics}
                  loading={analyticsLoading}
                  errorMessage={analyticsError}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  onDateFromChange={setDateFrom}
                  onDateToChange={setDateTo}
                  onRefresh={() => void loadExecutiveData()}
                  feedbackItems={feedbackItems}
                />
              ) : null}

              {activeTab === "approvals" ? (
                <AdminApprovalsPanel
                  accessToken={accessToken}
                  scopedBranchId={scopedBranchId}
                  approvals={approvals}
                  loading={approvalsLoading}
                  errorMessage={approvalsError}
                  onRefresh={() => void loadExecutiveData()}
                  onDecisionSuccess={() => void loadExecutiveData()}
                />
              ) : null}

              {activeTab === "audit" ? (
                <AdminAuditTrailPanel
                  accessToken={accessToken}
                  scopedBranchId={scopedBranchId}
                />
              ) : null}

              {activeTab === "crud" && isSuperAdmin ? (
                <AdminHqCrudPanel
                  accessToken={accessToken}
                  onCatalogMutated={() => void loadExecutiveData()}
                />
              ) : null}
            </>
          ) : null}
        </div>
      }
    />
  );
}
