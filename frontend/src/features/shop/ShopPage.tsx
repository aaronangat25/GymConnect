import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Info,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { createPickupOrder } from "../../api/phase5";
import { fetchBranches, fetchShopProducts } from "../../api/public";
import { AiInquiryChatbot } from "../../components/AiInquiryChatbot";
import { ModalDialog } from "../../components/ModalDialog";
import { useAuth } from "../../context/AuthContext";
import {
  formatManilaDate,
  formatNutritionHighlights,
  formatPhp,
  getRoleHomePath,
} from "../../lib/format";
import type { OrderSummary } from "../../schemas/phase5";
import type { PaymentMethod, SubscribeResponse } from "../../schemas/portal";
import type {
  Branch,
  ProductCategory,
  ShopCatalogResponse,
  ShopProduct,
} from "../../schemas/public";
import { DigitalReceiptModal } from "../portal/DigitalReceiptModal";
import { SimulatedGatewayModal } from "../portal/SimulatedGatewayModal";

interface CartLine {
  product: ShopProduct;
  quantity: number;
}

const CATEGORY_TABS: readonly { value: ProductCategory | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "supplement", label: "Supplements" },
  { value: "apparel", label: "Apparel" },
  { value: "accessory", label: "Accessories" },
];

export function ShopPage() {
  const { user, accessToken } = useAuth();
  const [searchParams] = useSearchParams();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    searchParams.get("branch_id") ?? user?.branch_id ?? "",
  );
  const [category, setCategory] = useState<ProductCategory | "">("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [catalog, setCatalog] = useState<ShopCatalogResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Cart & checkout state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("gcash");
  const [submittingOrder, setSubmittingOrder] = useState<boolean>(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [nutritionModalProduct, setNutritionModalProduct] =
    useState<ShopProduct | null>(null);

  // Gateway & receipt modals
  const [gatewayCheckout, setGatewayCheckout] =
    useState<SubscribeResponse | null>(null);
  const [gatewayOpen, setGatewayOpen] = useState<boolean>(false);
  const [gatewayOrderLabel, setGatewayOrderLabel] = useState<string>("");
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchBranches()
      .then((list) => {
        if (!active) return;
        setBranches(list);
        setSelectedBranchId(
          (prev) => prev || user?.branch_id || list[0]?.id || "",
        );
      })
      .catch(() => {
        if (active) setErrorMessage("Unable to load IronPulse branches.");
      });
    return () => {
      active = false;
    };
  }, [user?.branch_id]);

  const loadCatalog = useCallback(async (): Promise<void> => {
    if (!selectedBranchId) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchShopProducts({
        branch_id: selectedBranchId,
        category: category || undefined,
        search: searchTerm.trim() || undefined,
      });
      setCatalog(res);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load branch pickup catalog.");
      }
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, category, searchTerm]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  function handleBranchChange(nextBranchId: string): void {
    setSelectedBranchId(nextBranchId);
    setCart([]);
    setCheckoutNotice(null);
  }

  function addToCart(product: ShopProduct): void {
    if (product.stock_qty <= 0) return;
    setCheckoutNotice(null);
    setCart((prev) => {
      const existing = prev.find((line) => line.product.id === product.id);
      if (existing) {
        const nextQty = Math.min(product.stock_qty, existing.quantity + 1);
        return prev.map((line) =>
          line.product.id === product.id ? { ...line, quantity: nextQty } : line,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  }

  function updateCartQty(productId: string, delta: number): void {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.product.id !== productId) return line;
          const nextQty = Math.min(
            line.product.stock_qty,
            Math.max(0, line.quantity + delta),
          );
          return { ...line, quantity: nextQty };
        })
        .filter((line) => line.quantity > 0),
    );
  }

  const cartTotal = useMemo(
    () =>
      cart.reduce(
        (sum, line) => sum + line.product.price_php * line.quantity,
        0,
      ),
    [cart],
  );

  const cartItemCount = useMemo(
    () => cart.reduce((sum, line) => sum + line.quantity, 0),
    [cart],
  );

  async function handleCheckout(): Promise<void> {
    if (!accessToken || !selectedBranchId || cart.length === 0) return;
    setSubmittingOrder(true);
    setErrorMessage(null);
    setCheckoutNotice(null);

    try {
      const order: OrderSummary = await createPickupOrder(accessToken, {
        branch_id: selectedBranchId,
        payment_method: paymentMethod,
        items: cart.map((line) => ({
          product_id: line.product.id,
          quantity: line.quantity,
        })),
      });

      setCart([]);
      void loadCatalog();

      if (
        paymentMethod !== "cash" &&
        order.payment_id &&
        order.checkout_token &&
        order.receipt_number
      ) {
        setGatewayCheckout({
          membership_id: order.id,
          payment_id: order.payment_id,
          receipt_number: order.receipt_number,
          amount_php: order.total_amount_php,
          payment_method: paymentMethod,
          membership_status: "pending",
          payment_status: "pending",
          checkout_token: order.checkout_token,
          simulated_checkout_url: "/portal/orders",
        });
        setGatewayOrderLabel(`Pickup Order ${order.order_code}`);
        setGatewayOpen(true);
      } else {
        setCheckoutNotice(
          `Reserved ${order.order_code} for counter cash pickup at ${order.branch_name}. Pay within 24 hours to avoid auto-release.`,
        );
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to reserve your pickup order right now.");
      }
    } finally {
      setSubmittingOrder(false);
    }
  }

  const activeBranchName =
    catalog?.branch_name ??
    branches.find((b) => b.id === selectedBranchId)?.name ??
    "Selected Club";

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F5F5F4] text-[#111111]">
      <header className="sticky top-0 z-30 border-b border-[#E2E2DF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to={user ? getRoleHomePath(user.role) : "/"}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {user ? "Back to Portal" : "Back to Home"}
            </Link>
            <div className="min-w-0">
              <h1 className="text-base font-semibold tracking-[-0.02em] text-[#111111]">
                IronPulse Counter Pickup Shop
              </h1>
              <p className="text-[11px] text-[#5F5F5C]">
                Live branch inventory · Atomic stock reservation · In-club pickup only
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user?.role === "customer" ? (
              <Link
                to="/portal/orders"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E2E2DF] bg-white px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#F5F5F4]"
              >
                My Pickup Orders
              </Link>
            ) : !user ? (
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-white"
              >
                Sign in to order
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-24 pt-7 sm:px-8">
        {/* Filters Bar */}
        <section
          aria-label="Shop branch and category filters"
          className="rounded-2xl border border-[#E2E2DF] bg-white p-5"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-[#111111]">
                <span>Pickup Branch:</span>
                <select
                  value={selectedBranchId}
                  onChange={(e) => handleBranchChange(e.target.value)}
                  className="min-h-11 max-w-full rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111]"
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>

              <div
                role="group"
                aria-label="Filter products by category"
                className="flex flex-wrap gap-1.5"
              >
                {CATEGORY_TABS.map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={() => setCategory(tab.value)}
                    className={`min-h-10 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                      category === tab.value
                        ? "bg-[#0A0A0A] text-white"
                        : "border border-[#E2E2DF] bg-[#F5F5F4] text-[#5F5F5C] hover:text-[#111111]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-64">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F5F5C]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search supplements or gear..."
                aria-label="Search shop catalog"
                className="min-h-11 w-full rounded-full border border-[#E2E2DF] bg-[#F5F5F4] pl-10 pr-4 text-xs text-[#111111] placeholder:text-[#9E9E9E] focus:border-[#111111] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </section>

        {checkoutNotice ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3.5 text-xs text-[#15803D]"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{checkoutNotice}</span>
            </div>
            {user?.role === "customer" ? (
              <Link
                to="/portal/orders"
                className="font-semibold underline underline-offset-4"
              >
                View My Orders
              </Link>
            ) : null}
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

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Product Grid */}
          <div className="min-w-0 lg:col-span-8">
            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-52 rounded-2xl border border-[#E2E2DF] bg-white p-6"
                  />
                ))}
              </div>
            ) : !catalog || catalog.items.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E2DF] bg-white p-8 text-center text-sm text-[#5F5F5C]">
                No items matched your filter at {activeBranchName}.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {catalog.items.map((product) => {
                  const outOfStock = product.stock_qty <= 0;
                  const inCartQty =
                    cart.find((c) => c.product.id === product.id)?.quantity ?? 0;
                  const highlights = formatNutritionHighlights(
                    product.nutrition_facts,
                  );

                  return (
                    <article
                      key={product.id}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E2E2DF] bg-white p-5"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium uppercase tracking-wide text-[#5F5F5C]">
                            {product.category}
                          </span>
                          {outOfStock ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#DC2626]">
                              <Ban className="h-3 w-3" aria-hidden="true" />
                              Out of stock
                            </span>
                          ) : product.is_low_stock ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#D97706]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#92400E] tabular-nums">
                              <AlertTriangle
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              Low stock ({product.stock_qty})
                            </span>
                          ) : (
                            <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[11px] font-medium text-[#111111] tabular-nums">
                              {product.stock_qty} in stock
                            </span>
                          )}
                        </div>

                        <div>
                          <h2 className="text-base font-medium text-[#111111]">
                            {product.name}
                          </h2>
                          {product.variant_label ? (
                            <p className="text-xs text-[#5F5F5C]">
                              {product.variant_label}
                            </p>
                          ) : null}
                        </div>

                        {product.description ? (
                          <p className="text-xs leading-relaxed text-[#5F5F5C]">
                            {product.description}
                          </p>
                        ) : null}

                        {highlights.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {highlights.map((h) => (
                              <span
                                key={h}
                                className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[10px] text-[#5F5F5C]"
                              >
                                {h}
                              </span>
                            ))}
                          </div>
                        ) : null}

                        {product.nearest_expiry_date ? (
                          <p className="text-[11px] text-[#5F5F5C] tabular-nums">
                            Batch exp: {formatManilaDate(product.nearest_expiry_date)}
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E2DF] pt-4">
                        <span className="text-lg font-semibold text-[#111111] tabular-nums">
                          {formatPhp(product.price_php)}
                        </span>

                        <div className="flex items-center gap-2">
                          {product.nutrition_facts ? (
                            <button
                              type="button"
                              onClick={() => setNutritionModalProduct(product)}
                              aria-label={`Nutrition facts for ${product.name}`}
                              className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-1.5 text-xs font-medium text-[#111111]"
                            >
                              <Info className="h-3.5 w-3.5" aria-hidden="true" />
                              Facts
                            </button>
                          ) : null}

                          <button
                            type="button"
                            disabled={
                              outOfStock || inCartQty >= product.stock_qty
                            }
                            onClick={() => addToCart(product)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-45"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            {inCartQty > 0 ? `Add (${inCartQty})` : "Add"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pickup Cart Sidebar */}
          <aside
            aria-label="Pickup cart"
            className="min-w-0 lg:col-span-4"
          >
            <div className="sticky top-24 rounded-2xl border border-[#E2E2DF] bg-white p-6">
              <div className="flex items-center justify-between border-b border-[#E2E2DF] pb-4">
                <div>
                  <p className="text-xs text-[#5F5F5C]">(In-Club Pickup)</p>
                  <h2 className="mt-0.5 flex items-center gap-2 text-lg font-medium text-[#111111]">
                    <ShoppingBag
                      className="h-4 w-4 text-[#FF5A1F]"
                      aria-hidden="true"
                    />
                    Pickup Basket ({cartItemCount})
                  </h2>
                </div>
                <span className="text-xs text-[#5F5F5C]">
                  {activeBranchName}
                </span>
              </div>

              {cart.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#5F5F5C]">
                  Add supplements or training gear from {activeBranchName} to
                  reserve stock for counter pickup.
                </p>
              ) : (
                <div className="mt-4 space-y-4">
                  <ul className="divide-y divide-[#E2E2DF]">
                    {cart.map((line) => (
                      <li
                        key={line.product.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[#111111]">
                            {line.product.name}
                          </p>
                          <p className="text-[11px] text-[#5F5F5C] tabular-nums">
                            {formatPhp(line.product.price_php)} each
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Decrease quantity of ${line.product.name}`}
                            onClick={() => updateCartQty(line.product.id, -1)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E2E2DF] text-[#111111]"
                          >
                            <Minus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <span className="w-6 text-center text-xs font-semibold tabular-nums">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={line.quantity >= line.product.stock_qty}
                            aria-label={`Increase quantity of ${line.product.name}`}
                            onClick={() => updateCartQty(line.product.id, 1)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E2E2DF] text-[#111111] disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${line.product.name}`}
                            onClick={() =>
                              updateCartQty(line.product.id, -line.quantity)
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="space-y-2 border-t border-[#E2E2DF] pt-4">
                    <p className="text-xs font-medium text-[#111111]">
                      Payment method
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "gcash", label: "GCash" },
                          { id: "maya", label: "Maya" },
                          { id: "card", label: "Card" },
                          { id: "cash", label: "Counter Cash" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaymentMethod(opt.id)}
                          className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                            paymentMethod === opt.id
                              ? "border-[#0A0A0A] bg-[#0A0A0A] text-white"
                              : "border-[#E2E2DF] bg-[#F5F5F4] text-[#111111]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E2E2DF] pt-4">
                    <span className="text-xs text-[#5F5F5C]">Pickup Total</span>
                    <span className="text-xl font-semibold text-[#111111] tabular-nums">
                      {formatPhp(cartTotal, true)}
                    </span>
                  </div>

                  {user?.role === "customer" ? (
                    <button
                      type="button"
                      disabled={submittingOrder}
                      onClick={() => void handleCheckout()}
                      className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#FF5A1F] px-5 py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_rgba(255,90,31,0.25)] transition hover:bg-[#E64B12] disabled:opacity-50"
                    >
                      {submittingOrder
                        ? "Reserving branch stock..."
                        : "Reserve & Checkout"}
                    </button>
                  ) : (
                    <Link
                      to="/login"
                      className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-white"
                    >
                      Sign in as Member to Reserve
                    </Link>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Nutrition Facts Modal */}
      <ModalDialog
        open={nutritionModalProduct !== null}
        onClose={() => setNutritionModalProduct(null)}
        eyebrow="(Supplement Facts)"
        title={nutritionModalProduct?.name ?? "Nutrition Facts"}
        subtitle={nutritionModalProduct?.variant_label ?? undefined}
        maxWidthClass="max-w-md"
      >
        {nutritionModalProduct?.nutrition_facts ? (
          <dl className="divide-y divide-[#E2E2DF] text-sm">
            {Object.entries(nutritionModalProduct.nutrition_facts).map(
              ([key, val]) => (
                <div
                  key={key}
                  className="flex items-center justify-between py-2.5"
                >
                  <dt className="capitalize text-[#5F5F5C]">
                    {key.replace(/_/g, " ")}
                  </dt>
                  <dd className="font-semibold text-[#111111] tabular-nums">
                    {String(val)}
                  </dd>
                </div>
              ),
            )}
          </dl>
        ) : null}
      </ModalDialog>

      {accessToken ? (
        <>
          <SimulatedGatewayModal
            open={gatewayOpen}
            checkout={gatewayCheckout}
            planName={gatewayOrderLabel}
            branchName={activeBranchName}
            accessToken={accessToken}
            entityType="order"
            closeLabel="View My Orders"
            onClose={() => setGatewayOpen(false)}
            onSuccess={() => {
              setCheckoutNotice(
                `${gatewayOrderLabel} confirmed! Inventory staff are preparing your pickup order.`,
              );
              void loadCatalog();
            }}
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
        </>
      ) : null}

      <AiInquiryChatbot
        activeBranchId={selectedBranchId || null}
        activeBranchName={activeBranchName || null}
        onSelectBranch={(branchId) => setSelectedBranchId(branchId)}
      />
    </div>
  );
}
