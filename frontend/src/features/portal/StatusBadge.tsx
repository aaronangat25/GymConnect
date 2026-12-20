import { CheckCircle2, Clock, Snowflake, XCircle } from "lucide-react";

type StatusTone = "success" | "warning" | "error" | "neutral";

interface StatusPresentation {
  label: string;
  tone: StatusTone;
}

const STATUS_MAP: Record<string, StatusPresentation> = {
  active: { label: "Active", tone: "success" },
  paid: { label: "Paid", tone: "success" },
  approved: { label: "Approved", tone: "success" },
  accepted: { label: "Accepted", tone: "success" },
  allow: { label: "Allowed", tone: "success" },
  completed: { label: "Completed", tone: "success" },
  done: { label: "Completed", tone: "success" },
  available: { label: "Available", tone: "neutral" },
  pending: { label: "Pending", tone: "neutral" },
  preparing: { label: "Preparing", tone: "neutral" },
  frozen: { label: "Frozen", tone: "warning" },
  failed: { label: "Failed", tone: "error" },
  expired: { label: "Expired", tone: "error" },
  cancelled: { label: "Cancelled", tone: "error" },
  rejected: { label: "Declined", tone: "error" },
  declined: { label: "Declined", tone: "error" },
  no_show: { label: "No-Show", tone: "error" },
  deny: { label: "Denied", tone: "error" },
  refunded: { label: "Refunded", tone: "error" },
};

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "border-[#15803D]/25 bg-[#15803D]/10 text-[#15803D]",
  warning: "border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]",
  error: "border-[#DC2626]/25 bg-[#DC2626]/10 text-[#DC2626]",
  neutral: "border-[#475569]/25 bg-[#475569]/10 text-[#475569]",
};

export interface StatusBadgeProps {
  status: string;
  customLabel?: string;
}

export function StatusBadge({ status, customLabel }: StatusBadgeProps) {
  const key = status.toLowerCase();
  const config = STATUS_MAP[key] ?? {
    label: status.replace(/_/g, " "),
    tone: "neutral" as StatusTone,
  };
  const label = customLabel ?? config.label;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${TONE_CLASSES[config.tone]}`}
    >
      {config.tone === "success" ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : config.tone === "warning" ? (
        <Snowflake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : config.tone === "error" ? (
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}
