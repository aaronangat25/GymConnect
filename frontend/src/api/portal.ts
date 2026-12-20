import {
  type DigitalReceiptResponse,
  type FeedbackFormValues,
  type FeedbackItem,
  type FreezeListItem,
  type FreezeRequestFormValues,
  type FreezeStatus,
  type MarkAllReadResponse,
  type MemberPortalResponse,
  type MembershipFreeze,
  type NotificationItem,
  type PaginatedFeedbackResponse,
  type PaginatedNotificationResponse,
  type SimulatePaymentWebhookResponse,
  type SubscribeFormValues,
  type SubscribeResponse,
  digitalReceiptResponseSchema,
  feedbackItemSchema,
  freezeListResponseSchema,
  markAllReadResponseSchema,
  memberPortalResponseSchema,
  membershipFreezeSchema,
  notificationItemSchema,
  paginatedFeedbackResponseSchema,
  paginatedNotificationResponseSchema,
  simulateWebhookResponseSchema,
  subscribeResponseSchema,
} from "../schemas/portal";
import { apiRequest } from "./client";

export async function fetchMemberPortal(
  accessToken: string,
): Promise<MemberPortalResponse> {
  return apiRequest("/memberships/me", memberPortalResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export async function subscribeMembership(
  accessToken: string,
  payload: SubscribeFormValues,
): Promise<SubscribeResponse> {
  return apiRequest("/memberships/subscribe", subscribeResponseSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export interface SimulateWebhookPayload {
  payment_id: string;
  outcome: "paid" | "failed";
  signature: string;
  gateway_ref?: string;
}

export async function simulatePaymentWebhook(
  accessToken: string,
  payload: SimulateWebhookPayload,
): Promise<SimulatePaymentWebhookResponse> {
  return apiRequest("/payments/webhook/simulate", simulateWebhookResponseSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function fetchPaymentReceipt(
  accessToken: string,
  paymentId: string,
): Promise<DigitalReceiptResponse> {
  return apiRequest(
    `/payments/${encodeURIComponent(paymentId)}/receipt`,
    digitalReceiptResponseSchema,
    {
      method: "GET",
      accessToken,
    },
  );
}

export async function requestMembershipFreeze(
  accessToken: string,
  membershipId: string,
  payload: FreezeRequestFormValues,
): Promise<MembershipFreeze> {
  return apiRequest(
    `/memberships/${encodeURIComponent(membershipId)}/freeze`,
    membershipFreezeSchema,
    {
      method: "POST",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchBranchFreezes(
  accessToken: string,
  status?: FreezeStatus,
  branchId?: string,
): Promise<FreezeListItem[]> {
  const query = new URLSearchParams();
  if (status) {
    query.set("status", status);
  }
  if (branchId) {
    query.set("branch_id", branchId);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/memberships/freezes${suffix}`, freezeListResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export async function decideMembershipFreeze(
  accessToken: string,
  freezeId: string,
  status: "approved" | "rejected" | "completed",
): Promise<MembershipFreeze> {
  return apiRequest(
    `/memberships/freezes/${encodeURIComponent(freezeId)}`,
    membershipFreezeSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify({ status }),
    },
  );
}

export interface FetchNotificationsParams {
  unread_only?: boolean;
  page?: number;
  page_size?: number;
}

export async function fetchNotifications(
  accessToken: string,
  params: FetchNotificationsParams = {},
): Promise<PaginatedNotificationResponse> {
  const query = new URLSearchParams();
  if (params.unread_only !== undefined) {
    query.set("unread_only", String(params.unread_only));
  }
  if (params.page !== undefined) {
    query.set("page", String(params.page));
  }
  if (params.page_size !== undefined) {
    query.set("page_size", String(params.page_size));
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/notifications${suffix}`, paginatedNotificationResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export async function markNotificationRead(
  accessToken: string,
  notificationId: string,
): Promise<NotificationItem> {
  return apiRequest(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    notificationItemSchema,
    {
      method: "PATCH",
      accessToken,
    },
  );
}

export async function markAllNotificationsRead(
  accessToken: string,
): Promise<MarkAllReadResponse> {
  return apiRequest("/notifications/read-all", markAllReadResponseSchema, {
    method: "POST",
    accessToken,
  });
}

export async function submitMemberFeedback(
  accessToken: string,
  payload: FeedbackFormValues,
): Promise<FeedbackItem> {
  return apiRequest("/feedback", feedbackItemSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export interface FetchFeedbackParams {
  page?: number;
  page_size?: number;
}

export async function fetchMemberFeedback(
  accessToken: string,
  params: FetchFeedbackParams = {},
): Promise<PaginatedFeedbackResponse> {
  const query = new URLSearchParams();
  if (params.page !== undefined) {
    query.set("page", String(params.page));
  }
  if (params.page_size !== undefined) {
    query.set("page_size", String(params.page_size));
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/feedback${suffix}`, paginatedFeedbackResponseSchema, {
    method: "GET",
    accessToken,
  });
}
