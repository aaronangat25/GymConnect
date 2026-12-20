import {
  CheckCircle2,
  QrCode,
  ShieldAlert,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { fetchBranches } from "../../api/public";
import { useAuth } from "../../context/AuthContext";
import type { Branch } from "../../schemas/public";
import type {
  ManualOverrideResponse,
  MemberLookupItem,
  WalkInIssueResponse,
} from "../../schemas/qr";
import { FreezeApprovalPanel } from "../workspaces/FreezeApprovalPanel";
import { WorkspaceShell } from "../workspaces/WorkspaceShell";
import { LiveEntranceFeedPanel } from "./LiveEntranceFeedPanel";
import { ManualOverrideModal } from "./ManualOverrideModal";
import { MemberLookupPanel } from "./MemberLookupPanel";
import { PosTerminalPanel } from "./PosTerminalPanel";
import { WalkInPassPanel } from "./WalkInPassPanel";

export type DeskTabId = "feed" | "lookup" | "walkin" | "pos" | "freezes";

export interface FrontDeskWorkspacePageProps {
  initialTab?: DeskTabId;
}

export function FrontDeskWorkspacePage({
  initialTab = "feed",
}: FrontDeskWorkspacePageProps) {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";

  const [activeTab, setActiveTab] = useState<DeskTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    user?.branch_id ?? "",
  );
  const [occupancy, setOccupancy] = useState<{
    inside: number;
    max: number;
  } | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Manual override modal state
  const [overrideOpen, setOverrideOpen] = useState<boolean>(false);
  const [overrideTarget, setOverrideTarget] = useState<MemberLookupItem | null>(
    null,
  );

  useEffect(() => {
    if (!isSuperAdmin) {
      setSelectedBranchId(user?.branch_id ?? "");
      return;
    }

    let active = true;
    void fetchBranches()
      .then((list) => {
        if (!active) return;
        setBranches(list);
        setSelectedBranchId((prev) => prev || list[0]?.id || "");
      })
      .catch(() => {
        // Branch selector falls back safely
      });
    return () => {
      active = false;
    };
  }, [isSuperAdmin, user?.branch_id]);

  const activeBranch =
    branches.find((b) => b.id === selectedBranchId) ?? null;
  const activeBranchName =
    activeBranch?.name ?? user?.branch_name ?? "Assigned Club";
  const scopedBranchId = isSuperAdmin
    ? selectedBranchId || undefined
    : user?.branch_id ?? undefined;

  const handleOccupancyLoaded = useCallback(
    (inside: number, max: number) => {
      setOccupancy({ inside, max });
    },
    [],
  );

  const handleOverrideSuccess = useCallback(
    (result: ManualOverrideResponse) => {
      setBannerMessage(
        `Manual door override logged (${result.action}) at ${result.branch_name}. Audit ID ${result.audit_log_id.slice(0, 8)}.`,
      );
      setRefreshTick((t) => t + 1);
    },
    [],
  );

  const handleWalkInIssued = useCallback((slip: WalkInIssueResponse) => {
    setBannerMessage(
      `Walk-in QR pass issued for ${slip.client_name} (${slip.receipt_number}).`,
    );
    setRefreshTick((t) => t + 1);
  }, []);

  return (
    <>
      <WorkspaceShell
        workspaceTitle="Front Desk & Gate Operations"
        workspaceCode="DESK"
        subtitle="Live QR entrance feed, member lookup, audited manual door overrides, and counter walk-in passes."
        showSessionBanner={false}
        activeNavId={activeTab}
        onSelectNav={(id) => setActiveTab(id as DeskTabId)}
        navItems={[
          { id: "feed", label: "Live Entrance Feed", phase: "Live" },
          { id: "lookup", label: "Member Lookup", phase: "Live" },
          { id: "walkin", label: "Walk-In Passes", phase: "Live" },
          { id: "pos", label: "Counter Cash POS", phase: "Live" },
          { id: "freezes", label: "Freeze Approvals", phase: "Live" },
        ]}
        kpis={[
          {
            label: "Active Club",
            value: activeBranchName,
            detail: isSuperAdmin
              ? "Super Admin branch selector"
              : "require_branch_scope enforced",
          },
          {
            label: "Live Floor Occupancy",
            value: occupancy
              ? `${occupancy.inside} / ${occupancy.max}`
              : "—",
            detail: "Anti-passback is_inside count",
          },
          {
            label: "QR Replay Guard",
            value: "FOR UPDATE",
            detail: "Atomic single-use speed gate lock",
          },
          {
            label: "Walk-In Pass Rate",
            value: "₱150",
            detail: "Valid until 23:59 Asia/Manila",
          },
        ]}
        extraContent={
          <div className="min-w-0 space-y-6">
            {/* Desk Quick Actions Bar */}
            <section
              aria-label="Entrance gate quick controls"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E2DF] bg-white px-5 py-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                {isSuperAdmin && branches.length > 0 ? (
                  <label className="flex items-center gap-2 text-xs font-medium text-[#111111]">
                    <span>Operating Club:</span>
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="min-h-10 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#111111]"
                    >
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="text-xs text-[#5F5F5C]">
                    Speed gate &amp; counter tools scoped to{" "}
                    <strong className="font-medium text-[#111111]">
                      {activeBranchName}
                    </strong>
                    .
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setOverrideTarget(null);
                    setOverrideOpen(true);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
                >
                  <ShieldAlert
                    className="h-4 w-4 text-[#FF5A1F]"
                    aria-hidden="true"
                  />
                  Manual door override
                </button>

                <Link
                  to={
                    scopedBranchId
                      ? `/kiosk?branch_id=${encodeURIComponent(scopedBranchId)}`
                      : "/kiosk"
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-white transition hover:bg-[#222222]"
                >
                  <QrCode className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                  Open Entrance QR Kiosk
                </Link>
              </div>
            </section>

            {bannerMessage ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3.5 text-xs text-[#15803D]"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{bannerMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBannerMessage(null)}
                  className="font-medium underline underline-offset-4"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {/* Mobile Tab Switcher */}
            <div
              role="tablist"
              aria-label="Front desk sections"
              className="flex flex-wrap gap-2 lg:hidden"
            >
              {(
                [
                  { id: "feed", label: "Entrance Feed" },
                  { id: "lookup", label: "Member Lookup" },
                  { id: "walkin", label: "Walk-In Pass" },
                  { id: "pos", label: "Counter POS" },
                  { id: "freezes", label: "Freezes" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-11 shrink-0 rounded-full px-4 py-2 text-xs font-medium transition ${
                    activeTab === tab.id
                      ? "bg-[#0A0A0A] text-white"
                      : "border border-[#E2E2DF] bg-white text-[#5F5F5C]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === "feed" ? (
              <LiveEntranceFeedPanel
                branchId={scopedBranchId}
                refreshTrigger={refreshTick}
                onOccupancyLoaded={handleOccupancyLoaded}
              />
            ) : null}

            {activeTab === "lookup" ? (
              <MemberLookupPanel
                branchId={scopedBranchId}
                onRequestOverride={(member) => {
                  setOverrideTarget(member);
                  setOverrideOpen(true);
                }}
              />
            ) : null}

            {activeTab === "walkin" ? (
              <WalkInPassPanel
                branchId={scopedBranchId}
                branchName={activeBranchName}
                onIssued={handleWalkInIssued}
              />
            ) : null}

            {activeTab === "pos" ? (
              <PosTerminalPanel
                branchId={scopedBranchId}
                branchName={activeBranchName}
                onCompleted={(res) => {
                  setBannerMessage(
                    `POS checkout ${res.receipt_number} recorded (${res.payment_status}).`,
                  );
                  setRefreshTick((t) => t + 1);
                }}
              />
            ) : null}

            {activeTab === "freezes" ? (
              <FreezeApprovalPanel branchId={scopedBranchId} />
            ) : null}
          </div>
        }
      />

      <ManualOverrideModal
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        branchId={scopedBranchId}
        branchName={activeBranchName}
        targetMembershipId={overrideTarget?.membership_id ?? null}
        targetMemberName={overrideTarget?.full_name ?? null}
        defaultAction={overrideTarget?.is_inside ? "exit" : "entry"}
        onSuccess={handleOverrideSuccess}
      />
    </>
  );
}
