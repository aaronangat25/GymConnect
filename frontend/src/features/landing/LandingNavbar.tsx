import { ArrowUpRight, KeyRound, LogOut, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import { getRoleHomePath, getRoleLabel } from "../../lib/format";
import { usePrefersReducedMotion } from "../../lib/motion";

export interface LandingNavbarProps {
  onOpenSignIn: (showDemo?: boolean) => void;
  onOpenJoin: () => void;
  onOpenResetDemo: () => void;
}

const NAV_LINKS = [
  { href: "#about", label: "About", index: "01" },
  { href: "#locations", label: "Locations", index: "02" },
  { href: "#smart-access", label: "Smart Access", index: "03" },
  { href: "#plans", label: "Membership", index: "04" },
  { href: "#coaches", label: "Coaches & Gear", index: "05" },
  { href: "#contact", label: "Contact", index: "06" },
] as const;

export function LandingNavbar({
  onOpenSignIn,
  onOpenJoin,
  onOpenResetDemo,
}: LandingNavbarProps) {
  const { user, demoMode, logout } = useAuth();
  const navigate = useNavigate();
  const reducedMotion = usePrefersReducedMotion();
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);

  useEffect(() => {
    let rafId = 0;

    const updateScrollState = (): void => {
      rafId = 0;
      const scrollY = window.scrollY;
      const isScrolled = scrollY > 60;
      setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));

      if (!reducedMotion && progressBarRef.current) {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
        progressBarRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
    };

    const scheduleUpdate = (): void => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateScrollState);
    };

    updateScrollState();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    const onResize = (): void => {
      if (window.innerWidth >= 1024) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [drawerOpen]);

  async function handleLogout(): Promise<void> {
    setDrawerOpen(false);
    const logoutPromise = logout();
    navigate("/", { replace: true });
    await logoutPromise;
  }

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
          scrolled
            ? "border-b border-white/[0.08] bg-[#0A0A0A]/85 backdrop-blur-md"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          {/* Left: Minimalist Geometric Mark + Mixed-Case Wordmark */}
          <a
            href="#top"
            className="inline-flex min-h-11 shrink-0 items-center gap-2.5 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]"
          >
            <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
              <span className="h-4 w-[2.5px] rounded-full bg-white" />
              <span className="h-5 w-[2.5px] rounded-full bg-white" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
              IronPulse
            </span>
          </a>

          {/* Center (Desktop): Direct Inline Primary Section Navigation */}
          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3.5 text-xs font-medium tracking-[-0.01em] text-white/75 transition-colors hover:bg-white/[0.07] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Right: Auth / Workspace Actions + Mobile-Only Menu Trigger */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {user ? (
              <>
                <span className="hidden text-xs text-white/75 xl:inline">
                  {user.full_name}
                </span>
                <Link
                  to={getRoleHomePath(user.role)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#F4F4F2]"
                >
                  Workspace
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenSignIn(false)}
                  className="inline-flex min-h-11 items-center rounded-full px-3 py-2 text-xs font-medium text-white/85 transition hover:bg-white/10 hover:text-white sm:px-4"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={onOpenJoin}
                  className="inline-flex min-h-11 items-center rounded-full bg-[#FF5A1F] px-3.5 py-2 text-xs font-medium text-white shadow-[0_6px_18px_rgba(255,90,31,0.28)] transition hover:bg-[#E64B12] sm:px-4"
                >
                  Join club
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-expanded={drawerOpen}
              aria-controls="ironpulse-nav-drawer"
              aria-label="Open navigation menu"
              className="inline-flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-1.5 rounded-full border border-white/15 bg-[#141414]/70 text-white backdrop-blur-md transition hover:border-white/35 hover:bg-[#141414] lg:hidden"
            >
              <span className="h-[1.5px] w-4 bg-white" aria-hidden="true" />
              <span className="h-[1.5px] w-4 bg-white" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 60fps Compositor-Driven Top Scroll Progress Bar */}
        {!reducedMotion ? (
          <div
            ref={progressBarRef}
            aria-hidden="true"
            style={{ transform: "scaleX(0)" }}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-[#FF5A1F] will-change-transform"
          />
        ) : null}
      </header>

      {/* Slide-Over Obsidian Menu Drawer (Mobile & Tablet Only) */}
      {drawerOpen ? (
        <div
          id="ironpulse-nav-drawer"
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          <aside className="relative z-10 flex h-full w-full max-w-sm flex-col justify-between border-l border-white/[0.08] bg-[#0A0A0A] p-6 text-white shadow-2xl sm:p-8">
            <div>
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-5">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
                    <span className="h-4 w-[2.5px] rounded-full bg-white" />
                    <span className="h-5 w-[2.5px] rounded-full bg-white" />
                  </span>
                  <span className="text-sm font-semibold tracking-[-0.02em]">IronPulse</span>
                  <span className="text-xs text-[#9E9E9E]">· GymConnect</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 text-white/80 transition hover:border-white/35 hover:text-white"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <nav aria-label="Mobile sections" className="mt-6 divide-y divide-white/[0.08]">
                {NAV_LINKS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className="group flex min-h-12 items-baseline justify-between py-3 transition hover:text-white"
                  >
                    <span className="text-xl font-medium tracking-[-0.02em] text-white/85 group-hover:text-white">
                      {item.label}
                    </span>
                    <span className="font-editorial text-lg text-[#9E9E9E] group-hover:text-[#FF5A1F]">
                      {item.index}
                    </span>
                  </a>
                ))}
              </nav>
            </div>

            <div className="space-y-3 border-t border-white/[0.08] pt-6">
              {user ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#141414] p-4">
                  <p className="text-sm font-medium text-white">{user.full_name}</p>
                  <p className="mt-0.5 text-xs text-[#9E9E9E]">
                    {getRoleLabel(user.role)}
                    {user.branch_name ? ` · ${user.branch_name}` : ""}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <Link
                      to={getRoleHomePath(user.role)}
                      onClick={() => setDrawerOpen(false)}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-xs font-medium text-[#111111] transition hover:bg-[#F4F4F2]"
                    >
                      Open workspace
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-white/15 px-4 text-xs font-medium text-white/85 transition hover:border-white/35 hover:text-white"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onOpenSignIn(false);
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/15 px-4 text-xs font-medium text-white transition hover:border-white/35"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onOpenJoin();
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#FF5A1F] px-4 text-xs font-medium text-white shadow-[0_6px_18px_rgba(255,90,31,0.28)] transition hover:bg-[#E64B12]"
                  >
                    Join club
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenSignIn(true);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 text-xs text-[#9E9E9E] transition hover:text-white"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                  Demo accounts (6 roles)
                </button>

                {demoMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onOpenResetDemo();
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 text-xs text-[#9E9E9E] transition hover:text-[#FF5A1F]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset demo
                  </button>
                ) : null}
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
