import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardEdit,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import { ApiError } from "../../api/client";
import {
  completeCoachBooking,
  createCoachSlot,
  deleteCoachSlot,
  fetchCoachSelfProfile,
  fetchCoachingSlots,
  respondCoachBooking,
} from "../../api/phase5";
import { ModalDialog } from "../../components/ModalDialog";
import { useAuth } from "../../context/AuthContext";
import {
  formatClockTime,
  formatPhp,
  formatSlotDate,
  getTodayManilaIso,
} from "../../lib/format";
import {
  type CoachSelfProfileResponse,
  type CoachSlotItem,
  coachSlotFormSchema,
} from "../../schemas/phase5";
import { StatusBadge } from "../portal/StatusBadge";
import { WorkspaceShell } from "../workspaces/WorkspaceShell";

type CoachTabId = "bookings" | "slots";

export function CoachWorkspacePage() {
  const { user, accessToken } = useAuth();
  const [activeTab, setActiveTab] = useState<CoachTabId>("bookings");
  const [profile, setProfile] = useState<CoachSelfProfileResponse | null>(null);
  const [slots, setSlots] = useState<CoachSlotItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Publish slot form
  const [branchId, setBranchId] = useState<string>("");
  const [sessionDate, setSessionDate] = useState<string>(getTodayManilaIso());
  const [startTime, setStartTime] = useState<string>("09:00");
  const [endTime, setEndTime] = useState<string>("10:00");
  const [publishing, setPublishing] = useState<boolean>(false);

  // Completion modal
  const [completeTarget, setCompleteTarget] = useState<CoachSlotItem | null>(
    null,
  );
  const [completeOutcome, setCompleteOutcome] = useState<"done" | "no_show">(
    "done",
  );
  const [progressNotes, setProgressNotes] = useState<string>("");
  const [completing, setCompleting] = useState<boolean>(false);

  const loadCoachData = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [prof, mySlots] = await Promise.all([
        fetchCoachSelfProfile(accessToken),
        fetchCoachingSlots(accessToken, { mine: true }),
      ]);
      setProfile(prof);
      setSlots(mySlots);
      setBranchId((prev) => prev || prof.branches[0]?.branch_id || "");
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load your coach roster and schedule.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadCoachData();
  }, [loadCoachData]);

  async function handlePublishSlot(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMessage(null);
    setNoticeMessage(null);

    const parsed = coachSlotFormSchema.safeParse({
      branch_id: branchId,
      session_date: sessionDate,
      start_time: startTime,
      end_time: endTime,
    });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Check your slot date and times.",
      );
      return;
    }

    setPublishing(true);
    try {
      const created = await createCoachSlot(accessToken, {
        branch_id: parsed.data.branch_id,
        session_date: parsed.data.session_date,
        start_time: `${parsed.data.start_time}:00`.slice(0, 8),
        end_time: `${parsed.data.end_time}:00`.slice(0, 8),
      });
      setNoticeMessage(
        `Published open slot at ${created.branch_name} on ${formatSlotDate(created.session_date)}.`,
      );
      await loadCoachData();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to publish training slot.");
      }
    } finally {
      setPublishing(false);
    }
  }

  async function handleDeleteSlot(slotId: string): Promise<void> {
    if (!accessToken) return;
    setBusyId(slotId);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await deleteCoachSlot(accessToken, slotId);
      setNoticeMessage("Unbooked slot removed.");
      await loadCoachData();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to delete slot.");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRespond(
    bookingId: string,
    decision: "accept" | "decline",
  ): Promise<void> {
    if (!accessToken) return;
    setBusyId(bookingId);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await respondCoachBooking(accessToken, bookingId, { decision });
      setNoticeMessage(
        decision === "accept"
          ? "Booking confirmed and client notified."
          : "Booking request declined.",
      );
      await loadCoachData();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to update booking request.");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleCompleteSubmit(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (!accessToken || !completeTarget) return;
    setCompleting(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await completeCoachBooking(accessToken, completeTarget.id, {
        outcome: completeOutcome,
        progress_notes: progressNotes.trim() || undefined,
      });
      setNoticeMessage("Session outcome and progress notes saved.");
      setCompleteTarget(null);
      setProgressNotes("");
      await loadCoachData();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to complete session.");
      }
    } finally {
      setCompleting(false);
    }
  }

  const pendingBookings = useMemo(
    () => slots.filter((s) => s.status === "pending"),
    [slots],
  );
  const activeOrCompleted = useMemo(
    () =>
      slots.filter((s) =>
        ["accepted", "done", "no_show", "declined"].includes(s.status),
      ),
    [slots],
  );
  const openSlots = useMemo(
    () => slots.filter((s) => s.status === "available"),
    [slots],
  );

  return (
    <>
      <WorkspaceShell
        workspaceTitle="Coach Operations Workspace"
        workspaceCode="COACH"
        subtitle="Publish branch-aware open slots, approve client bookings, and log post-session training notes."
        showSessionBanner={false}
        activeNavId={activeTab}
        onSelectNav={(id) => setActiveTab(id as CoachTabId)}
        navItems={[
          {
            id: "bookings",
            label: "Bookings & Progress Logs",
            phase: "Live",
            badge: pendingBookings.length,
          },
          { id: "slots", label: "Publish Open Slots", phase: "Live" },
        ]}
        kpis={[
          {
            label: "Assigned Clubs",
            value: String(profile?.branches.length ?? 0),
            detail:
              profile?.branches.map((b) => b.code).join(", ") || "Loading...",
          },
          {
            label: "Pending Requests",
            value: String(pendingBookings.length),
            detail: "Awaiting accept / decline",
          },
          {
            label: "Open Slots",
            value: String(openSlots.length),
            detail: "Bookable by active members",
          },
          {
            label: "Session Rate",
            value: profile ? formatPhp(profile.hourly_rate_php) : "—",
            detail: profile?.specialty ?? (user?.branch_name ?? "Coach"),
          },
        ]}
        extraContent={
          <div className="min-w-0 space-y-6">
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

            {/* Mobile Tab Switcher */}
            <div
              role="tablist"
              aria-label="Coach workspace sections"
              className="flex flex-wrap gap-2 lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "bookings"}
                onClick={() => setActiveTab("bookings")}
                className={`min-h-11 rounded-full px-4 py-2 text-xs font-medium ${
                  activeTab === "bookings"
                    ? "bg-[#0A0A0A] text-white"
                    : "border border-[#E2E2DF] bg-white text-[#5F5F5C]"
                }`}
              >
                Bookings ({pendingBookings.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "slots"}
                onClick={() => setActiveTab("slots")}
                className={`min-h-11 rounded-full px-4 py-2 text-xs font-medium ${
                  activeTab === "slots"
                    ? "bg-[#0A0A0A] text-white"
                    : "border border-[#E2E2DF] bg-white text-[#5F5F5C]"
                }`}
              >
                Publish Slots ({openSlots.length})
              </button>
            </div>

            {activeTab === "bookings" ? (
              <div className="space-y-6">
                {/* Pending Booking Requests */}
                <section
                  aria-label="Pending booking approvals"
                  className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
                    <div>
                      <p className="text-xs text-[#5F5F5C]">(Client Queue)</p>
                      <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
                        <UserCheck
                          className="h-4 w-4 text-[#FF5A1F]"
                          aria-hidden="true"
                        />
                        Pending booking approvals
                      </h2>
                    </div>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void loadCoachData()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#111111]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      Refresh
                    </button>
                  </div>

                  {pendingBookings.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#5F5F5C]">
                      No pending client booking requests right now.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E2E2DF]">
                      {pendingBookings.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-4 py-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-[#111111]">
                                {item.customer_name ?? "Member"}
                              </span>
                              <StatusBadge status={item.status} />
                            </div>
                            <p className="text-xs text-[#5F5F5C] tabular-nums">
                              {formatSlotDate(item.session_date)} ·{" "}
                              {formatClockTime(item.start_time)} –{" "}
                              {formatClockTime(item.end_time)} ·{" "}
                              {item.branch_name}
                            </p>
                            {item.customer_email || item.customer_phone ? (
                              <p className="text-[11px] text-[#5F5F5C]">
                                {[item.customer_email, item.customer_phone]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() =>
                                void handleRespond(item.id, "accept")
                              }
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
                            >
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Accept
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() =>
                                void handleRespond(item.id, "decline")
                              }
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#DC2626]/30 bg-white px-4 py-1.5 text-xs font-medium text-[#DC2626] transition hover:bg-[#DC2626]/10 disabled:opacity-50"
                            >
                              <XCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Decline
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Accepted & Completed Sessions */}
                <section
                  aria-label="Accepted and completed coaching sessions"
                  className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
                >
                  <div className="border-b border-[#E2E2DF] pb-4">
                    <p className="text-xs text-[#5F5F5C]">(Roster &amp; Logs)</p>
                    <h3 className="mt-1 text-lg font-medium text-[#111111]">
                      Scheduled &amp; completed sessions
                    </h3>
                  </div>

                  {activeOrCompleted.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#5F5F5C]">
                      No accepted or completed sessions yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E2E2DF]">
                      {activeOrCompleted.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-start justify-between gap-4 py-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-[#111111]">
                                {item.customer_name ?? "Member"}
                              </span>
                              <StatusBadge status={item.status} />
                            </div>
                            <p className="text-xs text-[#5F5F5C] tabular-nums">
                              {formatSlotDate(item.session_date)} ·{" "}
                              {formatClockTime(item.start_time)} –{" "}
                              {formatClockTime(item.end_time)} ·{" "}
                              {item.branch_name}
                            </p>
                            {item.customer_email || item.customer_phone ? (
                              <p className="text-[11px] text-[#5F5F5C]">
                                {[item.customer_email, item.customer_phone]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                            {item.progress_notes ? (
                              <p className="mt-1 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-2 text-xs text-[#111111]">
                                {item.progress_notes}
                              </p>
                            ) : null}
                          </div>

                          {item.status === "accepted" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCompleteTarget(item);
                                setCompleteOutcome("done");
                                setProgressNotes(item.progress_notes ?? "");
                              }}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white"
                            >
                              <ClipboardEdit
                                className="h-3.5 w-3.5 text-[#FF5A1F]"
                                aria-hidden="true"
                              />
                              Complete &amp; Log Notes
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Publish Slot Form */}
                <section
                  aria-label="Publish open coaching slot"
                  className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
                >
                  <div className="border-b border-[#E2E2DF] pb-4">
                    <p className="text-xs text-[#5F5F5C]">(Availability)</p>
                    <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
                      <CalendarClock
                        className="h-4 w-4 text-[#FF5A1F]"
                        aria-hidden="true"
                      />
                      Publish open slot
                    </h2>
                    <p className="mt-1 text-xs text-[#5F5F5C]">
                      Overlap protection blocks conflicting times across all your
                      assigned branches.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => void handlePublishSlot(e)}
                    className="mt-5 space-y-4"
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor="coach-slot-branch"
                        className="block text-xs font-medium text-[#111111]"
                      >
                        Assigned branch
                      </label>
                      <select
                        id="coach-slot-branch"
                        value={branchId}
                        onChange={(e) => setBranchId(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111]"
                      >
                        {profile?.branches.map((b) => (
                          <option key={b.branch_id} value={b.branch_id}>
                            {b.name} {b.is_primary ? "(Primary)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="coach-slot-date"
                        className="block text-xs font-medium text-[#111111]"
                      >
                        Session date
                      </label>
                      <input
                        id="coach-slot-date"
                        type="date"
                        min={getTodayManilaIso()}
                        required
                        value={sessionDate}
                        onChange={(e) => setSessionDate(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] tabular-nums"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="coach-slot-start"
                          className="block text-xs font-medium text-[#111111]"
                        >
                          Start time
                        </label>
                        <input
                          id="coach-slot-start"
                          type="time"
                          required
                          value={startTime}
                          onChange={(e) => setStartTime(e.target.value)}
                          className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] tabular-nums"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="coach-slot-end"
                          className="block text-xs font-medium text-[#111111]"
                        >
                          End time
                        </label>
                        <input
                          id="coach-slot-end"
                          type="time"
                          required
                          value={endTime}
                          onChange={(e) => setEndTime(e.target.value)}
                          className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] tabular-nums"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={publishing || !branchId}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                      {publishing ? "Publishing..." : "Publish open slot"}
                    </button>
                  </form>
                </section>

                {/* Unbooked Open Slots */}
                <section
                  aria-label="Published open slots"
                  className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
                >
                  <div className="border-b border-[#E2E2DF] pb-4">
                    <p className="text-xs text-[#5F5F5C]">(Open Inventory)</p>
                    <h3 className="mt-1 text-lg font-medium text-[#111111]">
                      Published unbooked slots ({openSlots.length})
                    </h3>
                  </div>

                  {openSlots.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#5F5F5C]">
                      No open unbooked slots currently published.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E2E2DF]">
                      {openSlots.map((slot) => (
                        <li
                          key={slot.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-medium text-[#111111] tabular-nums">
                              {formatSlotDate(slot.session_date)} ·{" "}
                              {formatClockTime(slot.start_time)} –{" "}
                              {formatClockTime(slot.end_time)}
                            </p>
                            <p className="text-xs text-[#5F5F5C]">
                              {slot.branch_name}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={busyId === slot.id}
                            onClick={() => void handleDeleteSlot(slot.id)}
                            aria-label="Delete open slot"
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#DC2626]/30 bg-white px-3.5 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#DC2626]/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        }
      />

      <ModalDialog
        open={completeTarget !== null}
        onClose={() => {
          if (!completing) setCompleteTarget(null);
        }}
        eyebrow="(Session Wrap-Up)"
        title="Complete coaching session"
        subtitle={
          completeTarget
            ? `${completeTarget.customer_name ?? "Member"} · ${formatSlotDate(completeTarget.session_date)}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => void handleCompleteSubmit(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "done", label: "Completed (Done)" },
                { id: "no_show", label: "No-Show" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCompleteOutcome(opt.id)}
                className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-medium ${
                  completeOutcome === opt.id
                    ? "border-[#0A0A0A] bg-[#0A0A0A] text-white"
                    : "border-[#E2E2DF] bg-[#F5F5F4] text-[#111111]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="coach-progress-notes"
              className="block text-xs font-medium text-[#111111]"
            >
              Progress notes &amp; benchmarks
            </label>
            <textarea
              id="coach-progress-notes"
              rows={4}
              value={progressNotes}
              onChange={(e) => setProgressNotes(e.target.value)}
              placeholder="Record PRs, mobility cues, and next-session focus..."
              className="w-full rounded-xl border border-[#E2E2DF] bg-white p-3 text-sm text-[#111111]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={completing}
              onClick={() => setCompleteTarget(null)}
              className="inline-flex min-h-11 items-center rounded-full border border-[#E2E2DF] px-5 py-2 text-xs font-medium text-[#111111]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={completing}
              className="inline-flex min-h-11 items-center rounded-full bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-white"
            >
              {completing ? "Saving..." : "Save & complete"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
