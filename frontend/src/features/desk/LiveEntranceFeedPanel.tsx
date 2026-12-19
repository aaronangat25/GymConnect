import {
  AlertCircle,
  Ban,
  CheckCircle2,
  CloudUpload,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { fetchAccessLogs } from "../../api/qr";
import { useAuth } from "../../context/AuthContext";
import { formatManilaDateTime } from "../../lib/format";
import type { AccessLogFeedItem } from "../../schemas/qr";

export interface LiveEntranceFeedPanelProps {
  branchId?: string;
  refreshTrigger?: number;
  onOccupancyLoaded?: (inside: number, maxCapacity: number) => void;
}

export function LiveEntranceFeedPanel({
  branchId,
  refreshTrigger = 0,
  onOccupancyLoaded,
}: LiveEntranceFeedPanelProps) {
  const { accessToken } = useAuth();
  const [filterResult, setFilterResult] = useState<"all" | "allow" | "deny">(
    "all",
  );
  const [logs, setLogs] = useState<AccessLogFeedItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [insideCount, setInsideCount] = useState<number | null>(null);
  const [maxCapacity, setMaxCapacity] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadFeed = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchAccessLogs(accessToken, {
        branch_id: branchId,
        result: filterResult === "all" ? undefined : filterResult,
        page: 1,
        page_size: 25,
      });
      setLogs(data.items);
      setTotal(data.total);
      setInsideCount(data.branch_inside_count);
      setMaxCapacity(data.branch_max_capacity);
      if (
        data.branch_inside_count !== null &&
        data.branch_max_capacity !== null
      ) {
        onOccupancyLoaded?.(
          data.branch_inside_count,
          data.branch_max_capacity,
        );
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load branch entrance logs.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchId, filterResult, onOccupancyLoaded]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed, refreshTrigger]);

  return (
    <section
      aria-label="Live entrance reader feed"
      className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
        <div>
          <p className="text-xs text-[#5F5F5C]">(Entrance Gate Telemetry)</p>
          <h2 className="mt-1 text-lg font-medium text-[#111111]">
            Live entrance reader feed
          </h2>
          <p className="mt-1 text-xs text-[#5F5F5C] tabular-nums">
            {total} total scan events
            {insideCount !== null && maxCapacity !== null
              ? ` · ${insideCount} / ${maxCapacity} currently inside`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["all", "allow", "deny"] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => setFilterResult(choice)}
              className={`min-h-10 rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                filterResult === choice
                  ? "bg-[#0A0A0A] text-white"
                  : "border border-[#E2E2DF] bg-[#F5F5F4] text-[#5F5F5C] hover:text-[#111111]"
              }`}
            >
              {choice}
            </button>
          ))}

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadFeed()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-3.5 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#F5F5F4] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#DC2626]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-4 space-y-3" aria-busy="true">
          <div className="h-14 rounded-xl bg-[#F5F5F4]" />
          <div className="h-14 rounded-xl bg-[#F5F5F4]" />
        </div>
      ) : logs.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#5F5F5C]">
          No entrance logs match the selected filter.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2E2DF]">
          {logs.map((item) => {
            const isAllow = item.scan_result === "allow";
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                        isAllow
                          ? "bg-[#15803D]/10 text-[#15803D]"
                          : "bg-[#DC2626]/10 text-[#DC2626]"
                      }`}
                    >
                      {isAllow ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Ban className="h-3 w-3" aria-hidden="true" />
                      )}
                      {item.scan_result}
                    </span>

                    <span className="text-sm font-medium text-[#111111]">
                      {item.member_name ?? "Unknown / Unregistered QR"}
                    </span>

                    <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[10px] font-medium text-[#5F5F5C]">
                      {item.entry_method.replace("_", " ")}
                    </span>

                    {item.synced_at ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#D97706]/30 bg-[#D97706]/10 px-2 py-0.5 text-[10px] font-medium text-[#92400E]">
                        <CloudUpload className="h-3 w-3" aria-hidden="true" />
                        Offline Sync
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs text-[#5F5F5C]">
                    {item.branch_name}
                    {item.plan_name ? ` · ${item.plan_name}` : ""}
                    {item.deny_reason ? ` · Reason: ${item.deny_reason}` : ""}
                  </p>

                  {item.override_reason ? (
                    <p className="flex items-center gap-1.5 text-xs text-[#92400E]">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Override by {item.override_by_name ?? "Staff"}:{" "}
                      {item.override_reason}
                    </p>
                  ) : null}
                </div>

                <span className="text-xs text-[#5F5F5C] tabular-nums">
                  {formatManilaDateTime(item.scanned_at)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
