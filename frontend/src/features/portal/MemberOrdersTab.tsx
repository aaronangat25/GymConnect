import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FileText,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../../api/client";
import { cancelMyOrder, fetchMyOrders } from "../../api/phase5";
import { formatManilaDateTime, formatPhp } from "../../lib/format";
import type { OrderSummary } from "../../schemas/phase5";
import type { SubscribeResponse } from "../../schemas/portal";
import { SimulatedGatewayModal } from "./SimulatedGatewayModal";
import { StatusBadge } from "./StatusBadge";

export interface MemberOrdersTabProps {
  accessToken: string | null;
  onViewReceipt: (paymentId: string) => void;
}

export function MemberOrdersTab({
  accessToken,
  onViewReceipt,
}: MemberOrdersTabProps) {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const [gatewayOrder, setGatewayOrder] = useState<OrderSummary | null>(null);

  const loadOrders = useCallback(async (): Promise<void> => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchMyOrders(accessToken);
      setOrders(data);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load your pickup orders.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function handleCancel(orderId: string): Promise<void> {
    if (!accessToken) return;
    setBusyOrderId(orderId);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const cancelled = await cancelMyOrder(accessToken, orderId);
      setNoticeMessage(
        `Order ${cancelled.order_code} cancelled and reserved branch stock restored.`,
      );
      await loadOrders();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to cancel this order.");
      }
    } finally {
      setBusyOrderId(null);
    }
  }

  const readyOrders = useMemo(
    () => orders.filter((o) => o.order_status === "ready_for_pickup"),
    [orders],
  );

  const gatewayCheckoutPayload: SubscribeResponse | null =
    gatewayOrder &&
    gatewayOrder.payment_id &&
    gatewayOrder.checkout_token &&
    gatewayOrder.receipt_number &&
    gatewayOrder.payment_method
      ? {
          membership_id: gatewayOrder.id,
          payment_id: gatewayOrder.payment_id,
          receipt_number: gatewayOrder.receipt_number,
          amount_php: gatewayOrder.total_amount_php,
          payment_method: gatewayOrder.payment_method,
          membership_status: "pending",
          payment_status: "pending",
          checkout_token: gatewayOrder.checkout_token,
          simulated_checkout_url: "/portal/orders",
        }
      : null;

  return (
    <div className="space-y-6">
      {readyOrders.map((ready) => (
        <div
          key={ready.id}
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#15803D]/30 bg-[#15803D]/10 px-5 py-4 text-xs text-[#15803D]"
        >
          <div className="flex items-center gap-2.5">
            <PackageCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">
                Order {ready.order_code} is Ready for Pickup
              </p>
              <p>
                Present code <strong>{ready.order_code}</strong> at the{" "}
                {ready.branch_name} counter.
              </p>
            </div>
          </div>
          {ready.payment_id ? (
            <button
              type="button"
              onClick={() => onViewReceipt(ready.payment_id!)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#15803D]/30 bg-white px-4 py-1.5 text-xs font-medium text-[#15803D]"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Receipt
            </button>
          ) : null}
        </div>
      ))}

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

      <section
        aria-label="My pickup orders"
        className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DF] pb-4">
          <div>
            <p className="text-xs text-[#5F5F5C]">(Click &amp; Collect)</p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-medium text-[#111111]">
              <ShoppingBag
                className="h-4 w-4 text-[#FF5A1F]"
                aria-hidden="true"
              />
              Pickup orders &amp; receipts
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadOrders()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#111111]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>

            <Link
              to="/shop"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#222222]"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              Browse Pickup Shop
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="mt-4 space-y-3" aria-busy="true">
            <div className="h-20 rounded-xl bg-[#F5F5F4]" />
            <div className="h-20 rounded-xl bg-[#F5F5F4]" />
          </div>
        ) : orders.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#5F5F5C]">
            No pickup orders yet. Browse supplements and gear in the branch shop.
          </p>
        ) : (
          <ul className="divide-y divide-[#E2E2DF]">
            {orders.map((order) => (
              <li key={order.id} className="space-y-3 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#111111] tabular-nums">
                        {order.order_code}
                      </span>
                      <StatusBadge status={order.order_status} />
                      <span className="text-xs text-[#5F5F5C]">
                        {order.branch_name}
                      </span>
                    </div>
                    <p className="text-xs text-[#5F5F5C] tabular-nums">
                      Placed {formatManilaDateTime(order.created_at)}
                      {order.receipt_number ? ` · ${order.receipt_number}` : ""}
                    </p>
                  </div>

                  <span className="text-base font-semibold text-[#111111] tabular-nums">
                    {formatPhp(order.total_amount_php, true)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 text-xs text-[#5F5F5C]">
                  {order.items.map((item) => (
                    <span
                      key={`${order.id}-${item.product_id}`}
                      className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-1 tabular-nums"
                    >
                      {item.quantity}x {item.product_name} (
                      {formatPhp(item.subtotal_php)})
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {order.order_status === "pending" && order.checkout_token ? (
                    <button
                      type="button"
                      onClick={() => setGatewayOrder(order)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white"
                    >
                      <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                      Pay online now
                    </button>
                  ) : null}

                  {order.order_status === "pending" ? (
                    <button
                      type="button"
                      disabled={busyOrderId === order.id}
                      onClick={() => void handleCancel(order.id)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#DC2626]/30 bg-white px-4 py-1.5 text-xs font-medium text-[#DC2626] transition hover:bg-[#DC2626]/10 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyOrderId === order.id
                        ? "Cancelling..."
                        : "Cancel & restore stock"}
                    </button>
                  ) : null}

                  {order.payment_id ? (
                    <button
                      type="button"
                      onClick={() => onViewReceipt(order.payment_id!)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-1.5 text-xs font-medium text-[#111111]"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      Digital receipt
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {accessToken ? (
        <SimulatedGatewayModal
          open={gatewayOrder !== null}
          checkout={gatewayCheckoutPayload}
          planName={
            gatewayOrder ? `Pickup Order ${gatewayOrder.order_code}` : ""
          }
          branchName={gatewayOrder?.branch_name ?? ""}
          accessToken={accessToken}
          entityType="order"
          closeLabel="Return to orders"
          onClose={() => {
            setGatewayOrder(null);
            void loadOrders();
          }}
          onSuccess={() => {
            setNoticeMessage(
              "Pickup order payment confirmed! Branch staff will prepare your items.",
            );
            void loadOrders();
          }}
          onViewReceipt={(paymentId) => {
            setGatewayOrder(null);
            onViewReceipt(paymentId);
          }}
        />
      ) : null}
    </div>
  );
}
