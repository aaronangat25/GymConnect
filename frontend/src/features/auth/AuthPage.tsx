import { ArrowLeft, Shield } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { fetchBranches } from "../../api/public";
import type { Branch, MembershipPlan } from "../../schemas/public";
import { AuthPanel, type AuthTab } from "./AuthPanel";

export interface AuthPageProps {
  mode: AuthTab;
}

interface AuthRouteState {
  selectedPlan?: MembershipPlan;
  branchId?: string;
}

export function AuthPage({ mode }: AuthPageProps) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const routeState = (location.state as AuthRouteState | null) ?? null;

  const [branches, setBranches] = useState<Branch[]>([]);
  const showDemoByDefault = searchParams.get("demo") === "1";

  useEffect(() => {
    let active = true;
    fetchBranches()
      .then((items) => {
        if (active) setBranches(items);
      })
      .catch(() => {
        // Branch selector remains usable with "Choose later" when API is offline
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F5F5F4] text-[#111111]">
      <header className="border-b border-[#E2E2DF] bg-[#F5F5F4]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-[#5F5F5C] transition hover:text-[#111111]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to IronPulse
          </Link>

          <Link to="/" className="inline-flex items-center gap-2 text-[#111111]">
            <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
              <span className="h-3.5 w-[2.5px] rounded-full bg-[#111111]" />
              <span className="h-4.5 w-[2.5px] rounded-full bg-[#111111]" />
            </span>
            <span className="text-sm font-semibold tracking-[-0.02em]">IronPulse</span>
            <span className="text-xs text-[#5F5F5C]">· GymConnect</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 lg:grid-cols-12 lg:py-20">
        <section className="min-w-0 space-y-6 lg:col-span-5">
          <p className="text-xs font-normal text-[#5F5F5C]">(Access Control)</p>
          <h1 className="text-3xl font-medium leading-[1.08] tracking-[-0.03em] text-[#111111] sm:text-4xl">
            {mode === "register" ? (
              <>
                Activate your <span className="font-editorial">multi-branch profile.</span>
              </>
            ) : (
              <>
                Direct access for <span className="font-editorial">members &amp; staff.</span>
              </>
            )}
          </h1>
          <p className="text-sm leading-relaxed text-[#5F5F5C]">
            One authenticated identity powers 60-second contactless QR speed gate passes, coach
            booking schedules, counter pickup orders, and branch-isolated operations across Bacoor,
            Alabang, Makati, and 24/7 BGC.
          </p>

          <div className="space-y-3 border-t border-[#E2E2DF] pt-6 text-xs text-[#5F5F5C]">
            <div className="flex items-start gap-2.5">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]" aria-hidden="true" />
              <span>
                HttpOnly refresh cookie paired with short-lived in-memory JWT (zero browser
                storage tokens).
              </span>
            </div>
            <p>RA 10173 Data Privacy compliant · Asia/Manila (UTC+8)</p>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6 sm:p-9 lg:col-span-7">
          <AuthPanel
            initialTab={mode}
            initialShowDemoPanel={showDemoByDefault}
            branches={branches}
            selectedPlan={routeState?.selectedPlan ?? null}
            defaultBranchId={routeState?.branchId ?? ""}
          />
        </section>
      </main>
    </div>
  );
}
