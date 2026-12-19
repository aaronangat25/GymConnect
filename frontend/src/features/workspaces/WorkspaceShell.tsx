import {
  ArrowLeft,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { DemoResetModal } from "../../components/DemoUtilityBar";
import { useAuth } from "../../context/AuthContext";
import { getRoleLabel } from "../../lib/format";

export interface WorkspaceNavItem {
  id: string;
  label: string;
  phase: string;
  active?: boolean;
  badge?: number;
}

export interface WorkspaceRoadmapModule {
  phase: string;
  title: string;
  endpointHint: string;
  description: string;
  statusLabel: string;
}

export interface WorkspaceKpiCard {
  label: string;
  value: string;
  detail: string;
}

export interface WorkspaceShellProps {
  workspaceTitle: string;
  workspaceCode: string;
  subtitle: string;
  navItems: readonly WorkspaceNavItem[];
  activeNavId?: string;
  onSelectNav?: (id: string) => void;
  showSessionBanner?: boolean;
  kpis?: readonly WorkspaceKpiCard[];
  roadmapModules?: readonly WorkspaceRoadmapModule[];
  extraContent?: ReactNode;
}

export function WorkspaceShell({
  workspaceTitle,
  workspaceCode,
  subtitle,
  navItems,
  activeNavId,
  onSelectNav,
  showSessionBanner = true,
  kpis = [],
  roadmapModules = [],
  extraContent,
}: WorkspaceShellProps) {
  const { user, demoMode, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [resetModalOpen, setResetModalOpen] = useState<boolean>(false);

  async function handleSignOut(): Promise<void> {
    navigate("/", { replace: true });
    await logout();
  }

  const branchBadgeLabel =
    user?.role === "super_admin"
      ? "All 4 Branches"
      : user?.branch_name ?? "No Home Branch Assigned";

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F5F5F4] text-[#111111]">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-68 shrink-0 flex-col border-r border-[#E2E2DF] bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
          <div className="border-b border-[#E2E2DF] px-6 py-5">
            <div className="flex items-center justify-between gap-2">
              <Link to="/" className="inline-flex items-center gap-2 text-[#111111]">
                <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
                  <span className="h-3.5 w-[2.5px] rounded-full bg-[#111111]" />
                  <span className="h-4.5 w-[2.5px] rounded-full bg-[#111111]" />
                </span>
                <span className="text-sm font-semibold tracking-[-0.02em]">IronPulse</span>
              </Link>
              <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[10px] font-medium text-[#5F5F5C]">
                {workspaceCode}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[#5F5F5C]">GymConnect operations</p>
          </div>

          <nav aria-label="Workspace modules" className="flex-1 space-y-1 p-3.5">
            {navItems.map((item) => {
              const isActive =
                activeNavId !== undefined
                  ? activeNavId === item.id
                  : Boolean(item.active);
              const classes = `flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-left text-sm transition ${
                isActive
                  ? "bg-[#0A0A0A] font-medium text-white"
                  : "text-[#5F5F5C] hover:bg-[#F5F5F4] hover:text-[#111111]"
              }`;
              const rightContent = (
                <span className="inline-flex items-center gap-1.5">
                  {item.badge !== undefined && item.badge > 0 ? (
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#FF5A1F] px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                      {item.badge}
                    </span>
                  ) : null}
                  <span
                    className={`text-[11px] ${
                      isActive ? "text-[#FF5A1F]" : "text-[#5F5F5C]/70"
                    }`}
                  >
                    {item.phase}
                  </span>
                </span>
              );

              if (onSelectNav) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => onSelectNav(item.id)}
                    className={classes}
                  >
                    <span>{item.label}</span>
                    {rightContent}
                  </button>
                );
              }

              return (
                <div key={item.id} className={classes}>
                  <span>{item.label}</span>
                  {rightContent}
                </div>
              );
            })}
          </nav>

          <div className="space-y-2 border-t border-[#E2E2DF] p-4">
            {demoMode ? (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-2">
                <Link
                  to="/login?demo=1"
                  className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-[#111111] hover:text-[#FF5A1F]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                  Switch role
                </Link>
                <button
                  type="button"
                  onClick={() => setResetModalOpen(true)}
                  className="inline-flex min-h-9 items-center gap-1 text-xs text-[#5F5F5C] hover:text-[#FF5A1F]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              </div>
            ) : null}

            <Link
              to="/"
              className="flex min-h-11 w-full items-center gap-2 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to showcase
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex min-h-11 w-full items-center gap-2 rounded-full border border-[#E2E2DF] bg-white px-4 py-2 text-xs font-medium text-[#5F5F5C] transition hover:border-[#111111] hover:text-[#111111]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {sidebarOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#E2E2DF] px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
                    <span className="h-3.5 w-[2.5px] rounded-full bg-[#111111]" />
                    <span className="h-4.5 w-[2.5px] rounded-full bg-[#111111]" />
                  </span>
                  <span className="text-sm font-semibold text-[#111111]">IronPulse</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close workspace navigation"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#5F5F5C] hover:bg-[#F5F5F4]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <nav aria-label="Mobile workspace modules" className="flex-1 space-y-1 p-3.5">
                {navItems.map((item) => {
                  const isActive =
                    activeNavId !== undefined
                      ? activeNavId === item.id
                      : Boolean(item.active);
                  const classes = `flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-left text-sm transition ${
                    isActive ? "bg-[#0A0A0A] font-medium text-white" : "text-[#5F5F5C]"
                  }`;
                  const rightContent = (
                    <span className="inline-flex items-center gap-1.5">
                      {item.badge !== undefined && item.badge > 0 ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#FF5A1F] px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                          {item.badge}
                        </span>
                      ) : null}
                      <span
                        className={`text-[11px] ${
                          isActive ? "text-[#FF5A1F]" : "text-[#5F5F5C]/70"
                        }`}
                      >
                        {item.phase}
                      </span>
                    </span>
                  );

                  if (onSelectNav) {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => {
                          onSelectNav(item.id);
                          setSidebarOpen(false);
                        }}
                        className={classes}
                      >
                        <span>{item.label}</span>
                        {rightContent}
                      </button>
                    );
                  }

                  return (
                    <div key={item.id} className={classes}>
                      <span>{item.label}</span>
                      {rightContent}
                    </div>
                  );
                })}
              </nav>
              <div className="space-y-2 border-t border-[#E2E2DF] p-4">
                {demoMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSidebarOpen(false);
                      setResetModalOpen(true);
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111]"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                    Reset demo data
                  </button>
                ) : null}
                <Link
                  to="/"
                  onClick={() => setSidebarOpen(false)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back to showcase
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="flex min-h-11 w-full items-center gap-2 rounded-full border border-[#E2E2DF] bg-white px-4 py-2 text-xs font-medium text-[#5F5F5C]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </aside>
          </div>
        ) : null}

        {/* Main Workspace Canvas */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Header */}
          <header className="sticky top-0 z-30 border-b border-[#E2E2DF] bg-white/95 backdrop-blur-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Open workspace navigation"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E2E2DF] text-[#111111] lg:hidden"
                >
                  <Menu className="h-5 w-5" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-lg font-medium tracking-[-0.02em] text-[#111111]">
                      {workspaceTitle}
                    </h1>
                    {user ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[11px] font-medium text-[#111111]">
                        <ShieldCheck className="h-3 w-3 text-[#FF5A1F]" aria-hidden="true" />
                        {getRoleLabel(user.role)}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[#5F5F5C]">{subtitle}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#111111]">
                  <Building2 className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                  {branchBadgeLabel}
                </span>

                {user ? (
                  <div className="hidden items-center gap-2.5 rounded-full border border-[#E2E2DF] bg-white px-3.5 py-2 sm:flex">
                    <Bell className="h-3.5 w-3.5 text-[#5F5F5C]" aria-hidden="true" />
                    <span className="text-xs font-medium text-[#111111] tabular-nums">
                      {user.unread_notifications_count}
                    </span>
                    <span className="h-3.5 w-px bg-[#E2E2DF]" aria-hidden="true" />
                    <span className="text-xs font-medium text-[#111111]">{user.full_name}</span>
                  </div>
                ) : null}
              </div>
            </div>
          </header>

          {/* Main Operational Content */}
          <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-8 sm:py-9">
            {/* Session Verification Strip */}
            {showSessionBanner && user ? (
              <section
                aria-label="Authenticated session summary"
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E2DF] bg-white px-5 py-4"
              >
                <div className="flex items-center gap-2.5 text-sm text-[#111111]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#FF5A1F]" aria-hidden="true" />
                  <span>
                    Signed in as <strong className="font-medium">{user.full_name}</strong> (
                    {user.email}) — RBAC scope verified.
                  </span>
                </div>
                <span className="rounded-full bg-[#F5F5F4] px-3 py-1 text-xs font-medium capitalize text-[#111111]">
                  {user.status}
                </span>
              </section>
            ) : null}

            {/* KPI Summary Row */}
            {kpis.length > 0 ? (
              <section
                aria-label="Workspace overview"
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                {kpis.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
                  >
                    <p className="text-xs text-[#5F5F5C]">{kpi.label}</p>
                    <p className="mt-2.5 text-2xl font-semibold tracking-[-0.025em] text-[#111111] tabular-nums">
                      {kpi.value}
                    </p>
                    <p className="mt-1.5 text-xs text-[#5F5F5C]">{kpi.detail}</p>
                  </div>
                ))}
              </section>
            ) : null}

            {extraContent}

            {/* Phase 3–6 Module Roadmap Grid */}
            {roadmapModules.length > 0 ? (
              <section aria-label="Operational module roadmap" className="space-y-5 pt-2">
                <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E2E2DF] pb-4">
                  <div>
                    <p className="text-xs text-[#5F5F5C]">(Workflow Modules)</p>
                    <h2 className="mt-1.5 text-2xl font-medium tracking-[-0.025em] text-[#111111]">
                      Scheduled Phase 3–6 operational tools.
                    </h2>
                  </div>
                  <span className="text-xs text-[#5F5F5C]">Phase 2 Auth &amp; RBAC shell active</span>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {roadmapModules.map((mod) => (
                    <article
                      key={mod.title}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E2E2DF] bg-white p-6"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-0.5 text-xs font-medium text-[#111111]">
                            {mod.phase}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5F5F5C]">
                            <Clock className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                            {mod.statusLabel}
                          </span>
                        </div>

                        <h3 className="mt-4 text-base font-medium tracking-[-0.015em] text-[#111111]">
                          {mod.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#5F5F5C]">
                          {mod.description}
                        </p>
                      </div>

                      <div className="mt-5 border-t border-[#E2E2DF] pt-3.5">
                        <span className="text-xs text-[#5F5F5C]">{mod.endpointHint}</span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}
          </main>
        </div>
      </div>

      <DemoResetModal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        surface="light"
      />
    </div>
  );
}
