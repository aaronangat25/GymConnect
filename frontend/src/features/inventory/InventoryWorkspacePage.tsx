import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Clock,
  PackageCheck,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "../../api/client";
import {
  adjustBranchInventory,
  fetchBranchInventory,
  fetchOrderQueue,
  sweepExpiredOrders,
  updateOrderQueueStatus,
} from "../../api/phase5";
import { fetchBranches } from "../../api/public";
import { ModalDialog } from "../../components/ModalDialog";
import { useAuth } from "../../context/AuthContext";
import {
  formatManilaDate,
  formatManilaDateTime,
  formatPhp,
} from "../../lib/format";
import {
  type BranchInventoryResponse,
  type InventoryItemResponse,
  type OrderSummary,
  inventoryAdjustFormSchema,
} from "../../schemas/phase5";
import type { Branch } from "../../schemas/public";
import { StatusBadge } from "../portal/StatusBadge";
import { WorkspaceShell } from "../workspaces/WorkspaceShell";

type InventoryTabId = "pickups" | "stock";

export function InventoryWorkspacePage() {
  const { user, accessToken } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";

  const [activeTab, setActiveTab] = useState<InventoryTabId>("pickups");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    user?.branch_id ?? "",
  );

  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [inventoryData, setInventoryData] =
    useState<BranchInventoryResponse | null>(null);
  const [lowStockOnly, setLowStockOnly] = useState<boolean>(false);
  const [expiringOnly, setExpiringOnly] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState<boolean>(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Stock adjustment modal
  const [adjustTarget, setAdjustTarget] =
    useState<InventoryItemResponse | null>(null);
  const [deltaQty, setDeltaQty] = useState<string>("10");
  const [thresholdInput, setThresholdInput] = useState<string>("5");
  const [expiryInput, setExpiryInput] = useState<string>("");
  const [adjustReason, setAdjustReason] = useState<string>("");
  const [adjusting, setAdjusting] = useState<boolean>(false);
  const latestRequestIdRef = useRef<number>(0);

  useEffect(() => {
    if (!isSuperAdmin) {
      setSelectedBranchId(user?.branch_id ?? "");
      return;
    }
    let active = true;
    void fetchBranches()
      .then((list) => {
        if (!active) return;
        setBranches(list);
        setSelectedBranchId((prev) => prev || list[0]?.id || "");
      })
      .catch(() => {
        // Fallback safely
      });
    return () => {
      active = false;
    };
  }, [isSuperAdmin, user?.branch_id]);

  const scopedBranchId = isSuperAdmin
    ? selectedBranchId || undefined
    : user?.branch_id ?? undefined;

  const loadWorkspaceData = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    const requestId = latestRequestIdRef.current + 1;
    latestRequestIdRef.current = requestId;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [queueData, invData] = await Promise.all([
        fetchOrderQueue(accessToken, { branch_id: scopedBranchId }),
        fetchBranchInventory(accessToken, {
          branch_id: scopedBranchId,
          low_stock_only: lowStockOnly,
          expiring_soon_only: expiringOnly,
        }),
      ]);
      if (latestRequestIdRef.current !== requestId) return;
      setOrders(queueData);
      setInventoryData(invData);
    } catch (error) {
      if (latestRequestIdRef.current !== requestId) return;
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load branch inventory and pickup queue.");
      }
    } finally {
      if (latestRequestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [accessToken, scopedBranchId, lowStockOnly, expiringOnly]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  async function handleOrderTransition(
    orderId: string,
    nextStatus: "paid" | "preparing" | "ready_for_pickup" | "completed",
  ): Promise<void> {
    if (!accessToken) return;
    setBusyOrderId(orderId);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const updated = await updateOrderQueueStatus(
        accessToken,
        orderId,
        nextStatus,
      );
      setNoticeMessage(
        `Order ${updated.order_code} moved to ${updated.order_status.replace(/_/g, " ")}.`,
      );
      await loadWorkspaceData();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to update pickup order status.");
      }
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleSweepExpired(): Promise<void> {
    if (!accessToken) return;
    setSweeping(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const res = await sweepExpiredOrders(accessToken, scopedBranchId);
      setNoticeMessage(
        res.swept_count > 0
          ? `Swept ${res.swept_count} expired unpaid orders and restored ${res.restored_units} units to branch stock.`
          : "No expired 24-hour unpaid reservations found.",
      );
      await loadWorkspaceData();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to run expired order sweep.");
      }
    } finally {
      setSweeping(false);
    }
  }

  async function handleAdjustSubmit(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (!accessToken || !adjustTarget) return;
    setErrorMessage(null);
    setNoticeMessage(null);

    const parsed = inventoryAdjustFormSchema.safeParse({
      delta_qty: deltaQty,
      low_stock_threshold: thresholdInput,
      nearest_expiry_date: expiryInput || undefined,
      reason: adjustReason,
    });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Check stock adjustment fields.",
      );
      return;
    }

    setAdjusting(true);
    try {
      const updated = await adjustBranchInventory(
        accessToken,
        adjustTarget.id,
        {
          delta_qty: parsed.data.delta_qty,
          low_stock_threshold: parsed.data.low_stock_threshold,
          nearest_expiry_date: parsed.data.nearest_expiry_date || undefined,
          reason: parsed.data.reason,
        },
      );
      setNoticeMessage(
        `Updated ${updated.product_name} stock to ${updated.stock_qty} units (audit logged).`,
      );
      setAdjustTarget(null);
      await loadWorkspaceData();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to apply stock adjustment.");
      }
    } finally {
      setAdjusting(false);
    }
  }

  const hasAlertFilters = lowStockOnly || expiringOnly;
  const activePickups = orders.filter((o) =>
    ["pending", "paid", "preparing", "ready_for_pickup"].includes(
      o.order_status,
    ),
  );

  return (
    <>
      <WorkspaceShell
        workspaceTitle="Branch Inventory & Pickup Fulfillment"
        workspaceCode="INVENTORY"
        subtitle="Advance online pickup orders, track FEFO supplement expiry dates, and record audited stock adjustments."
        showSessionBanner={false}
        activeNavId={activeTab}
        onSelectNav={(id) => setActiveTab(id as InventoryTabId)}
        navItems={[
          {
            id: "pickups",
            label: "Online Pickup Queue",
            phase: "Live",
            badge: activePickups.length,
          },
          {
            id: "stock",
            label: "Branch Stock & Alerts",
            phase: "Live",
            badge: inventoryData
              ? inventoryData.low_stock_count +
                inventoryData.expiring_soon_count
              : undefined,
          },
        ]}
        kpis={[
          {
            label: "Active Warehouse",
            value: inventoryData?.branch_name ?? user?.branch_name ?? "Club",
            detail: "Branch-isolated inventory ledger",
          },
          {
            label: "Active Pickups",
            value: String(activePickups.length),
            detail: "Pending through Ready for Pickup",
          },
          {
            label: "Low-Stock Alerts",
            value: String(inventoryData?.low_stock_count ?? 0),
            detail: "SKUs at or below threshold",
          },
          {
            label: "Near-Expiry (<=30d)",
            value: String(inventoryData?.expiring_soon_count ?? 0),
            detail: "FEFO batch monitoring",
          },
        ]}
        extraContent={
          <div className="min-w-0 space-y-6">
            <section
              aria-label="Inventory warehouse controls"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E2DF] bg-white px-5 py-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                {isSuperAdmin && branches.length > 0 ? (
                  <label className="flex items-center gap-2 text-xs font-medium text-[#111111]">
                    <span>Warehouse:</span>
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="min-h-10 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#111111]"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="text-xs text-[#5F5F5C]">
                    Fulfillment &amp; FEFO ledger for{" "}
                    <strong className="font-medium text-[#111111]">
                      {inventoryData?.branch_name ?? user?.branch_name}
                    </strong>
                    .
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sweeping}
                  onClick={() => void handleSweepExpired()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
                >
                  <Clock className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
                  {sweeping ? "Sweeping..." : "Sweep 24h Unpaid"}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadWorkspaceData()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-4 py-1.5 text-xs font-medium text-[#111111]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Refresh
                </button>
              </div>
            </section>

            {noticeMessage ? (
              <div
                role="status"
                className="flex items-center gap-2 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3.5 text-xs text-[#15803D]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{noticeMessage}</span>
              </div>
            ) : null}

            {errorMessage ? (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-5 py-3.5 text-xs text-[#DC2626]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {/* Mobile Tab Switcher */}
            <div
              role="tablist"
              aria-label="Inventory sections"
              className="flex flex-wrap gap-2 lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "pickups"}
                onClick={() => setActiveTab("pickups")}
                className={`min-h-11 rounded-full px-4 py-2 text-xs font-medium ${
                  activeTab === "pickups"
                    ? "bg-[#0A0A0A] text-white"
                    : "border border-[#E2E2DF] bg-white text-[#5F5F5C]"
                }`}
              >
                Pickup Queue ({activePickups.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "stock"}
                onClick={() => setActiveTab("stock")}
                className={`min-h-11 rounded-full px-4 py-2 text-xs font-medium ${
                  activeTab === "stock"
                    ? "bg-[#0A0A0A] text-white"
                    : "border border-[#E2E2DF] bg-white text-[#5F5F5C]"
                }`}
              >
                Branch Stock
              </button>
            </div>

            {activeTab === "pickups" ? (
              <section
                aria-label="Branch online pickup queue"
                className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
              >
                <div className="border-b border-[#E2E2DF] pb-4">
                  <p className="text-xs text-[#5F5F5C]">(Click &amp; Collect)</p>
                  <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
                    <PackageCheck
                      className="h-4 w-4 text-[#FF5A1F]"
                      aria-hidden="true"
                    />
                    Pickup fulfillment queue
                  </h2>
                </div>

                {orders.length === 0 ? (
                  <p className="py-10 text-center text-sm text-[#5F5F5C]">
                    No online pickup orders for this branch yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E2E2DF]">
                    {orders.map((order) => {
                      const isBusy = busyOrderId === order.id;
                      return (
                        <li
                          key={order.id}
                          className="flex flex-wrap items-start justify-between gap-4 py-4"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#111111] tabular-nums">
                                {order.order_code}
                              </span>
                              <StatusBadge status={order.order_status} />
                              <span className="text-xs font-medium text-[#111111]">
                                {order.customer_name ?? "Member"}
                              </span>
                            </div>
                            <p className="text-xs text-[#5F5F5C] tabular-nums">
                              {formatPhp(order.total_amount_php, true)} ·{" "}
                              {formatManilaDateTime(order.created_at)}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {order.items.map((it) => (
                                <span
                                  key={`${order.id}-${it.product_id}`}
                                  className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[11px] text-[#111111]"
                                >
                                  {it.quantity}x {it.product_name}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {order.order_status === "pending" ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOrderTransition(order.id, "paid")
                                }
                                className="inline-flex min-h-10 items-center rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Mark Counter Paid
                              </button>
                            ) : null}
                            {order.order_status === "paid" ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOrderTransition(
                                    order.id,
                                    "preparing",
                                  )
                                }
                                className="inline-flex min-h-10 items-center rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Start Preparing
                              </button>
                            ) : null}
                            {order.order_status === "preparing" ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOrderTransition(
                                    order.id,
                                    "ready_for_pickup",
                                  )
                                }
                                className="inline-flex min-h-10 items-center rounded-full bg-[#FF5A1F] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Ready for Pickup
                              </button>
                            ) : null}
                            {order.order_status === "ready_for_pickup" ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOrderTransition(
                                    order.id,
                                    "completed",
                                  )
                                }
                                className="inline-flex min-h-10 items-center rounded-full bg-[#15803D] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Complete Release
                              </button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : (
              <section
                aria-label="Branch stock and FEFO alerts"
                className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
                  <div>
                    <p className="text-xs text-[#5F5F5C]">(FEFO Ledger)</p>
                    <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
                      <Boxes
                        className="h-4 w-4 text-[#FF5A1F]"
                        aria-hidden="true"
                      />
                      Branch stock &amp; expiry monitor
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      aria-pressed={lowStockOnly}
                      onClick={() => setLowStockOnly((p) => !p)}
                      className={`min-h-10 rounded-full px-3.5 py-1.5 text-xs font-medium ${
                        lowStockOnly
                          ? "bg-[#D97706] text-white"
                          : "border border-[#E2E2DF] bg-[#F5F5F4] text-[#111111]"
                      }`}
                    >
                      Low Stock ({inventoryData?.low_stock_count ?? 0})
                    </button>
                    <button
                      type="button"
                      aria-pressed={expiringOnly}
                      onClick={() => setExpiringOnly((p) => !p)}
                      className={`min-h-10 rounded-full px-3.5 py-1.5 text-xs font-medium ${
                        expiringOnly
                          ? "bg-[#DC2626] text-white"
                          : "border border-[#E2E2DF] bg-[#F5F5F4] text-[#111111]"
                      }`}
                    >
                      Expiring &lt;=30d (
                      {inventoryData?.expiring_soon_count ?? 0})
                    </button>
                  </div>
                </div>

                {loading && (!inventoryData || inventoryData.items.length === 0) ? (
                  <p className="py-10 text-center text-sm text-[#5F5F5C]">
                    Loading branch inventory...
                  </p>
                ) : !inventoryData ? (
                  <p className="py-10 text-center text-sm text-[#5F5F5C]">
                    Branch inventory could not be loaded. Click Refresh to retry.
                  </p>
                ) : inventoryData.items.length === 0 ? (
                  hasAlertFilters ? (
                    <div className="space-y-3 py-10 text-center">
                      <p className="text-sm text-[#5F5F5C]">
                        No inventory items match the active alert filters.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setLowStockOnly(false);
                          setExpiringOnly(false);
                        }}
                        className="inline-flex min-h-10 items-center rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
                      >
                        Show all branch SKUs
                      </button>
                    </div>
                  ) : (
                    <p className="py-10 text-center text-sm text-[#5F5F5C]">
                      No inventory SKUs are stocked for this branch yet.
                    </p>
                  )
                ) : (
                  <ul className="divide-y divide-[#E2E2DF]">
                    {inventoryData.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-4 py-4"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-[#111111]">
                              {item.product_name}
                            </span>
                            {item.is_low_stock ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#D97706]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#92400E]">
                                <AlertTriangle
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Low stock
                              </span>
                            ) : null}
                            {item.is_expiring_soon ? (
                              <span className="rounded-full bg-[#DC2626]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#DC2626] tabular-nums">
                                Expires in {item.days_until_expiry}d
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-[#5F5F5C] tabular-nums">
                            {item.sku}
                            {item.variant_label
                              ? ` · ${item.variant_label}`
                              : ""}{" "}
                            · {formatPhp(item.price_php)} · Stock:{" "}
                            <strong className="text-[#111111]">
                              {item.stock_qty}
                            </strong>{" "}
                            (min {item.low_stock_threshold})
                            {item.nearest_expiry_date
                              ? ` · Exp ${formatManilaDate(item.nearest_expiry_date)}`
                              : ""}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setAdjustTarget(item);
                            setDeltaQty("10");
                            setThresholdInput(String(item.low_stock_threshold));
                            setExpiryInput(item.nearest_expiry_date ?? "");
                            setAdjustReason("");
                          }}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
                        >
                          <SlidersHorizontal
                            className="h-3.5 w-3.5 text-[#FF5A1F]"
                            aria-hidden="true"
                          />
                          Stock-In / Adjust
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        }
      />

      <ModalDialog
        open={adjustTarget !== null}
        onClose={() => {
          if (!adjusting) setAdjustTarget(null);
        }}
        eyebrow="(Audited Stock Adjustment)"
        title="Adjust branch inventory"
        subtitle={
          adjustTarget
            ? `${adjustTarget.product_name} · Current stock: ${adjustTarget.stock_qty} units`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleAdjustSubmit(e)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="inv-delta"
                className="block text-xs font-medium text-[#111111]"
              >
                Quantity delta (+restock / -write-off)
              </label>
              <input
                id="inv-delta"
                type="number"
                required
                value={deltaQty}
                onChange={(e) => setDeltaQty(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 text-sm text-[#111111] tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="inv-threshold"
                className="block text-xs font-medium text-[#111111]"
              >
                Low-stock threshold
              </label>
              <input
                id="inv-threshold"
                type="number"
                min={0}
                required
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 text-sm text-[#111111] tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="inv-expiry"
              className="block text-xs font-medium text-[#111111]"
            >
              Nearest batch expiry date (optional)
            </label>
            <input
              id="inv-expiry"
              type="date"
              value={expiryInput}
              onChange={(e) => setExpiryInput(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-white px-3.5 text-sm text-[#111111] tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="inv-reason"
              className="block text-xs font-medium text-[#111111]"
            >
              Mandatory adjustment reason (audit logged)
            </label>
            <textarea
              id="inv-reason"
              rows={3}
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Supplier delivery #402, damaged seal write-off, or cycle count..."
              className="w-full rounded-xl border border-[#E2E2DF] bg-white p-3 text-sm text-[#111111]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={adjusting}
              onClick={() => setAdjustTarget(null)}
              className="inline-flex min-h-11 items-center rounded-full border border-[#E2E2DF] px-5 py-2 text-xs font-medium text-[#111111]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjusting}
              className="inline-flex min-h-11 items-center rounded-full bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-white"
            >
              {adjusting ? "Saving..." : "Save adjustment"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
