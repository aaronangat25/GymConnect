import { Check } from "lucide-react";
import { type KeyboardEvent, useMemo, useState } from "react";

import { CountUpNumber } from "../../components/CountUpNumber";
import { PillButton } from "../../components/PillButton";
import { RevealOnScroll } from "../../components/RevealOnScroll";
import { Tilt3DCard } from "../../components/Tilt3DCard";
import { formatDurationLabel, formatPhp } from "../../lib/format";
import type { MembershipPlan } from "../../schemas/public";

const formatRoundedPhp = (amount: number): string => formatPhp(Math.round(amount));

export interface PlansSectionProps {
  plans: MembershipPlan[];
  loading: boolean;
  onSelectPlan: (plan: MembershipPlan) => void;
}

type PlanScopeTab = "single_branch" | "all_branches";

export function PlansSection({ plans, loading, onSelectPlan }: PlansSectionProps) {
  const [scopeTab, setScopeTab] = useState<PlanScopeTab>("single_branch");

  const walkInPlan = useMemo(
    () => plans.find((plan) => plan.is_walk_in) ?? null,
    [plans],
  );

  const recurringPlans = useMemo(() => {
    return plans
      .filter((plan) => !plan.is_walk_in && plan.access_scope === scopeTab)
      .sort((a, b) => a.duration_days - b.duration_days);
  }, [plans, scopeTab]);

  const monthlyBaseline = useMemo(() => {
    const monthly = recurringPlans.find((plan) => plan.duration_days === 30);
    return monthly ? monthly.price_php : null;
  }, [recurringPlans]);

  function computeSavings(plan: MembershipPlan): number | null {
    if (!monthlyBaseline || plan.duration_days <= 30) return null;
    const months = Math.max(1, Math.floor(plan.duration_days / 30));
    const expected = Math.round(monthlyBaseline * months);
    const diff = expected - plan.price_php;
    return diff > 0 ? diff : null;
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      setScopeTab((prev) => (prev === "single_branch" ? "all_branches" : "single_branch"));
    }
  }

  return (
    <section id="plans" className="bg-[#F4F4F2] py-20 text-[#111111] sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Header + Segmented Pill Toggle */}
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-normal text-[#5F5F5C]">(Membership)</p>
            <RevealOnScroll variant="curtain">
              <h2 className="mt-4 font-sans text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#111111] sm:text-5xl">
                Simple plans, transparent rates.
              </h2>
            </RevealOnScroll>
          </div>

          <RevealOnScroll variant="fade-up" delayMs={80}>
            <div
              role="tablist"
              aria-label="Membership access scope"
              onKeyDown={handleTabKeyDown}
              className="inline-flex flex-nowrap rounded-full border border-[#E2E2DF] bg-white p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scopeTab === "single_branch"}
                onClick={() => setScopeTab("single_branch")}
                className={`min-h-11 whitespace-nowrap rounded-full px-5 py-2 text-xs font-medium transition sm:text-sm ${
                  scopeTab === "single_branch"
                    ? "bg-[#0A0A0A] text-white"
                    : "text-[#5F5F5C] hover:text-[#111111]"
                }`}
              >
                Single-Branch
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scopeTab === "all_branches"}
                onClick={() => setScopeTab("all_branches")}
                className={`min-h-11 whitespace-nowrap rounded-full px-5 py-2 text-xs font-medium transition sm:text-sm ${
                  scopeTab === "all_branches"
                    ? "bg-[#0A0A0A] text-white"
                    : "text-[#5F5F5C] hover:text-[#111111]"
                }`}
              >
                All-Branch Pro
              </button>
            </div>
          </RevealOnScroll>
        </div>

        {/* Plans Grid */}
        <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {loading && recurringPlans.length === 0 ? (
            [0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-96 rounded-2xl border border-[#E6E6E2] bg-white p-8"
                aria-busy="true"
              >
                <div className="h-3 w-24 rounded-full bg-[#E2E2DF]" />
                <div className="mt-4 h-7 w-40 rounded-full bg-[#E2E2DF]" />
                <div className="mt-8 space-y-3">
                  <div className="h-3 w-full rounded-full bg-[#F4F4F2]" />
                  <div className="h-3 w-5/6 rounded-full bg-[#F4F4F2]" />
                  <div className="h-3 w-4/6 rounded-full bg-[#F4F4F2]" />
                </div>
              </div>
            ))
          ) : recurringPlans.length === 0 ? (
            <div className="rounded-2xl border border-[#E6E6E2] bg-white p-8 text-sm text-[#5F5F5C] md:col-span-2 lg:col-span-3">
              Membership rates are syncing. Ensure the FastAPI server is running to load live plans.
            </div>
          ) : (
            recurringPlans.map((plan, idx) => {
              const savings = computeSavings(plan);
              const perMonthRate = Math.round(
                plan.price_php / Math.max(1, Math.floor(plan.duration_days / 30)),
              );
              const isFeatured = plan.duration_days === 90 || plan.duration_days === 365;
              const isPrimaryPlan = plan.duration_days === 90;

              return (
                <RevealOnScroll
                  key={plan.id}
                  variant="fade-up"
                  delayMs={idx * 80}
                  className="h-full"
                >
                  <Tilt3DCard maxTiltDeg={4.5} sheenTone="light" className="h-full rounded-2xl">
                    <article
                      className={`flex h-full flex-col justify-between rounded-2xl border bg-white p-7 transition sm:p-8 ${
                        isFeatured
                          ? "border-[#111111]/30 shadow-[0_12px_36px_rgba(17,17,17,0.06)]"
                          : "border-[#E6E6E2] hover:border-[#111111]/20"
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-[#5F5F5C]">
                            {formatDurationLabel(plan.duration_days)}
                          </span>
                          {savings ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A1F]/10 px-3 py-1 text-xs font-medium text-[#FF5A1F] tabular-nums">
                              Save{" "}
                              <CountUpNumber
                                value={savings}
                                durationMs={650}
                                formatter={formatRoundedPhp}
                              />
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-4 font-sans text-xl font-medium tracking-[-0.02em] text-[#111111]">
                          {plan.name}
                        </h3>
                        {plan.description ? (
                          <p className="mt-2 text-xs leading-relaxed text-[#5F5F5C]">
                            {plan.description}
                          </p>
                        ) : null}

                        <div className="mt-6 flex items-baseline gap-2 border-y border-[#E2E2DF] py-5">
                          <span className="text-3xl font-semibold tracking-[-0.03em] text-[#111111] tabular-nums sm:text-4xl">
                            <CountUpNumber
                              value={plan.price_php}
                              durationMs={700}
                              formatter={formatRoundedPhp}
                            />
                          </span>
                          <span className="text-xs text-[#5F5F5C] tabular-nums">
                            / {plan.duration_days} days
                          </span>
                          {plan.duration_days > 30 ? (
                            <span className="ml-auto text-xs text-[#5F5F5C] tabular-nums">
                              ~
                              <CountUpNumber
                                value={perMonthRate}
                                durationMs={650}
                                formatter={formatRoundedPhp}
                              />
                              /mo
                            </span>
                          ) : null}
                        </div>

                        <ul className="mt-6 space-y-3">
                          {plan.features.map((feature) => (
                            <li
                              key={feature}
                              className="flex items-start gap-2.5 text-sm text-[#111111]/85"
                            >
                              <Check
                                className="mt-0.5 h-4 w-4 shrink-0 text-[#111111]"
                                aria-hidden="true"
                              />
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-8 pt-2">
                        <PillButton
                          variant={isPrimaryPlan ? "accent" : "dark"}
                          onClick={() => onSelectPlan(plan)}
                          className="w-full justify-center sm:w-auto"
                        >
                          Select plan
                        </PillButton>
                      </div>
                    </article>
                  </Tilt3DCard>
                </RevealOnScroll>
              );
            })
          )}
        </div>

        {/* Sleek White One-Day Walk-In Pass Strip */}
        {walkInPlan ? (
          <RevealOnScroll variant="fade-up" delayMs={140}>
            <div className="mt-6 flex flex-col justify-between gap-5 rounded-2xl border border-[#E6E6E2] bg-white p-6 sm:p-8 md:flex-row md:items-center">
              <div className="max-w-xl">
                <p className="text-xs text-[#5F5F5C]">(Single Visit)</p>
                <h3 className="mt-1.5 font-sans text-xl font-medium tracking-[-0.02em] text-[#111111]">
                  {walkInPlan.name}
                </h3>
                <p className="mt-1.5 text-sm text-[#5F5F5C]">
                  {walkInPlan.description ??
                    "Full single-day floor and locker access at any IronPulse branch with instant QR speed gate entry."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-6 border-t border-[#E2E2DF] pt-5 md:border-t-0 md:pt-0">
                <div className="md:text-right">
                  <p className="text-2xl font-semibold tracking-[-0.03em] text-[#111111] tabular-nums">
                    <CountUpNumber
                      value={walkInPlan.price_php}
                      durationMs={600}
                      formatter={formatRoundedPhp}
                    />
                  </p>
                  <p className="text-xs text-[#5F5F5C]">Valid 1 day · Online or counter</p>
                </div>
                <PillButton variant="dark" onClick={() => onSelectPlan(walkInPlan)}>
                  Select walk-in
                </PillButton>
              </div>
            </div>
          </RevealOnScroll>
        ) : null}
      </div>
    </section>
  );
}
