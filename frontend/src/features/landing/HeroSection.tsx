import { type CSSProperties, useEffect, useRef } from "react";

import { PillLink } from "../../components/PillButton";
import { usePrefersReducedMotion } from "../../lib/motion";

const HERO_CALLOUTS = [
  "24/7 BGC Flagship",
  "60s Contactless QR",
  "Multi-Branch Roaming",
  "1-on-1 Coaching",
] as const;

interface HeroStaggerStyle extends CSSProperties {
  "--hero-delay": string;
}

function getStaggerStyle(delayMs: number): HeroStaggerStyle {
  return { "--hero-delay": `${delayMs}ms` };
}

export function HeroSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const copyLayerRef = useRef<HTMLDivElement | null>(null);
  const heroHeightRef = useRef<number>(800);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const sectionNode = sectionRef.current;
    const bgNode = bgImageRef.current;
    const copyNode = copyLayerRef.current;

    if (reducedMotion) {
      if (bgNode) {
        bgNode.style.transform = "";
      }
      if (copyNode) {
        copyNode.style.transform = "";
        copyNode.style.opacity = "";
      }
      return;
    }

    if (!sectionNode) return;

    heroHeightRef.current = Math.max(sectionNode.offsetHeight, window.innerHeight, 1);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        heroHeightRef.current = Math.max(entry.contentRect.height, 1);
      }
    });
    resizeObserver.observe(sectionNode);

    let rafId = 0;

    const applyParallax = (): void => {
      rafId = 0;
      const progress = Math.min(1, Math.max(0, window.scrollY / heroHeightRef.current));

      if (bgImageRef.current) {
        const translateY = progress * 44;
        const scale = 1 + progress * 0.09;
        bgImageRef.current.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      }

      if (copyLayerRef.current) {
        const copyOffset = progress * -22;
        const copyOpacity = 1 - progress * 0.45;
        copyLayerRef.current.style.transform = `translate3d(0, ${copyOffset.toFixed(2)}px, 0)`;
        copyLayerRef.current.style.opacity = copyOpacity.toFixed(3);
      }
    };

    const onScroll = (): void => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(applyParallax);
    };

    applyParallax();
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, [reducedMotion]);

  return (
    <section
      ref={sectionRef}
      id="top"
      className="relative flex min-h-[92svh] w-full flex-col justify-between overflow-hidden bg-[#0A0A0A] text-white"
    >
      {/* Full-Bleed Art-Directed Hero Photograph with Scroll Parallax */}
      <img
        ref={bgImageRef}
        src="/images/hero-club.jpg"
        alt="Sunlit architectural strength and conditioning floor at IronPulse Fitness"
        fetchPriority="high"
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center ${
          reducedMotion ? "" : "will-change-transform"
        }`}
      />

      {/* Base Editorial Scrim & Lower-Third Contrast Protection */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-black/30 to-black/90"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#0A0A0A]/90 via-[#0A0A0A]/45 to-transparent"
        aria-hidden="true"
      />

      {/* Top Spacer + Upper-Middle Subtle 4-Column Spec Callout Strip */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pt-28 sm:px-8 sm:pt-32">
        <ul className="hidden grid-cols-4 gap-6 border-t border-white/15 pt-5 md:grid">
          {HERO_CALLOUTS.map((label, idx) => (
            <li
              key={label}
              style={getStaggerStyle(60 + idx * 65)}
              className="hero-stagger flex items-center justify-between text-xs font-normal tracking-[-0.01em] text-white/80"
            >
              <span>{label}</span>
              <span className="text-[#FF5A1F]" aria-hidden="true">
                +
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Lower-Third Staggered Editorial Display Lockup */}
      <div
        ref={copyLayerRef}
        className={`relative z-10 mx-auto w-full max-w-7xl px-5 pb-12 pt-24 sm:px-8 sm:pb-16 lg:pb-20 ${
          reducedMotion ? "" : "will-change-transform"
        }`}
      >
        <h1 className="text-5xl font-medium leading-[0.98] tracking-[-0.03em] text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.65)] sm:text-7xl lg:text-[5.5rem]">
          <span style={getStaggerStyle(160)} className="hero-stagger block">
            A modern fitness
          </span>
          <span
            style={getStaggerStyle(260)}
            className="hero-stagger mt-1 block lg:pl-[18%] lg:text-right"
          >
            club built for <span className="font-editorial">real work.</span>
          </span>
        </h1>

        <div
          style={getStaggerStyle(360)}
          className="hero-stagger mt-10 flex flex-col justify-between gap-6 border-t border-white/15 pt-6 sm:flex-row sm:items-end lg:mt-14"
        >
          <p className="max-w-sm text-sm leading-relaxed text-white/85">
            Four calibrated strength floors across Bacoor, Alabang, Makati CBD, and 24/7 BGC High
            Street—connected by a single 60-second mobile pass and real-time club availability.
          </p>

          <div className="shrink-0">
            <PillLink variant="accent" href="#plans">
              Explore memberships
            </PillLink>
          </div>
        </div>
      </div>
    </section>
  );
}
