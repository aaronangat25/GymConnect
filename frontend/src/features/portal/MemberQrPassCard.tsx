import {
  AlertCircle,
  Check,
  Copy,
  DoorOpen,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Snowflake,
} from "lucide-react";
import { useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { generateMemberQr } from "../../api/qr";
import { QrCodeCanvas } from "../../components/QrCodeCanvas";
import type { MembershipSummary } from "../../schemas/portal";
import type { QrGenerateResponse } from "../../schemas/qr";

export interface MemberQrPassCardProps {
  membership: MembershipSummary | null;
  accessToken: string | null;
  onPassUpdated?: () => void;
}

export function MemberQrPassCard({
  membership,
  accessToken,
  onPassUpdated,
}: MemberQrPassCardProps) {
  const [qrData, setQrData] = useState<QrGenerateResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [generating, setGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!qrData) {
      setSecondsLeft(0);
      return;
    }

    const updateRemaining = (): void => {
      const expiresMs = new Date(qrData.expires_at).getTime();
      const remaining = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };

    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [qrData]);

  async function handleGenerate(): Promise<void> {
    if (!accessToken) return;
    setGenerating(true);
    setErrorMessage(null);
    setCopied(false);

    try {
      const generated = await generateMemberQr(accessToken);
      setQrData(generated);
      onPassUpdated?.();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to generate your entrance QR pass right now.");
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopyToken(): Promise<void> {
    if (!qrData) return;
    try {
      await navigator.clipboard.writeText(qrData.token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Clipboard access blocked. Copy the token text manually.");
    }
  }

  const isInside = qrData?.is_inside ?? membership?.is_inside ?? false;
  const currentClubName =
    qrData?.current_branch_name ?? membership?.current_branch_name ?? null;
  const isActive = membership?.status === "active";
  const isFrozen = membership?.status === "frozen";
  const isTokenLive = qrData !== null && secondsLeft > 0;
  const progressPct = qrData
    ? Math.min(100, Math.max(0, Math.round((secondsLeft / qrData.ttl_seconds) * 100)))
    : 0;

  return (
    <section
      aria-label="Member QR Entrance Pass"
      className="min-w-0 overflow-hidden rounded-2xl border border-[#E2E2DF] bg-white p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E2DF] pb-4">
        <div>
          <p className="text-xs text-[#5F5F5C]">(Smart Turnstile Pass)</p>
          <h2 className="mt-1 flex items-center gap-2 text-xl font-medium tracking-[-0.02em] text-[#111111]">
            <QrCode className="h-5 w-5 text-[#FF5A1F]" aria-hidden="true" />
            60-second single-use QR pass
          </h2>
          <p className="mt-1 text-xs text-[#5F5F5C]">
            Scan at the IronPulse turnstile kiosk for entry or exit. Tokens expire
            automatically after 60 seconds and cannot be reused.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
            isInside
              ? "border-[#15803D]/30 bg-[#15803D]/10 text-[#15803D]"
              : "border-[#E2E2DF] bg-[#F5F5F4] text-[#475569]"
          }`}
        >
          <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
          {isInside
            ? `Inside ${currentClubName ?? "Club"}`
            : "Currently Outside"}
        </span>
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

      {!membership ? (
        <div className="mt-5 rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-5 text-xs text-[#5F5F5C]">
          Activate a Single-Branch or All-Branch Pro membership below to unlock
          contactless QR entrance.
        </div>
      ) : isFrozen ? (
        <div className="mt-5 flex items-center gap-2.5 rounded-2xl border border-[#D97706]/30 bg-[#D97706]/10 p-4 text-xs text-[#92400E]">
          <Snowflake className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Your membership is currently frozen. Visit or message the Front Desk to
            complete/unfreeze before generating an entrance QR pass.
          </span>
        </div>
      ) : !isActive ? (
        <div className="mt-5 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/5 p-4 text-xs text-[#DC2626]">
          Your membership status is <strong>{membership.status}</strong>. Renew an
          active plan to generate a 60-second entrance QR pass.
        </div>
      ) : (
        <div className="mt-5 grid gap-6 md:grid-cols-[auto_1fr] md:items-center">
          <div className="flex min-w-0 flex-col items-center justify-center rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-4">
            {qrData ? (
              <div className={isTokenLive ? "" : "opacity-35 grayscale"}>
                <QrCodeCanvas
                  value={qrData.token}
                  size={184}
                  label="Single-use 60-second IronPulse entrance QR"
                />
              </div>
            ) : (
              <div className="flex h-[184px] w-[184px] flex-col items-center justify-center rounded-xl border border-dashed border-[#D1D1CD] bg-white px-4 text-center">
                <QrCode className="h-8 w-8 text-[#5F5F5C]" aria-hidden="true" />
                <p className="mt-2 text-xs text-[#5F5F5C]">
                  Tap generate to issue a fresh 60s token
                </p>
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111111]">
                <ShieldCheck
                  className="h-4 w-4 text-[#FF5A1F]"
                  aria-hidden="true"
                />
                {membership.access_scope === "all_branches"
                  ? "Valid at all 4 IronPulse branches"
                  : `Valid at ${membership.home_branch_name} only`}
              </span>
              {qrData ? (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${
                    isTokenLive
                      ? "bg-[#15803D]/10 text-[#15803D]"
                      : "bg-[#DC2626]/10 text-[#DC2626]"
                  }`}
                >
                  {isTokenLive ? `${secondsLeft}s remaining` : "Expired"}
                </span>
              ) : null}
            </div>

            {qrData ? (
              <div className="space-y-2">
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-[#E2E2DF]"
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="QR token remaining lifetime"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      isTokenLive ? "bg-[#15803D]" : "bg-[#DC2626]"
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex min-w-0 w-full items-center gap-2 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-2">
                  <code className="min-w-0 flex-1 truncate text-[11px] text-[#111111]">
                    {qrData.token}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyToken()}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[#E2E2DF] bg-white px-3 py-1 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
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
                        Copy token
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerate()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${generating ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                {generating
                  ? "Issuing QR pass..."
                  : isTokenLive
                    ? "Regenerate 60s QR"
                    : "Generate 60s Entrance QR"}
              </button>
              <span className="text-xs text-[#5F5F5C]">
                {isInside
                  ? "Next scan at the exit turnstile checks you out."
                  : "Rate limit: 6 passes per minute."}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
