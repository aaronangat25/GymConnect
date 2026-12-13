import { CalendarClock } from "lucide-react";

import { PillButton } from "../../components/PillButton";
import { formatClockTime, formatPhp, formatSlotDate } from "../../lib/format";
import type { Branch, Coach } from "../../schemas/public";

export interface CoachesSectionProps {
  branches: Branch[];
  coaches: Coach[];
  loading: boolean;
  activeBranchFilter: string;
  onBranchFilterChange: (branchId: string) => void;
  onBookCoachAction: () => void;
}

export function CoachesSection({
  branches,
  coaches,
  loading,
  activeBranchFilter,
  onBranchFilterChange,
  onBookCoachAction,
}: CoachesSectionProps) {
  return (
    <section id="coaches" className="bg-[#0A0A0A] pt-20 pb-14 text-white sm:pt-28 sm:pb-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-normal text-[#9E9E9E]">(Coaches &amp; Gear)</p>
            <h2 className="mt-4 text-3xl font-medium leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl">
              Certified specialists,{" "}
              <span className="font-editorial">live branch availability.</span>
            </h2>
          </div>

          {/* Branch Filter Pill Tabs */}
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

        {/* Clean 2-Column Charcoal Cards */}
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {loading ? (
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
              No coaches match this branch filter. Select &ldquo;All clubs&rdquo; to inspect the
              full IronPulse coaching roster.
            </div>
          ) : (
            coaches.map((coach) => (
              <article
                key={coach.id}
                className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#141414] p-7 transition hover:border-white/20 sm:p-8"
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="text-xl font-medium tracking-[-0.02em] text-white">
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

                  {/* Outlined Pill Badges */}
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

                {/* Next Open Slot + CTA */}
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
            ))
          )}
        </div>
      </div>
    </section>
  );
}
