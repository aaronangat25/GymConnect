import {
  type AdminAnalyticsResponse,
  type AdminBranchRecord,
  type AdminPlanRecord,
  type AdminProductRecord,
  type AdminStaffRecord,
  type AiChatHistoryItem,
  type AiChatResponse,
  type PaginatedAuditLogResponse,
  type PaymentApprovalItem,
  adminAnalyticsResponseSchema,
  adminBranchListSchema,
  adminBranchRecordSchema,
  adminPlanListSchema,
  adminPlanRecordSchema,
  adminProductListSchema,
  adminProductRecordSchema,
  adminStaffListSchema,
  adminStaffRecordSchema,
  aiChatResponseSchema,
  paginatedAuditLogResponseSchema,
  paymentApprovalItemSchema,
  paymentApprovalsResponseSchema,
} from "../schemas/phase6";
import {
  type PaginatedFeedbackResponse,
  paginatedFeedbackResponseSchema,
} from "../schemas/portal";
import type { ProductCategory } from "../schemas/public";
import { ApiError, apiRequest } from "./client";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

async function downloadCsvWithAuth(
  accessToken: string,
  pathWithQuery: string,
  fallbackFilename: string,
): Promise<string> {
  const response = await fetch(`${API_BASE_URL}${pathWithQuery}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: "include",
  });

  if (!response.ok) {
    throw new ApiError(
      response.status,
      "EXPORT_FAILED",
      `CSV export failed with status ${response.status}.`,
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const filenameMatch = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = filenameMatch?.[1] ?? fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);

  return filename;
}

// --- AI Inquiry Chatbot ---

export interface SendAiChatPayload {
  message: string;
  history: AiChatHistoryItem[];
  active_branch_id?: string | null;
}

export async function sendAiChatMessage(
  payload: SendAiChatPayload,
): Promise<AiChatResponse> {
  return apiRequest("/ai/chat", aiChatResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// --- Payment Approvals (Discount & Refund Queue) ---

export async function fetchPendingPaymentApprovals(
  accessToken: string,
  branchId?: string,
): Promise<PaymentApprovalItem[]> {
  const query = new URLSearchParams();
  if (branchId) query.set("branch_id", branchId);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/payments/approvals${suffix}`, paymentApprovalsResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export async function decidePaymentApproval(
  accessToken: string,
  paymentId: string,
  payload: { action: "approve" | "reject"; note?: string },
): Promise<PaymentApprovalItem> {
  return apiRequest(
    `/payments/${encodeURIComponent(paymentId)}/approve`,
    paymentApprovalItemSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}

// --- Admin Analytics & CSV Exports ---

export interface FetchAdminAnalyticsParams {
  branch_id?: string;
  from?: string;
  to?: string;
}

export async function fetchAdminAnalytics(
  accessToken: string,
  params: FetchAdminAnalyticsParams = {},
): Promise<AdminAnalyticsResponse> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/admin/analytics${suffix}`, adminAnalyticsResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export interface ExportAnalyticsCsvParams {
  dataset: "sales" | "attendance";
  branch_id?: string;
  from?: string;
  to?: string;
}

export async function downloadAnalyticsCsv(
  accessToken: string,
  params: ExportAnalyticsCsvParams,
): Promise<string> {
  const query = new URLSearchParams();
  query.set("dataset", params.dataset);
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);

  return downloadCsvWithAuth(
    accessToken,
    `/admin/analytics/export?${query.toString()}`,
    `ironpulse-${params.dataset}-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

export async function fetchAdminFeedback(
  accessToken: string,
  params: { branch_id?: string; page?: number; page_size?: number } = {},
): Promise<PaginatedFeedbackResponse> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.page !== undefined) query.set("page", String(params.page));
  if (params.page_size !== undefined) query.set("page_size", String(params.page_size));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/admin/feedback${suffix}`, paginatedFeedbackResponseSchema, {
    method: "GET",
    accessToken,
  });
}

// --- Immutable Audit Trail ---

export interface FetchAuditLogsParams {
  branch_id?: string;
  action?: string;
  target_table?: string;
  search?: string;
  from?: string;
  to?: string;
  page?: number;
  page_size?: number;
}

export async function fetchAuditLogs(
  accessToken: string,
  params: FetchAuditLogsParams = {},
): Promise<PaginatedAuditLogResponse> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.action?.trim()) query.set("action", params.action.trim());
  if (params.target_table?.trim()) query.set("target_table", params.target_table.trim());
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (params.page !== undefined) query.set("page", String(params.page));
  if (params.page_size !== undefined) query.set("page_size", String(params.page_size));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/admin/audit-logs${suffix}`, paginatedAuditLogResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export async function downloadAuditLogsCsv(
  accessToken: string,
  params: Omit<FetchAuditLogsParams, "page" | "page_size"> = {},
): Promise<string> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.action?.trim()) query.set("action", params.action.trim());
  if (params.target_table?.trim()) query.set("target_table", params.target_table.trim());
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  const suffix = query.toString() ? `?${query.toString()}` : "";

  return downloadCsvWithAuth(
    accessToken,
    `/admin/audit-logs/export${suffix}`,
    `ironpulse-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

// --- Super Admin HQ CRUD (/api/v1/admin/manage/*) ---

export interface AdminBranchPayload {
  code: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  phone: string;
  email: string;
  opening_hours: { daily: string; is_24_7: boolean };
  amenities: string[];
  max_capacity: number;
  is_active: boolean;
}

export async function fetchAdminBranches(
  accessToken: string,
): Promise<AdminBranchRecord[]> {
  return apiRequest("/admin/manage/branches", adminBranchListSchema, {
    method: "GET",
    accessToken,
  });
}

export async function createAdminBranch(
  accessToken: string,
  payload: AdminBranchPayload,
): Promise<AdminBranchRecord> {
  return apiRequest("/admin/manage/branches", adminBranchRecordSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function updateAdminBranch(
  accessToken: string,
  branchId: string,
  payload: Partial<AdminBranchPayload>,
): Promise<AdminBranchRecord> {
  return apiRequest(
    `/admin/manage/branches/${encodeURIComponent(branchId)}`,
    adminBranchRecordSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}

export interface AdminPlanPayload {
  code: string;
  name: string;
  description: string;
  duration_days: number;
  price_php: number;
  access_scope: "single_branch" | "all_branches";
  is_walk_in: boolean;
  features: string[];
  is_active: boolean;
}

export async function fetchAdminPlans(
  accessToken: string,
): Promise<AdminPlanRecord[]> {
  return apiRequest("/admin/manage/plans", adminPlanListSchema, {
    method: "GET",
    accessToken,
  });
}

export async function createAdminPlan(
  accessToken: string,
  payload: AdminPlanPayload,
): Promise<AdminPlanRecord> {
  return apiRequest("/admin/manage/plans", adminPlanRecordSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function updateAdminPlan(
  accessToken: string,
  planId: string,
  payload: Partial<AdminPlanPayload>,
): Promise<AdminPlanRecord> {
  return apiRequest(
    `/admin/manage/plans/${encodeURIComponent(planId)}`,
    adminPlanRecordSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}

export interface AdminProductPayload {
  sku: string;
  name: string;
  category: ProductCategory;
  variant_label: string | null;
  description: string;
  price_php: number;
  image_url: string | null;
  is_active: boolean;
}

export async function fetchAdminProducts(
  accessToken: string,
): Promise<AdminProductRecord[]> {
  return apiRequest("/admin/manage/products", adminProductListSchema, {
    method: "GET",
    accessToken,
  });
}

export async function createAdminProduct(
  accessToken: string,
  payload: AdminProductPayload,
): Promise<AdminProductRecord> {
  return apiRequest("/admin/manage/products", adminProductRecordSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function updateAdminProduct(
  accessToken: string,
  productId: string,
  payload: Partial<AdminProductPayload>,
): Promise<AdminProductRecord> {
  return apiRequest(
    `/admin/manage/products/${encodeURIComponent(productId)}`,
    adminProductRecordSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}

export interface AdminStaffCreatePayload {
  full_name: string;
  email: string;
  phone: string | null;
  password: string;
  role: "coach" | "front_desk" | "inventory_staff" | "branch_manager" | "super_admin";
  branch_id: string | null;
  status: "active" | "suspended";
}

export interface AdminStaffUpdatePayload {
  full_name?: string;
  role?: "coach" | "front_desk" | "inventory_staff" | "branch_manager" | "super_admin";
  branch_id?: string | null;
  status?: "active" | "suspended";
}

export async function fetchAdminStaff(
  accessToken: string,
  branchId?: string,
): Promise<AdminStaffRecord[]> {
  const query = new URLSearchParams();
  if (branchId) query.set("branch_id", branchId);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/admin/manage/staff${suffix}`, adminStaffListSchema, {
    method: "GET",
    accessToken,
  });
}

export async function createAdminStaff(
  accessToken: string,
  payload: AdminStaffCreatePayload,
): Promise<AdminStaffRecord> {
  return apiRequest("/admin/manage/staff", adminStaffRecordSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function updateAdminStaff(
  accessToken: string,
  userId: string,
  payload: AdminStaffUpdatePayload,
): Promise<AdminStaffRecord> {
  return apiRequest(
    `/admin/manage/staff/${encodeURIComponent(userId)}`,
    adminStaffRecordSchema,
    {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(payload),
    },
  );
}
