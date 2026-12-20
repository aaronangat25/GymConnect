import {
  AlertCircle,
  BarChart3,
  Building2,
  Clock,
  Download,
  RefreshCw,
  Star,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState } from "react";

import { ApiError } from "../../api/client";
import { downloadAnalyticsCsv } from "../../api/phase6";
import { formatManilaDateTime, formatPhp } from "../../lib/format";
import type { AdminAnalyticsResponse } from "../../schemas/phase6";
import type { FeedbackItem } from "../../schemas/portal";
import type { Branch } from "../../schemas/public";

export interface AdminAnalyticsPanelProps {
  accessToken: string;
  isSuperAdmin: boolean;
  scopedBranchId?: string;
  branches: Branch[];
  analytics: AdminAnalyticsResponse | null;
  loading: boolean;
  errorMessage: string | null;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onRefresh: () => void;
  feedbackItems: FeedbackItem[];
}

function formatHourLabel(hour: number): string {
  const period = hour >= 12 ? "PM" : "AM";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}${period}`;
}

export function AdminAnalyticsPanel({
  accessToken,
  isSuperAdmin,
  scopedBranchId,
  branches,
  analytics,
  loading,
  errorMessage,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onRefresh,
  feedbackItems,
}: AdminAnalyticsPanelProps) {
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);
  const [exportingType, setExportingType] = useState<"sales" | "attendance" | null>(
    null,
  );
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const normalizedPeakHours = useMemo(() => {
    const byHour = new Map<number, { check_ins: number; denies: number }>();
    for (const point of analytics?.peak_hours ?? []) {
      byHour.set(point.hour, {
        check_ins: point.check_ins,
        denies: point.denies,
      });
    }
    return Array.from({ length: 24 }, (_, hour) => {
      const entry = byHour.get(hour);
      return {
        hour,
        label: formatHourLabel(hour),
        check_ins: entry?.check_ins ?? 0,
        denies: entry?.denies ?? 0,
      };
    });
  }, [analytics?.peak_hours]);

  const peakHourSummary = useMemo(() => {
    let best = normalizedPeakHours[0] ?? {
      hour: 18,
      label: "6PM",
      check_ins: 0,
      denies: 0,
    };
    for (const entry of normalizedPeakHours) {
      if (entry.check_ins > best.check_ins) {
        best = entry;
      }
    }
    return best;
  }, [normalizedPeakHours]);

  const maxHourCheckins = useMemo(
    () => Math.max(1, ...normalizedPeakHours.map((h) => h.check_ins)),
    [normalizedPeakHours],
  );

  const dailySeries = useMemo(
    () => analytics?.daily_revenue ?? [],
    [analytics?.daily_revenue],
  );
  const maxDailyRevenue = useMemo(
    () => Math.max(1, ...dailySeries.map((d) => d.amount_php)),
    [dailySeries],
  );

  const channelEntries = useMemo(() => {
    const items = analytics?.revenue_by_channel ?? [];
    const total = Math.max(
      1,
      items.reduce((sum, item) => sum + item.amount_php, 0),
    );
    const barClasses = ["bg-[#0A0A0A]", "bg-[#FF5A1F]", "bg-[#5F5F5C]"];
    return items.map((item, idx) => ({
      channel: item.channel,
      label: item.label,
      amount: item.amount_php,
      transactionsCount: item.transactions_count,
      pct: Math.round((item.amount_php / total) * 100),
      barClass: barClasses[idx % barClasses.length] ?? "bg-[#0A0A0A]",
    }));
  }, [analytics?.revenue_by_channel]);

  const occupancyList = useMemo(() => {
    if (analytics?.branch_occupancy && analytics.branch_occupancy.length > 0) {
      return analytics.branch_occupancy;
    }
    const visibleBranches = scopedBranchId
      ? branches.filter((b) => b.id === scopedBranchId)
      : branches;
    return visibleBranches.map((b) => ({
      branch_id: b.id,
      branch_code: b.code,
      branch_name: b.name,
      inside_count: b.inside_count,
      max_capacity: b.max_capacity,
      occupancy_percent: Math.round(b.occupancy_percent),
      revenue_php: 0,
      active_memberships: 0,
    }));
  }, [analytics?.branch_occupancy, branches, scopedBranchId]);

  async function handleExportCsv(dataset: "sales" | "attendance"): Promise<void> {
    setExportError(null);
    setExportNotice(null);
    setExportingType(dataset);
    try {
      const filename = await downloadAnalyticsCsv(accessToken, {
        dataset,
        branch_id: scopedBranchId,
        from: dateFrom || undefined,
        to: dateTo || undefined,
      });
      setExportNotice(`Downloaded ${filename}.`);
    } catch (error) {
      if (error instanceof ApiError) {
        setExportError(error.message);
      } else {
        setExportError(`Unable to export ${dataset} CSV right now.`);
      }
    } finally {
      setExportingType(null);
    }
  }

  const activeHourInfo =
    hoveredHour !== null
      ? normalizedPeakHours[hoveredHour] ?? peakHourSummary
      : peakHourSummary;

  const activeDayInfo =
    hoveredDayIndex !== null ? dailySeries[hoveredDayIndex] ?? null : null;

  return (
    <div className="space-y-6">
      {/* Filter & Export Controls */}
      <section
        aria-label="Analytics filters and CSV export"
        className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#E2E2DF] bg-white p-5"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-xs font-medium text-[#5F5F5C]">
            <span>From (Asia/Manila)</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onDateFromChange(e.target.value)}
              className="mt-1 block min-h-11 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm text-[#111111]"
            />
          </label>
          <label className="block text-xs font-medium text-[#5F5F5C]">
            <span>To (Asia/Manila)</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onDateToChange(e.target.value)}
              className="mt-1 block min-h-11 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm text-[#111111]"
            />
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Apply range
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => void handleExportCsv("sales")}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-4 py-2 text-xs font-medium text-[#111111] transition hover:border-[#0A0A0A] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
            {exportingType === "sales" ? "Exporting..." : "Sales CSV"}
          </button>
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => void handleExportCsv("attendance")}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
            {exportingType === "attendance" ? "Exporting..." : "Attendance CSV"}
          </button>
        </div>
      </section>

      {exportNotice ? (
        <div
          role="status"
          className="rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3 text-xs font-medium text-[#15803D]"
        >
          {exportNotice}
        </div>
      ) : null}

      {exportError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-5 py-3 text-xs text-[#DC2626]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{exportError}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-5 py-3.5 text-xs text-[#DC2626]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {/* Revenue Channel Breakdown & Daily Trend */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section
          aria-label="Revenue by channel"
          className="rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
            <div>
              <p className="text-xs text-[#5F5F5C]">(Revenue Mix)</p>
              <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
                <TrendingUp className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                Channel breakdown
              </h2>
            </div>
            <span className="text-sm font-semibold text-[#111111] tabular-nums">
              {formatPhp(analytics?.kpis.gross_revenue_php ?? 0, true)}
            </span>
          </div>

          <div className="mt-5 space-y-4">
            {channelEntries.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#5F5F5C]">
                No paid channel transactions in this date range.
              </p>
            ) : (
              channelEntries.map((entry) => (
                <div key={entry.channel} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#111111]">
                      {entry.label}{" "}
                      <span className="text-[#5F5F5C] tabular-nums">
                        ({entry.transactionsCount})
                      </span>
                    </span>
                    <span className="text-[#5F5F5C] tabular-nums">
                      {formatPhp(entry.amount, true)} ({entry.pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F5F5F4]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${entry.barClass}`}
                      style={{ width: `${Math.max(entry.amount > 0 ? 4 : 0, entry.pct)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-[#E2E2DF] pt-4 text-center">
            <div className="rounded-xl bg-[#F5F5F4] p-3">
              <p className="text-[11px] text-[#5F5F5C]">Active Plans</p>
              <p className="mt-1 text-base font-semibold text-[#111111] tabular-nums">
                {analytics?.kpis.active_memberships_count ?? 0}
              </p>
            </div>
            <div className="rounded-xl bg-[#F5F5F4] p-3">
              <p className="text-[11px] text-[#5F5F5C]">Frozen</p>
              <p className="mt-1 text-base font-semibold text-[#111111] tabular-nums">
                {analytics?.kpis.frozen_memberships_count ?? 0}
              </p>
            </div>
            <div className="rounded-xl bg-[#F5F5F4] p-3">
              <p className="text-[11px] text-[#5F5F5C]">Expired</p>
              <p className="mt-1 text-base font-semibold text-[#111111] tabular-nums">
                {analytics?.kpis.expired_memberships_count ?? 0}
              </p>
            </div>
          </div>
        </section>

        {/* Daily Revenue Trend SVG */}
        <section
          aria-label="Daily gross revenue trend"
          className="rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
            <div>
              <p className="text-xs text-[#5F5F5C]">(Daily Sales Telemetry)</p>
              <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
                <BarChart3 className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                Gross PHP revenue timeline
              </h2>
            </div>
            <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-1 text-xs font-medium text-[#111111] tabular-nums">
              {activeDayInfo
                ? `${activeDayInfo.date}: ${formatPhp(activeDayInfo.amount_php, true)} (${activeDayInfo.transactions_count} txns)`
                : `Discounts: ${formatPhp(analytics?.kpis.total_discounts_php ?? 0, true)}`}
            </span>
          </div>

          {dailySeries.length === 0 ? (
            <p className="py-16 text-center text-sm text-[#5F5F5C]">
              No daily revenue points recorded in this date window yet.
            </p>
          ) : (
            <div className="mt-5">
              <svg
                viewBox="0 0 640 190"
                role="img"
                aria-label="Daily revenue bar chart in Philippine Pesos"
                className="h-48 w-full overflow-visible"
              >
                <line
                  x1="0"
                  y1="160"
                  x2="640"
                  y2="160"
                  stroke="#E2E2DF"
                  strokeWidth="1"
                />
                {dailySeries.map((point, index) => {
                  const slotWidth = 640 / dailySeries.length;
                  const barWidth = Math.max(8, Math.min(28, slotWidth * 0.65));
                  const x = index * slotWidth + (slotWidth - barWidth) / 2;
                  const height = Math.max(
                    point.amount_php > 0 ? 6 : 2,
                    Math.round((point.amount_php / maxDailyRevenue) * 140),
                  );
                  const y = 160 - height;
                  const isHovered = hoveredDayIndex === index;

                  return (
                    <g
                      key={point.date}
                      onMouseEnter={() => setHoveredDayIndex(index)}
                      onMouseLeave={() => setHoveredDayIndex(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={height}
                        rx="4"
                        fill={isHovered ? "#FF5A1F" : "#0A0A0A"}
                      />
                      {(index === 0 ||
                        index === dailySeries.length - 1 ||
                        index === Math.floor(dailySeries.length / 2)) && (
                        <text
                          x={x + barWidth / 2}
                          y="180"
                          textAnchor="middle"
                          fill="#5F5F5C"
                          fontSize="10"
                        >
                          {point.date.slice(5)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </section>
      </div>

      {/* Peak Check-In Hours SVG */}
      <section
        aria-label="Peak hours check-in distribution"
        className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Entrance Traffic · Asia/Manila)</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <Clock className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              24-hour peak check-in curve
            </h2>
          </div>
          <div className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1 text-xs font-medium text-[#111111] tabular-nums">
            {activeHourInfo.label}: {activeHourInfo.check_ins} check-ins
            {activeHourInfo.denies > 0 ? ` · ${activeHourInfo.denies} denied` : ""}
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <svg
            viewBox="0 0 720 175"
            role="img"
            aria-label="24-hour gym check-in distribution chart"
            className="h-44 min-w-[540px] w-full"
          >
            <line
              x1="0"
              y1="145"
              x2="720"
              y2="145"
              stroke="#E2E2DF"
              strokeWidth="1"
            />
            {normalizedPeakHours.map((slot) => {
              const slotWidth = 720 / 24;
              const barWidth = 18;
              const x = slot.hour * slotWidth + (slotWidth - barWidth) / 2;
              const height = Math.max(
                slot.check_ins > 0 ? 6 : 2,
                Math.round((slot.check_ins / maxHourCheckins) * 125),
              );
              const y = 145 - height;
              const isPeak =
                slot.check_ins > 0 && slot.hour === peakHourSummary.hour;
              const isHovered = hoveredHour === slot.hour;

              return (
                <g
                  key={slot.hour}
                  onMouseEnter={() => setHoveredHour(slot.hour)}
                  onMouseLeave={() => setHoveredHour(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={height}
                    rx="4"
                    fill={
                      isHovered || isPeak
                        ? "#FF5A1F"
                        : slot.check_ins > 0
                          ? "#0A0A0A"
                          : "#E2E2DF"
                    }
                  />
                  {slot.hour % 3 === 0 ? (
                    <text
                      x={x + barWidth / 2}
                      y="165"
                      textAnchor="middle"
                      fill="#5F5F5C"
                      fontSize="10"
                    >
                      {slot.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Branch Occupancy + Top Products */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section
          aria-label="Branch occupancy and revenue comparison"
          className="rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-6"
        >
          <div className="border-b border-[#E2E2DF] pb-4">
            <p className="text-xs text-[#5F5F5C]">
              ({isSuperAdmin ? "Network Clubs" : "Assigned Club"})
            </p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <Building2 className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              Live club occupancy &amp; contribution
            </h2>
          </div>

          <div className="mt-4 space-y-3">
            {occupancyList.map((branch) => {
              const pct = Math.min(100, Math.max(0, branch.occupancy_percent));
              return (
                <div
                  key={branch.branch_id}
                  className="rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-[#111111]">
                        {branch.branch_name}
                      </p>
                      <p className="text-xs text-[#5F5F5C] tabular-nums">
                        {branch.inside_count} / {branch.max_capacity} inside ({pct}%) ·{" "}
                        {branch.active_memberships} active plans
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-[#111111] tabular-nums">
                      {formatPhp(branch.revenue_php, true)}
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white">
                    <div
                      className={`h-full rounded-full ${
                        pct >= 80 ? "bg-[#DC2626]" : pct >= 50 ? "bg-[#FF5A1F]" : "bg-[#0A0A0A]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-label="Top selling shop products"
          className="rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-6"
        >
          <div className="border-b border-[#E2E2DF] pb-4">
            <p className="text-xs text-[#5F5F5C]">(Merchandise &amp; Supplements)</p>
            <h2 className="mt-1 text-lg font-medium text-[#111111]">
              Top products by revenue
            </h2>
          </div>

          {!analytics?.top_products || analytics.top_products.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#5F5F5C]">
              No completed shop or POS product sales in this window.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E2DF] text-xs text-[#5F5F5C]">
                    <th className="pb-2.5 font-medium">Product</th>
                    <th className="pb-2.5 text-right font-medium">Units</th>
                    <th className="pb-2.5 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E2DF]">
                  {analytics.top_products.map((prod) => (
                    <tr key={prod.product_id}>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-[#111111]">{prod.name}</p>
                        <p className="text-xs text-[#5F5F5C]">
                          {prod.sku} · {prod.category}
                        </p>
                      </td>
                      <td className="py-3 text-right text-[#111111] tabular-nums">
                        {prod.units_sold}
                      </td>
                      <td className="py-3 text-right font-semibold text-[#111111] tabular-nums">
                        {formatPhp(prod.revenue_php, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Member Feedback Highlights */}
      <section
        aria-label="Recent member feedback"
        className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Member Sentiment)</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <Star className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              Recent club feedback
            </h2>
          </div>
          {analytics?.kpis.average_feedback_rating !== null &&
          analytics?.kpis.average_feedback_rating !== undefined ? (
            <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1 text-xs font-medium text-[#111111] tabular-nums">
              Avg {analytics.kpis.average_feedback_rating.toFixed(1)} / 5 (
              {analytics.kpis.feedback_count} reviews)
            </span>
          ) : null}
        </div>

        {feedbackItems.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#5F5F5C]">
            No member feedback entries recorded for this scope yet.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {feedbackItems.slice(0, 6).map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#111111]">
                      {item.user_name}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#111111] tabular-nums">
                      <Star className="h-3 w-3 fill-[#FF5A1F] text-[#FF5A1F]" aria-hidden="true" />
                      {item.rating}/5
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#5F5F5C]">
                    “{item.comment}”
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-[#5F5F5C]">
                  <span>{item.branch_name}</span>
                  <span>{formatManilaDateTime(item.created_at)}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
