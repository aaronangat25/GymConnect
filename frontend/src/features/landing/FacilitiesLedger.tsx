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
    <section id="about" className="bg-[#F4F4F2] py-20 text-[#111111] sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Asymmetric Split Header */}
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="text-xs font-normal text-[#5F5F5C]">(About IronPulse)</p>
            <h2 className="mt-4 text-3xl font-medium leading-[1.08] tracking-[-0.03em] text-[#111111] sm:text-5xl">
              The only true{" "}
              <span className="font-editorial">multi-branch training system.</span>
            </h2>
          </div>

          <p className="text-sm leading-relaxed text-[#5F5F5C] lg:col-span-5 lg:pb-1">
            IronPulse pairs architectural training spaces with GymConnect—our unified operating
            layer for live occupancy, contactless QR turnstiles, coaching schedules, and counter
            inventory across Metro Manila and Cavite.
          </p>
        </div>

        {/* Hairline Divider + Spacious 3-Column Editorial Numbered Grid */}
        <div className="mt-14 grid gap-10 border-t border-[#E2E2DF] pt-12 md:grid-cols-3 md:gap-8 lg:gap-12">
          {PILLARS.map((item) => (
            <article key={item.number} className="flex flex-col justify-between">
              <div>
                <span className="font-editorial text-4xl leading-none text-[#111111]">
                  {item.number}
                </span>
                <h3 className="mt-6 text-xl font-medium tracking-[-0.02em] text-[#111111]">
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
          ))}
        </div>

        {/* Centered Editorial Statement with Inline Rounded Image Pill */}
        <div className="mt-24 border-t border-[#E2E2DF] pt-16 text-center sm:mt-28 sm:pt-20">
          <p className="text-xs font-normal text-[#5F5F5C]">(Our Standard)</p>
          <p className="mx-auto mt-6 max-w-4xl text-3xl font-medium leading-[1.22] tracking-[-0.03em] text-[#111111] sm:text-5xl">
            Built for athletes who want serious equipment
            <img
              src="/images/editorial-barbell.jpg"
              alt="Chalked hands gripping a knurled steel barbell in warm studio light"
              loading="lazy"
              className="mx-2.5 my-1 inline-block h-10 w-24 rounded-full object-cover align-middle shadow-sm sm:h-14 sm:w-36"
            />
            <span className="font-editorial">without front-desk friction.</span>
          </p>
        </div>
      </div>
    </section>
  );
}
