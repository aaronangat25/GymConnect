import {
  AlertCircle,
  CheckCircle2,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { type FormEvent, useState } from "react";

import { ApiError } from "../../api/client";
import { decidePaymentApproval } from "../../api/phase6";
import { ModalDialog } from "../../components/ModalDialog";
import { formatManilaDateTime, formatPhp } from "../../lib/format";
import {
  type PaymentApprovalItem,
  approvalDecisionFormSchema,
} from "../../schemas/phase6";
import { StatusBadge } from "../portal/StatusBadge";
import { FreezeApprovalPanel } from "../workspaces/FreezeApprovalPanel";

export interface AdminApprovalsPanelProps {
  accessToken: string;
  scopedBranchId?: string;
  approvals: PaymentApprovalItem[];
  loading: boolean;
  errorMessage: string | null;
  onRefresh: () => void;
  onDecisionSuccess: () => void;
}

export function AdminApprovalsPanel({
  accessToken,
  scopedBranchId,
  approvals,
  loading,
  errorMessage,
  onRefresh,
  onDecisionSuccess,
}: AdminApprovalsPanelProps) {
  const [decisionTarget, setDecisionTarget] = useState<PaymentApprovalItem | null>(
    null,
  );
  const [decisionAction, setDecisionAction] = useState<"approve" | "reject">(
    "approve",
  );
  const [decisionNote, setDecisionNote] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  function openDecisionModal(
    item: PaymentApprovalItem,
    action: "approve" | "reject",
  ): void {
    setDecisionTarget(item);
    setDecisionAction(action);
    setDecisionNote("");
    setFormError(null);
  }

  async function handleSubmitDecision(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (!decisionTarget) return;

    const parsed = approvalDecisionFormSchema.safeParse({
      action: decisionAction,
      note: decisionNote,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check your decision note.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setNoticeMessage(null);

    try {
      const updated = await decidePaymentApproval(
        accessToken,
        decisionTarget.payment_id,
        {
          action: parsed.data.action,
          note: parsed.data.note || undefined,
        },
      );
      setNoticeMessage(
        `Receipt ${updated.receipt_number} marked ${updated.status} and written to audit_logs.`,
      );
      setDecisionTarget(null);
      onDecisionSuccess();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("Unable to process approval decision right now.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section
        aria-label="Discount and refund approval queue"
        className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Manager Authorization)</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <ReceiptText className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              Discount &amp; refund approval queue
            </h2>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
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
            <div className="h-20 rounded-xl bg-[#F5F5F4]" />
            <div className="h-20 rounded-xl bg-[#F5F5F4]" />
          </div>
        ) : approvals.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#5F5F5C]">
            No pending discount or refund approvals in queue.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {approvals.map((item) => (
              <article
                key={item.payment_id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-5 md:flex-row md:items-center"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#111111] tabular-nums">
                      {item.receipt_number}
                    </span>
                    <StatusBadge status={item.status} />
                    <span className="rounded-full border border-[#E2E2DF] bg-white px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#111111]">
                      {item.reference_type.replace(/_/g, " ")} ·{" "}
                      {item.payment_method.toUpperCase()}
                    </span>
                  </div>

                  <p className="text-xs text-[#5F5F5C]">
                    {item.branch_name} · {item.customer_name ?? "Counter Guest"} ·{" "}
                    {formatManilaDateTime(item.created_at)}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                    <span className="font-semibold text-[#111111] tabular-nums">
                      Net due: {formatPhp(item.amount_php, true)}
                    </span>
                    <span className="font-semibold text-[#FF5A1F] tabular-nums">
                      Discount: -{formatPhp(item.discount_amount_php, true)}
                    </span>
                    {item.discount_reason ? (
                      <span className="text-[#5F5F5C]">
                        Reason: “{item.discount_reason}”
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {item.status === "pending" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openDecisionModal(item, "reject")}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#DC2626]/30 bg-white px-4 py-2 text-xs font-medium text-[#DC2626] transition hover:bg-[#DC2626]/10"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => openDecisionModal(item, "approve")}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#222222]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                        Approve
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Membership Freeze Requests */}
      <FreezeApprovalPanel branchId={scopedBranchId} />

      {/* Confirmation & Audit Rationale Modal */}
      <ModalDialog
        open={decisionTarget !== null}
        onClose={() => setDecisionTarget(null)}
        eyebrow="(Audited Approval)"
        title={
          decisionAction === "approve"
            ? "Approve Discount / Payment"
            : "Reject Discount / Payment"
        }
        subtitle={
          decisionTarget
            ? `${decisionTarget.receipt_number} · ${decisionTarget.branch_name}`
            : undefined
        }
      >
        {decisionTarget ? (
          <form onSubmit={handleSubmitDecision} className="space-y-4">
            <div className="rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-4 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-[#5F5F5C]">Net Total</span>
                <span className="font-semibold text-[#111111] tabular-nums">
                  {formatPhp(decisionTarget.amount_php, true)}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-[#5F5F5C]">Discount Applied</span>
                <span className="font-semibold text-[#FF5A1F] tabular-nums">
                  -{formatPhp(decisionTarget.discount_amount_php, true)}
                </span>
              </div>
              {decisionTarget.discount_reason ? (
                <p className="mt-2 border-t border-[#E2E2DF] pt-2 text-[#5F5F5C]">
                  Staff rationale: {decisionTarget.discount_reason}
                </p>
              ) : null}
            </div>

            <label className="block text-xs font-medium text-[#111111]">
              <span>
                Manager note{" "}
                {decisionAction === "reject" ? "(required)" : "(optional)"}
              </span>
              <textarea
                rows={3}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder={
                  decisionAction === "reject"
                    ? "Explain why this discount or refund request is declined..."
                    : "Optional verification note for audit_logs..."
                }
                className="mt-1.5 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-3 text-sm text-[#111111] focus:border-[#0A0A0A] focus:bg-white focus:outline-none"
              />
            </label>

            {formError ? (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-[#DC2626]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                className="min-h-11 rounded-full border border-[#E2E2DF] px-5 text-xs font-medium text-[#5F5F5C] hover:text-[#111111]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`min-h-11 rounded-full px-6 text-xs font-medium text-white disabled:opacity-50 ${
                  decisionAction === "reject"
                    ? "bg-[#DC2626] hover:bg-[#B91C1C]"
                    : "bg-[#0A0A0A] hover:bg-[#222222]"
                }`}
              >
                {submitting
                  ? "Recording..."
                  : decisionAction === "approve"
                    ? "Confirm approval"
                    : "Confirm rejection"}
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}
