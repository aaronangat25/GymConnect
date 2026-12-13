import { z } from "zod";

export const openingHoursSchema = z
  .object({
    daily: z.string().optional(),
    is_24_7: z.boolean().optional(),
  })
  .passthrough();

export const branchSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  slug: z.string(),
  address: z.string(),
  city: z.string(),
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  opening_hours: openingHoursSchema,
  amenities: z.array(z.string()),
  max_capacity: z.number().int().positive(),
  inside_count: z.number().int().nonnegative(),
  occupancy_percent: z.coerce.number().min(0),
  coach_count: z.number().int().nonnegative(),
});

export const branchesResponseSchema = z.array(branchSchema);

export const membershipPlanSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  duration_days: z.number().int().positive(),
  price_php: z.coerce.number().nonnegative(),
  access_scope: z.enum(["single_branch", "all_branches"]),
  is_walk_in: z.boolean(),
  features: z.array(z.string()),
});

export const membershipPlansResponseSchema = z.array(membershipPlanSchema);

export const coachBranchSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  is_primary: z.boolean(),
});

export const coachNextSlotSchema = z.object({
  slot_id: z.string(),
  branch_id: z.string(),
  branch_name: z.string(),
  session_date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
});

export const coachSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  full_name: z.string(),
  specialty: z.string(),
  bio: z.string().nullable().optional(),
  certifications: z.string().nullable(),
  hourly_rate_php: z.coerce.number().nonnegative(),
  avatar_url: z.string().nullable(),
  branches: z.array(coachBranchSchema),
  upcoming_open_slots_count: z.number().int().nonnegative(),
  next_open_slot: coachNextSlotSchema.nullable(),
});

export const coachesResponseSchema = z.array(coachSchema);

export const productCategorySchema = z.enum([
  "supplement",
  "apparel",
  "accessory",
]);

export const shopProductSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  category: productCategorySchema,
  variant_label: z.string().nullable(),
  description: z.string().nullable().optional(),
  nutrition_facts: z.record(z.unknown()).nullable(),
  price_php: z.coerce.number().nonnegative(),
  image_url: z.string().nullable(),
  stock_qty: z.number().int().nonnegative(),
  low_stock_threshold: z.number().int().nonnegative(),
  is_low_stock: z.boolean(),
  nearest_expiry_date: z.string().nullable(),
});

export const shopCatalogResponseSchema = z.object({
  branch_id: z.string(),
  branch_name: z.string(),
  items: z.array(shopProductSchema),
});

export type Branch = z.infer<typeof branchSchema>;
export type MembershipPlan = z.infer<typeof membershipPlanSchema>;
export type Coach = z.infer<typeof coachSchema>;
export type ProductCategory = z.infer<typeof productCategorySchema>;
export type ShopProduct = z.infer<typeof shopProductSchema>;
export type ShopCatalogResponse = z.infer<typeof shopCatalogResponseSchema>;
