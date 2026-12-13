import {
  type BookingStatus,
  type BranchInventoryResponse,
  type CoachSelfProfileResponse,
  type CoachSlotItem,
  type InventoryItemResponse,
  type OrderStatus,
  type OrderSummary,
  type PosCheckoutResponse,
  type SweepExpiredResponse,
  branchInventoryResponseSchema,
  coachSelfProfileResponseSchema,
  coachSlotDeleteResponseSchema,
  coachSlotItemSchema,
  coachSlotsResponseSchema,
  inventoryItemResponseSchema,
  orderListResponseSchema,
  orderSummarySchema,
  posCheckoutResponseSchema,
  sweepExpiredResponseSchema,
} from "../schemas/phase5";
import type { PaymentMethod } from "../schemas/portal";
import type { ProductCategory } from "../schemas/public";
import { apiRequest } from "./client";

export async function fetchCoachSelfProfile(
  accessToken: string,
): Promise<CoachSelfProfileResponse> {
  return apiRequest("/coaching/me", coachSelfProfileResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export interface FetchCoachingSlotsParams {
  branch_id?: string;
  coach_id?: string;
  date?: string;
  status?: BookingStatus;
  mine?: boolean;
}

export async function fetchCoachingSlots(
  accessToken: string,
  params: FetchCoachingSlotsParams = {},
): Promise<CoachSlotItem[]> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.coach_id) query.set("coach_id", params.coach_id);
  if (params.date) query.set("date", params.date);
  if (params.status) query.set("status", params.status);
  if (params.mine !== undefined) query.set("mine", String(params.mine));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/coaching/slots${suffix}`, coachSlotsResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export interface CreateCoachSlotPayload {
  branch_id: string;
  session_date: string;
  start_time: string;
  end_time: string;
}

export async function createCoachSlot(
  accessToken: string,
  payload: CreateCoachSlotPayload,
): Promise<CoachSlotItem> {
  return apiRequest("/coaching/slots", coachSlotItemSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function deleteCoachSlot(
  accessToken: string,
  slotId: string,
): Promise<{ status: string; slot_id: string }> {
  return apiRequest(
    `/coaching/slots/${encodeURIComponent(slotId)}`,
    coachSlotDeleteResponseSchema,
    {
      method: "DELETE",
      accessToken,
    },
  );
}

export async function bookCoachSlot(
  accessToken: string,
  slotId: string,
): Promise<CoachSlotItem> {
  return apiRequest(
    `/coaching/slots/${encodeURIComponent(slotId)}/book`,
    coachSlotItemSchema,
    {
      method: "POST",
      accessToken,
    },
  );
}

export async function respondCoachBooking(
  accessToken: string,
  bookingId: string,
  payload: { decision: "accept" | "decline"; note?: string },
): Promise<CoachSlotItem> {
  return apiRequest(
    `/coaching/bookings/${encodeURIComponent(bookingId)}/respond`,
    coachSlotItemSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}

export async function completeCoachBooking(
  accessToken: string,
  bookingId: string,
  payload: { outcome: "done" | "no_show"; progress_notes?: string },
): Promise<CoachSlotItem> {
  return apiRequest(
    `/coaching/bookings/${encodeURIComponent(bookingId)}/complete`,
    coachSlotItemSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}

export interface OrderItemInputPayload {
  product_id: string;
  quantity: number;
}

export async function createPickupOrder(
  accessToken: string,
  payload: {
    branch_id: string;
    payment_method: PaymentMethod;
    items: OrderItemInputPayload[];
  },
): Promise<OrderSummary> {
  return apiRequest("/orders", orderSummarySchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function fetchMyOrders(
  accessToken: string,
): Promise<OrderSummary[]> {
  return apiRequest("/orders/my", orderListResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export async function cancelMyOrder(
  accessToken: string,
  orderId: string,
): Promise<OrderSummary> {
  return apiRequest(
    `/orders/${encodeURIComponent(orderId)}/cancel`,
    orderSummarySchema,
    {
      method: "POST",
      accessToken,
    },
  );
}

export async function fetchOrderQueue(
  accessToken: string,
  params: { branch_id?: string; status?: OrderStatus } = {},
): Promise<OrderSummary[]> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.status) query.set("status", params.status);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/orders/queue${suffix}`, orderListResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export async function updateOrderQueueStatus(
  accessToken: string,
  orderId: string,
  status: "paid" | "preparing" | "ready_for_pickup" | "completed",
): Promise<OrderSummary> {
  return apiRequest(
    `/orders/${encodeURIComponent(orderId)}/status`,
    orderSummarySchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify({ status }),
    },
  );
}

export async function sweepExpiredOrders(
  accessToken: string,
  branchId?: string,
): Promise<SweepExpiredResponse> {
  const query = new URLSearchParams();
  if (branchId) query.set("branch_id", branchId);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/orders/sweep-expired${suffix}`, sweepExpiredResponseSchema, {
    method: "POST",
    accessToken,
  });
}

export interface PosCheckoutPayload {
  branch_id?: string;
  customer_id?: string;
  client_name?: string;
  client_contact?: string;
  membership_plan_id?: string;
  items: OrderItemInputPayload[];
  payment_method: PaymentMethod;
  cash_tendered_php?: number;
  discount_amount_php?: number;
  discount_reason?: string;
}

export async function submitPosCheckout(
  accessToken: string,
  payload: PosCheckoutPayload,
): Promise<PosCheckoutResponse> {
  return apiRequest("/pos/checkout", posCheckoutResponseSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export interface FetchInventoryParams {
  branch_id?: string;
  category?: ProductCategory | "";
  low_stock_only?: boolean;
  expiring_soon_only?: boolean;
  search?: string;
}

export async function fetchBranchInventory(
  accessToken: string,
  params: FetchInventoryParams = {},
): Promise<BranchInventoryResponse> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.category) query.set("category", params.category);
  if (params.low_stock_only) query.set("low_stock_only", "true");
  if (params.expiring_soon_only) query.set("expiring_soon_only", "true");
  if (params.search?.trim()) query.set("search", params.search.trim());
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/inventory${suffix}`, branchInventoryResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export interface AdjustInventoryPayload {
  delta_qty: number;
  low_stock_threshold?: number;
  nearest_expiry_date?: string | null;
  clear_expiry_date?: boolean;
  reason: string;
}

export async function adjustBranchInventory(
  accessToken: string,
  inventoryId: string,
  payload: AdjustInventoryPayload,
): Promise<InventoryItemResponse> {
  return apiRequest(
    `/inventory/${encodeURIComponent(inventoryId)}/adjust`,
    inventoryItemResponseSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}
