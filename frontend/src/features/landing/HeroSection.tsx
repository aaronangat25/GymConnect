import { PillLink } from "../../components/PillButton";

const HERO_CALLOUTS = [
  "24/7 BGC Flagship",
  "60s Contactless QR",
  "Multi-Branch Roaming",
  "1-on-1 Coaching",
] as const;

export function HeroSection() {
  return (
    <section
      id="top"
      className="relative flex min-h-[92svh] w-full flex-col justify-between overflow-hidden bg-[#0A0A0A] text-white"
    >
      {/* Full-Bleed Art-Directed Hero Photograph */}
      <img
        src="/images/hero-club.jpg"
        alt="Sunlit architectural strength and conditioning floor at IronPulse Fitness"
        fetchPriority="high"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Natural Editorial Scrim for Crisp Typography */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-black/20 to-black/85"
        aria-hidden="true"
      />

      {/* Top Spacer + Upper-Middle Subtle 4-Column Spec Callout Strip */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pt-28 sm:px-8 sm:pt-32">
        <ul className="hidden grid-cols-4 gap-6 border-t border-white/15 pt-5 md:grid">
          {HERO_CALLOUTS.map((label) => (
            <li
              key={label}
              className="flex items-center justify-between text-xs font-normal tracking-[-0.01em] text-white/75"
            >
              <span>{label}</span>
              <span className="text-white/45" aria-hidden="true">
                +
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Lower-Third Staggered Editorial Display Lockup */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-12 pt-24 sm:px-8 sm:pb-16 lg:pb-20">
        <h1 className="text-5xl font-medium leading-[0.98] tracking-[-0.03em] text-white sm:text-7xl lg:text-[5.5rem]">
          <span className="block">A modern fitness</span>
          <span className="mt-1 block lg:pl-[18%] lg:text-right">
            club built for <span className="font-editorial">real work.</span>
          </span>
        </h1>

        <div className="mt-10 flex flex-col justify-between gap-6 border-t border-white/15 pt-6 sm:flex-row sm:items-end lg:mt-14">
          <p className="max-w-sm text-sm leading-relaxed text-white/80">
            Four calibrated strength floors across Bacoor, Alabang, Makati CBD, and 24/7 BGC High
            Street—connected by a single 60-second mobile pass and real-time club availability.
          </p>

          <div className="shrink-0">
            <PillLink variant="light" href="#plans">
              Explore memberships
            </PillLink>
          </div>
        </div>
      </div>
    </section>
  );
}
