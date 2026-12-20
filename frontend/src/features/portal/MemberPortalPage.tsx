import {
  AlertCircle,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  FileText,
  MessageSquare,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import {
  fetchMemberFeedback,
  fetchMemberPortal,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  submitMemberFeedback,
} from "../../api/portal";
import { fetchBranches, fetchPlans } from "../../api/public";
import { PillButton } from "../../components/PillButton";
import { useAuth } from "../../context/AuthContext";
import {
  formatDurationLabel,
  formatManilaDate,
  formatManilaDateTime,
  formatPhp,
} from "../../lib/format";
import {
  type FeedbackItem,
  type MemberPortalResponse,
  type MembershipFreeze,
  type NotificationItem,
  type SimulatePaymentWebhookResponse,
  type SubscribeResponse,
  feedbackFormSchema,
} from "../../schemas/portal";
import type { Branch, MembershipPlan } from "../../schemas/public";
import { WorkspaceShell } from "../workspaces/WorkspaceShell";
import { DigitalReceiptModal } from "./DigitalReceiptModal";
import { FreezeRequestModal } from "./FreezeRequestModal";
import { MemberCoachingTab } from "./MemberCoachingTab";
import { MemberOrdersTab } from "./MemberOrdersTab";
import { MemberQrPassCard } from "./MemberQrPassCard";
import { SimulatedGatewayModal } from "./SimulatedGatewayModal";
import { StatusBadge } from "./StatusBadge";
import { SubscribeCheckoutModal } from "./SubscribeCheckoutModal";

export type PortalTabId =
  | "overview"
  | "plans"
  | "coaching"
  | "orders"
  | "notifications"
  | "feedback";

export interface MemberPortalPageProps {
  initialTab?: PortalTabId;
}

export function MemberPortalPage({ initialTab = "overview" }: MemberPortalPageProps) {
  const { user, accessToken, refreshProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<PortalTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Core data
  const [portal, setPortal] = useState<MemberPortalResponse | null>(null);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [unreadOnlyFilter, setUnreadOnlyFilter] = useState<boolean>(false);
  const [feedbackList, setFeedbackList] = useState<FeedbackItem[]>([]);

  // Modals
  const [subscribeOpen, setSubscribeOpen] = useState<boolean>(false);
  const [preselectedPlanId, setPreselectedPlanId] = useState<string | null>(
    null,
  );
  const [gatewayOpen, setGatewayOpen] = useState<boolean>(false);
  const [activeCheckout, setActiveCheckout] =
    useState<SubscribeResponse | null>(null);
  const [checkoutPlanName, setCheckoutPlanName] = useState<string>("");
  const [checkoutBranchName, setCheckoutBranchName] = useState<string>("");
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);
  const [freezeOpen, setFreezeOpen] = useState<boolean>(false);

  // Notification & feedback action states
  const [markingAll, setMarkingAll] = useState<boolean>(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [feedbackBranchId, setFeedbackBranchId] = useState<string>("");
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackComment, setFeedbackComment] = useState<string>("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [submittingFeedback, setSubmittingFeedback] = useState<boolean>(false);

  const loadPortalBundle = useCallback(
    async (unreadOnly = unreadOnlyFilter): Promise<void> => {
      if (!accessToken) return;
      setLoadError(null);

      try {
        const [portalData, plansData, branchesData, notifData, feedbackData] =
          await Promise.all([
            fetchMemberPortal(accessToken),
            fetchPlans(),
            fetchBranches(),
            fetchNotifications(accessToken, {
              unread_only: unreadOnly,
              page_size: 50,
            }),
            fetchMemberFeedback(accessToken, { page_size: 20 }),
          ]);

        setPortal(portalData);
        setPlans(plansData);
        setBranches(branchesData);
        setNotifications(notifData.items);
        setUnreadCount(notifData.unread_count);
        setFeedbackList(feedbackData.items);

        setFeedbackBranchId((prev) => {
          if (prev) return prev;
          return (
            portalData.current_membership?.home_branch_id ??
            user?.branch_id ??
            branchesData[0]?.id ??
            ""
          );
        });
      } catch (error) {
        if (error instanceof ApiError) {
          setLoadError(error.message);
        } else {
          setLoadError("Unable to load your Member Portal data right now.");
        }
      } finally {
        setLoading(false);
      }
    },
    [accessToken, unreadOnlyFilter, user?.branch_id],
  );

  useEffect(() => {
    void loadPortalBundle();
  }, [loadPortalBundle]);

  // Handle ?plan=<id> deep-link from landing page or registration
  useEffect(() => {
    const requestedPlanId = searchParams.get("plan");
    if (!requestedPlanId || plans.length === 0) return;
    const exists = plans.some((plan) => plan.id === requestedPlanId);
    if (exists) {
      setPreselectedPlanId(requestedPlanId);
      setSubscribeOpen(true);
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("plan");
    setSearchParams(nextParams, { replace: true });
  }, [plans, searchParams, setSearchParams]);

  const currentMembership = portal?.current_membership ?? null;
  const hasActiveMembership =
    currentMembership?.status === "active" ||
    currentMembership?.status === "frozen";

  const latestPayment = useMemo(() => {
    const payments = portal?.payment_history ?? [];
    return payments.find((p) => p.status === "paid") ?? payments[0] ?? null;
  }, [portal?.payment_history]);

  const remainingProgressPct = useMemo(() => {
    if (!currentMembership || !hasActiveMembership) return 0;
    const total = Math.max(1, currentMembership.duration_days);
    return Math.min(
      100,
      Math.max(4, Math.round((currentMembership.days_remaining / total) * 100)),
    );
  }, [currentMembership, hasActiveMembership]);

  const kpis = useMemo(() => {
    const isInitialLoading = loading && portal === null;
    const isLoadFailed = !loading && portal === null && loadError !== null;

    const statusLabel = isInitialLoading
      ? "Loading..."
      : currentMembership
        ? currentMembership.status.toUpperCase()
        : isLoadFailed
          ? "Unavailable"
          : "NO PLAN";
    const statusDetail = isInitialLoading
      ? "Checking your active plan..."
      : currentMembership
        ? currentMembership.plan_name
        : isLoadFailed
          ? "Unable to fetch membership status"
          : "Subscribe below to unlock QR access";

    const daysValue = isInitialLoading
      ? "—"
      : currentMembership
        ? `${currentMembership.days_remaining}d`
        : "0d";
    const daysDetail = isInitialLoading
      ? "Syncing billing cycle..."
      : currentMembership
        ? `Expires ${formatManilaDate(currentMembership.end_date)}`
        : "No active billing cycle";

    const accessValue = currentMembership
      ? currentMembership.access_scope === "all_branches"
        ? "All 4 Clubs"
        : currentMembership.home_branch_code || "Home Club"
      : user?.branch_name ?? "Unassigned";
    const accessDetail = currentMembership
      ? currentMembership.access_scope === "all_branches"
        ? "Includes 24/7 BGC High Street"
        : currentMembership.home_branch_name
      : "Default home branch";

    return [
      {
        label: "Membership Status",
        value: statusLabel,
        detail: statusDetail,
      },
      {
        label: "Days Remaining",
        value: daysValue,
        detail: daysDetail,
      },
      {
        label: "Club Access Scope",
        value: accessValue,
        detail: accessDetail,
      },
      {
        label: "Unread Alerts",
        value: String(unreadCount),
        detail: "Receipts, freeze updates & pickups",
      },
    ];
  }, [currentMembership, loadError, loading, portal, unreadCount, user?.branch_name]);

  const handleOpenSubscribe = useCallback((planId: string | null = null) => {
    setPreselectedPlanId(planId);
    setSubscribeOpen(true);
  }, []);

  const handleCheckoutCreated = useCallback(
    (checkout: SubscribeResponse, planName: string, branchName: string) => {
      setSubscribeOpen(false);
      setActiveCheckout(checkout);
      setCheckoutPlanName(planName);
      setCheckoutBranchName(branchName);
      setGatewayOpen(true);
    },
    [],
  );

  const handleWebhookSuccess = useCallback(
    (result: SimulatePaymentWebhookResponse) => {
      const expiryNote = result.membership_end_date
        ? ` Valid until ${formatManilaDate(result.membership_end_date)}.`
        : "";
      setBannerMessage(
        `Payment confirmed (${result.receipt_number}). Membership is active.${expiryNote}`,
      );
      void loadPortalBundle();
      void refreshProfile();
    },
    [loadPortalBundle, refreshProfile],
  );

  const handleFreezeSubmitted = useCallback(
    (freeze: MembershipFreeze) => {
      setBannerMessage(
        `Freeze request submitted for ${formatManilaDate(freeze.start_date)} to ${formatManilaDate(freeze.end_date)} (${freeze.freeze_days} days). Awaiting branch staff approval.`,
      );
      void loadPortalBundle();
    },
    [loadPortalBundle],
  );

  async function handleToggleUnreadFilter(nextUnreadOnly: boolean): Promise<void> {
    setUnreadOnlyFilter(nextUnreadOnly);
    if (!accessToken) return;
    try {
      const notifData = await fetchNotifications(accessToken, {
        unread_only: nextUnreadOnly,
        page_size: 50,
      });
      setNotifications(notifData.items);
      setUnreadCount(notifData.unread_count);
    } catch {
      // Keep existing state if reload fails
    }
  }

  async function handleMarkRead(notificationId: string): Promise<void> {
    if (!accessToken) return;
    setMarkingId(notificationId);
    try {
      await markNotificationRead(accessToken, notificationId);
      const notifData = await fetchNotifications(accessToken, {
        unread_only: unreadOnlyFilter,
        page_size: 50,
      });
      setNotifications(notifData.items);
      setUnreadCount(notifData.unread_count);
      await refreshProfile();
    } finally {
      setMarkingId(null);
    }
  }

  async function handleMarkAllRead(): Promise<void> {
    if (!accessToken) return;
    setMarkingAll(true);
    try {
      const res = await markAllNotificationsRead(accessToken);
      const notifData = await fetchNotifications(accessToken, {
        unread_only: unreadOnlyFilter,
        page_size: 50,
      });
      setNotifications(notifData.items);
      setUnreadCount(notifData.unread_count);
      await refreshProfile();
      if (res.updated_count > 0) {
        setBannerMessage(`Marked ${res.updated_count} notifications as read.`);
      }
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleSubmitFeedback(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (!accessToken) return;
    setFeedbackError(null);

    const parsed = feedbackFormSchema.safeParse({
      branch_id: feedbackBranchId,
      rating: feedbackRating,
      comment: feedbackComment,
    });

    if (!parsed.success) {
      setFeedbackError(
        parsed.error.issues[0]?.message ?? "Please complete all feedback fields.",
      );
      return;
    }

    setSubmittingFeedback(true);
    try {
      const created = await submitMemberFeedback(accessToken, parsed.data);
      setFeedbackList((prev) => [created, ...prev]);
      setFeedbackComment("");
      setFeedbackRating(5);
      setBannerMessage(
        `Thank you! Your ${created.rating}-star feedback for ${created.branch_name} has been recorded.`,
      );
    } catch (error) {
      if (error instanceof ApiError) {
        setFeedbackError(error.message);
      } else {
        setFeedbackError("Unable to submit feedback right now.");
      }
    } finally {
      setSubmittingFeedback(false);
    }
  }

  const singleBranchPlans = useMemo(
    () =>
      plans
        .filter((p) => !p.is_walk_in && p.access_scope === "single_branch")
        .sort((a, b) => a.duration_days - b.duration_days),
    [plans],
  );

  const allBranchPlans = useMemo(
    () =>
      plans
        .filter((p) => !p.is_walk_in && p.access_scope === "all_branches")
        .sort((a, b) => a.duration_days - b.duration_days),
    [plans],
  );

  const walkInPlan = useMemo(
    () => plans.find((p) => p.is_walk_in) ?? null,
    [plans],
  );

  const canRequestFreeze =
    currentMembership !== null &&
    currentMembership.status === "active" &&
    !currentMembership.is_walk_in &&
    currentMembership.active_freeze === null;

  return (
    <>
      <WorkspaceShell
        workspaceTitle="Member Portal"
        workspaceCode="PORTAL"
        subtitle="Manage your IronPulse membership, simulated online checkout, digital receipts, freezes, and club alerts."
        showSessionBanner={false}
        activeNavId={activeTab}
        onSelectNav={(id) => setActiveTab(id as PortalTabId)}
        navItems={[
          {
            id: "overview",
            label: "Membership & Receipts",
            phase: "Live",
            active: activeTab === "overview",
          },
          {
            id: "plans",
            label: "Plans & Upgrade",
            phase: "Live",
            active: activeTab === "plans",
          },
          {
            id: "coaching",
            label: "Personal Coaching",
            phase: "Live",
            active: activeTab === "coaching",
          },
          {
            id: "orders",
            label: "Pickup Orders",
            phase: "Live",
            active: activeTab === "orders",
          },
          {
            id: "notifications",
            label: "Notifications Inbox",
            phase: "Live",
            badge: unreadCount,
            active: activeTab === "notifications",
          },
          {
            id: "feedback",
            label: "Club Feedback",
            phase: "Live",
            active: activeTab === "feedback",
          },
        ]}
        kpis={kpis}
        extraContent={
          <div className="min-w-0 space-y-6">
            {/* Supportive Feedback Banner */}
            {bannerMessage ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3.5 text-sm text-[#15803D]"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{bannerMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBannerMessage(null)}
                  className="text-xs font-medium underline underline-offset-4 hover:opacity-80"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {/* Error Banner */}
            {loadError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-5 py-3.5 text-sm text-[#DC2626]"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{loadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadPortalBundle()}
                  className="rounded-full border border-[#DC2626]/30 bg-white px-3.5 py-1 text-xs font-medium text-[#DC2626]"
                >
                  Retry
                </button>
              </div>
            ) : null}

            {/* Mobile Quick Tab Switcher */}
            <div
              role="tablist"
              aria-label="Member portal sections"
              className="flex flex-wrap gap-2 lg:hidden"
            >
              {(
                [
                  { id: "overview", label: "Overview" },
                  { id: "plans", label: "Plans" },
                  { id: "coaching", label: "Coaching" },
                  { id: "orders", label: "Orders" },
                  {
                    id: "notifications",
                    label:
                      unreadCount > 0
                        ? `Alerts (${unreadCount})`
                        : "Alerts",
                  },
                  { id: "feedback", label: "Feedback" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-11 shrink-0 rounded-full px-3.5 py-2 text-xs font-medium transition ${
                    activeTab === tab.id
                      ? "bg-[#0A0A0A] text-white"
                      : "border border-[#E2E2DF] bg-white text-[#5F5F5C]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="grid gap-5 lg:grid-cols-3" aria-busy="true">
                <div className="h-64 rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-2" />
                <div className="h-64 rounded-2xl border border-[#E2E2DF] bg-white p-6" />
              </div>
            ) : null}

            {/* TAB 1: OVERVIEW */}
            {!loading && activeTab === "overview" ? (
              <div className="space-y-6">
                <MemberQrPassCard
                  membership={currentMembership}
                  accessToken={accessToken}
                  onPassUpdated={() => void loadPortalBundle()}
                />

                {/* Active / Current Membership Card */}
                <section
                  aria-label="Current membership"
                  className="rounded-2xl border border-[#E2E2DF] bg-white p-6 sm:p-8"
                >
                  {currentMembership ? (
                    <div className="space-y-6">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <p className="text-xs text-[#5F5F5C]">
                            (Current Membership)
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-3">
                            <h2 className="text-2xl font-medium tracking-[-0.025em] text-[#111111]">
                              {currentMembership.plan_name}
                            </h2>
                            <StatusBadge status={currentMembership.status} />
                          </div>
                          <p className="mt-1 text-xs text-[#5F5F5C]">
                            Home Club: {currentMembership.home_branch_name} ·{" "}
                            {currentMembership.access_scope === "all_branches"
                              ? "All-Branch Roaming Enabled"
                              : "Single-Branch Access"}
                          </p>
                        </div>

                        <div className="text-left sm:text-right">
                          <p className="text-xs text-[#5F5F5C]">
                            Billing cycle rate
                          </p>
                          <p className="mt-1 text-2xl font-semibold text-[#111111] tabular-nums">
                            {formatPhp(currentMembership.price_php)}
                          </p>
                        </div>
                      </div>

                      {/* Validity Progress Bar */}
                      <div className="rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#5F5F5C] tabular-nums">
                            Start:{" "}
                            <strong className="font-medium text-[#111111]">
                              {formatManilaDate(currentMembership.start_date)}
                            </strong>
                          </span>
                          <span className="font-semibold text-[#111111] tabular-nums">
                            {currentMembership.days_remaining} days left
                          </span>
                          <span className="text-[#5F5F5C] tabular-nums">
                            Expires:{" "}
                            <strong className="font-medium text-[#111111]">
                              {formatManilaDate(currentMembership.end_date)}
                            </strong>
                          </span>
                        </div>

                        <div
                          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#E2E2DF]"
                          role="progressbar"
                          aria-valuenow={remainingProgressPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label="Membership validity remaining"
                        >
                          <div
                            className="h-full rounded-full bg-[#0A0A0A] transition-all"
                            style={{ width: `${remainingProgressPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Active or Pending Freeze Notice */}
                      {currentMembership.active_freeze ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-3 text-xs text-[#92400E]">
                          <div className="flex items-center gap-2">
                            <Snowflake
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              Freeze{" "}
                              <strong>
                                {currentMembership.active_freeze.status}
                              </strong>
                              :{" "}
                              <span className="tabular-nums">
                                {formatManilaDate(
                                  currentMembership.active_freeze.start_date,
                                )}{" "}
                                –{" "}
                                {formatManilaDate(
                                  currentMembership.active_freeze.end_date,
                                )}
                              </span>{" "}
                              ({currentMembership.active_freeze.freeze_days}{" "}
                              days)
                            </span>
                          </div>
                          <StatusBadge
                            status={currentMembership.active_freeze.status}
                          />
                        </div>
                      ) : null}

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-3">
                        <PillButton
                          variant="dark"
                          onClick={() =>
                            handleOpenSubscribe(currentMembership.plan_id)
                          }
                        >
                          Renew or upgrade plan
                        </PillButton>

                        <button
                          type="button"
                          disabled={!canRequestFreeze}
                          onClick={() => setFreezeOpen(true)}
                          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#E2E2DF] bg-white px-5 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#F5F5F4] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <CalendarClock
                            className="h-4 w-4 text-[#FF5A1F]"
                            aria-hidden="true"
                          />
                          {currentMembership.active_freeze
                            ? "Freeze in progress"
                            : "Request freeze"}
                        </button>

                        {latestPayment ? (
                          <button
                            type="button"
                            onClick={() =>
                              setReceiptPaymentId(latestPayment.id)
                            }
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-5 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#ECECE9]"
                          >
                            <FileText
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            Latest receipt
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-xs text-[#5F5F5C]">
                          (Get Started)
                        </p>
                        <h2 className="mt-1 text-xl font-medium text-[#111111]">
                          No active IronPulse membership yet.
                        </h2>
                        <p className="mt-1 text-sm text-[#5F5F5C]">
                          Choose a Single-Branch, All-Branch Pro, or Walk-In
                          plan to activate your account via GCash, Maya, or
                          Card.
                        </p>
                      </div>
                      <PillButton
                        variant="dark"
                        onClick={() => handleOpenSubscribe(null)}
                      >
                        Choose a plan
                      </PillButton>
                    </div>
                  )}
                </section>

                {/* Payment History + Attendance / Freezes */}
                <div className="grid gap-6 lg:grid-cols-2">
                  {/* Payment History */}
                  <section
                    aria-label="Payment history"
                    className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
                      <div>
                        <p className="text-xs text-[#5F5F5C]">(Billing)</p>
                        <h3 className="mt-0.5 text-lg font-medium text-[#111111]">
                          Payment history
                        </h3>
                      </div>
                      <CreditCard
                        className="h-4 w-4 text-[#5F5F5C]"
                        aria-hidden="true"
                      />
                    </div>

                    {portal && portal.payment_history.length > 0 ? (
                      <ul className="divide-y divide-[#E2E2DF]">
                        {portal.payment_history.map((payment) => (
                          <li
                            key={payment.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-4"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-[#111111] tabular-nums">
                                  {payment.receipt_number}
                                </span>
                                <StatusBadge status={payment.status} />
                              </div>
                              <p className="mt-1 text-xs text-[#5F5F5C]">
                                {payment.branch_name} ·{" "}
                                {payment.payment_method.toUpperCase()} ·{" "}
                                <span className="tabular-nums">
                                  {formatManilaDateTime(
                                    payment.paid_at ?? payment.created_at,
                                  )}
                                </span>
                              </p>
                            </div>

                            <div className="flex items-center gap-3">
                              <span className="text-sm font-semibold text-[#111111] tabular-nums">
                                {formatPhp(payment.amount_php, true)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setReceiptPaymentId(payment.id)}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] px-3.5 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#F5F5F4]"
                              >
                                <FileText
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Receipt
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="py-8 text-center text-sm text-[#5F5F5C]">
                        No payments recorded yet.
                      </p>
                    )}
                  </section>

                  {/* Attendance & Freeze History */}
                  <div className="min-w-0 space-y-6">
                    <section
                      aria-label="Recent check-ins"
                      className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
                        <div>
                          <p className="text-xs text-[#5F5F5C]">
                            (Entrance Gate Log)
                          </p>
                          <h3 className="mt-0.5 text-lg font-medium text-[#111111]">
                            Attendance history
                          </h3>
                        </div>
                        <ShieldCheck
                          className="h-4 w-4 text-[#5F5F5C]"
                          aria-hidden="true"
                        />
                      </div>

                      {portal && portal.attendance_history.length > 0 ? (
                        <ul className="divide-y divide-[#E2E2DF]">
                          {portal.attendance_history.slice(0, 6).map((log) => (
                            <li
                              key={log.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-3.5"
                            >
                              <div>
                                <p className="text-sm font-medium text-[#111111]">
                                  {log.branch_name}
                                </p>
                                <p className="text-xs text-[#5F5F5C] tabular-nums">
                                  {formatManilaDateTime(log.scanned_at)} ·{" "}
                                  {log.entry_method.replace(/_/g, " ")}
                                </p>
                              </div>
                              <StatusBadge
                                status={log.scan_result}
                                customLabel={
                                  log.deny_reason
                                    ? `Denied (${log.deny_reason})`
                                    : undefined
                                }
                              />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="py-6 text-center text-sm text-[#5F5F5C]">
                          No branch check-ins recorded yet.
                        </p>
                      )}
                    </section>

                    <section
                      aria-label="Freeze requests history"
                      className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
                        <div>
                          <p className="text-xs text-[#5F5F5C]">
                            (Membership Pauses)
                          </p>
                          <h3 className="mt-0.5 text-lg font-medium text-[#111111]">
                            Freeze requests
                          </h3>
                        </div>
                        <Snowflake
                          className="h-4 w-4 text-[#5F5F5C]"
                          aria-hidden="true"
                        />
                      </div>

                      {portal && portal.freezes.length > 0 ? (
                        <ul className="divide-y divide-[#E2E2DF]">
                          {portal.freezes.map((freeze) => (
                            <li
                              key={freeze.id}
                              className="flex flex-wrap items-start justify-between gap-3 py-3.5"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#111111] tabular-nums">
                                  {formatManilaDate(freeze.start_date)} –{" "}
                                  {formatManilaDate(freeze.end_date)} (
                                  {freeze.freeze_days} days)
                                </p>
                                <p className="mt-0.5 text-xs text-[#5F5F5C]">
                                  {freeze.reason}
                                </p>
                              </div>
                              <StatusBadge status={freeze.status} />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="py-6 text-center text-sm text-[#5F5F5C]">
                          No membership freeze requests submitted.
                        </p>
                      )}
                    </section>
                  </div>
                </div>
              </div>
            ) : null}

            {/* TAB 2: PLANS & UPGRADE */}
            {!loading && activeTab === "plans" ? (
              <div className="space-y-6">
                <section className="rounded-2xl border border-[#E2E2DF] bg-white p-6 sm:p-8">
                  <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E2E2DF] pb-5">
                    <div>
                      <p className="text-xs text-[#5F5F5C]">
                        (Membership Catalog)
                      </p>
                      <h2 className="mt-1 text-2xl font-medium tracking-[-0.025em] text-[#111111]">
                        Subscribe, renew, or upgrade clubs.
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#5F5F5C]">
                      <Sparkles
                        className="h-3.5 w-3.5 text-[#FF5A1F]"
                        aria-hidden="true"
                      />
                      Active renewals extend automatically from your current end
                      date
                    </span>
                  </div>

                  {/* Single-Branch */}
                  <div className="mt-6 space-y-3">
                    <h3 className="text-sm font-semibold text-[#111111]">
                      Single-Branch Standard
                    </h3>
                    <div className="grid gap-4 md:grid-cols-3">
                      {singleBranchPlans.map((plan) => (
                        <article
                          key={plan.id}
                          className="flex flex-col justify-between rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-5"
                        >
                          <div>
                            <p className="text-xs text-[#5F5F5C]">
                              {formatDurationLabel(plan.duration_days)}
                            </p>
                            <h4 className="mt-1 text-lg font-medium text-[#111111]">
                              {plan.name}
                            </h4>
                            <p className="mt-3 text-2xl font-semibold text-[#111111] tabular-nums">
                              {formatPhp(plan.price_php)}
                            </p>
                            <ul className="mt-4 space-y-2">
                              {plan.features.map((feat) => (
                                <li
                                  key={feat}
                                  className="flex items-start gap-2 text-xs text-[#5F5F5C]"
                                >
                                  <Check
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#111111]"
                                    aria-hidden="true"
                                  />
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="mt-5">
                            <PillButton
                              variant="dark"
                              onClick={() => handleOpenSubscribe(plan.id)}
                              className="w-full justify-center"
                            >
                              {hasActiveMembership
                                ? "Renew with plan"
                                : "Subscribe"}
                            </PillButton>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>

                  {/* All-Branch Pro */}
                  <div className="mt-8 space-y-3">
                    <h3 className="text-sm font-semibold text-[#111111]">
                      All-Branch Pro (Includes 24/7 BGC)
                    </h3>
                    <div className="grid gap-4 md:grid-cols-2">
                      {allBranchPlans.map((plan) => (
                        <article
                          key={plan.id}
                          className="flex flex-col justify-between rounded-2xl border border-[#111111]/20 bg-white p-5"
                        >
                          <div>
                            <p className="text-xs text-[#FF5A1F]">
                              All 4 Clubs ·{" "}
                              {formatDurationLabel(plan.duration_days)}
                            </p>
                            <h4 className="mt-1 text-lg font-medium text-[#111111]">
                              {plan.name}
                            </h4>
                            <p className="mt-3 text-2xl font-semibold text-[#111111] tabular-nums">
                              {formatPhp(plan.price_php)}
                            </p>
                            <ul className="mt-4 space-y-2">
                              {plan.features.map((feat) => (
                                <li
                                  key={feat}
                                  className="flex items-start gap-2 text-xs text-[#5F5F5C]"
                                >
                                  <Check
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#111111]"
                                    aria-hidden="true"
                                  />
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="mt-5">
                            <PillButton
                              variant="dark"
                              onClick={() => handleOpenSubscribe(plan.id)}
                              className="w-full justify-center"
                            >
                              {hasActiveMembership
                                ? "Upgrade / extend"
                                : "Subscribe Pro"}
                            </PillButton>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>

                  {/* Walk-In Pass */}
                  {walkInPlan ? (
                    <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-5">
                      <div>
                        <p className="text-xs text-[#5F5F5C]">
                          (Single-Day Guest Pass)
                        </p>
                        <h4 className="mt-0.5 text-base font-medium text-[#111111]">
                          {walkInPlan.name} ·{" "}
                          <span className="tabular-nums">
                            {formatPhp(walkInPlan.price_php)}
                          </span>
                        </h4>
                        <p className="mt-0.5 text-xs text-[#5F5F5C]">
                          {walkInPlan.description}
                        </p>
                      </div>
                      <PillButton
                        variant="dark"
                        onClick={() => handleOpenSubscribe(walkInPlan.id)}
                      >
                        Buy day pass
                      </PillButton>
                    </div>
                  ) : null}
                </section>
              </div>
            ) : null}

            {/* TAB: PERSONAL COACHING */}
            {!loading && activeTab === "coaching" ? (
              <MemberCoachingTab
                accessToken={accessToken}
                branches={branches}
                onBooked={() => void loadPortalBundle()}
              />
            ) : null}

            {/* TAB: PICKUP ORDERS */}
            {!loading && activeTab === "orders" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E2DF] bg-white px-5 py-4">
                  <p className="text-xs text-[#5F5F5C]">
                    Need supplements or gear? Reserve branch stock online for counter pickup.
                  </p>
                  <Link
                    to="/shop"
                    className="inline-flex min-h-10 items-center rounded-full bg-[#FF5A1F] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#E64B12]"
                  >
                    Open Pickup Shop
                  </Link>
                </div>
                <MemberOrdersTab
                  accessToken={accessToken}
                  onViewReceipt={(paymentId) => setReceiptPaymentId(paymentId)}
                />
              </div>
            ) : null}

            {/* TAB 3: NOTIFICATIONS INBOX */}
            {!loading && activeTab === "notifications" ? (
              <section
                aria-label="Notifications inbox"
                className="rounded-2xl border border-[#E2E2DF] bg-white p-6 sm:p-8"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E2DF] pb-5">
                  <div>
                    <p className="text-xs text-[#5F5F5C]">(Inbox)</p>
                    <h2 className="mt-1 text-2xl font-medium tracking-[-0.025em] text-[#111111]">
                      Notifications{" "}
                      <span className="tabular-nums">
                        ({unreadCount} unread)
                      </span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="inline-flex rounded-full border border-[#E2E2DF] bg-[#F5F5F4] p-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleUnreadFilter(false)}
                        className={`min-h-10 rounded-full px-3.5 text-xs font-medium transition ${
                          !unreadOnlyFilter
                            ? "bg-[#0A0A0A] text-white"
                            : "text-[#5F5F5C]"
                        }`}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleUnreadFilter(true)}
                        className={`min-h-10 rounded-full px-3.5 text-xs font-medium transition ${
                          unreadOnlyFilter
                            ? "bg-[#0A0A0A] text-white"
                            : "text-[#5F5F5C]"
                        }`}
                      >
                        Unread only
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={unreadCount === 0 || markingAll}
                      onClick={() => void handleMarkAllRead()}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#F5F5F4] disabled:opacity-50"
                    >
                      <CheckCheck className="h-4 w-4" aria-hidden="true" />
                      {markingAll ? "Updating..." : "Mark all read"}
                    </button>
                  </div>
                </div>

                {notifications.length > 0 ? (
                  <ul className="divide-y divide-[#E2E2DF]">
                    {notifications.map((notif) => (
                      <li
                        key={notif.id}
                        className={`flex flex-wrap items-start justify-between gap-4 py-4 ${
                          notif.is_read ? "opacity-75" : ""
                        }`}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={`mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                              notif.is_read
                                ? "bg-[#F5F5F4] text-[#5F5F5C]"
                                : "bg-[#FF5A1F]/15 text-[#FF5A1F]"
                            }`}
                          >
                            <Bell className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-medium text-[#111111]">
                                {notif.title}
                              </p>
                              {!notif.is_read ? (
                                <span className="rounded-full bg-[#FF5A1F] px-2 py-0.5 text-[10px] font-semibold text-white">
                                  NEW
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-1 text-sm text-[#5F5F5C]">
                              {notif.body}
                            </p>
                            <p className="mt-1.5 text-xs text-[#5F5F5C]/80 tabular-nums">
                              {formatManilaDateTime(
                                notif.sent_at ?? notif.created_at,
                              )}
                            </p>
                          </div>
                        </div>

                        {!notif.is_read ? (
                          <button
                            type="button"
                            disabled={markingId === notif.id}
                            onClick={() => void handleMarkRead(notif.id)}
                            className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-[#E2E2DF] px-4 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#F5F5F4] disabled:opacity-50"
                          >
                            {markingId === notif.id
                              ? "Saving..."
                              : "Mark as read"}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-10 text-center text-sm text-[#5F5F5C]">
                    {unreadOnlyFilter
                      ? "You have no unread notifications."
                      : "Your inbox is empty."}
                  </p>
                )}
              </section>
            ) : null}

            {/* TAB 4: MEMBER FEEDBACK */}
            {!loading && activeTab === "feedback" ? (
              <div className="grid gap-6 lg:grid-cols-5">
                <section
                  aria-label="Submit branch feedback"
                  className="rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-2"
                >
                  <p className="text-xs text-[#5F5F5C]">(Club Experience)</p>
                  <h2 className="mt-1 text-xl font-medium tracking-[-0.02em] text-[#111111]">
                    Share branch feedback
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#5F5F5C]">
                    Rate your facility cleanliness, coaching, and smart QR entry
                    experience.
                  </p>

                  <form
                    onSubmit={(e) => void handleSubmitFeedback(e)}
                    className="mt-5 space-y-5"
                  >
                    {feedbackError ? (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-[#DC2626]"
                      >
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{feedbackError}</span>
                      </div>
                    ) : null}

                    <div>
                      <label
                        htmlFor="feedback-branch"
                        className="block text-xs font-medium text-[#5F5F5C]"
                      >
                        Branch visited
                      </label>
                      <select
                        id="feedback-branch"
                        value={feedbackBranchId}
                        onChange={(e) => setFeedbackBranchId(e.target.value)}
                        className="mt-1.5 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                      >
                        {branches.map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-[#5F5F5C]">
                        Rating ({feedbackRating} / 5)
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Branch rating out of 5 stars"
                        className="mt-2 flex items-center gap-1.5"
                      >
                        {[1, 2, 3, 4, 5].map((value) => {
                          const active = value <= feedbackRating;
                          return (
                            <button
                              key={value}
                              type="button"
                              role="radio"
                              aria-checked={feedbackRating === value}
                              aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                              onClick={() => setFeedbackRating(value)}
                              className={`inline-flex h-11 w-11 items-center justify-center rounded-full border transition ${
                                active
                                  ? "border-[#FF5A1F]/40 bg-[#FF5A1F]/10 text-[#FF5A1F]"
                                  : "border-[#E2E2DF] bg-white text-[#5F5F5C]"
                              }`}
                            >
                              <Star
                                className={`h-4 w-4 ${active ? "fill-[#FF5A1F]" : ""}`}
                                aria-hidden="true"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="feedback-comment"
                        className="block text-xs font-medium text-[#5F5F5C]"
                      >
                        Your comments
                      </label>
                      <textarea
                        id="feedback-comment"
                        rows={4}
                        value={feedbackComment}
                        onChange={(e) => setFeedbackComment(e.target.value)}
                        placeholder="Share equipment highlights, front-desk support, or suggestions..."
                        className="mt-1.5 w-full rounded-xl border border-[#E2E2DF] bg-white p-3.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/55 focus:border-[#111111] focus:outline-none"
                      />
                    </div>

                    <PillButton
                      type="submit"
                      variant="dark"
                      disabled={submittingFeedback}
                      className="w-full justify-center"
                    >
                      {submittingFeedback ? "Submitting..." : "Submit feedback"}
                    </PillButton>
                  </form>
                </section>

                <section
                  aria-label="Submitted feedback history"
                  className="rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-3"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
                    <div>
                      <p className="text-xs text-[#5F5F5C]">(History)</p>
                      <h3 className="mt-0.5 text-lg font-medium text-[#111111]">
                        Your submitted feedback
                      </h3>
                    </div>
                    <MessageSquare
                      className="h-4 w-4 text-[#5F5F5C]"
                      aria-hidden="true"
                    />
                  </div>

                  {feedbackList.length > 0 ? (
                    <ul className="divide-y divide-[#E2E2DF]">
                      {feedbackList.map((entry) => (
                        <li key={entry.id} className="py-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium text-[#111111]">
                              {entry.branch_name}
                            </p>
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#FF5A1F]/25 bg-[#FF5A1F]/10 px-2.5 py-0.5 text-xs font-medium text-[#FF5A1F] tabular-nums">
                              <Star
                                className="h-3.5 w-3.5 fill-[#FF5A1F]"
                                aria-hidden="true"
                              />
                              {entry.rating} / 5
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-[#5F5F5C]">
                            {entry.comment}
                          </p>
                          <p className="mt-1.5 text-xs text-[#5F5F5C]/80 tabular-nums">
                            {formatManilaDateTime(entry.created_at)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-10 text-center text-sm text-[#5F5F5C]">
                      You have not submitted branch feedback yet.
                    </p>
                  )}
                </section>
              </div>
            ) : null}
          </div>
        }
      />

      {/* Modals */}
      {accessToken ? (
        <>
          <SubscribeCheckoutModal
            open={subscribeOpen}
            plans={plans}
            branches={branches}
            initialPlanId={preselectedPlanId}
            defaultBranchId={
              currentMembership?.home_branch_id ?? user?.branch_id ?? null
            }
            accessToken={accessToken}
            hasActiveMembership={hasActiveMembership}
            onClose={() => setSubscribeOpen(false)}
            onCheckoutCreated={handleCheckoutCreated}
          />

          <SimulatedGatewayModal
            open={gatewayOpen}
            checkout={activeCheckout}
            planName={checkoutPlanName}
            branchName={checkoutBranchName}
            accessToken={accessToken}
            onClose={() => setGatewayOpen(false)}
            onSuccess={handleWebhookSuccess}
            onViewReceipt={(paymentId) => {
              setGatewayOpen(false);
              setReceiptPaymentId(paymentId);
            }}
          />

          <DigitalReceiptModal
            open={receiptPaymentId !== null}
            paymentId={receiptPaymentId}
            accessToken={accessToken}
            onClose={() => setReceiptPaymentId(null)}
          />

          <FreezeRequestModal
            open={freezeOpen}
            membership={currentMembership}
            accessToken={accessToken}
            onClose={() => setFreezeOpen(false)}
            onSubmitted={handleFreezeSubmitted}
          />
        </>
      ) : null}
    </>
  );
}
