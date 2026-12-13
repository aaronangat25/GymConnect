import { z } from "zod";

import { getTodayManilaIso } from "../lib/format";

export const accessScopeSchema = z.enum(["single_branch", "all_branches"]);
export const membershipStatusSchema = z.enum([
  "pending",
  "active",
  "frozen",
  "expired",
  "cancelled",
]);
export const freezeStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "completed",
]);
export const paymentMethodSchema = z.enum(["gcash", "maya", "card", "cash"]);
export const onlinePaymentMethodSchema = z.enum(["gcash", "maya", "card"]);
export const paymentStatusSchema = z.enum([
  "pending",
  "paid",
  "failed",
  "refunded",
]);
export const paymentRefTypeSchema = z.enum([
  "membership",
  "order",
  "pos_bundle",
]);
export const entryMethodSchema = z.enum([
  "qr_entry",
  "qr_exit",
  "manual_override",
]);
export const scanResultSchema = z.enum(["allow", "deny"]);

export const membershipFreezeSchema = z.object({
  id: z.string(),
  membership_id: z.string(),
  requested_by: z.string(),
  approved_by: z.string().nullable(),
  start_date: z.string(),
  end_date: z.string(),
  freeze_days: z.number().int().positive(),
  reason: z.string(),
  status: freezeStatusSchema,
  created_at: z.string(),
});

export const membershipSummarySchema = z.object({
  id: z.string(),
  user_id: z.string().nullable(),
  plan_id: z.string(),
  plan_code: z.string(),
  plan_name: z.string(),
  access_scope: accessScopeSchema,
  is_walk_in: z.boolean(),
  duration_days: z.number().int().positive(),
  price_php: z.coerce.number().nonnegative(),
  home_branch_id: z.string(),
  home_branch_code: z.string(),
  home_branch_name: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  status: membershipStatusSchema,
  days_remaining: z.number().int().nonnegative(),
  is_inside: z.boolean(),
  current_branch_id: z.string().nullable(),
  current_branch_name: z.string().nullable(),
  active_freeze: membershipFreezeSchema.nullable(),
  created_at: z.string(),
});

export const attendanceHistoryItemSchema = z.object({
  id: z.string(),
  branch_id: z.string(),
  branch_name: z.string(),
  entry_method: entryMethodSchema,
  scan_result: scanResultSchema,
  deny_reason: z.string().nullable(),
  scanned_at: z.string(),
});

export const paymentHistoryItemSchema = z.object({
  id: z.string(),
  receipt_number: z.string(),
  branch_id: z.string(),
  branch_name: z.string(),
  reference_type: paymentRefTypeSchema,
  reference_id: z.string(),
  amount_php: z.coerce.number().nonnegative(),
  discount_amount_php: z.coerce.number().nonnegative(),
  payment_method: paymentMethodSchema,
  gateway_ref: z.string().nullable(),
  status: paymentStatusSchema,
  paid_at: z.string().nullable(),
  created_at: z.string(),
});

export const memberPortalResponseSchema = z.object({
  current_membership: membershipSummarySchema.nullable(),
  memberships: z.array(membershipSummarySchema),
  freezes: z.array(membershipFreezeSchema),
  attendance_history: z.array(attendanceHistoryItemSchema),
  payment_history: z.array(paymentHistoryItemSchema),
});

export const subscribeResponseSchema = z.object({
  membership_id: z.string(),
  payment_id: z.string(),
  receipt_number: z.string(),
  amount_php: z.coerce.number().nonnegative(),
  payment_method: paymentMethodSchema,
  membership_status: membershipStatusSchema,
  payment_status: paymentStatusSchema,
  checkout_token: z.string(),
  simulated_checkout_url: z.string(),
});

export const simulateWebhookResponseSchema = z.object({
  payment_id: z.string(),
  receipt_number: z.string(),
  status: paymentStatusSchema,
  gateway_ref: z.string().nullable(),
  paid_at: z.string().nullable(),
  reference_type: paymentRefTypeSchema,
  reference_id: z.string(),
  membership_status: membershipStatusSchema.nullable().optional(),
  membership_start_date: z.string().nullable().optional(),
  membership_end_date: z.string().nullable().optional(),
  already_processed: z.boolean(),
});

export const receiptBranchInfoSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  address: z.string(),
  phone: z.string(),
  email: z.string(),
});

export const receiptCustomerInfoSchema = z.object({
  id: z.string(),
  full_name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
});

export const receiptLineItemSchema = z.object({
  description: z.string(),
  quantity: z.number().int().positive(),
  unit_price_php: z.coerce.number().nonnegative(),
  subtotal_php: z.coerce.number().nonnegative(),
});

export const receiptMembershipInfoSchema = z.object({
  membership_id: z.string(),
  plan_code: z.string(),
  plan_name: z.string(),
  access_scope: accessScopeSchema,
  start_date: z.string(),
  end_date: z.string(),
  status: membershipStatusSchema,
});

export const digitalReceiptResponseSchema = z.object({
  payment_id: z.string(),
  receipt_number: z.string(),
  status: paymentStatusSchema,
  payment_method: paymentMethodSchema,
  gateway_ref: z.string().nullable(),
  paid_at: z.string().nullable(),
  created_at: z.string(),
  currency: z.string(),
  timezone: z.string(),
  branch: receiptBranchInfoSchema,
  customer: receiptCustomerInfoSchema.nullable(),
  reference_type: paymentRefTypeSchema,
  reference_id: z.string(),
  line_items: z.array(receiptLineItemSchema),
  subtotal_php: z.coerce.number().nonnegative(),
  discount_amount_php: z.coerce.number().nonnegative(),
  discount_reason: z.string().nullable(),
  total_paid_php: z.coerce.number().nonnegative(),
  membership_details: receiptMembershipInfoSchema.nullable().optional(),
});

export const freezeListItemSchema = membershipFreezeSchema.extend({
  member_name: z.string().nullable(),
  member_email: z.string().nullable(),
  home_branch_id: z.string(),
  home_branch_name: z.string(),
  plan_name: z.string(),
});

export const freezeListResponseSchema = z.array(freezeListItemSchema);

export const notificationItemSchema = z.object({
  id: z.string(),
  branch_id: z.string().nullable(),
  channel: z.string(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  is_read: z.boolean(),
  sent_at: z.string().nullable(),
  created_at: z.string(),
});

export const paginatedNotificationResponseSchema = z.object({
  items: z.array(notificationItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
  unread_count: z.number().int().nonnegative(),
});

export const markAllReadResponseSchema = z.object({
  updated_count: z.number().int().nonnegative(),
});

export const feedbackItemSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  user_name: z.string(),
  branch_id: z.string(),
  branch_name: z.string(),
  rating: z.number().int().min(1).max(5),
  comment: z.string(),
  created_at: z.string(),
});

export const paginatedFeedbackResponseSchema = z.object({
  items: z.array(feedbackItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
});

export const subscribeFormSchema = z.object({
  plan_id: z.string().min(1, "Select a membership plan."),
  home_branch_id: z.string().min(1, "Select a home IronPulse branch."),
  payment_method: onlinePaymentMethodSchema,
});

function diffInclusiveDays(startIso: string, endIso: string): number {
  const s = startIso.split("-").map(Number);
  const e = endIso.split("-").map(Number);
  if (!s[0] || !s[1] || !s[2] || !e[0] || !e[1] || !e[2]) return 0;
  const startUtc = Date.UTC(s[0], s[1] - 1, s[2]);
  const endUtc = Date.UTC(e[0], e[1] - 1, e[2]);
  return Math.floor((endUtc - startUtc) / 86400000) + 1;
}

export const freezeRequestFormSchema = z
  .object({
    start_date: z.string().min(1, "Start date is required."),
    end_date: z.string().min(1, "End date is required."),
    reason: z
      .string()
      .trim()
      .min(3, "Reason must be at least 3 characters.")
      .max(500, "Reason cannot exceed 500 characters."),
  })
  .superRefine((values, ctx) => {
    const today = getTodayManilaIso();
    if (values.start_date < today) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["start_date"],
        message: "Freeze start date cannot be in the past.",
      });
    }
    if (values.end_date < values.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "End date must be on or after start date.",
      });
      return;
    }
    const days = diffInclusiveDays(values.start_date, values.end_date);
    if (days > 90) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "Freeze duration cannot exceed 90 days.",
      });
    }
  });

export const feedbackFormSchema = z.object({
  branch_id: z.string().min(1, "Select the branch you visited."),
  rating: z
    .number()
    .int()
    .min(1, "Select a rating between 1 and 5.")
    .max(5, "Select a rating between 1 and 5."),
  comment: z
    .string()
    .trim()
    .min(3, "Comment must be at least 3 characters.")
    .max(1000, "Comment cannot exceed 1000 characters."),
});

export type AccessScope = z.infer<typeof accessScopeSchema>;
export type MembershipStatus = z.infer<typeof membershipStatusSchema>;
export type FreezeStatus = z.infer<typeof freezeStatusSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type OnlinePaymentMethod = z.infer<typeof onlinePaymentMethodSchema>;
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;
export type MembershipFreeze = z.infer<typeof membershipFreezeSchema>;
export type MembershipSummary = z.infer<typeof membershipSummarySchema>;
export type AttendanceHistoryItem = z.infer<typeof attendanceHistoryItemSchema>;
export type PaymentHistoryItem = z.infer<typeof paymentHistoryItemSchema>;
export type MemberPortalResponse = z.infer<typeof memberPortalResponseSchema>;
export type SubscribeResponse = z.infer<typeof subscribeResponseSchema>;
export type SimulatePaymentWebhookResponse = z.infer<
  typeof simulateWebhookResponseSchema
>;
export type DigitalReceiptResponse = z.infer<typeof digitalReceiptResponseSchema>;
export type FreezeListItem = z.infer<typeof freezeListItemSchema>;
export type NotificationItem = z.infer<typeof notificationItemSchema>;
export type PaginatedNotificationResponse = z.infer<
  typeof paginatedNotificationResponseSchema
>;
export type MarkAllReadResponse = z.infer<typeof markAllReadResponseSchema>;
export type FeedbackItem = z.infer<typeof feedbackItemSchema>;
export type PaginatedFeedbackResponse = z.infer<
  typeof paginatedFeedbackResponseSchema
>;
export type SubscribeFormValues = z.infer<typeof subscribeFormSchema>;
export type FreezeRequestFormValues = z.infer<typeof freezeRequestFormSchema>;
export type FeedbackFormValues = z.infer<typeof feedbackFormSchema>;
