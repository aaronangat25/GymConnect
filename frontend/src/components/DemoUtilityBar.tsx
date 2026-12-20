import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { triggerDemoReset } from "../api/system";
import { useAuth } from "../context/AuthContext";
import { ModalDialog } from "./ModalDialog";

export interface DemoResetModalProps {
  open: boolean;
  onClose: () => void;
  onResetComplete?: (summary: string) => void;
  surface?: "light" | "dark";
}

export function DemoResetModal({
  open,
  onClose,
  onResetComplete,
  surface = "light",
}: DemoResetModalProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [resetting, setResetting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successSummary, setSuccessSummary] = useState<string | null>(null);

  async function handleConfirmReset(): Promise<void> {
    setResetting(true);
    setErrorMessage(null);
    setSuccessSummary(null);

    try {
      const result = await triggerDemoReset();
      const summary = `Restored ${result.branches_seeded} clubs, ${result.plans_seeded} plans, and ${result.products_seeded} products.`;
      setSuccessSummary(summary);
      if (user) {
        const logoutPromise = logout();
        navigate("/", { replace: true });
        await logoutPromise;
      }
      onResetComplete?.(summary);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(`${error.code}: ${error.message}`);
      } else {
        setErrorMessage("Unable to complete demo reset right now.");
      }
    } finally {
      setResetting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!resetting) {
          setErrorMessage(null);
          onClose();
        }
      }}
      eyebrow="(Demo Sandbox)"
      title="Reset demo environment?"
      subtitle="Restores all 4 IronPulse clubs, 6 role accounts, membership plans, coach schedules, and branch stock to the initial clean seed."
      surface={surface}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-5">
        <div
          className={`flex items-start gap-3 rounded-xl border p-4 text-xs leading-relaxed ${
            surface === "dark"
              ? "border-[#FF5A1F]/30 bg-[#FF5A1F]/10 text-white/85"
              : "border-[#FF5A1F]/25 bg-[#FF5A1F]/[0.06] text-[#111111]"
          }`}
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]"
            aria-hidden="true"
          />
          <p>
            Temporary test accounts, check-ins, and pickup orders created during this session will
            be cleared and replaced with the default portfolio seed.
          </p>
        </div>

        {errorMessage ? (
          <p role="alert" className="text-xs text-rose-600">
            {errorMessage}
          </p>
        ) : null}

        {successSummary ? (
          <p className="flex items-center gap-1.5 text-xs text-[#111111]">
            <CheckCircle2 className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
            {successSummary}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            autoFocus
            disabled={resetting}
            onClick={onClose}
            className={`inline-flex min-h-11 items-center justify-center rounded-full border px-5 py-2 text-sm font-medium transition disabled:opacity-50 ${
              surface === "dark"
                ? "border-white/15 text-white hover:bg-white/[0.06]"
                : "border-[#E2E2DF] text-[#111111] hover:bg-[#F4F4F2]"
            }`}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleConfirmReset()}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-medium transition disabled:opacity-50 ${
              surface === "dark"
                ? "bg-white text-[#111111] hover:bg-[#F4F4F2]"
                : "bg-[#0A0A0A] text-white hover:bg-[#222222]"
            }`}
          >
            <RefreshCw
              className={`h-4 w-4 ${resetting ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {resetting ? "Resetting..." : "Confirm reset"}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
