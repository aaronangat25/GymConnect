import { z } from "zod";

import { userRoleSchema } from "./auth";
import {
  accessScopeSchema,
  paymentMethodSchema,
  paymentRefTypeSchema,
  paymentStatusSchema,
} from "./portal";
import { openingHoursSchema, productCategorySchema } from "./public";

// --- AI Inquiry Chatbot ---

export const aiChatRoleSchema = z.enum(["user", "assistant"]);

export const aiChatHistoryItemSchema = z.object({
  role: aiChatRoleSchema,
  content: z.string().min(1).max(500),
});

export const aiChatSuggestedActionSchema = z.object({
  label: z.string().min(1),
  to: z.string().optional(),
  action_type: z.string().optional(),
  target: z.string().optional(),
  href: z.string().optional(),
  route: z.string().optional(),
  branch_id: z.string().nullable().optional(),
});

export const aiChatResponseSchema = z.object({
  reply: z.string(),
  source: z.enum(["gemini", "fallback"]).default("fallback"),
  model: z.string().nullable().optional(),
  suggested_actions: z
    .array(
      z.union([
        aiChatSuggestedActionSchema,
        z.string().transform((label) => ({ label })),
      ]),
    )
    .default([]),
  snapshot_cached_at: z.string().optional(),
});

export const aiChatPromptFormSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, "Ask a question (at least 2 characters).")
    .max(500, "Please keep questions under 500 characters."),
});

// --- Payment Discount & Refund Approvals ---

export const paymentApprovalItemSchema = z.object({
  payment_id: z.string(),
  receipt_number: z.string(),
  branch_id: z.string(),
  branch_name: z.string(),
  customer_name: z.string().nullable(),
  reference_type: paymentRefTypeSchema,
  amount_php: z.coerce.number().nonnegative(),
  discount_amount_php: z.coerce.number().nonnegative(),
  discount_reason: z.string().nullable(),
  payment_method: paymentMethodSchema,
  status: paymentStatusSchema,
  created_at: z.string(),
});

export const paymentApprovalsResponseSchema = z.array(paymentApprovalItemSchema);

export const approvalDecisionFormSchema = z
  .object({
    action: z.enum(["approve", "reject"]),
    note: z.string().trim().max(300, "Note cannot exceed 300 characters."),
  })
  .superRefine((vals, ctx) => {
    if (vals.action === "reject" && vals.note.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["note"],
        message: "Provide a brief reason (at least 3 characters) when rejecting.",
      });
    }
  });

// --- Admin Analytics (/api/v1/admin/analytics) ---

export const analyticsScopeSchema = z.object({
  branch_id: z.string().nullable(),
  branch_name: z.string(),
  date_from: z.string(),
  date_to: z.string(),
  timezone: z.string(),
  currency: z.string(),
});

export const analyticsKpisSchema = z.object({
  gross_revenue_php: z.coerce.number().nonnegative(),
  membership_revenue_php: z.coerce.number().nonnegative(),
  shop_pos_revenue_php: z.coerce.number().nonnegative(),
  total_discounts_php: z.coerce.number().nonnegative(),
  paid_transactions_count: z.number().int().nonnegative(),
  active_memberships_count: z.number().int().nonnegative(),
  frozen_memberships_count: z.number().int().nonnegative(),
  expired_memberships_count: z.number().int().nonnegative(),
  live_inside_count: z.number().int().nonnegative(),
  total_capacity: z.number().int().nonnegative(),
  occupancy_percent: z.number().int().nonnegative(),
  pending_approvals_count: z.number().int().nonnegative(),
  pending_freezes_count: z.number().int().nonnegative(),
  low_stock_alerts_count: z.number().int().nonnegative(),
  average_feedback_rating: z.number().nullable(),
  feedback_count: z.number().int().nonnegative(),
});

export const revenueByChannelItemSchema = z.object({
  channel: paymentRefTypeSchema,
  label: z.string(),
  amount_php: z.coerce.number().nonnegative(),
  transactions_count: z.number().int().nonnegative(),
});

export const revenueByMethodItemSchema = z.object({
  payment_method: paymentMethodSchema,
  amount_php: z.coerce.number().nonnegative(),
  transactions_count: z.number().int().nonnegative(),
});

export const dailyRevenuePointSchema = z.object({
  date: z.string(),
  amount_php: z.coerce.number().nonnegative(),
  transactions_count: z.number().int().nonnegative(),
});

export const peakHourPointSchema = z.object({
  hour: z.number().int().min(0).max(23),
  label: z.string(),
  check_ins: z.number().int().nonnegative(),
  denies: z.number().int().nonnegative(),
});

export const branchOccupancyItemSchema = z.object({
  branch_id: z.string(),
  branch_code: z.string(),
  branch_name: z.string(),
  inside_count: z.number().int().nonnegative(),
  max_capacity: z.number().int().positive(),
  occupancy_percent: z.number().int().nonnegative(),
  revenue_php: z.coerce.number().nonnegative(),
  active_memberships: z.number().int().nonnegative(),
});

export const topProductReportItemSchema = z.object({
  product_id: z.string(),
  sku: z.string(),
  name: z.string(),
  category: productCategorySchema,
  units_sold: z.number().int().nonnegative(),
  revenue_php: z.coerce.number().nonnegative(),
});

export const adminAnalyticsResponseSchema = z.object({
  scope: analyticsScopeSchema,
  kpis: analyticsKpisSchema,
  revenue_by_channel: z.array(revenueByChannelItemSchema),
  revenue_by_method: z.array(revenueByMethodItemSchema),
  daily_revenue: z.array(dailyRevenuePointSchema),
  peak_hours: z.array(peakHourPointSchema),
  branch_occupancy: z.array(branchOccupancyItemSchema),
  top_products: z.array(topProductReportItemSchema),
});

// --- Immutable Audit Trail (/api/v1/admin/audit-logs) ---

export const auditLogItemSchema = z.object({
  id: z.string(),
  actor_id: z.string().nullable(),
  actor_name: z.string().nullable(),
  actor_email: z.string().nullable(),
  actor_role: userRoleSchema.nullable(),
  branch_id: z.string().nullable(),
  branch_name: z.string().nullable(),
  action: z.string(),
  target_table: z.string(),
  target_id: z.string(),
  old_value: z.record(z.unknown()).nullable(),
  new_value: z.record(z.unknown()).nullable(),
  ip_address: z.string().nullable(),
  created_at: z.string(),
});

export const paginatedAuditLogResponseSchema = z.object({
  items: z.array(auditLogItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
});

// --- Super Admin HQ CRUD (/api/v1/admin/manage/*) ---

export const adminBranchRecordSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  slug: z.string(),
  address: z.string(),
  city: z.string(),
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  phone: z.string(),
  email: z.string(),
  opening_hours: openingHoursSchema,
  amenities: z.array(z.string()),
  max_capacity: z.number().int().positive(),
  is_active: z.boolean(),
  inside_count: z.number().int().nonnegative(),
  staff_count: z.number().int().nonnegative(),
  coach_count: z.number().int().nonnegative(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const adminBranchListSchema = z.array(adminBranchRecordSchema);

export const adminPlanRecordSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string(),
  duration_days: z.number().int().positive(),
  price_php: z.coerce.number().nonnegative(),
  access_scope: accessScopeSchema,
  is_walk_in: z.boolean(),
  features: z.array(z.string()),
  is_active: z.boolean(),
  created_at: z.string(),
});

export const adminPlanListSchema = z.array(adminPlanRecordSchema);

export const adminProductRecordSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  category: productCategorySchema,
  variant_label: z.string().nullable(),
  description: z.string(),
  nutrition_facts: z.record(z.unknown()).nullable(),
  price_php: z.coerce.number().nonnegative(),
  image_url: z.string().nullable(),
  is_active: z.boolean(),
  total_stock_qty: z.number().int().nonnegative(),
  created_at: z.string(),
});

export const adminProductListSchema = z.array(adminProductRecordSchema);

export const userStatusSchema = z.enum([
  "pending_verification",
  "active",
  "suspended",
]);

export const adminStaffRecordSchema = z.object({
  id: z.string(),
  full_name: z.string(),
  email: z.string().email(),
  phone: z.string().nullable(),
  role: userRoleSchema,
  branch_id: z.string().nullable(),
  branch_name: z.string().nullable(),
  status: userStatusSchema,
  specialty: z.string().nullable().optional(),
  hourly_rate_php: z.coerce.number().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const adminStaffListSchema = z.array(adminStaffRecordSchema);

export const adminBranchFormSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Branch code must be at least 2 characters.")
    .max(16, "Branch code cannot exceed 16 characters."),
  name: z.string().trim().min(2, "Branch name is required.").max(120),
  slug: z
    .string()
    .trim()
    .min(2, "Slug is required.")
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Slug must use lowercase letters, numbers, and hyphens."),
  address: z.string().trim().min(5, "Street address is required.").max(300),
  city: z.string().trim().min(2, "City is required.").max(80),
  latitude: z.coerce
    .number({ invalid_type_error: "Enter a valid latitude." })
    .min(-90)
    .max(90),
  longitude: z.coerce
    .number({ invalid_type_error: "Enter a valid longitude." })
    .min(-180)
    .max(180),
  phone: z.string().trim().min(5, "Branch hotline is required.").max(32),
  email: z.string().trim().email("Enter a valid branch email."),
  daily_hours: z.string().trim().min(3, "Enter opening hours.").max(60),
  is_24_7: z.boolean().default(false),
  amenities_text: z.string().trim(),
  max_capacity: z.coerce
    .number({ invalid_type_error: "Capacity must be a number." })
    .int()
    .positive("Capacity must be greater than 0.")
    .max(5000),
  is_active: z.boolean().default(true),
});

export const adminPlanFormSchema = z.object({
  code: z.string().trim().min(2, "Plan code is required.").max(32),
  name: z.string().trim().min(2, "Plan name is required.").max(100),
  description: z.string().trim().min(5, "Description is required.").max(500),
  duration_days: z.coerce
    .number({ invalid_type_error: "Duration must be a number." })
    .int()
    .positive("Duration must be at least 1 day.")
    .max(3650),
  price_php: z.coerce
    .number({ invalid_type_error: "Price must be a valid amount." })
    .min(0, "Price cannot be negative."),
  access_scope: accessScopeSchema,
  is_walk_in: z.boolean().default(false),
  features_text: z.string().trim(),
  is_active: z.boolean().default(true),
});

export const adminProductFormSchema = z.object({
  sku: z.string().trim().min(2, "SKU is required.").max(40),
  name: z.string().trim().min(2, "Product name is required.").max(140),
  category: productCategorySchema,
  variant_label: z.string().trim().max(60),
  description: z.string().trim().min(5, "Product description is required.").max(1000),
  price_php: z.coerce
    .number({ invalid_type_error: "Price must be a valid amount." })
    .min(0, "Price cannot be negative."),
  image_url: z
    .string()
    .trim()
    .max(500, "Image URL cannot exceed 500 characters.")
    .refine(
      (val) =>
        val.length === 0 ||
        val.startsWith("https://") ||
        val.startsWith("http://") ||
        (val.startsWith("/") && !val.startsWith("//")),
      "Image URL must start with https://, http://, or /.",
    ),
  is_active: z.boolean().default(true),
});

export const adminStaffCreateFormSchema = z
  .object({
    full_name: z.string().trim().min(2, "Full name is required.").max(120),
    email: z.string().trim().email("Enter a valid email address."),
    phone: z.string().trim().max(32),
    password: z
      .string()
      .min(8, "Initial password must be at least 8 characters.")
      .max(128),
    role: z.enum([
      "coach",
      "front_desk",
      "inventory_staff",
      "branch_manager",
      "super_admin",
    ]),
    branch_id: z.string(),
    status: z.enum(["active", "suspended"]).default("active"),
  })
  .superRefine((vals, ctx) => {
    if (
      (vals.role === "front_desk" ||
        vals.role === "inventory_staff" ||
        vals.role === "branch_manager") &&
      !vals.branch_id
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["branch_id"],
        message: "Branch-scoped staff roles require an assigned club.",
      });
    }
  });

export const adminStaffUpdateFormSchema = z
  .object({
    full_name: z.string().trim().min(2, "Full name is required.").max(120),
    role: z.enum([
      "coach",
      "front_desk",
      "inventory_staff",
      "branch_manager",
      "super_admin",
    ]),
    branch_id: z.string(),
    status: z.enum(["active", "suspended"]),
  })
  .superRefine((vals, ctx) => {
    if (
      (vals.role === "front_desk" ||
        vals.role === "inventory_staff" ||
        vals.role === "branch_manager") &&
      !vals.branch_id
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["branch_id"],
        message: "Branch-scoped staff roles require an assigned club.",
      });
    }
  });

export type AiChatRole = z.infer<typeof aiChatRoleSchema>;
export type AiChatHistoryItem = z.infer<typeof aiChatHistoryItemSchema>;
export type AiChatSuggestedAction = z.infer<typeof aiChatSuggestedActionSchema>;
export type AiChatResponse = z.infer<typeof aiChatResponseSchema>;
export type PaymentApprovalItem = z.infer<typeof paymentApprovalItemSchema>;
export type AdminAnalyticsResponse = z.infer<typeof adminAnalyticsResponseSchema>;
export type AuditLogItem = z.infer<typeof auditLogItemSchema>;
export type PaginatedAuditLogResponse = z.infer<typeof paginatedAuditLogResponseSchema>;
export type AdminBranchRecord = z.infer<typeof adminBranchRecordSchema>;
export type AdminPlanRecord = z.infer<typeof adminPlanRecordSchema>;
export type AdminProductRecord = z.infer<typeof adminProductRecordSchema>;
export type AdminStaffRecord = z.infer<typeof adminStaffRecordSchema>;
export type UserStatus = z.infer<typeof userStatusSchema>;
