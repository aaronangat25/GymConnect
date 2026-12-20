import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileSpreadsheet,
  RefreshCw,
  ScrollText,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import {
  downloadAnalyticsCsv,
  downloadAuditLogsCsv,
  fetchAuditLogs,
} from "../../api/phase6";
import { formatManilaDateTime } from "../../lib/format";
import type { AuditLogItem } from "../../schemas/phase6";

export interface AdminAuditTrailPanelProps {
  accessToken: string;
  scopedBranchId?: string;
}

const TARGET_TABLES: readonly string[] = [
  "payments",
  "memberships",
  "membership_freezes",
  "access_logs",
  "branch_inventory",
  "orders",
  "branches",
  "membership_plans",
  "products",
  "users",
] as const;

export function AdminAuditTrailPanel({
  accessToken,
  scopedBranchId,
}: AdminAuditTrailPanelProps) {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  const [actionFilter, setActionFilter] = useState<string>("");
  const [tableFilter, setTableFilter] = useState<string>("");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exportingType, setExportingType] = useState<
    "audit" | "sales" | "attendance" | null
  >(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const loadAuditLogs = useCallback(
    async (targetPage = page): Promise<void> => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetchAuditLogs(accessToken, {
          branch_id: scopedBranchId,
          action: actionFilter || undefined,
          target_table: tableFilter || undefined,
          from: dateFrom || undefined,
          to: dateTo || undefined,
          page: targetPage,
          page_size: pageSize,
        });
        setLogs(res.items);
        setTotal(res.total);
        setPage(res.page);
      } catch (error) {
        if (error instanceof ApiError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Unable to load immutable audit logs.");
        }
      } finally {
        setLoading(false);
      }
    },
    [accessToken, scopedBranchId, actionFilter, tableFilter, dateFrom, dateTo, page],
  );

  useEffect(() => {
    void loadAuditLogs(page);
  }, [loadAuditLogs, page]);

  async function handleExportAuditCsv(): Promise<void> {
    setErrorMessage(null);
    setNoticeMessage(null);
    setExportingType("audit");
    try {
      const filename = await downloadAuditLogsCsv(accessToken, {
        branch_id: scopedBranchId,
        action: actionFilter || undefined,
        target_table: tableFilter || undefined,
        from: dateFrom || undefined,
        to: dateTo || undefined,
      });
      setNoticeMessage(`Downloaded ${filename}.`);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to export audit logs CSV.");
      }
    } finally {
      setExportingType(null);
    }
  }

  async function handleExportAnalyticsCsv(
    dataset: "sales" | "attendance",
  ): Promise<void> {
    setErrorMessage(null);
    setNoticeMessage(null);
    setExportingType(dataset);
    try {
      const filename = await downloadAnalyticsCsv(accessToken, {
        dataset,
        branch_id: scopedBranchId,
        from: dateFrom || undefined,
        to: dateTo || undefined,
      });
      setNoticeMessage(`Downloaded ${filename}.`);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage(`Unable to export ${dataset} CSV.`);
      }
    } finally {
      setExportingType(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <section
        aria-label="Audit trail filters and CSV exports"
        className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Append-Only Governance Ledger)</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <ScrollText className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              Immutable audit trail
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingType !== null}
              onClick={() => void handleExportAuditCsv()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              {exportingType === "audit" ? "Exporting..." : "Audit CSV"}
            </button>
            <button
              type="button"
              disabled={exportingType !== null}
              onClick={() => void handleExportAnalyticsCsv("sales")}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-4 py-2 text-xs font-medium text-[#111111] transition hover:border-[#0A0A0A] disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              {exportingType === "sales" ? "Exporting..." : "Sales CSV"}
            </button>
            <button
              type="button"
              disabled={exportingType !== null}
              onClick={() => void handleExportAnalyticsCsv("attendance")}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              {exportingType === "attendance" ? "Exporting..." : "Attendance CSV"}
            </button>
          </div>
        </div>

        {/* Filter Row */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block text-xs font-medium text-[#5F5F5C]">
            <span>Action keyword</span>
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. PAYMENT_APPROVAL"
              className="mt-1 block min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm text-[#111111] placeholder:text-[#5F5F5C]/70"
            />
          </label>

          <label className="block text-xs font-medium text-[#5F5F5C]">
            <span>Target table</span>
            <select
              value={tableFilter}
              onChange={(e) => {
                setTableFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 block min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm text-[#111111]"
            >
              <option value="">All tables</option>
              {TARGET_TABLES.map((tbl) => (
                <option key={tbl} value={tbl}>
                  {tbl}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-[#5F5F5C]">
            <span>From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="mt-1 block min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm text-[#111111]"
            />
          </label>

          <label className="block text-xs font-medium text-[#5F5F5C]">
            <span>To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="mt-1 block min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm text-[#111111]"
            />
          </label>

          <div className="flex items-end">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAuditLogs(page)}
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
        </div>

        {noticeMessage ? (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[#15803D]/25 bg-[#15803D]/10 px-4 py-2.5 text-xs font-medium text-[#15803D]"
          >
            {noticeMessage}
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

        {/* Records */}
        {loading ? (
          <div className="mt-5 space-y-2.5" aria-busy="true">
            <div className="h-14 rounded-xl bg-[#F5F5F4]" />
            <div className="h-14 rounded-xl bg-[#F5F5F4]" />
            <div className="h-14 rounded-xl bg-[#F5F5F4]" />
          </div>
        ) : logs.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#5F5F5C]">
            No audit records match your current filters.
          </p>
        ) : (
          <div className="mt-5 space-y-2.5">
            {logs.map((entry) => {
              const isExpanded = expandedId === entry.id;
              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#0A0A0A] px-2.5 py-0.5 text-[11px] font-medium text-white">
                          {entry.action}
                        </span>
                        <span className="rounded-full border border-[#E2E2DF] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#111111]">
                          {entry.target_table}
                        </span>
                        <span className="text-xs text-[#5F5F5C] tabular-nums">
                          {formatManilaDateTime(entry.created_at)}
                        </span>
                      </div>

                      <p className="text-xs text-[#5F5F5C]">
                        Actor:{" "}
                        <strong className="font-medium text-[#111111]">
                          {entry.actor_name ?? entry.actor_email ?? entry.actor_id ?? "System"}
                        </strong>{" "}
                        · Scope: {entry.branch_name ?? entry.branch_id ?? "Network"} · Target{" "}
                        <code className="text-[11px]">{entry.target_id.slice(0, 12)}</code>
                        {entry.ip_address ? ` · IP ${entry.ip_address}` : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      aria-expanded={isExpanded}
                      className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#E2E2DF] bg-white px-3.5 py-1.5 text-xs font-medium text-[#111111] transition hover:border-[#0A0A0A]"
                    >
                      <span>{isExpanded ? "Hide snapshot" : "View snapshot"}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {isExpanded ? (
                    <div className="mt-3 grid gap-3 border-t border-[#E2E2DF] pt-3 md:grid-cols-2">
                      <div className="rounded-lg border border-[#E2E2DF] bg-white p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5F5F5C]">
                          Previous State (old_value)
                        </p>
                        <pre className="mt-1.5 overflow-x-auto text-xs text-[#111111]">
                          {entry.old_value ? JSON.stringify(entry.old_value, null, 2) : "—"}
                        </pre>
                      </div>
                      <div className="rounded-lg border border-[#E2E2DF] bg-white p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FF5A1F]">
                          New State (new_value)
                        </p>
                        <pre className="mt-1.5 overflow-x-auto text-xs text-[#111111]">
                          {entry.new_value ? JSON.stringify(entry.new_value, null, 2) : "—"}
                        </pre>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E2DF] pt-4 text-xs text-[#5F5F5C]">
          <span className="tabular-nums">
            Showing page {page} of {totalPages} ({total} total records)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#E2E2DF] bg-white px-3.5 font-medium text-[#111111] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#E2E2DF] bg-white px-3.5 font-medium text-[#111111] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
