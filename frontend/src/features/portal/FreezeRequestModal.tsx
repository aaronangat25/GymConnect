import { AlertCircle, CalendarClock } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";

import { ApiError } from "../../api/client";
import { requestMembershipFreeze } from "../../api/portal";
import { ModalDialog } from "../../components/ModalDialog";
import { PillButton } from "../../components/PillButton";
import {
  addDaysIso,
  formatManilaDate,
  getTodayManilaIso,
} from "../../lib/format";
import {
  type MembershipFreeze,
  type MembershipSummary,
  freezeRequestFormSchema,
} from "../../schemas/portal";

export interface FreezeRequestModalProps {
  open: boolean;
  membership: MembershipSummary | null;
  accessToken: string;
  onClose: () => void;
  onSubmitted: (freeze: MembershipFreeze) => void;
}

export function FreezeRequestModal({
  open,
  membership,
  accessToken,
  onClose,
  onSubmitted,
}: FreezeRequestModalProps) {
  const todayIso = getTodayManilaIso();
  const [startDate, setStartDate] = useState<string>(todayIso);
  const [endDate, setEndDate] = useState<string>(addDaysIso(todayIso, 6));
  const [reason, setReason] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<{
    start_date?: string;
    end_date?: string;
    reason?: string;
  }>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      const today = getTodayManilaIso();
      setStartDate(today);
      setEndDate(addDaysIso(today, 6));
      setReason("");
      setFieldErrors({});
      setApiError(null);
    }
  }, [open, membership?.id]);

  const previewDays = useMemo(() => {
    const s = startDate.split("-").map(Number);
    const e = endDate.split("-").map(Number);
    if (!s[0] || !s[1] || !s[2] || !e[0] || !e[1] || !e[2]) return 0;
    const diff =
      Math.floor(
        (Date.UTC(e[0], e[1] - 1, e[2]) - Date.UTC(s[0], s[1] - 1, s[2])) /
          86400000,
      ) + 1;
    return diff > 0 ? diff : 0;
  }, [startDate, endDate]);

  if (!membership) return null;

  const projectedEndDate =
    previewDays > 0
      ? addDaysIso(membership.end_date, previewDays)
      : membership.end_date;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!membership) return;
    setApiError(null);

    const parsed = freezeRequestFormSchema.safeParse({
      start_date: startDate,
      end_date: endDate,
      reason,
    });

    if (!parsed.success) {
      const nextErrors: {
        start_date?: string;
        end_date?: string;
        reason?: string;
      } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "start_date" && !nextErrors.start_date) {
          nextErrors.start_date = issue.message;
        } else if (key === "end_date" && !nextErrors.end_date) {
          nextErrors.end_date = issue.message;
        } else if (key === "reason" && !nextErrors.reason) {
          nextErrors.reason = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const created = await requestMembershipFreeze(
        accessToken,
        membership.id,
        parsed.data,
      );
      onSubmitted(created);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setApiError(error.message);
      } else {
        setApiError("Unable to submit membership freeze request.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      eyebrow="(Membership Freeze)"
      title="Pause your"
      editorialTitleSuffix="membership."
      subtitle="Once approved by your branch front desk or manager, your membership expiration extends automatically by the frozen days."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {apiError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{apiError}</span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="freeze-start-date"
              className="block text-xs font-medium text-[#5F5F5C]"
            >
              Freeze start date
            </label>
            <input
              id="freeze-start-date"
              type="date"
              min={todayIso}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] tabular-nums focus:border-[#111111] focus:outline-none"
            />
            {fieldErrors.start_date ? (
              <p className="mt-1 text-xs text-[#DC2626]">
                {fieldErrors.start_date}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="freeze-end-date"
              className="block text-xs font-medium text-[#5F5F5C]"
            >
              Freeze end date
            </label>
            <input
              id="freeze-end-date"
              type="date"
              min={startDate || todayIso}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] tabular-nums focus:border-[#111111] focus:outline-none"
            />
            {fieldErrors.end_date ? (
              <p className="mt-1 text-xs text-[#DC2626]">
                {fieldErrors.end_date}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-4 text-xs text-[#111111]">
          <CalendarClock
            className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="font-medium tabular-nums">
              Duration: {previewDays} {previewDays === 1 ? "day" : "days"}
            </p>
            <p className="text-[#5F5F5C] tabular-nums">
              Projected expiry after approval:{" "}
              <strong className="font-medium text-[#111111]">
                {formatManilaDate(projectedEndDate)}
              </strong>{" "}
              (currently {formatManilaDate(membership.end_date)})
            </p>
          </div>
        </div>

        <div>
          <label
            htmlFor="freeze-reason"
            className="block text-xs font-medium text-[#5F5F5C]"
          >
            Reason for freeze
          </label>
          <textarea
            id="freeze-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Travel, medical recovery, or work assignment..."
            className="mt-1.5 w-full rounded-xl border border-[#E2E2DF] bg-white p-3.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/55 focus:border-[#111111] focus:outline-none"
          />
          {fieldErrors.reason ? (
            <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.reason}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#E2E2DF] px-5 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#F5F5F4] disabled:opacity-50"
          >
            Cancel
          </button>
          <PillButton type="submit" variant="dark" disabled={submitting}>
            {submitting ? "Submitting..." : "Submit freeze request"}
          </PillButton>
        </div>
      </form>
    </ModalDialog>
  );
}
