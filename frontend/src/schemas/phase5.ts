import { z } from "zod";

import { getTodayManilaIso } from "../lib/format";
import { paymentMethodSchema, paymentStatusSchema } from "./portal";
import { productCategorySchema } from "./public";

export const bookingStatusSchema = z.enum([
  "available",
  "pending",
  "accepted",
  "declined",
  "done",
  "no_show",
  "cancelled",
]);

export const coachAssignedBranchSchema = z.object({
  branch_id: z.string(),
  code: z.string(),
  name: z.string(),
  is_primary: z.boolean(),
});

export const coachSelfProfileResponseSchema = z.object({
  coach_profile_id: z.string(),
  user_id: z.string(),
  full_name: z.string(),
  specialty: z.string(),
  bio: z.string(),
  certifications: z.string().nullable(),
  hourly_rate_php: z.coerce.number().nonnegative(),
  branches: z.array(coachAssignedBranchSchema),
});

export const coachSlotItemSchema = z.object({
  id: z.string(),
  coach_id: z.string(),
  coach_name: z.string(),
  coach_specialty: z.string(),
  hourly_rate_php: z.coerce.number().nonnegative(),
  branch_id: z.string(),
  branch_code: z.string(),
  branch_name: z.string(),
  session_date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
  status: bookingStatusSchema,
  customer_id: z.string().nullable(),
  customer_name: z.string().nullable(),
  customer_email: z.string().nullable(),
  customer_phone: z.string().nullable(),
  progress_notes: z.string().nullable(),
  created_at: z.string(),
});

export const coachSlotsResponseSchema = z.array(coachSlotItemSchema);

export const coachSlotDeleteResponseSchema = z.object({
  status: z.string(),
  slot_id: z.string(),
});

export const orderTypeSchema = z.enum(["online_pickup", "pos_counter"]);
export const orderStatusSchema = z.enum([
  "pending",
  "paid",
  "preparing",
  "ready_for_pickup",
  "completed",
  "cancelled",
]);

export const orderItemDetailSchema = z.object({
  product_id: z.string(),
  sku: z.string(),
  product_name: z.string(),
  variant_label: z.string().nullable(),
  category: productCategorySchema,
  quantity: z.number().int().positive(),
  unit_price_php: z.coerce.number().nonnegative(),
  subtotal_php: z.coerce.number().nonnegative(),
});

export const orderSummarySchema = z.object({
  id: z.string(),
  order_code: z.string(),
  branch_id: z.string(),
  branch_code: z.string(),
  branch_name: z.string(),
  customer_id: z.string().nullable(),
  customer_name: z.string().nullable(),
  processed_by: z.string().nullable(),
  order_type: orderTypeSchema,
  order_status: orderStatusSchema,
  total_amount_php: z.coerce.number().nonnegative(),
  expires_at: z.string().nullable(),
  created_at: z.string(),
  payment_id: z.string().nullable(),
  receipt_number: z.string().nullable(),
  payment_method: paymentMethodSchema.nullable(),
  payment_status: paymentStatusSchema.nullable(),
  checkout_token: z.string().nullable(),
  items: z.array(orderItemDetailSchema),
});

export const orderListResponseSchema = z.array(orderSummarySchema);

export const sweepExpiredResponseSchema = z.object({
  swept_count: z.number().int().nonnegative(),
  restored_units: z.number().int().nonnegative(),
});

export const posCheckoutResponseSchema = z.object({
  payment_id: z.string(),
  receipt_number: z.string(),
  order_id: z.string().nullable(),
  order_code: z.string().nullable(),
  membership_id: z.string().nullable(),
  branch_id: z.string(),
  branch_name: z.string(),
  subtotal_php: z.coerce.number().nonnegative(),
  discount_amount_php: z.coerce.number().nonnegative(),
  total_amount_php: z.coerce.number().nonnegative(),
  cash_tendered_php: z.coerce.number().nonnegative(),
  change_due_php: z.coerce.number().nonnegative(),
  payment_method: paymentMethodSchema,
  payment_status: paymentStatusSchema,
  requires_manager_approval: z.boolean(),
  walk_in_qr_token: z.string().nullable(),
  items: z.array(orderItemDetailSchema),
  membership_plan_name: z.string().nullable(),
  created_at: z.string(),
});

export const inventoryItemResponseSchema = z.object({
  id: z.string(),
  branch_id: z.string(),
  branch_name: z.string(),
  product_id: z.string(),
  sku: z.string(),
  product_name: z.string(),
  category: productCategorySchema,
  variant_label: z.string().nullable(),
  price_php: z.coerce.number().nonnegative(),
  stock_qty: z.number().int().nonnegative(),
  low_stock_threshold: z.number().int().nonnegative(),
  nearest_expiry_date: z.string().nullable(),
  days_until_expiry: z.number().int().nullable(),
  is_low_stock: z.boolean(),
  is_expiring_soon: z.boolean(),
  is_out_of_stock: z.boolean(),
  updated_at: z.string(),
});

export const branchInventoryResponseSchema = z.object({
  branch_id: z.string(),
  branch_name: z.string(),
  total_skus: z.number().int().nonnegative(),
  low_stock_count: z.number().int().nonnegative(),
  expiring_soon_count: z.number().int().nonnegative(),
  out_of_stock_count: z.number().int().nonnegative(),
  items: z.array(inventoryItemResponseSchema),
});

export const coachSlotFormSchema = z
  .object({
    branch_id: z.string().min(1, "Select a branch."),
    session_date: z.string().min(1, "Select a session date."),
    start_time: z.string().min(4, "Select a start time."),
    end_time: z.string().min(4, "Select an end time."),
  })
  .superRefine((vals, ctx) => {
    const today = getTodayManilaIso();
    if (vals.session_date < today) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["session_date"],
        message: "Session date cannot be in the past.",
      });
    }
    if (vals.end_time <= vals.start_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_time"],
        message: "End time must be after start time.",
      });
    }
  });

export const inventoryAdjustFormSchema = z.object({
  delta_qty: z.coerce
    .number({ invalid_type_error: "Enter a valid quantity change." })
    .int("Quantity adjustment must be a whole number."),
  low_stock_threshold: z.coerce
    .number({ invalid_type_error: "Threshold must be a number." })
    .int()
    .min(0, "Threshold cannot be negative."),
  nearest_expiry_date: z.string().optional(),
  clear_expiry_date: z.boolean().default(false),
  reason: z
    .string()
    .trim()
    .min(3, "Reason must be at least 3 characters.")
    .max(500, "Reason cannot exceed 500 characters."),
});

export type BookingStatus = z.infer<typeof bookingStatusSchema>;
export type CoachAssignedBranch = z.infer<typeof coachAssignedBranchSchema>;
export type CoachSelfProfileResponse = z.infer<
  typeof coachSelfProfileResponseSchema
>;
export type CoachSlotItem = z.infer<typeof coachSlotItemSchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;
export type OrderItemDetail = z.infer<typeof orderItemDetailSchema>;
export type OrderSummary = z.infer<typeof orderSummarySchema>;
export type SweepExpiredResponse = z.infer<typeof sweepExpiredResponseSchema>;
export type PosCheckoutResponse = z.infer<typeof posCheckoutResponseSchema>;
export type InventoryItemResponse = z.infer<typeof inventoryItemResponseSchema>;
export type BranchInventoryResponse = z.infer<
  typeof branchInventoryResponseSchema
>;
