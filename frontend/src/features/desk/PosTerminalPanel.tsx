import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  CheckCircle2,
  FileText,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import { ApiError } from "../../api/client";
import { fetchBranchInventory, submitPosCheckout } from "../../api/phase5";
import { lookupMemberships } from "../../api/qr";
import { fetchPlans } from "../../api/public";
import { QrCodeCanvas } from "../../components/QrCodeCanvas";
import { useAuth } from "../../context/AuthContext";
import { formatPhp } from "../../lib/format";
import type {
  InventoryItemResponse,
  PosCheckoutResponse,
} from "../../schemas/phase5";
import type { PaymentMethod } from "../../schemas/portal";
import type { MembershipPlan } from "../../schemas/public";
import type { MemberLookupItem } from "../../schemas/qr";
import { DigitalReceiptModal } from "../portal/DigitalReceiptModal";

export interface PosTerminalPanelProps {
  branchId?: string;
  branchName?: string;
  onCompleted?: (res: PosCheckoutResponse) => void;
}

interface PosBasketLine {
  item: InventoryItemResponse;
  quantity: number;
}

export function PosTerminalPanel({
  branchId,
  branchName,
  onCompleted,
}: PosTerminalPanelProps) {
  const { accessToken, user } = useAuth();
  const [inventory, setInventory] = useState<InventoryItemResponse[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Basket & transaction state
  const [basket, setBasket] = useState<PosBasketLine[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [customerQuery, setCustomerQuery] = useState<string>("");
  const [customerMatches, setCustomerMatches] = useState<MemberLookupItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] =
    useState<MemberLookupItem | null>(null);
  const [guestName, setGuestName] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [discountPhp, setDiscountPhp] = useState<string>("0");
  const [discountReason, setDiscountReason] = useState<string>("");
  const [cashTendered, setCashTendered] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [lastCheckout, setLastCheckout] = useState<PosCheckoutResponse | null>(
    null,
  );
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);

  const loadPosCatalog = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [invData, plansData] = await Promise.all([
        fetchBranchInventory(accessToken, { branch_id: branchId }),
        fetchPlans(),
      ]);
      setInventory(invData.items);
      setPlans(plansData);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load POS catalog.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchId]);

  useEffect(() => {
    void loadPosCatalog();
    setBasket([]);
  }, [loadPosCatalog]);

  async function handleCustomerSearch(): Promise<void> {
    if (!accessToken || !customerQuery.trim()) {
      setCustomerMatches([]);
      return;
    }
    try {
      const res = await lookupMemberships(accessToken, {
        q: customerQuery.trim(),
        branch_id: branchId,
        page_size: 5,
      });
      setCustomerMatches(res.items.filter((m) => m.user_id !== null));
    } catch {
      setCustomerMatches([]);
    }
  }

  function addItem(inv: InventoryItemResponse): void {
    if (inv.stock_qty <= 0) return;
    setBasket((prev) => {
      const existing = prev.find((l) => l.item.product_id === inv.product_id);
      if (existing) {
        return prev.map((l) =>
          l.item.product_id === inv.product_id
            ? { ...l, quantity: Math.min(inv.stock_qty, l.quantity + 1) }
            : l,
        );
      }
      return [...prev, { item: inv, quantity: 1 }];
    });
  }

  function updateQty(productId: string, delta: number): void {
    setBasket((prev) =>
      prev
        .map((l) =>
          l.item.product_id === productId
            ? {
                ...l,
                quantity: Math.min(
                  l.item.stock_qty,
                  Math.max(0, l.quantity + delta),
                ),
              }
            : l,
        )
        .filter((l) => l.quantity > 0),
    );
  }

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  const subtotalPhp = useMemo(() => {
    const itemsSum = basket.reduce(
      (sum, l) => sum + l.item.price_php * l.quantity,
      0,
    );
    const planSum = selectedPlan ? selectedPlan.price_php : 0;
    return itemsSum + planSum;
  }, [basket, selectedPlan]);

  const parsedDiscount = Math.max(0, Number(discountPhp) || 0);
  const netTotalPhp = Math.max(0, subtotalPhp - parsedDiscount);
  const parsedCash = Number(cashTendered);
  const changeDuePhp =
    paymentMethod === "cash" &&
    Number.isFinite(parsedCash) &&
    parsedCash >= netTotalPhp
      ? parsedCash - netTotalPhp
      : 0;
  const needsManagerApproval =
    parsedDiscount > 200 && user?.role === "front_desk";

  async function handleCheckoutSubmit(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMessage(null);

    if (!selectedPlan && basket.length === 0) {
      setErrorMessage("Add at least one product or membership plan.");
      return;
    }
    if (parsedDiscount > subtotalPhp) {
      setErrorMessage("Discount cannot exceed transaction subtotal.");
      return;
    }
    if (parsedDiscount > 0 && !discountReason.trim()) {
      setErrorMessage("Enter a discount reason before applying a discount.");
      return;
    }
    if (
      paymentMethod === "cash" &&
      cashTendered.trim() !== "" &&
      (!Number.isFinite(parsedCash) || parsedCash < netTotalPhp)
    ) {
      setErrorMessage("Cash tendered is less than the net amount due.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPosCheckout(accessToken, {
        branch_id: branchId,
        customer_id: selectedCustomer?.user_id ?? undefined,
        client_name: guestName.trim() || undefined,
        membership_plan_id: selectedPlan?.id,
        items: basket.map((l) => ({
          product_id: l.item.product_id,
          quantity: l.quantity,
        })),
        payment_method: paymentMethod,
        cash_tendered_php:
          paymentMethod === "cash" && cashTendered.trim() !== ""
            ? parsedCash
            : netTotalPhp,
        discount_amount_php: parsedDiscount,
        discount_reason:
          parsedDiscount > 0 ? discountReason.trim() : undefined,
      });

      setLastCheckout(res);
      setBasket([]);
      setSelectedPlanId("");
      setDiscountPhp("0");
      setDiscountReason("");
      setCashTendered("");
      setGuestName("");
      await loadPosCatalog();
      onCompleted?.(res);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to complete POS checkout.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Catalog Selector */}
        <section
          aria-label="POS counter product and plan catalog"
          className="min-w-0 space-y-5 rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-7"
        >
          <div className="border-b border-[#E2E2DF] pb-4">
            <p className="text-xs text-[#5F5F5C]">(Counter POS Catalog)</p>
            <h2 className="mt-1 text-lg font-medium text-[#111111]">
              Tap merch or plans · {branchName ?? "Assigned Club"}
            </h2>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="pos-plan-select"
              className="block text-xs font-medium text-[#111111]"
            >
              Optional membership or walk-in pass
            </label>
            <select
              id="pos-plan-select"
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-2 text-xs font-medium text-[#111111]"
            >
              <option value="">None (merchandise only)</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name} — {formatPhp(plan.price_php)}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2" aria-busy="true">
              <div className="h-24 rounded-xl bg-[#F5F5F4]" />
              <div className="h-24 rounded-xl bg-[#F5F5F4]" />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {inventory.map((item) => {
                const inQty =
                  basket.find((b) => b.item.product_id === item.product_id)
                    ?.quantity ?? 0;
                const disabled =
                  item.stock_qty <= 0 || inQty >= item.stock_qty;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => addItem(item)}
                    className="flex min-h-20 flex-col justify-between rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-3.5 text-left transition hover:border-[#111111] hover:bg-white disabled:opacity-45"
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <span className="text-xs font-medium text-[#111111]">
                        {item.product_name}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-[#111111] tabular-nums">
                        {formatPhp(item.price_php)}
                      </span>
                    </div>
                    <div className="mt-2 flex w-full items-center justify-between text-[11px] text-[#5F5F5C] tabular-nums">
                      <span>{item.variant_label ?? item.sku}</span>
                      <span>
                        {item.stock_qty} left{inQty > 0 ? ` (${inQty} in bag)` : ""}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* POS Checkout Register */}
        <section
          aria-label="POS checkout register"
          className="min-w-0 space-y-5 rounded-2xl border border-[#E2E2DF] bg-white p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-[#E2E2DF] pb-4">
            <div>
              <p className="text-xs text-[#5F5F5C]">(Cash &amp; Wallet Register)</p>
              <h3 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
                <ShoppingCart
                  className="h-4 w-4 text-[#FF5A1F]"
                  aria-hidden="true"
                />
                Counter Ticket
              </h3>
            </div>
          </div>

          {/* Optional Member Attachment */}
          <div className="space-y-2 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-3.5">
            <p className="text-[11px] font-medium text-[#111111]">
              Attach Member Account (optional)
            </p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5F5F5C]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={customerQuery}
                  onChange={(e) => setCustomerQuery(e.target.value)}
                  placeholder="Name or email..."
                  className="min-h-10 w-full rounded-full border border-[#E2E2DF] bg-white pl-8 pr-3 text-xs text-[#111111]"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleCustomerSearch()}
                className="min-h-10 rounded-full border border-[#E2E2DF] bg-white px-3.5 text-xs font-medium text-[#111111]"
              >
                Find
              </button>
            </div>

            {selectedCustomer ? (
              <div className="flex items-center justify-between text-xs text-[#15803D]">
                <span>Attached: {selectedCustomer.full_name}</span>
                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  className="underline"
                >
                  Clear
                </button>
              </div>
            ) : customerMatches.length > 0 ? (
              <ul className="space-y-1 pt-1">
                {customerMatches.map((m) => (
                  <li key={m.membership_id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(m);
                        setCustomerMatches([]);
                      }}
                      className="w-full rounded-lg bg-white px-2.5 py-1.5 text-left text-xs text-[#111111] hover:bg-[#ECECE9]"
                    >
                      {m.full_name} ({m.email ?? m.plan_name})
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Or walk-in guest name (optional)"
                className="min-h-10 w-full rounded-lg border border-[#E2E2DF] bg-white px-3 text-xs text-[#111111]"
              />
            )}
          </div>

          <form
            onSubmit={(e) => void handleCheckoutSubmit(e)}
            className="space-y-4"
          >
            {/* Line Items Summary */}
            <div className="space-y-2 border-b border-[#E2E2DF] pb-3 text-xs">
              {selectedPlan ? (
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#111111]">
                    Plan: {selectedPlan.name}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatPhp(selectedPlan.price_php, true)}
                  </span>
                </div>
              ) : null}

              {basket.map((line) => (
                <div
                  key={line.item.product_id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="min-w-0 flex-1 truncate text-[#111111]">
                    {line.item.product_name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateQty(line.item.product_id, -1)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E2E2DF]"
                    >
                      <Minus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <span className="w-5 text-center tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={line.quantity >= line.item.stock_qty}
                      onClick={() => updateQty(line.item.product_id, 1)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E2E2DF] disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateQty(line.item.product_id, -line.quantity)
                      }
                      className="inline-flex h-7 w-7 items-center justify-center text-[#DC2626]"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}

              {!selectedPlan && basket.length === 0 ? (
                <p className="text-[#5F5F5C]">
                  Select a plan or tap products on the left.
                </p>
              ) : null}
            </div>

            {/* Discount + Payment Method + Cash Tendered */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="pos-discount"
                  className="block text-[11px] font-medium text-[#111111]"
                >
                  Discount (PHP)
                </label>
                <input
                  id="pos-discount"
                  type="number"
                  min={0}
                  step="1"
                  value={discountPhp}
                  onChange={(e) => setDiscountPhp(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-[#E2E2DF] bg-white px-3 text-xs text-[#111111] tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="pos-method"
                  className="block text-[11px] font-medium text-[#111111]"
                >
                  Payment method
                </label>
                <select
                  id="pos-method"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                  className="min-h-10 w-full rounded-xl border border-[#E2E2DF] bg-white px-3 text-xs text-[#111111]"
                >
                  <option value="cash">Cash</option>
                  <option value="gcash">GCash</option>
                  <option value="maya">Maya</option>
                  <option value="card">Card</option>
                </select>
              </div>
            </div>

            {parsedDiscount > 0 ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="pos-discount-reason"
                  className="block text-[11px] font-medium text-[#111111]"
                >
                  Discount reason (required)
                </label>
                <input
                  id="pos-discount-reason"
                  type="text"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="Student discount, bundle promo..."
                  className="min-h-10 w-full rounded-xl border border-[#E2E2DF] bg-white px-3 text-xs text-[#111111]"
                />
                {needsManagerApproval ? (
                  <p className="flex items-center gap-1.5 text-[11px] text-[#92400E]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Discounts above ₱200 route to Branch Manager approval.
                  </p>
                ) : null}
              </div>
            ) : null}

            {paymentMethod === "cash" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="pos-cash-tendered"
                    className="block text-[11px] font-medium text-[#111111]"
                  >
                    Cash tendered (PHP)
                  </label>
                  <input
                    id="pos-cash-tendered"
                    type="number"
                    min={0}
                    step="1"
                    placeholder={String(netTotalPhp)}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#E2E2DF] bg-white px-3 text-xs text-[#111111] tabular-nums"
                  />
                </div>
                <div className="flex flex-col justify-center rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-2 text-xs">
                  <span className="text-[11px] text-[#5F5F5C]">Change due</span>
                  <span className="font-semibold text-[#111111] tabular-nums">
                    {formatPhp(changeDuePhp, true)}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between border-t border-[#E2E2DF] pt-3">
              <span className="text-xs text-[#5F5F5C]">Net Total</span>
              <span className="text-xl font-semibold text-[#111111] tabular-nums">
                {formatPhp(netTotalPhp, true)}
              </span>
            </div>

            {errorMessage ? (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-[#DC2626]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || (basket.length === 0 && !selectedPlan)}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
            >
              <Banknote className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              {submitting ? "Processing..." : "Complete Counter Checkout"}
            </button>
          </form>

          {lastCheckout ? (
            <div className="space-y-3 rounded-2xl border border-[#15803D]/30 bg-[#15803D]/10 p-4 text-xs text-[#14532D]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {lastCheckout.requires_manager_approval
                    ? "Queued for Manager Approval"
                    : "POS Sale Recorded"}
                </span>
                <button
                  type="button"
                  onClick={() => setReceiptPaymentId(lastCheckout.payment_id)}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-medium text-[#111111]"
                >
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  Receipt
                </button>
              </div>
              <p className="tabular-nums">
                {lastCheckout.receipt_number} · Paid{" "}
                {formatPhp(lastCheckout.total_amount_php, true)} · Change{" "}
                {formatPhp(lastCheckout.change_due_php, true)}
              </p>
              {lastCheckout.walk_in_qr_token ? (
                <div className="flex flex-col items-center gap-2 rounded-xl bg-white p-3">
                  <QrCodeCanvas
                    value={lastCheckout.walk_in_qr_token}
                    size={132}
                    label="POS Walk-In QR Slip"
                  />
                  <code className="w-full truncate text-center text-[10px] text-[#111111]">
                    {lastCheckout.walk_in_qr_token}
                  </code>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      {accessToken ? (
        <DigitalReceiptModal
          open={receiptPaymentId !== null}
          paymentId={receiptPaymentId}
          accessToken={accessToken}
          onClose={() => setReceiptPaymentId(null)}
        />
      ) : null}
    </>
  );
}
