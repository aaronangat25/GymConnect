import { RevealOnScroll } from "../../components/RevealOnScroll";

interface PillarItem {
  number: string;
  title: string;
  description: string;
  detail: string;
}

const PILLARS: readonly PillarItem[] = [
  {
    number: "01",
    title: "Calibrated strength floors",
    description:
      "Competition power racks, IPF-calibrated steel plates, deadlift platforms, and open conditioning turf arranged with generous spacing so peak hours never stall a session.",
    detail: "Bacoor, Alabang, Makati & 24/7 BGC",
  },
  {
    number: "02",
    title: "1-on-1 personal coaching",
    description:
      "Train directly with branch-assigned strength, hypertrophy, and mobility specialists. Book against live open slots and review structured progress notes after every session.",
    detail: "Live slot calendar & progress logs",
  },
  {
    number: "03",
    title: "Counter pickup & recovery",
    description:
      "Verify live stock before you arrive, reserve whey isolates or lifting gear online, and collect at the front counter alongside private showers and mobility zones.",
    detail: "Branch-verified stock & private suites",
  },
] as const;

export function FacilitiesLedger() {
  return (
    <section id="about" className="bg-[#F4F4F2] py-20 text-[#111111] sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Asymmetric Split Header */}
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="text-xs font-normal text-[#5F5F5C]">(About IronPulse)</p>
            <RevealOnScroll variant="curtain">
              <h2 className="mt-4 font-sans text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#111111] sm:text-5xl">
                The only true multi-branch training system.
              </h2>
            </RevealOnScroll>
          </div>

          <RevealOnScroll variant="fade-up" delayMs={90} className="lg:col-span-5 lg:pb-1">
            <p className="text-sm leading-relaxed text-[#5F5F5C]">
              IronPulse pairs architectural training spaces with GymConnect—our unified operating
              layer for live occupancy, contactless QR speed gates, coaching schedules, and counter
              inventory across Metro Manila and Cavite.
            </p>
          </RevealOnScroll>
        </div>

        {/* Hairline Divider + Spacious 3-Column Editorial Numbered Grid */}
        <div className="mt-14 grid gap-10 border-t border-[#E2E2DF] pt-12 md:grid-cols-3 md:gap-8 lg:gap-12">
          {PILLARS.map((item, idx) => (
            <RevealOnScroll
              key={item.number}
              variant="fade-up"
              delayMs={idx * 90}
              className="h-full"
            >
              <article className="flex h-full flex-col justify-between">
                <div>
                  <span className="font-editorial text-4xl leading-none text-[#111111]">
                    {item.number}
                  </span>
                  <h3 className="mt-6 font-sans text-xl font-medium tracking-[-0.02em] text-[#111111]">
                    {item.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#5F5F5C]">
                    {item.description}
                  </p>
                </div>
                <p className="mt-6 border-t border-[#E2E2DF] pt-4 text-xs text-[#5F5F5C]">
                  {item.detail}
                </p>
              </article>
            </RevealOnScroll>
          ))}
        </div>
      </div>
    </section>
  );
}
