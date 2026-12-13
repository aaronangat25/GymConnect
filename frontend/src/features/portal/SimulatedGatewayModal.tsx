import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FileText,
  Loader2,
  ShieldCheck,
  Smartphone,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { simulatePaymentWebhook } from "../../api/portal";
import { ModalDialog } from "../../components/ModalDialog";
import { PillButton } from "../../components/PillButton";
import { formatManilaDate, formatPhp } from "../../lib/format";
import type {
  SimulatePaymentWebhookResponse,
  SubscribeResponse,
} from "../../schemas/portal";

export interface SimulatedGatewayModalProps {
  open: boolean;
  checkout: SubscribeResponse | null;
  planName: string;
  branchName: string;
  accessToken: string;
  entityType?: "membership" | "order";
  closeLabel?: string;
  onClose: () => void;
  onSuccess: (result: SimulatePaymentWebhookResponse) => void;
  onViewReceipt: (paymentId: string) => void;
}

const METHOD_META: Record<
  string,
  { label: string; provider: string; badge: string }
> = {
  gcash: {
    label: "GCash Express Pay",
    provider: "GCash Sandbox Wallet",
    badge: "GCASH",
  },
  maya: {
    label: "Maya Wallet Checkout",
    provider: "Maya Sandbox Gateway",
    badge: "MAYA",
  },
  card: {
    label: "Credit / Debit Card",
    provider: "Visa / Mastercard Sandbox",
    badge: "CARD",
  },
};

export function SimulatedGatewayModal({
  open,
  checkout,
  planName,
  branchName,
  accessToken,
  entityType = "membership",
  closeLabel,
  onClose,
  onSuccess,
  onViewReceipt,
}: SimulatedGatewayModalProps) {
  const [submittingOutcome, setSubmittingOutcome] = useState<
    "paid" | "failed" | null
  >(null);
  const [result, setResult] = useState<SimulatePaymentWebhookResponse | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSubmittingOutcome(null);
      setResult(null);
      setErrorMessage(null);
    }
  }, [open, checkout?.payment_id]);

  if (!checkout) {
    return null;
  }

  const methodInfo = METHOD_META[checkout.payment_method] ?? {
    label: checkout.payment_method.toUpperCase(),
    provider: "Simulated Payment Gateway",
    badge: checkout.payment_method.toUpperCase(),
  };

  async function handleSimulate(outcome: "paid" | "failed"): Promise<void> {
    if (!checkout) return;
    setSubmittingOutcome(outcome);
    setErrorMessage(null);

    try {
      const response = await simulatePaymentWebhook(accessToken, {
        payment_id: checkout.payment_id,
        outcome,
        signature: checkout.checkout_token,
      });
      setResult(response);
      if (response.status === "paid") {
        onSuccess(response);
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to reach the simulated payment webhook.");
      }
    } finally {
      setSubmittingOutcome(null);
    }
  }

  const isBusy = submittingOutcome !== null;

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!isBusy) onClose();
      }}
      eyebrow="(Simulated Payment Gateway)"
      title={methodInfo.label}
      subtitle={`${methodInfo.provider} · HMAC-verified internal webhook`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        {/* Payment Summary Card */}
        <div className="rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#111111]">
                {checkout.payment_method === "card" ? (
                  <CreditCard className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                )}
                {methodInfo.badge}
              </span>
              <p className="mt-2.5 text-base font-medium text-[#111111]">
                {planName}
              </p>
              <p className="mt-0.5 text-xs text-[#5F5F5C]">{branchName}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#5F5F5C]">Total due</p>
              <p className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[#111111] tabular-nums">
                {formatPhp(checkout.amount_php, true)}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E2DF] pt-3 text-xs text-[#5F5F5C]">
            <span>Receipt Ref: {checkout.receipt_number}</span>
            <span className="inline-flex items-center gap-1 text-[#111111]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              HMAC Signed
            </span>
          </div>
        </div>

        {/* Error Message */}
        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {/* Outcome Views */}
        {result?.status === "paid" ? (
          <div className="space-y-4">
            <div
              role="status"
              className="rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 p-4 text-sm text-[#15803D]"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium">
                    {entityType === "order"
                      ? "Payment confirmed — pickup order sent to branch queue."
                      : "Payment confirmed and membership activated."}
                  </p>
                  <p className="mt-1 text-xs opacity-90 tabular-nums">
                    Gateway Ref: {result.gateway_ref ?? "Confirmed"}
                    {result.membership_end_date
                      ? ` · Active until ${formatManilaDate(result.membership_end_date)}`
                      : ""}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => onViewReceipt(result.payment_id)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#E2E2DF] bg-white px-5 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#F5F5F4]"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                View digital receipt
              </button>
              <PillButton variant="dark" onClick={onClose}>
                {closeLabel ?? (entityType === "order" ? "Done" : "Return to portal")}
              </PillButton>
            </div>
          </div>
        ) : result?.status === "failed" ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 p-4 text-sm text-[#DC2626]"
            >
              <div className="flex items-start gap-2.5">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium">
                    {entityType === "order"
                      ? "Simulated payment failed — order cancelled and branch stock restored."
                      : "Simulated payment failed — membership was cancelled."}
                  </p>
                  <p className="mt-1 text-xs opacity-90">
                    Gateway Ref: {result.gateway_ref ?? "Declined"} · No charge was
                    recorded. Start a new checkout whenever you are ready.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <PillButton variant="dark" onClick={onClose}>
                Close
              </PillButton>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[#5F5F5C]">
              Sandbox mode: choose an outcome below to dispatch the signed webhook
              to FastAPI and verify atomic{" "}
              {entityType === "order"
                ? "pickup order confirmation or stock restoration"
                : "membership activation or failure handling"}
              .
            </p>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSimulate("failed")}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#DC2626]/30 bg-white px-4 py-2 text-sm font-medium text-[#DC2626] transition hover:bg-[#DC2626]/10 disabled:opacity-50"
              >
                {submittingOutcome === "failed" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                )}
                Simulate failed payment
              </button>

              <PillButton
                variant="dark"
                disabled={isBusy}
                onClick={() => void handleSimulate("paid")}
                className="justify-center"
              >
                {submittingOutcome === "paid"
                  ? "Processing webhook..."
                  : "Confirm payment (Paid)"}
              </PillButton>
            </div>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
