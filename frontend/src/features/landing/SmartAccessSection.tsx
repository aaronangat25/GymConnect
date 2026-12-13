import { QrCode, RotateCw, ShieldCheck, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { RevealOnScroll } from "../../components/RevealOnScroll";
import { Tilt3DCard } from "../../components/Tilt3DCard";
import { getPrefersReducedMotion, usePrefersReducedMotion } from "../../lib/motion";

interface AccessStep {
  number: string;
  title: string;
  summary: string;
  badge: string;
}

const ACCESS_STEPS: readonly AccessStep[] = [
  {
    number: "01",
    title: "Single-use 60s mobile QR",
    summary:
      "Open your member portal to mint a fresh cryptographic pass that expires after 60 seconds or a single gate read—no plastic keycards to replace or lend.",
    badge: "60s TTL · Single-use",
  },
  {
    number: "02",
    title: "Instant branch & anti-passback check",
    summary:
      "Every scan verifies subscription status, single-branch vs. all-branch roaming scope, and replay protection inside an atomic database transaction in under a second.",
    badge: "Atomic lock · < 1s",
  },
  {
    number: "03",
    title: "Offline-resilient kiosk failover",
    summary:
      "If club fiber drops, the front-desk reader switches seamlessly to its signed member cache and queues entrance logs until connectivity returns.",
    badge: "Signed cache · Queued sync",
  },
] as const;

const QR_MATRIX: readonly number[] = [
  1, 1, 1, 0, 1, 1, 1,
  1, 0, 1, 1, 1, 0, 1,
  1, 1, 1, 0, 1, 1, 1,
  0, 1, 0, 1, 0, 1, 0,
  1, 1, 1, 1, 0, 1, 1,
  1, 0, 1, 0, 1, 0, 1,
  1, 1, 1, 0, 1, 1, 1,
];

export function SmartAccessSection() {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number>(58);
  const reducedMotion = usePrefersReducedMotion();
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const [imageRevealed, setImageRevealed] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return getPrefersReducedMotion() || typeof IntersectionObserver === "undefined";
  });

  useEffect(() => {
    if (reducedMotion || imageRevealed) {
      setImageRevealed(true);
      return;
    }

    const node = showcaseRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setImageRevealed(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setImageRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.15 },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [reducedMotion, imageRevealed]);

  useEffect(() => {
    if (reducedMotion) {
      setCountdown(60);
      return;
    }

    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 60 : prev - 1));
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [reducedMotion]);

  const activeStep = ACCESS_STEPS[activeIndex] ?? ACCESS_STEPS[0];

  return (
    <section id="smart-access" className="bg-[#0A0A0A] pb-24 pt-2 text-white sm:pb-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <RevealOnScroll variant="scale-in">
          <div className="grid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141414] lg:grid-cols-12">
            {/* Left: Interactive 3-Step Architecture */}
            <div className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-6 lg:p-12">
              <div>
                <p className="text-xs font-normal text-[#9E9E9E]">(Smart Access)</p>
                <RevealOnScroll variant="curtain">
                  <h2 className="mt-4 font-sans text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-4xl">
                    Frictionless entry, engineered to stay online.
                  </h2>
                </RevealOnScroll>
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
                        className="group flex min-h-11 w-full items-baseline gap-5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]"
                      >
                        <span
                          className={`font-editorial text-3xl leading-none transition-colors duration-300 ${
                            isActive
                              ? "text-[#FF5A1F]"
                              : "text-white/35 group-hover:text-white/60"
                          }`}
                        >
                          {step.number}
                        </span>
                        <div className="min-w-0 flex-1">
                          <span
                            className={`block font-sans text-base font-medium tracking-[-0.015em] transition-colors duration-200 ${
                              isActive ? "text-white" : "text-white/65 group-hover:text-white"
                            }`}
                          >
                            {step.title}
                          </span>
                          {isActive ? (
                            <p className="animate-panel-enter mt-2.5 text-sm leading-relaxed text-[#9E9E9E]">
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

            {/* Right: Tactile 3D Interactive Mobile Pass & Turnstile Showcase */}
            <div
              ref={showcaseRef}
              className="relative flex min-h-[430px] items-center justify-center overflow-hidden bg-[#0A0A0A] p-6 sm:p-10 lg:col-span-6"
            >
              <img
                src="/images/smart-access-gate.jpg"
                alt="Matte-black IronPulse smoked-glass QR turnstile gate with amber indicator light"
                loading="lazy"
                className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-[transform,opacity] duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  imageRevealed || reducedMotion
                    ? "scale-100 opacity-55"
                    : "scale-105 opacity-0"
                }`}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/90 via-[#0A0A0A]/45 to-[#0A0A0A]/70"
              />

              <RevealOnScroll
                variant="fade-up"
                delayMs={120}
                className="relative z-10 w-full max-w-[340px]"
              >
                <Tilt3DCard
                  maxTiltDeg={8}
                  sheenTone="dark"
                  className="w-full rounded-2xl"
                >
                <div className="perspective-1100">
                  <div
                    className={`preserve-3d relative grid transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      flipped ? "rotate-y-180" : ""
                    }`}
                  >
                    {/* Front Face: Live 60s Cryptographic Mobile Pass */}
                    <div
                      aria-hidden={flipped}
                      className={`backface-hidden col-start-1 row-start-1 flex flex-col justify-between rounded-2xl border border-white/15 bg-[#111111]/90 p-6 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.65)] ${
                        flipped ? "pointer-events-none invisible" : "visible"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
                        <div className="flex items-center gap-2">
                          <QrCode className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                          <span className="text-xs font-medium text-white">
                            IronPulse Mobile Pass
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A1F]/40 bg-[#FF5A1F]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#FF8A5C] tabular-nums">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#FF5A1F]" aria-hidden="true" />
                          {countdown}s
                        </span>
                      </div>

                      <div className="my-5 flex items-center gap-4">
                        <div
                          aria-label="Sample 60-second single-use QR matrix"
                          className="grid shrink-0 grid-cols-7 gap-1 rounded-xl bg-white p-2.5 shadow-inner"
                        >
                          {QR_MATRIX.map((cell, idx) => (
                            <span
                              key={idx}
                              className={`h-2.5 w-2.5 rounded-[1.5px] ${
                                cell === 1 ? "bg-[#0A0A0A]" : "bg-transparent"
                              }`}
                            />
                          ))}
                        </div>

                        <div className="min-w-0">
                          <p className="text-[11px] uppercase tracking-[0.06em] text-[#9E9E9E]">
                            Active Member
                          </p>
                          <p className="mt-0.5 truncate text-sm font-medium text-white">
                            Alex Rivera
                          </p>
                          <p className="mt-1 text-xs text-[#9E9E9E]">All-Branch Pro</p>
                          <p className="mt-2.5 inline-flex items-center rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-medium text-white/85">
                            {activeStep?.badge}
                          </p>
                        </div>
                      </div>

                      {/* Live 60s expiry progress bar */}
                      <div className="space-y-3 border-t border-white/[0.08] pt-4">
                        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            style={{ width: `${Math.round((countdown / 60) * 100)}%` }}
                            className="h-full rounded-full bg-[#FF5A1F] transition-[width] duration-700 ease-linear"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#9E9E9E] tabular-nums">
                            Step {activeStep?.number} · Turnstile Ready
                          </span>
                          <button
                            type="button"
                            onClick={() => setFlipped(true)}
                            tabIndex={flipped ? -1 : 0}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3.5 text-xs font-medium text-white transition hover:border-white/35 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]"
                          >
                            <RotateCw className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                            Gate specs
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Back Face: Cryptographic Gate & Failover Telemetry */}
                    <div
                      aria-hidden={!flipped}
                      className={`backface-hidden rotate-y-180 col-start-1 row-start-1 flex flex-col justify-between rounded-2xl border border-white/15 bg-[#111111]/95 p-6 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.65)] ${
                        flipped ? "visible" : "pointer-events-none invisible"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                          <span className="text-xs font-medium text-white">
                            Turnstile Verification
                          </span>
                        </div>
                        <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[10px] font-medium text-white/80">
                          Step {activeStep?.number}
                        </span>
                      </div>

                      <dl className="my-5 space-y-3 text-xs">
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                          <dt className="text-[#9E9E9E]">Token policy</dt>
                          <dd className="font-medium text-white tabular-nums">60s · Single-use</dd>
                        </div>
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                          <dt className="text-[#9E9E9E]">Concurrency lock</dt>
                          <dd className="font-medium text-white">Atomic transaction</dd>
                        </div>
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                          <dt className="text-[#9E9E9E]">Branch roaming</dt>
                          <dd className="font-medium text-white">Scope-enforced</dd>
                        </div>
                        <div className="flex items-center justify-between">
                          <dt className="inline-flex items-center gap-1.5 text-[#9E9E9E]">
                            <WifiOff className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                            Offline failover
                          </dt>
                          <dd className="font-medium text-white">Signed kiosk cache</dd>
                        </div>
                      </dl>

                      <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
                        <span className="text-[11px] text-[#9E9E9E]">Audit-logged access</span>
                        <button
                          type="button"
                          onClick={() => setFlipped(false)}
                          tabIndex={flipped ? 0 : -1}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-medium text-[#111111] transition hover:bg-[#F4F4F2] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]"
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Show QR pass
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                </Tilt3DCard>
              </RevealOnScroll>
            </div>
          </div>
        </RevealOnScroll>
      </div>
    </section>
  );
}
