import {
  AlertCircle,
  Check,
  CreditCard,
  Info,
  Smartphone,
} from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";

import { ApiError } from "../../api/client";
import { subscribeMembership } from "../../api/portal";
import { ModalDialog } from "../../components/ModalDialog";
import { PillButton } from "../../components/PillButton";
import { formatDurationLabel, formatPhp } from "../../lib/format";
import {
  type OnlinePaymentMethod,
  type SubscribeResponse,
  subscribeFormSchema,
} from "../../schemas/portal";
import type { Branch, MembershipPlan } from "../../schemas/public";

export interface SubscribeCheckoutModalProps {
  open: boolean;
  plans: MembershipPlan[];
  branches: Branch[];
  initialPlanId?: string | null;
  defaultBranchId?: string | null;
  accessToken: string;
  hasActiveMembership: boolean;
  onClose: () => void;
  onCheckoutCreated: (
    checkout: SubscribeResponse,
    planName: string,
    branchName: string,
  ) => void;
}

type PlanScopeTab = "single_branch" | "all_branches" | "walk_in";

const PAYMENT_OPTIONS: readonly {
  id: OnlinePaymentMethod;
  label: string;
  hint: string;
}[] = [
  { id: "gcash", label: "GCash", hint: "Instant wallet confirmation" },
  { id: "maya", label: "Maya", hint: "E-wallet & QR checkout" },
  { id: "card", label: "Card", hint: "Visa / Mastercard debit or credit" },
];

export function SubscribeCheckoutModal({
  open,
  plans,
  branches,
  initialPlanId = null,
  defaultBranchId = null,
  accessToken,
  hasActiveMembership,
  onClose,
  onCheckoutCreated,
}: SubscribeCheckoutModalProps) {
  const [scopeTab, setScopeTab] = useState<PlanScopeTab>("single_branch");
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] =
    useState<OnlinePaymentMethod>("gcash");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);

    const matched = initialPlanId
      ? plans.find((plan) => plan.id === initialPlanId)
      : plans.find((plan) => !plan.is_walk_in);

    if (matched) {
      setSelectedPlanId(matched.id);
      setScopeTab(
        matched.is_walk_in
          ? "walk_in"
          : matched.access_scope === "all_branches"
            ? "all_branches"
            : "single_branch",
      );
    } else if (plans[0]) {
      setSelectedPlanId(plans[0].id);
    }

    if (defaultBranchId) {
      setSelectedBranchId(defaultBranchId);
    } else if (branches[0]) {
      setSelectedBranchId(branches[0].id);
    }
  }, [open, initialPlanId, defaultBranchId, plans, branches]);

  const filteredPlans = useMemo(() => {
    if (scopeTab === "walk_in") {
      return plans.filter((plan) => plan.is_walk_in);
    }
    return plans
      .filter((plan) => !plan.is_walk_in && plan.access_scope === scopeTab)
      .sort((a, b) => a.duration_days - b.duration_days);
  }, [plans, scopeTab]);

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.id === selectedBranchId) ?? null,
    [branches, selectedBranchId],
  );

  function handleTabChange(nextTab: PlanScopeTab): void {
    setScopeTab(nextTab);
    const nextList =
      nextTab === "walk_in"
        ? plans.filter((plan) => plan.is_walk_in)
        : plans.filter((plan) => !plan.is_walk_in && plan.access_scope === nextTab);
    if (nextList[0] && !nextList.some((plan) => plan.id === selectedPlanId)) {
      setSelectedPlanId(nextList[0].id);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);

    const parsed = subscribeFormSchema.safeParse({
      plan_id: selectedPlanId,
      home_branch_id: selectedBranchId,
      payment_method: paymentMethod,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Please review your plan selection.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const checkout = await subscribeMembership(accessToken, parsed.data);
      onCheckoutCreated(
        checkout,
        selectedPlan?.name ?? "IronPulse Membership",
        selectedBranch?.name ?? "IronPulse Branch",
      );
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to initialize subscription checkout.");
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
      eyebrow="(Online Membership Checkout)"
      title="Select your plan"
      editorialTitleSuffix="& pay online."
      subtitle="Choose your club tier, home branch, and preferred payment wallet. Renewals extend automatically from your current expiration date."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        {hasActiveMembership ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-3 text-xs text-[#111111]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]" aria-hidden="true" />
            <span>
              You already have an active membership. Completing this checkout will
              extend your validity seamlessly from your current end date.
            </span>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {/* Tier Scope Tabs */}
        <div>
          <span className="block text-xs font-medium text-[#5F5F5C]">
            1. Access Tier
          </span>
          <div
            role="tablist"
            aria-label="Membership tier category"
            className="mt-2 inline-flex flex-wrap rounded-full border border-[#E2E2DF] bg-[#F5F5F4] p-1"
          >
            {(
              [
                { id: "single_branch", label: "Single-Branch" },
                { id: "all_branches", label: "All-Branch Pro" },
                { id: "walk_in", label: "Walk-In Pass" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={scopeTab === tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`min-h-11 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                  scopeTab === tab.id
                    ? "bg-[#0A0A0A] text-white"
                    : "text-[#5F5F5C] hover:text-[#111111]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {filteredPlans.map((plan) => {
              const selected = plan.id === selectedPlanId;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={`flex min-h-24 flex-col justify-between rounded-2xl border p-4 text-left transition ${
                    selected
                      ? "border-[#111111] bg-[#F5F5F4] ring-1 ring-[#111111]"
                      : "border-[#E2E2DF] bg-white hover:border-[#111111]/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-[#111111]">
                        {plan.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#5F5F5C]">
                        {formatDurationLabel(plan.duration_days)}
                      </p>
                    </div>
                    {selected ? (
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-white">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-3 text-lg font-semibold text-[#111111] tabular-nums">
                    {formatPhp(plan.price_php)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Home Branch Selector */}
        <div>
          <label
            htmlFor="subscribe-home-branch"
            className="block text-xs font-medium text-[#5F5F5C]"
          >
            2. Home IronPulse Club
          </label>
          <select
            id="subscribe-home-branch"
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="mt-2 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
          >
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} ({branch.city})
              </option>
            ))}
          </select>
        </div>

        {/* Payment Method Selector */}
        <div>
          <span className="block text-xs font-medium text-[#5F5F5C]">
            3. Payment Method
          </span>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {PAYMENT_OPTIONS.map((option) => {
              const active = paymentMethod === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setPaymentMethod(option.id)}
                  className={`flex min-h-16 items-start gap-2.5 rounded-2xl border p-3.5 text-left transition ${
                    active
                      ? "border-[#111111] bg-[#F5F5F4] ring-1 ring-[#111111]"
                      : "border-[#E2E2DF] bg-white hover:border-[#111111]/40"
                  }`}
                >
                  {option.id === "card" ? (
                    <CreditCard
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Smartphone
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <p className="text-sm font-medium text-[#111111]">
                      {option.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5F5F5C]">
                      {option.hint}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E2DF] pt-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">Checkout total</p>
            <p className="text-xl font-semibold text-[#111111] tabular-nums">
              {selectedPlan ? formatPhp(selectedPlan.price_php, true) : "₱0.00"}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#E2E2DF] px-5 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#F5F5F4] disabled:opacity-50"
            >
              Cancel
            </button>
            <PillButton type="submit" variant="dark" disabled={submitting}>
              {submitting ? "Creating checkout..." : "Continue to payment"}
            </PillButton>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
