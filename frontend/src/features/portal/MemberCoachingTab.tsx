import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Dumbbell,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ApiError } from "../../api/client";
import { bookCoachSlot, fetchCoachingSlots } from "../../api/phase5";
import { formatClockTime, formatPhp, formatSlotDate } from "../../lib/format";
import type { CoachSlotItem } from "../../schemas/phase5";
import type { Branch } from "../../schemas/public";
import { StatusBadge } from "./StatusBadge";

export interface MemberCoachingTabProps {
  accessToken: string | null;
  branches: Branch[];
  onBooked?: (slot: CoachSlotItem) => void;
}

export function MemberCoachingTab({
  accessToken,
  branches,
  onBooked,
}: MemberCoachingTabProps) {
  const [branchFilter, setBranchFilter] = useState<string>("");
  const [openSlots, setOpenSlots] = useState<CoachSlotItem[]>([]);
  const [myBookings, setMyBookings] = useState<CoachSlotItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const loadCoaching = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [available, mine] = await Promise.all([
        fetchCoachingSlots(accessToken, {
          branch_id: branchFilter || undefined,
          status: "available",
        }),
        fetchCoachingSlots(accessToken, { mine: true }),
      ]);
      setOpenSlots(available);
      setMyBookings(mine);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load personal coaching slots.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchFilter]);

  useEffect(() => {
    void loadCoaching();
  }, [loadCoaching]);

  async function handleBook(slotId: string): Promise<void> {
    if (!accessToken) return;
    setBookingId(slotId);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const booked = await bookCoachSlot(accessToken, slotId);
      setNoticeMessage(
        `Session request sent to Coach ${booked.coach_name} (${formatSlotDate(booked.session_date)} at ${formatClockTime(booked.start_time)}).`,
      );
      onBooked?.(booked);
      await loadCoaching();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to submit booking request.");
      }
    } finally {
      setBookingId(null);
    }
  }

  const upcomingAndPast = useMemo(
    () =>
      [...myBookings].sort((a, b) =>
        `${b.session_date}T${b.start_time}`.localeCompare(
          `${a.session_date}T${a.start_time}`,
        ),
      ),
    [myBookings],
  );

  return (
    <div className="space-y-6">
      {noticeMessage ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3.5 text-xs text-[#15803D]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{noticeMessage}</span>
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

      {/* Open Slots */}
      <section
        aria-label="Available coaching slots"
        className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(1-on-1 Training)</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <Dumbbell className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              Book an open coaching slot
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter coaching slots by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="min-h-10 max-w-full rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#111111]"
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadCoaching()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-3.5 py-1.5 text-xs font-medium text-[#111111]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="mt-4 space-y-3" aria-busy="true">
            <div className="h-16 rounded-xl bg-[#F5F5F4]" />
            <div className="h-16 rounded-xl bg-[#F5F5F4]" />
          </div>
        ) : openSlots.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#5F5F5C]">
            No open coaching slots available for this filter right now.
          </p>
        ) : (
          <ul className="divide-y divide-[#E2E2DF]">
            {openSlots.map((slot) => (
              <li
                key={slot.id}
                className="flex flex-wrap items-center justify-between gap-4 py-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[#111111]">
                      {slot.coach_name}
                    </span>
                    <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[11px] text-[#5F5F5C]">
                      {slot.coach_specialty}
                    </span>
                  </div>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5C] tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                    <span>
                      {formatSlotDate(slot.session_date)} ·{" "}
                      {formatClockTime(slot.start_time)} –{" "}
                      {formatClockTime(slot.end_time)}
                    </span>
                    <span>· {slot.branch_name}</span>
                    <span>· {formatPhp(slot.hourly_rate_php)}/hr</span>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={bookingId === slot.id}
                  onClick={() => void handleBook(slot.id)}
                  className="inline-flex min-h-11 items-center rounded-full bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
                >
                  {bookingId === slot.id ? "Requesting..." : "Request session"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Member's Own Bookings & Progress Notes */}
      <section
        aria-label="Your coaching sessions"
        className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
      >
        <div className="flex items-center justify-between border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Session Schedule &amp; Notes)</p>
            <h3 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <CalendarCheck
                className="h-4 w-4 text-[#FF5A1F]"
                aria-hidden="true"
              />
              My coaching bookings
            </h3>
          </div>
          <span className="text-xs text-[#5F5F5C] tabular-nums">
            {upcomingAndPast.length} sessions
          </span>
        </div>

        {upcomingAndPast.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#5F5F5C]">
            You have not requested any personal coaching sessions yet.
          </p>
        ) : (
          <ul className="divide-y divide-[#E2E2DF]">
            {upcomingAndPast.map((item) => (
              <li key={item.id} className="space-y-2 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[#111111]">
                      Coach {item.coach_name}
                    </span>
                    <StatusBadge status={item.status} />
                  </div>
                  <span className="text-xs text-[#5F5F5C] tabular-nums">
                    {formatSlotDate(item.session_date)} ·{" "}
                    {formatClockTime(item.start_time)} –{" "}
                    {formatClockTime(item.end_time)}
                  </span>
                </div>
                <p className="text-xs text-[#5F5F5C]">
                  {item.branch_name} · {item.coach_specialty}
                </p>
                {item.progress_notes ? (
                  <div className="rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-3 text-xs text-[#111111]">
                    <span className="font-semibold">Coach notes: </span>
                    {item.progress_notes}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
