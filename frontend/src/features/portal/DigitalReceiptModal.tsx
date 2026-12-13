import { AlertCircle, Printer } from "lucide-react";
import { useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { fetchPaymentReceipt } from "../../api/portal";
import { ModalDialog } from "../../components/ModalDialog";
import { PillButton } from "../../components/PillButton";
import {
  formatManilaDate,
  formatManilaDateTime,
  formatPhp,
} from "../../lib/format";
import type { DigitalReceiptResponse } from "../../schemas/portal";
import { StatusBadge } from "./StatusBadge";

export interface DigitalReceiptModalProps {
  open: boolean;
  paymentId: string | null;
  accessToken: string;
  onClose: () => void;
}

export function DigitalReceiptModal({
  open,
  paymentId,
  accessToken,
  onClose,
}: DigitalReceiptModalProps) {
  const [receipt, setReceipt] = useState<DigitalReceiptResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !paymentId) return;
    let active = true;
    setLoading(true);
    setErrorMessage(null);

    fetchPaymentReceipt(accessToken, paymentId)
      .then((data) => {
        if (!active) return;
        setReceipt(data);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Unable to load digital receipt.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, paymentId, accessToken]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      eyebrow="(Official Digital Receipt)"
      title={receipt ? receipt.receipt_number : "Payment receipt"}
      subtitle="IronPulse Fitness · Amounts in PHP, timestamps in Asia/Manila (UTC+8)"
      maxWidthClass="max-w-xl"
    >
      {loading ? (
        <div className="space-y-3 py-4" aria-busy="true">
          <div className="h-5 w-40 rounded-full bg-[#E2E2DF]" />
          <div className="h-24 w-full rounded-2xl bg-[#F5F5F4]" />
          <div className="h-20 w-full rounded-2xl bg-[#F5F5F4]" />
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : receipt ? (
        <div className="space-y-5">
          {/* Header Metadata */}
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-5">
            <div>
              <p className="text-sm font-semibold text-[#111111]">
                {receipt.branch.name}
              </p>
              <p className="mt-0.5 text-xs text-[#5F5F5C]">
                {receipt.branch.address}
              </p>
              <p className="mt-1 text-xs text-[#5F5F5C]">
                {receipt.branch.phone} · {receipt.branch.email}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <StatusBadge status={receipt.status} />
              <span className="text-xs text-[#5F5F5C] uppercase">
                {receipt.payment_method}
              </span>
            </div>
          </div>

          {/* Transaction & Customer Grid */}
          <div className="grid gap-4 rounded-2xl border border-[#E2E2DF] bg-white p-5 sm:grid-cols-2">
            <div>
              <p className="text-xs text-[#5F5F5C]">Billed to</p>
              <p className="mt-1 text-sm font-medium text-[#111111]">
                {receipt.customer?.full_name ?? "Counter Guest"}
              </p>
              {receipt.customer ? (
                <p className="text-xs text-[#5F5F5C]">
                  {receipt.customer.email}
                  {receipt.customer.phone ? ` · ${receipt.customer.phone}` : ""}
                </p>
              ) : null}
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-[#5F5F5C]">Timestamp (Asia/Manila)</p>
              <p className="mt-1 text-sm font-medium text-[#111111] tabular-nums">
                {formatManilaDateTime(receipt.paid_at ?? receipt.created_at)}
              </p>
              {receipt.gateway_ref ? (
                <p className="text-xs text-[#5F5F5C] tabular-nums">
                  Ref: {receipt.gateway_ref}
                </p>
              ) : null}
            </div>
          </div>

          {/* Line Items */}
          <div className="overflow-x-auto rounded-2xl border border-[#E2E2DF]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E2DF] bg-[#F5F5F4] text-xs text-[#5F5F5C]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E2DF] bg-white">
                {receipt.line_items.map((item, idx) => (
                  <tr key={`${item.description}-${idx}`}>
                    <td className="px-4 py-3 text-[#111111]">
                      {item.description}
                    </td>
                    <td className="px-4 py-3 text-right text-[#5F5F5C] tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#111111] tabular-nums">
                      {formatPhp(item.subtotal_php, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="space-y-1.5 border-t border-[#E2E2DF] bg-[#F5F5F4] px-4 py-3 text-xs">
              <div className="flex justify-between text-[#5F5F5C]">
                <span>Subtotal</span>
                <span className="tabular-nums">
                  {formatPhp(receipt.subtotal_php, true)}
                </span>
              </div>
              {receipt.discount_amount_php > 0 ? (
                <div className="flex justify-between text-[#15803D]">
                  <span>
                    Discount
                    {receipt.discount_reason
                      ? ` (${receipt.discount_reason})`
                      : ""}
                  </span>
                  <span className="tabular-nums">
                    -{formatPhp(receipt.discount_amount_php, true)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-[#E2E2DF] pt-2 text-sm font-semibold text-[#111111]">
                <span>Total Paid ({receipt.currency})</span>
                <span className="tabular-nums">
                  {formatPhp(receipt.total_paid_php, true)}
                </span>
              </div>
            </div>
          </div>

          {receipt.membership_details ? (
            <div className="rounded-2xl border border-[#E2E2DF] bg-white px-4 py-3.5 text-xs text-[#5F5F5C]">
              <span className="font-medium text-[#111111]">
                Membership Validity:
              </span>{" "}
              {receipt.membership_details.plan_name} ·{" "}
              <span className="tabular-nums">
                {formatManilaDate(receipt.membership_details.start_date)} –{" "}
                {formatManilaDate(receipt.membership_details.end_date)}
              </span>{" "}
              (
              {receipt.membership_details.access_scope === "all_branches"
                ? "All 4 IronPulse Branches"
                : receipt.branch.name}
              )
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#E2E2DF] bg-white px-5 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#F5F5F4]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print receipt
            </button>
            <PillButton variant="dark" onClick={onClose}>
              Done
            </PillButton>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
