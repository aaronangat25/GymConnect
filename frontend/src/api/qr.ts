import {
  type ManualOverrideResponse,
  type OfflineScanEventPayload,
  type OfflineSnapshotResponse,
  type OfflineSyncResponse,
  type PaginatedAccessLogsResponse,
  type PaginatedMemberLookupResponse,
  type QrGenerateResponse,
  type QrValidateResponse,
  type WalkInIssueResponse,
  manualOverrideResponseSchema,
  offlineSnapshotResponseSchema,
  offlineSyncResponseSchema,
  paginatedAccessLogsResponseSchema,
  paginatedMemberLookupResponseSchema,
  qrGenerateResponseSchema,
  qrValidateResponseSchema,
  walkInIssueResponseSchema,
} from "../schemas/qr";
import { apiRequest } from "./client";

export async function generateMemberQr(
  accessToken: string,
): Promise<QrGenerateResponse> {
  return apiRequest("/qr/generate", qrGenerateResponseSchema, {
    method: "POST",
    accessToken,
  });
}

export interface ValidateQrPayload {
  token: string;
  branch_id?: string;
  direction: "entry" | "exit";
}

export async function validateQrToken(
  accessToken: string,
  payload: ValidateQrPayload,
): Promise<QrValidateResponse> {
  return apiRequest("/qr/validate", qrValidateResponseSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export interface ManualOverridePayload {
  branch_id?: string;
  membership_id?: string;
  action: "entry" | "exit" | "unlock_only";
  override_reason: string;
}

export async function triggerManualOverride(
  accessToken: string,
  payload: ManualOverridePayload,
): Promise<ManualOverrideResponse> {
  return apiRequest("/qr/override", manualOverrideResponseSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export async function fetchOfflineSnapshot(
  accessToken: string,
  branchId?: string,
): Promise<OfflineSnapshotResponse> {
  const query = new URLSearchParams();
  if (branchId) {
    query.set("branch_id", branchId);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/qr/offline-snapshot${suffix}`, offlineSnapshotResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export interface OfflineSyncPayload {
  branch_id?: string;
  events: OfflineScanEventPayload[];
}

export async function syncOfflineScans(
  accessToken: string,
  payload: OfflineSyncPayload,
): Promise<OfflineSyncResponse> {
  return apiRequest("/qr/sync", offlineSyncResponseSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export interface FetchAccessLogsParams {
  branch_id?: string;
  result?: "allow" | "deny";
  entry_method?: "qr_entry" | "qr_exit" | "manual_override";
  date?: string;
  page?: number;
  page_size?: number;
}

export async function fetchAccessLogs(
  accessToken: string,
  params: FetchAccessLogsParams = {},
): Promise<PaginatedAccessLogsResponse> {
  const query = new URLSearchParams();
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.result) query.set("result", params.result);
  if (params.entry_method) query.set("entry_method", params.entry_method);
  if (params.date) query.set("date", params.date);
  if (params.page !== undefined) query.set("page", String(params.page));
  if (params.page_size !== undefined) {
    query.set("page_size", String(params.page_size));
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/qr/logs${suffix}`, paginatedAccessLogsResponseSchema, {
    method: "GET",
    accessToken,
  });
}

export interface LookupMembershipsParams {
  q?: string;
  branch_id?: string;
  page?: number;
  page_size?: number;
}

export async function lookupMemberships(
  accessToken: string,
  params: LookupMembershipsParams = {},
): Promise<PaginatedMemberLookupResponse> {
  const query = new URLSearchParams();
  if (params.q && params.q.trim()) query.set("q", params.q.trim());
  if (params.branch_id) query.set("branch_id", params.branch_id);
  if (params.page !== undefined) query.set("page", String(params.page));
  if (params.page_size !== undefined) {
    query.set("page_size", String(params.page_size));
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(
    `/memberships/lookup${suffix}`,
    paginatedMemberLookupResponseSchema,
    {
      method: "GET",
      accessToken,
    },
  );
}

export interface WalkInPassPayload {
  client_name: string;
  client_contact?: string;
  branch_id?: string;
  cash_tendered_php?: number;
}

export async function issueWalkInPass(
  accessToken: string,
  payload: WalkInPassPayload,
): Promise<WalkInIssueResponse> {
  return apiRequest("/memberships/walk-in", walkInIssueResponseSchema, {
    method: "POST",
    accessToken,
    body: JSON.stringify(payload),
  });
}
