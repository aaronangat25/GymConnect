import { useState } from "react";

interface AccessStep {
  number: string;
  title: string;
  summary: string;
}

const ACCESS_STEPS: readonly AccessStep[] = [
  {
    number: "01",
    title: "Single-use 60s mobile QR",
    summary:
      "Open your member portal to mint a fresh cryptographic pass that expires after 60 seconds or a single gate read—no plastic keycards to replace or lend.",
  },
  {
    number: "02",
    title: "Instant branch & anti-passback check",
    summary:
      "Every scan verifies subscription status, single-branch vs. all-branch roaming scope, and replay protection inside an atomic database transaction in under a second.",
  },
  {
    number: "03",
    title: "Offline-resilient kiosk failover",
    summary:
      "If club fiber drops, the front-desk reader switches seamlessly to its signed member cache and queues entrance logs until connectivity returns.",
  },
] as const;

export function SmartAccessSection() {
  const [activeIndex, setActiveIndex] = useState<number>(0);

  return (
    <section id="smart-access" className="bg-[#0A0A0A] pb-24 pt-4 text-white sm:pb-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141414] lg:grid-cols-12">
          {/* Left: Interactive 3-Step Architecture */}
          <div className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-6 lg:p-12">
            <div>
              <p className="text-xs font-normal text-[#9E9E9E]">(Smart Access)</p>
              <h2 className="mt-4 text-3xl font-medium leading-[1.08] tracking-[-0.03em] text-white sm:text-4xl">
                Frictionless entry,{" "}
                <span className="font-editorial">engineered to stay online.</span>
              </h2>
            </div>

            <div className="mt-10 divide-y divide-white/[0.08] border-t border-white/[0.08]">
              {ACCESS_STEPS.map((step, index) => {
                const isActive = index === activeIndex;
                return (
                  <div key={step.number} className="py-5">
                    <button
                      type="button"
                      onClick={() => setActiveIndex(index)}
                      aria-expanded={isActive}
                      className="flex w-full min-h-11 items-baseline gap-5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]"
                    >
                      <span
                        className={`font-editorial text-3xl leading-none transition-colors ${
                          isActive ? "text-[#FF5A1F]" : "text-white/35"
                        }`}
                      >
                        {step.number}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span
                          className={`block text-base font-medium tracking-[-0.015em] transition-colors ${
                            isActive ? "text-white" : "text-white/65 hover:text-white"
                          }`}
                        >
                          {step.title}
                        </span>
                        {isActive ? (
                          <p className="mt-2.5 text-sm leading-relaxed text-[#9E9E9E]">
                            {step.summary}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Bespoke Dark Studio Speed Gate Render */}
          <div className="relative bg-[#0A0A0A] lg:col-span-6">
            <img
              src="/images/smart-access-gate.jpg"
              alt="Matte-black IronPulse smoked-glass QR turnstile gate with amber indicator light"
              loading="lazy"
              className="h-full min-h-[320px] w-full object-cover object-center"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
