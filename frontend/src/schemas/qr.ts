import { z } from "zod";

import {
  accessScopeSchema,
  entryMethodSchema,
  membershipStatusSchema,
  scanResultSchema,
} from "./portal";

export const qrGenerateResponseSchema = z.object({
  token: z.string(),
  membership_id: z.string(),
  expires_at: z.string(),
  ttl_seconds: z.number().int().positive(),
  plan_name: z.string(),
  access_scope: accessScopeSchema,
  home_branch_id: z.string(),
  home_branch_name: z.string(),
  is_inside: z.boolean(),
  current_branch_id: z.string().nullable(),
  current_branch_name: z.string().nullable(),
});

export const qrValidateResponseSchema = z.object({
  scan_result: scanResultSchema,
  direction: z.enum(["entry", "exit"]),
  deny_reason: z.string().nullable(),
  message: z.string(),
  access_log_id: z.string(),
  membership_id: z.string().nullable(),
  member_name: z.string().nullable(),
  plan_name: z.string().nullable(),
  access_scope: accessScopeSchema.nullable(),
  home_branch_id: z.string().nullable(),
  home_branch_name: z.string().nullable(),
  is_inside: z.boolean().nullable(),
  branch_id: z.string(),
  branch_name: z.string(),
  branch_inside_count: z.number().int().nonnegative(),
  branch_max_capacity: z.number().int().positive(),
  scanned_at: z.string(),
});

export const manualOverrideResponseSchema = z.object({
  access_log_id: z.string(),
  audit_log_id: z.string(),
  branch_id: z.string(),
  branch_name: z.string(),
  membership_id: z.string().nullable(),
  member_name: z.string().nullable(),
  action: z.enum(["entry", "exit", "unlock_only"]),
  override_reason: z.string(),
  override_by_name: z.string(),
  is_inside: z.boolean().nullable(),
  branch_inside_count: z.number().int().nonnegative(),
  branch_max_capacity: z.number().int().positive(),
  scanned_at: z.string(),
});

export const offlineSnapshotMemberSchema = z.object({
  membership_id: z.string(),
  member_name: z.string(),
  plan_name: z.string(),
  access_scope: accessScopeSchema,
  home_branch_id: z.string(),
  home_branch_name: z.string(),
  status: membershipStatusSchema,
  end_date: z.string(),
  is_inside: z.boolean(),
  current_branch_id: z.string().nullable(),
  is_walk_in: z.boolean(),
});

export const offlineSnapshotResponseSchema = z.object({
  branch_id: z.string(),
  branch_code: z.string(),
  branch_name: z.string(),
  max_capacity: z.number().int().positive(),
  inside_count: z.number().int().nonnegative(),
  generated_at: z.string(),
  snapshot_signature: z.string(),
  members: z.array(offlineSnapshotMemberSchema),
});

export const offlineSyncEventResultSchema = z.object({
  client_event_id: z.string(),
  status: z.enum(["synced", "duplicate", "conflict"]),
  access_log_id: z.string().nullable(),
  scan_result: scanResultSchema,
  deny_reason: z.string().nullable(),
  note: z.string().nullable(),
});

export const offlineSyncResponseSchema = z.object({
  branch_id: z.string(),
  synced_count: z.number().int().nonnegative(),
  duplicate_count: z.number().int().nonnegative(),
  conflict_count: z.number().int().nonnegative(),
  synced_at: z.string(),
  results: z.array(offlineSyncEventResultSchema),
});

export const accessLogFeedItemSchema = z.object({
  id: z.string(),
  membership_id: z.string().nullable(),
  member_name: z.string().nullable(),
  plan_name: z.string().nullable(),
  branch_id: z.string(),
  branch_name: z.string(),
  entry_method: entryMethodSchema,
  scan_result: scanResultSchema,
  deny_reason: z.string().nullable(),
  scanned_at: z.string(),
  synced_at: z.string().nullable(),
  override_by: z.string().nullable(),
  override_by_name: z.string().nullable(),
  override_reason: z.string().nullable(),
  client_event_id: z.string().nullable(),
});

export const paginatedAccessLogsResponseSchema = z.object({
  items: z.array(accessLogFeedItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
  branch_inside_count: z.number().int().nonnegative().nullable(),
  branch_max_capacity: z.number().int().positive().nullable(),
});

export const memberLookupItemSchema = z.object({
  user_id: z.string().nullable(),
  full_name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  membership_id: z.string(),
  plan_name: z.string(),
  access_scope: accessScopeSchema,
  home_branch_id: z.string(),
  home_branch_name: z.string(),
  status: membershipStatusSchema,
  start_date: z.string(),
  end_date: z.string(),
  days_remaining: z.number().int().nonnegative(),
  is_inside: z.boolean(),
});

export const paginatedMemberLookupResponseSchema = z.object({
  items: z.array(memberLookupItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
});

export const walkInIssueResponseSchema = z.object({
  membership_id: z.string(),
  payment_id: z.string(),
  receipt_number: z.string(),
  client_name: z.string(),
  client_contact: z.string().nullable(),
  branch_id: z.string(),
  branch_name: z.string(),
  plan_name: z.string(),
  amount_php: z.coerce.number().nonnegative(),
  cash_tendered_php: z.coerce.number().nonnegative(),
  change_due_php: z.coerce.number().nonnegative(),
  qr_token: z.string(),
  qr_expires_at: z.string(),
  issued_at: z.string(),
});

export const manualOverrideFormSchema = z.object({
  action: z.enum(["entry", "exit", "unlock_only"]),
  override_reason: z
    .string()
    .trim()
    .min(5, "Enter at least 5 characters explaining the manual door override.")
    .max(500, "Override reason cannot exceed 500 characters."),
});

export const walkInFormSchema = z.object({
  client_name: z
    .string()
    .trim()
    .min(2, "Guest name must be at least 2 characters.")
    .max(120, "Guest name cannot exceed 120 characters."),
  client_contact: z
    .string()
    .trim()
    .max(32, "Contact number cannot exceed 32 characters.")
    .optional(),
  cash_tendered_php: z.coerce
    .number({ invalid_type_error: "Enter cash tendered in PHP." })
    .min(150, "Cash tendered must be at least ₱150 for a walk-in pass."),
});

export type QrGenerateResponse = z.infer<typeof qrGenerateResponseSchema>;
export type QrValidateResponse = z.infer<typeof qrValidateResponseSchema>;
export type ManualOverrideResponse = z.infer<typeof manualOverrideResponseSchema>;
export type OfflineSnapshotMember = z.infer<typeof offlineSnapshotMemberSchema>;
export type OfflineSnapshotResponse = z.infer<typeof offlineSnapshotResponseSchema>;
export type OfflineSyncEventResult = z.infer<typeof offlineSyncEventResultSchema>;
export type OfflineSyncResponse = z.infer<typeof offlineSyncResponseSchema>;
export type AccessLogFeedItem = z.infer<typeof accessLogFeedItemSchema>;
export type PaginatedAccessLogsResponse = z.infer<
  typeof paginatedAccessLogsResponseSchema
>;
export type MemberLookupItem = z.infer<typeof memberLookupItemSchema>;
export type PaginatedMemberLookupResponse = z.infer<
  typeof paginatedMemberLookupResponseSchema
>;
export type WalkInIssueResponse = z.infer<typeof walkInIssueResponseSchema>;
export type ManualOverrideFormValues = z.infer<typeof manualOverrideFormSchema>;
export type WalkInFormValues = z.infer<typeof walkInFormSchema>;

export interface OfflineScanEventPayload {
  client_event_id: string;
  membership_id?: string | null;
  token?: string | null;
  direction: "entry" | "exit";
  scan_result: "allow" | "deny";
  deny_reason?: string | null;
  scanned_at: string;
}
