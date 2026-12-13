import { ArrowUpRight, Clock, MapPin } from "lucide-react";

import { CountUpNumber } from "../../components/CountUpNumber";
import { PillButton } from "../../components/PillButton";
import { RevealOnScroll } from "../../components/RevealOnScroll";
import { formatBranchHours } from "../../lib/format";
import type { Branch } from "../../schemas/public";
import { BranchMap } from "./BranchMap";

export interface BranchLocatorSectionProps {
  branches: Branch[];
  loading: boolean;
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => void;
  onSyncBranchFilters: (branchId: string) => void;
  onJoinClub: () => void;
}

export function BranchLocatorSection({
  branches,
  loading,
  selectedBranchId,
  onSelectBranch,
  onSyncBranchFilters,
  onJoinClub,
}: BranchLocatorSectionProps) {
  return (
    <section id="locations" className="bg-[#0A0A0A] py-20 text-white sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Split Header */}
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-normal text-[#9E9E9E]">(Locations)</p>
            <RevealOnScroll variant="curtain">
              <h2 className="mt-4 font-sans text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl">
                Four clubs, one seamless pass.
              </h2>
            </RevealOnScroll>
          </div>

          <RevealOnScroll variant="fade-up" delayMs={80} className="shrink-0">
            <PillButton variant="accent" onClick={onJoinClub}>
              Join a club
            </PillButton>
          </RevealOnScroll>
        </div>

        {/* Single Cohesive Rounded Charcoal Container */}
        <RevealOnScroll variant="scale-in" delayMs={100}>
          <div className="mt-12 grid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141414] lg:grid-cols-12">
            {/* Left: Clean Interactive Branch List */}
            <div className="flex flex-col divide-y divide-white/[0.08] border-b border-white/[0.08] lg:col-span-5 lg:border-b-0 lg:border-r">
              {loading && branches.length === 0 ? (
                [0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="space-y-3 p-6" aria-busy="true">
                    <div className="h-4 w-36 rounded-full bg-white/10" />
                    <div className="h-3 w-52 rounded-full bg-white/[0.06]" />
                    <div className="h-3 w-28 rounded-full bg-white/[0.06]" />
                  </div>
                ))
              ) : branches.length === 0 ? (
                <div className="p-8 text-sm text-[#9E9E9E]">
                  Club locations are syncing. Start the API server to load live floor counts.
                </div>
              ) : (
                branches.map((branch) => {
                  const isSelected = branch.id === selectedBranchId;
                  return (
                    <article
                      key={branch.id}
                      className={`transition-colors ${
                        isSelected ? "bg-white/[0.05]" : "hover:bg-white/[0.025]"
                      }`}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectBranch(branch.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectBranch(branch.id);
                          }
                        }}
                        className="cursor-pointer p-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF5A1F]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
                              {isSelected ? (
                                <span
                                  className="animate-pulse-live absolute inset-0 rounded-full bg-[#FF5A1F]"
                                  aria-hidden="true"
                                />
                              ) : null}
                              <span
                                className={`relative h-2 w-2 rounded-full transition-colors ${
                                  isSelected ? "bg-[#FF5A1F]" : "bg-white/25"
                                }`}
                                aria-hidden="true"
                              />
                            </span>
                            <h3 className="font-sans text-base font-medium tracking-[-0.015em] text-white">
                              {branch.name}
                            </h3>
                          </div>

                          {branch.opening_hours.is_24_7 ? (
                            <span className="rounded-full border border-white/20 px-2.5 py-0.5 text-[11px] font-medium text-white">
                              24/7
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-[#9E9E9E]">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {formatBranchHours(branch.opening_hours)}
                            </span>
                          )}
                        </div>

                        <p className="mt-2.5 flex items-start gap-1.5 pl-5 text-xs leading-relaxed text-[#9E9E9E]">
                          <MapPin
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/40"
                            aria-hidden="true"
                          />
                          <span>
                            {branch.address}, {branch.city}
                          </span>
                        </p>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pl-5">
                          <span className="inline-flex items-center gap-2 text-xs text-white/85 tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                                <span className="animate-pulse-live absolute inset-0 rounded-full bg-[#FF5A1F]" />
                                <span className="relative h-1.5 w-1.5 rounded-full bg-[#FF5A1F]" />
                              </span>
                              <span className="text-[10px] font-semibold tracking-[0.06em] text-[#FF8A5C] uppercase">
                                Live
                              </span>
                            </span>
                            <span>
                              <CountUpNumber value={branch.inside_count} durationMs={650} /> /{" "}
                              <CountUpNumber value={branch.max_capacity} durationMs={650} /> on floor
                            </span>
                            <span className="text-white/25">·</span>
                            <span>
                              <CountUpNumber value={branch.coach_count} durationMs={550} />{" "}
                              {branch.coach_count === 1 ? "coach" : "coaches"}
                            </span>
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSyncBranchFilters(branch.id);
                            }}
                            className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-white/80 transition hover:text-[#FF5A1F]"
                          >
                            Coaches &amp; gear
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Right: Monochrome Dark Leaflet Map */}
            <div className="lg:col-span-7">
              <BranchMap
                branches={branches}
                selectedBranchId={selectedBranchId}
                onSelectBranch={onSelectBranch}
              />
            </div>
          </div>
        </RevealOnScroll>
      </div>
    </section>
  );
}
