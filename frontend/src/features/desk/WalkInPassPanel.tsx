import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Printer,
  Ticket,
} from "lucide-react";
import { type FormEvent, useState } from "react";

import { ApiError } from "../../api/client";
import { issueWalkInPass } from "../../api/qr";
import { QrCodeCanvas } from "../../components/QrCodeCanvas";
import { useAuth } from "../../context/AuthContext";
import { formatManilaDateTime, formatPhp } from "../../lib/format";
import { type WalkInIssueResponse, walkInFormSchema } from "../../schemas/qr";

export interface WalkInPassPanelProps {
  branchId?: string;
  branchName?: string;
  onIssued?: (slip: WalkInIssueResponse) => void;
}

const WALK_IN_RATE_PHP = 150;

export function WalkInPassPanel({
  branchId,
  branchName,
  onIssued,
}: WalkInPassPanelProps) {
  const { accessToken } = useAuth();
  const [clientName, setClientName] = useState<string>("");
  const [clientContact, setClientContact] = useState<string>("");
  const [cashTendered, setCashTendered] = useState<string>("200");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [issuedSlip, setIssuedSlip] = useState<WalkInIssueResponse | null>(
    null,
  );
  const [copied, setCopied] = useState<boolean>(false);

  const parsedCash = Number(cashTendered);
  const changePreview =
    Number.isFinite(parsedCash) && parsedCash >= WALK_IN_RATE_PHP
      ? parsedCash - WALK_IN_RATE_PHP
      : 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMessage(null);

    const parsed = walkInFormSchema.safeParse({
      client_name: clientName,
      client_contact: clientContact || undefined,
      cash_tendered_php: cashTendered,
    });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Check walk-in guest fields.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const slip = await issueWalkInPass(accessToken, {
        client_name: parsed.data.client_name,
        client_contact: parsed.data.client_contact || undefined,
        branch_id: branchId,
        cash_tendered_php: parsed.data.cash_tendered_php,
      });
      setIssuedSlip(slip);
      setClientName("");
      setClientContact("");
      setCashTendered("200");
      onIssued?.(slip);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to issue walk-in pass right now.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyToken(): Promise<void> {
    if (!issuedSlip) return;
    try {
      await navigator.clipboard.writeText(issuedSlip.qr_token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Clipboard access blocked. Copy the QR token text manually.");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section
        aria-label="Issue one-day walk-in pass"
        className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Counter Cash Pass)</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <Ticket className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              Issue One-Day Walk-In Pass
            </h2>
            <p className="mt-1 text-xs text-[#5F5F5C]">
              Valid at {branchName ?? "assigned club"} until 23:59 PST today.
            </p>
          </div>
          <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-1 text-xs font-semibold text-[#111111] tabular-nums">
            {formatPhp(WALK_IN_RATE_PHP)}
          </span>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="walkin-name"
              className="block text-xs font-medium text-[#111111]"
            >
              Guest full name
            </label>
            <input
              id="walkin-name"
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Juan Dela Cruz"
              className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] placeholder:text-[#9E9E9E] focus:border-[#111111] focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="walkin-contact"
                className="block text-xs font-medium text-[#111111]"
              >
                Mobile number (optional)
              </label>
              <input
                id="walkin-contact"
                type="tel"
                value={clientContact}
                onChange={(e) => setClientContact(e.target.value)}
                placeholder="+639171234567"
                className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] placeholder:text-[#9E9E9E] focus:border-[#111111] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="walkin-cash"
                className="block text-xs font-medium text-[#111111]"
              >
                Cash tendered (PHP)
              </label>
              <input
                id="walkin-cash"
                type="number"
                min={WALK_IN_RATE_PHP}
                step="1"
                required
                value={cashTendered}
                onChange={(e) => setCashTendered(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] tabular-nums focus:border-[#111111] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-3 text-xs">
            <span className="text-[#5F5F5C]">Change due</span>
            <span className="text-base font-semibold text-[#111111] tabular-nums">
              {formatPhp(changePreview, true)}
            </span>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#DC2626]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
          >
            <Ticket className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
            {submitting
              ? "Issuing walk-in pass..."
              : `Collect ${formatPhp(WALK_IN_RATE_PHP)} & Issue QR Slip`}
          </button>
        </form>
      </section>

      <section
        aria-label="Generated walk-in QR slip"
        className="min-w-0 overflow-hidden rounded-2xl border border-[#E2E2DF] bg-white p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Day Pass Slip)</p>
            <h3 className="mt-1 text-lg font-medium text-[#111111]">
              Printable QR entry slip
            </h3>
          </div>
          {issuedSlip ? (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print slip
            </button>
          ) : null}
        </div>

        {issuedSlip ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center gap-2 rounded-xl border border-[#15803D]/25 bg-[#15803D]/10 px-4 py-2.5 text-xs text-[#15803D]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Pass issued ({issuedSlip.receipt_number}) · Change due:{" "}
                <strong className="tabular-nums">
                  {formatPhp(issuedSlip.change_due_php, true)}
                </strong>
              </span>
            </div>

            <div className="flex flex-col items-center gap-4 rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-5 sm:flex-row">
              <QrCodeCanvas
                value={issuedSlip.qr_token}
                size={148}
                label={`Walk-in QR pass for ${issuedSlip.client_name}`}
              />
              <div className="w-full min-w-0 flex-1 space-y-1.5 text-xs">
                <p className="text-base font-medium text-[#111111]">
                  {issuedSlip.client_name}
                </p>
                <p className="text-[#5F5F5C]">
                  {issuedSlip.plan_name} · {issuedSlip.branch_name}
                </p>
                <p className="text-[#5F5F5C] tabular-nums">
                  Valid until {formatManilaDateTime(issuedSlip.qr_expires_at)}
                </p>
                <div className="flex w-full min-w-0 items-center gap-2 pt-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg border border-[#E2E2DF] bg-white px-2.5 py-1.5 text-[11px] text-[#111111]">
                    {issuedSlip.qr_token}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyToken()}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[#E2E2DF] bg-white px-3 py-1 text-xs font-medium text-[#111111]"
                  >
                    {copied ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-[#15803D]"
                          aria-hidden="true"
                        />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-60 items-center justify-center text-center text-xs text-[#5F5F5C]">
            Submit the counter walk-in form to generate a single-day QR slip and
            official cash receipt.
          </div>
        )}
      </section>
    </div>
  );
}
