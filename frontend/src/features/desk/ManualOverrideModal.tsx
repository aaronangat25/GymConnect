import { AlertCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";

import { ApiError } from "../../api/client";
import { triggerManualOverride } from "../../api/qr";
import { ModalDialog } from "../../components/ModalDialog";
import { useAuth } from "../../context/AuthContext";
import {
  type ManualOverrideResponse,
  manualOverrideFormSchema,
} from "../../schemas/qr";

export interface ManualOverrideModalProps {
  open: boolean;
  onClose: () => void;
  branchId?: string;
  branchName?: string;
  targetMembershipId?: string | null;
  targetMemberName?: string | null;
  defaultAction?: "entry" | "exit" | "unlock_only";
  onSuccess: (result: ManualOverrideResponse) => void;
}

export function ManualOverrideModal({
  open,
  onClose,
  branchId,
  branchName,
  targetMembershipId = null,
  targetMemberName = null,
  defaultAction = "entry",
  onSuccess,
}: ManualOverrideModalProps) {
  const { accessToken } = useAuth();
  const [action, setAction] = useState<"entry" | "exit" | "unlock_only">(
    defaultAction,
  );
  const [reason, setReason] = useState<string>("");
  const [reasonTouched, setReasonTouched] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const reasonErrorId = useId();
  const reasonHintId = useId();

  useEffect(() => {
    if (open) {
      setAction(defaultAction);
      setReason("");
      setReasonTouched(false);
      setErrorMessage(null);
    }
  }, [open, defaultAction]);

  const trimmedReason = reason.trim();
  const inlineReasonError =
    reasonTouched && trimmedReason.length < 5
      ? "Enter at least 5 characters explaining the manual door override."
      : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!accessToken) return;

    setReasonTouched(true);
    setErrorMessage(null);

    const parsed = manualOverrideFormSchema.safeParse({
      action,
      override_reason: reason,
    });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ??
          "Provide a valid override reason before continuing.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await triggerManualOverride(accessToken, {
        branch_id: branchId,
        membership_id: targetMembershipId ?? undefined,
        action: parsed.data.action,
        override_reason: parsed.data.override_reason,
      });
      onSuccess(response);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to execute manual door override right now.");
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
      eyebrow="(Audited Turnstile Action)"
      title="Manual door override"
      subtitle="Every manual unlock writes an immutable audit log entry and entrance log record."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <div className="rounded-xl border border-[#D97706]/30 bg-[#D97706]/10 p-4 text-xs text-[#92400E]">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                {targetMemberName
                  ? `Member: ${targetMemberName}`
                  : "General Turnstile Override (No specific member attached)"}
              </p>
              <p>
                Club: {branchName ?? "Assigned Branch"} · Action will be recorded under
                your staff account in immutable <code>audit_logs</code>.
              </p>
            </div>
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-[#111111]">
            Override direction
          </legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                { value: "entry", label: "Check-In (Entry)" },
                { value: "exit", label: "Check-Out (Exit)" },
                { value: "unlock_only", label: "Unlock Only" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setAction(opt.value)}
                className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  action === opt.value
                    ? "border-[#0A0A0A] bg-[#0A0A0A] text-white"
                    : "border-[#E2E2DF] bg-[#F5F5F4] text-[#111111] hover:bg-[#ECECE9]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label
            htmlFor="override-reason-input"
            className="block text-xs font-medium text-[#111111]"
          >
            Mandatory override reason
          </label>
          <p id={reasonHintId} className="text-[11px] text-[#5F5F5C]">
            Examples: Member phone battery depleted, wheelchair turnstile assist,
            or emergency evacuation gate release.
          </p>
          <textarea
            id="override-reason-input"
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setReasonTouched(true)}
            aria-invalid={inlineReasonError ? "true" : "false"}
            aria-describedby={
              inlineReasonError
                ? `${reasonHintId} ${reasonErrorId}`
                : reasonHintId
            }
            placeholder="Describe why the turnstile is being manually overridden..."
            className="w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#9E9E9E] focus:border-[#111111] focus:outline-none"
          />
          {inlineReasonError ? (
            <p
              id={reasonErrorId}
              className="flex items-center gap-1.5 text-xs text-[#DC2626]"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {inlineReasonError}
            </p>
          ) : null}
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

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#E2E2DF] px-5 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#F5F5F4] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2 text-sm font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
            {submitting ? "Logging override..." : "Confirm override"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
