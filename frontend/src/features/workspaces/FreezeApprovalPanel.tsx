import { AlertCircle, CheckCircle2, RefreshCw, Snowflake } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { decideMembershipFreeze, fetchBranchFreezes } from "../../api/portal";
import { useAuth } from "../../context/AuthContext";
import { formatManilaDate } from "../../lib/format";
import type { FreezeListItem } from "../../schemas/portal";
import { StatusBadge } from "../portal/StatusBadge";

export interface FreezeApprovalPanelProps {
  branchId?: string;
}

export function FreezeApprovalPanel({ branchId }: FreezeApprovalPanelProps = {}) {
  const { accessToken } = useAuth();
  const [freezes, setFreezes] = useState<FreezeListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadFreezes = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchBranchFreezes(accessToken, undefined, branchId);
      setFreezes(data);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load branch membership freeze requests.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchId]);

  useEffect(() => {
    void loadFreezes();
  }, [loadFreezes]);

  async function handleDecision(
    freezeId: string,
    status: "approved" | "rejected" | "completed",
  ): Promise<void> {
    if (!accessToken) return;
    setBusyId(freezeId);
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      await decideMembershipFreeze(accessToken, freezeId, status);
      setNoticeMessage(`Freeze request updated to ${status}.`);
      await loadFreezes();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to update freeze request.");
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-label="Branch membership freeze approvals"
      className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
        <div>
          <p className="text-xs text-[#5F5F5C]">(Branch Freeze Queue)</p>
          <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
            <Snowflake className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
            Membership freeze requests
          </h2>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadFreezes()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh queue
        </button>
      </div>

      {noticeMessage ? (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-xl border border-[#15803D]/25 bg-[#15803D]/10 px-4 py-2.5 text-xs text-[#15803D]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{noticeMessage}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-2.5 text-xs text-[#DC2626]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-4 space-y-3" aria-busy="true">
          <div className="h-16 rounded-xl bg-[#F5F5F4]" />
          <div className="h-16 rounded-xl bg-[#F5F5F4]" />
        </div>
      ) : freezes.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#5F5F5C]">
          No freeze requests found for your assigned branch.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2E2DF]">
          {freezes.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-4 py-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[#111111]">
                      {item.member_name ?? "Member"}
                    </span>
                    <StatusBadge status={item.status} />
                    <span className="text-xs text-[#5F5F5C]">
                      {item.plan_name} · {item.home_branch_name}
                    </span>
                  </div>
                  <p className="text-xs text-[#5F5F5C] tabular-nums">
                    {formatManilaDate(item.start_date)} –{" "}
                    {formatManilaDate(item.end_date)} ({item.freeze_days} days)
                    {" · "}
                    <span className="text-[#111111]">{item.reason}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.status === "pending" ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item.id, "approved")}
                        className="inline-flex min-h-11 items-center rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item.id, "rejected")}
                        className="inline-flex min-h-11 items-center rounded-full border border-[#DC2626]/30 bg-white px-4 py-1.5 text-xs font-medium text-[#DC2626] transition hover:bg-[#DC2626]/10 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </>
                  ) : null}

                  {item.status === "approved" ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(item.id, "completed")}
                      className="inline-flex min-h-11 items-center rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9] disabled:opacity-50"
                    >
                      Complete / Unfreeze
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
