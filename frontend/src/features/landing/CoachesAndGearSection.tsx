import {
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  Dumbbell,
  ShoppingBag,
} from "lucide-react";
import { type KeyboardEvent, useId } from "react";
import { Link } from "react-router-dom";

import { PillButton } from "../../components/PillButton";
import { RevealOnScroll } from "../../components/RevealOnScroll";
import { Tilt3DCard } from "../../components/Tilt3DCard";
import {
  formatClockTime,
  formatNutritionHighlights,
  formatPhp,
  formatSlotDate,
} from "../../lib/format";
import type {
  Branch,
  Coach,
  ProductCategory,
  ShopCatalogResponse,
} from "../../schemas/public";

export type CoachesAndGearTab = "coaches" | "shop";

export interface CoachesAndGearSectionProps {
  activeTab: CoachesAndGearTab;
  onTabChange: (tab: CoachesAndGearTab) => void;
  branches: Branch[];
  // Coaches tab props
  coaches: Coach[];
  coachesLoading: boolean;
  activeBranchFilter: string;
  onBranchFilterChange: (branchId: string) => void;
  onBookCoachAction: () => void;
  // Counter Shop tab props
  shopBranchId: string;
  onShopBranchChange: (branchId: string) => void;
  shopCategory: ProductCategory | "";
  onShopCategoryChange: (category: ProductCategory | "") => void;
  shopCatalog: ShopCatalogResponse | null;
  shopLoading: boolean;
}

const CATEGORY_TABS: readonly { value: ProductCategory | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "supplement", label: "Supplements" },
  { value: "apparel", label: "Apparel" },
  { value: "accessory", label: "Accessories" },
] as const;

export function CoachesAndGearSection({
  activeTab,
  onTabChange,
  branches,
  coaches,
  coachesLoading,
  activeBranchFilter,
  onBranchFilterChange,
  onBookCoachAction,
  shopBranchId,
  onShopBranchChange,
  shopCategory,
  onShopCategoryChange,
  shopCatalog,
  shopLoading,
}: CoachesAndGearSectionProps) {
  const coachesTabId = useId();
  const shopTabId = useId();
  const shopItems = shopCatalog?.items ?? [];

  function handlePrimaryTabKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      onTabChange(activeTab === "coaches" ? "shop" : "coaches");
    }
  }

  return (
    <section
      id="coaches"
      className="relative bg-[#0A0A0A] py-20 text-white sm:py-24"
    >
      {/* Anchor target for legacy #shop links */}
      <span id="shop" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-normal text-[#9E9E9E]">(Coaches &amp; Gear)</p>
            <RevealOnScroll variant="curtain">
              <h2 className="mt-4 font-sans text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl">
                Coaches &amp; counter gear.
              </h2>
            </RevealOnScroll>
          </div>

          {/* Primary Tab Switcher: Coaches vs Counter Shop */}
          <RevealOnScroll variant="fade-up" delayMs={80}>
            <div
              role="tablist"
              aria-label="Coaches and Counter Shop"
              onKeyDown={handlePrimaryTabKeyDown}
              className="inline-flex flex-nowrap self-start rounded-full border border-white/15 bg-[#141414] p-1 lg:self-auto"
            >
              <button
                type="button"
                id={coachesTabId}
                role="tab"
                aria-selected={activeTab === "coaches"}
                onClick={() => onTabChange("coaches")}
                className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-5 py-2 text-xs font-medium transition sm:text-sm ${
                  activeTab === "coaches"
                    ? "bg-white text-[#111111]"
                    : "text-white/75 hover:text-white"
                }`}
              >
                <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Coaches</span>
              </button>

              <button
                type="button"
                id={shopTabId}
                role="tab"
                aria-selected={activeTab === "shop"}
                onClick={() => onTabChange("shop")}
                className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-5 py-2 text-xs font-medium transition sm:text-sm ${
                  activeTab === "shop"
                    ? "bg-white text-[#111111]"
                    : "text-white/75 hover:text-white"
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Counter Shop</span>
              </button>
            </div>
          </RevealOnScroll>
        </div>

        {/* Tab Panel 1: Coaches */}
        {activeTab === "coaches" ? (
          <div
            role="tabpanel"
            aria-labelledby={coachesTabId}
            className="animate-panel-enter mt-10"
          >
            {/* Branch Filter Pills */}
            <div className="flex flex-col justify-between gap-4 border-t border-white/[0.08] pt-8 sm:flex-row sm:items-center">
              <p className="text-xs text-[#9E9E9E]">
                Certified branch specialists with live session calendars.
              </p>

              <div
                role="group"
                aria-label="Filter coaches by branch"
                className="flex flex-wrap gap-2"
              >
                <button
                  type="button"
                  onClick={() => onBranchFilterChange("")}
                  className={`min-h-11 rounded-full border px-4 py-2 text-xs font-medium transition ${
                    activeBranchFilter === ""
                      ? "border-white bg-white text-[#111111]"
                      : "border-white/15 bg-[#141414] text-white/75 hover:border-white/35 hover:text-white"
                  }`}
                >
                  All clubs
                </button>
                {branches.map((branch) => {
                  const isSelected = activeBranchFilter === branch.id;
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => onBranchFilterChange(branch.id)}
                      className={`min-h-11 rounded-full border px-4 py-2 text-xs font-medium transition ${
                        isSelected
                          ? "border-white bg-white text-[#111111]"
                          : "border-white/15 bg-[#141414] text-white/75 hover:border-white/35 hover:text-white"
                      }`}
                    >
                      {branch.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2-Column Coach Cards */}
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              {coachesLoading ? (
                [0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="h-72 rounded-2xl border border-white/[0.08] bg-[#141414] p-7"
                    aria-busy="true"
                  >
                    <div className="h-5 w-44 rounded-full bg-white/10" />
                    <div className="mt-4 h-3 w-full rounded-full bg-white/[0.06]" />
                    <div className="mt-2 h-3 w-4/5 rounded-full bg-white/[0.06]" />
                  </div>
                ))
              ) : coaches.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#141414] p-8 text-sm text-[#9E9E9E] md:col-span-2">
                  No coaches match this branch filter. Select &ldquo;All clubs&rdquo; to inspect
                  the full IronPulse coaching roster.
                </div>
              ) : (
                coaches.map((coach, idx) => (
                  <RevealOnScroll
                    key={coach.id}
                    variant="fade-up"
                    delayMs={Math.min(idx, 5) * 65}
                    className="h-full"
                  >
                    <Tilt3DCard
                      maxTiltDeg={4.5}
                      sheenTone="dark"
                      className="h-full rounded-2xl"
                    >
                    <article className="flex h-full flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#141414] p-7 transition hover:border-white/20 sm:p-8">
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <h3 className="font-sans text-xl font-medium tracking-[-0.02em] text-white">
                              {coach.full_name}
                            </h3>
                            <p className="mt-1 text-sm text-[#9E9E9E]">{coach.specialty}</p>
                          </div>
                          <div className="text-left sm:text-right">
                            <p className="text-lg font-medium text-white tabular-nums">
                              {formatPhp(coach.hourly_rate_php)}
                            </p>
                            <p className="text-xs text-[#9E9E9E]">per session</p>
                          </div>
                        </div>

                        {coach.bio ? (
                          <p className="mt-4 text-sm leading-relaxed text-[#9E9E9E]">{coach.bio}</p>
                        ) : null}

                        <div className="mt-5 flex flex-wrap gap-2">
                          {coach.certifications ? (
                            <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/80">
                              {coach.certifications}
                            </span>
                          ) : null}
                          {coach.branches.map((branch) => (
                            <span
                              key={branch.id}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                                branch.is_primary
                                  ? "border-white/30 bg-white/[0.06] text-white"
                                  : "border-white/15 text-white/75"
                              }`}
                            >
                              {branch.is_primary ? (
                                <span
                                  className="h-1.5 w-1.5 rounded-full bg-[#FF5A1F]"
                                  aria-hidden="true"
                                />
                              ) : null}
                              {branch.name}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-7 flex flex-col justify-between gap-4 border-t border-white/[0.08] pt-5 sm:flex-row sm:items-center">
                        <div className="flex items-start gap-2.5">
                          <CalendarClock
                            className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]"
                            aria-hidden="true"
                          />
                          <div className="text-xs">
                            <p className="text-[#9E9E9E] tabular-nums">
                              Next open slot ({coach.upcoming_open_slots_count} available)
                            </p>
                            {coach.next_open_slot ? (
                              <p className="mt-0.5 text-white tabular-nums">
                                {formatSlotDate(coach.next_open_slot.session_date)} ·{" "}
                                {formatClockTime(coach.next_open_slot.start_time)} –{" "}
                                {formatClockTime(coach.next_open_slot.end_time)}
                              </p>
                            ) : (
                              <p className="mt-0.5 text-white/70">View calendar in portal</p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0">
                          <PillButton variant="light" onClick={onBookCoachAction}>
                            Book session
                          </PillButton>
                        </div>
                      </div>
                    </article>
                    </Tilt3DCard>
                  </RevealOnScroll>
                ))
              )}
            </div>
          </div>
        ) : (
          /* Tab Panel 2: Counter Shop */
          <div
            role="tabpanel"
            aria-labelledby={shopTabId}
            className="animate-panel-enter mt-10"
          >
            <div className="flex flex-col justify-between gap-4 border-t border-white/[0.08] pt-8 lg:flex-row lg:items-center">
              <div>
                <p className="text-xs text-[#9E9E9E]">
                  Supplements &amp; lifting gear verified live by branch counter.
                </p>
                {shopCatalog ? (
                  <p className="mt-1.5 text-xs text-[#9E9E9E] tabular-nums">
                    Showing live stock at{" "}
                    <span className="font-medium text-white">{shopCatalog.branch_name}</span> ·{" "}
                    {shopItems.length} {shopItems.length === 1 ? "item" : "items"}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <label htmlFor="shop-branch-select" className="sr-only">
                  Select branch counter
                </label>
                <select
                  id="shop-branch-select"
                  value={shopBranchId}
                  onChange={(e) => onShopBranchChange(e.target.value)}
                  className="min-h-11 rounded-full border border-white/15 bg-[#141414] px-4 py-2 text-xs font-medium text-white focus:border-white/40 focus:outline-none"
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>

                <Link
                  to={
                    shopBranchId
                      ? `/shop?branch_id=${encodeURIComponent(shopBranchId)}`
                      : "/shop"
                  }
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#FF5A1F] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#E64B12]"
                >
                  Order for Pickup
                </Link>

                <div
                  role="group"
                  aria-label="Filter counter catalog by category"
                  className="flex flex-wrap gap-1.5 sm:flex-nowrap"
                >
                  {CATEGORY_TABS.map((tab) => {
                    const active = shopCategory === tab.value;
                    return (
                      <button
                        key={tab.label}
                        type="button"
                        onClick={() => onShopCategoryChange(tab.value)}
                        className={`min-h-11 shrink-0 rounded-full border px-4 py-2 text-xs font-medium transition ${
                          active
                            ? "border-white bg-white text-[#111111]"
                            : "border-white/15 bg-[#141414] text-white/75 hover:border-white/35 hover:text-white"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {shopLoading ? (
                [0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="h-56 rounded-2xl border border-white/[0.08] bg-[#141414] p-6"
                    aria-busy="true"
                  >
                    <div className="h-3 w-20 rounded-full bg-white/10" />
                    <div className="mt-4 h-5 w-44 rounded-full bg-white/10" />
                    <div className="mt-6 h-10 w-full rounded-xl bg-white/[0.05]" />
                  </div>
                ))
              ) : shopItems.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#141414] p-8 text-sm text-[#9E9E9E] sm:col-span-2 lg:col-span-3">
                  No items available for this branch and category. Try selecting &ldquo;All&rdquo;.
                </div>
              ) : (
                shopItems.map((product, idx) => {
                  const nutrition = formatNutritionHighlights(product.nutrition_facts);
                  const outOfStock = product.stock_qty <= 0;
                  const lowStock = !outOfStock && product.is_low_stock;

                  return (
                    <RevealOnScroll
                      key={product.id}
                      variant="fade-up"
                      delayMs={Math.min(idx, 5) * 55}
                      className="h-full"
                    >
                      <Tilt3DCard
                        maxTiltDeg={4.5}
                        sheenTone="dark"
                        className="h-full rounded-2xl"
                      >
                      <article className="flex h-full flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#141414] p-6 transition hover:border-white/20">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs capitalize text-[#9E9E9E]">
                              {product.category}
                            </span>
                            {outOfStock ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
                                <Ban className="h-3 w-3" aria-hidden="true" />
                                Out of stock
                              </span>
                            ) : lowStock ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#FF5A1F]/40 bg-[#FF5A1F]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#FF8A5C] tabular-nums">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                Low stock ({product.stock_qty})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/80 tabular-nums">
                                <CheckCircle2
                                  className="h-3 w-3 text-white/60"
                                  aria-hidden="true"
                                />
                                {product.stock_qty} in stock
                              </span>
                            )}
                          </div>

                          <h3 className="mt-3 font-sans text-lg font-medium tracking-[-0.02em] text-white">
                            {product.name}
                          </h3>
                          {product.variant_label ? (
                            <p className="mt-0.5 text-xs text-[#9E9E9E]">{product.variant_label}</p>
                          ) : null}

                          {product.description ? (
                            <p className="mt-3 text-xs leading-relaxed text-[#9E9E9E]">
                              {product.description}
                            </p>
                          ) : null}

                          {nutrition.length > 0 ? (
                            <div className="mt-4 flex flex-wrap gap-1.5">
                              {nutrition.map((fact) => (
                                <span
                                  key={fact}
                                  className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] text-white/75"
                                >
                                  {fact}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>

                        <div className="mt-6 flex items-baseline justify-between border-t border-white/[0.08] pt-4">
                          <span className="text-lg font-semibold text-white tabular-nums">
                            {formatPhp(product.price_php)}
                          </span>
                          <span className="text-xs text-[#9E9E9E]">Counter pickup</span>
                        </div>
                      </article>
                      </Tilt3DCard>
                    </RevealOnScroll>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
