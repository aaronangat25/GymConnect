import { useCallback, useEffect, useState } from "react";

import {
  fetchBranches,
  fetchCoaches,
  fetchPlans,
  fetchShopProducts,
} from "../../api/public";
import { DemoResetModal } from "../../components/DemoUtilityBar";
import { useAuth } from "../../context/AuthContext";
import type {
  Branch,
  Coach,
  MembershipPlan,
  ProductCategory,
  ShopCatalogResponse,
} from "../../schemas/public";
import { AuthModal } from "../auth/AuthModal";
import type { AuthTab } from "../auth/AuthPanel";
import { BranchLocatorSection } from "./BranchLocatorSection";
import { CoachesSection } from "./CoachesSection";
import { ContactSection } from "./ContactSection";
import { FacilitiesLedger } from "./FacilitiesLedger";
import { HeroSection } from "./HeroSection";
import { LandingNavbar } from "./LandingNavbar";
import { PlansSection } from "./PlansSection";
import { ShopPreviewSection } from "./ShopPreviewSection";
import { SmartAccessSection } from "./SmartAccessSection";

export function LandingPage() {
  const { refreshHealth } = useAuth();

  // Live public catalog state
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchesLoading, setBranchesLoading] = useState<boolean>(true);

  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState<boolean>(true);

  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [coachBranchFilter, setCoachBranchFilter] = useState<string>("");
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [coachesLoading, setCoachesLoading] = useState<boolean>(true);

  const [shopBranchId, setShopBranchId] = useState<string>("");
  const [shopCategory, setShopCategory] = useState<ProductCategory | "">("");
  const [shopCatalog, setShopCatalog] = useState<ShopCatalogResponse | null>(null);
  const [shopLoading, setShopLoading] = useState<boolean>(true);

  const [reloadTick, setReloadTick] = useState<number>(0);

  // Modal states
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalTab, setAuthModalTab] = useState<AuthTab>("login");
  const [authModalShowDemo, setAuthModalShowDemo] = useState<boolean>(false);
  const [selectedPlanForSignup, setSelectedPlanForSignup] =
    useState<MembershipPlan | null>(null);

  const [resetModalOpen, setResetModalOpen] = useState<boolean>(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setBranchesLoading(true);
    setPlansLoading(true);

    fetchBranches()
      .then((data) => {
        if (!active) return;
        setBranches(data);
        if (data[0]) {
          const firstId = data[0].id;
          setSelectedBranchId((prev) => prev ?? firstId);
          setShopBranchId((prev) => prev || firstId);
        }
      })
      .catch(() => {
        // Graceful empty state while API wakes up
      })
      .finally(() => {
        if (active) setBranchesLoading(false);
      });

    fetchPlans()
      .then((data) => {
        if (!active) return;
        setPlans(data);
      })
      .catch(() => {
        // Graceful empty state
      })
      .finally(() => {
        if (active) setPlansLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadTick]);

  useEffect(() => {
    let active = true;
    setCoachesLoading(true);

    fetchCoaches(coachBranchFilter ? { branch_id: coachBranchFilter } : {})
      .then((data) => {
        if (!active) return;
        setCoaches(data);
      })
      .catch(() => {
        if (!active) return;
        setCoaches([]);
      })
      .finally(() => {
        if (active) setCoachesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [coachBranchFilter, reloadTick]);

  useEffect(() => {
    if (!shopBranchId && branches.length > 0 && branches[0]) {
      setShopBranchId(branches[0].id);
      return;
    }

    let active = true;
    setShopLoading(true);

    fetchShopProducts({
      branch_id: shopBranchId || undefined,
      category: shopCategory,
    })
      .then((data) => {
        if (!active) return;
        setShopCatalog(data);
      })
      .catch(() => {
        if (!active) return;
        setShopCatalog(null);
      })
      .finally(() => {
        if (active) setShopLoading(false);
      });

    return () => {
      active = false;
    };
  }, [shopBranchId, shopCategory, branches, reloadTick]);

  const handleSelectBranch = useCallback((branchId: string) => {
    setSelectedBranchId(branchId);
    setShopBranchId(branchId);
  }, []);

  const handleSyncBranchFilters = useCallback((branchId: string) => {
    setSelectedBranchId(branchId);
    setCoachBranchFilter(branchId);
    setShopBranchId(branchId);
    const coachesEl = document.getElementById("coaches");
    coachesEl?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const handleOpenSignIn = useCallback((showDemo = false) => {
    setSelectedPlanForSignup(null);
    setAuthModalTab("login");
    setAuthModalShowDemo(showDemo);
    setAuthModalOpen(true);
  }, []);

  const handleOpenJoin = useCallback((plan: MembershipPlan | null = null) => {
    setSelectedPlanForSignup(plan);
    setAuthModalTab("register");
    setAuthModalShowDemo(false);
    setAuthModalOpen(true);
  }, []);

  const handleResetComplete = useCallback(
    (summary: string) => {
      setResetNotice(summary);
      setReloadTick((prev) => prev + 1);
      void refreshHealth();
    },
    [refreshHealth],
  );

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#111111]">
      <LandingNavbar
        onOpenSignIn={handleOpenSignIn}
        onOpenJoin={() => handleOpenJoin(null)}
        onOpenResetDemo={() => setResetModalOpen(true)}
      />

      <main>
        <HeroSection />

        <FacilitiesLedger />

        <BranchLocatorSection
          branches={branches}
          loading={branchesLoading}
          selectedBranchId={selectedBranchId}
          onSelectBranch={handleSelectBranch}
          onSyncBranchFilters={handleSyncBranchFilters}
          onJoinClub={() => handleOpenJoin(null)}
        />

        <SmartAccessSection />

        <PlansSection
          plans={plans}
          loading={plansLoading}
          onSelectPlan={(plan) => handleOpenJoin(plan)}
        />

        <CoachesSection
          branches={branches}
          coaches={coaches}
          loading={coachesLoading}
          activeBranchFilter={coachBranchFilter}
          onBranchFilterChange={setCoachBranchFilter}
          onBookCoachAction={() => handleOpenSignIn(false)}
        />

        <ShopPreviewSection
          branches={branches}
          selectedBranchId={shopBranchId}
          onSelectBranchId={(branchId) => {
            setShopBranchId(branchId);
            setSelectedBranchId(branchId);
          }}
          category={shopCategory}
          onCategoryChange={setShopCategory}
          catalog={shopCatalog}
          loading={shopLoading}
        />

        <ContactSection
          branches={branches}
          onOpenDemoAccounts={() => handleOpenSignIn(true)}
          onOpenResetDemo={() => setResetModalOpen(true)}
          resetNotice={resetNotice}
        />
      </main>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialTab={authModalTab}
        initialShowDemoPanel={authModalShowDemo}
        branches={branches}
        selectedPlan={selectedPlanForSignup}
        defaultBranchId={selectedBranchId ?? ""}
      />

      <DemoResetModal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        onResetComplete={handleResetComplete}
        surface="light"
      />
    </div>
  );
}
