import { z } from "zod";

export const userRoleSchema = z.enum([
  "customer",
  "coach",
  "front_desk",
  "inventory_staff",
  "branch_manager",
  "super_admin",
]);

export const userProfileSchema = z.object({
  id: z.string(),
  full_name: z.string(),
  email: z.string().email(),
  phone: z.string().nullable(),
  role: userRoleSchema,
  branch_id: z.string().nullable(),
  branch_name: z.string().nullable(),
  status: z.string(),
  unread_notifications_count: z.number().int().nonnegative(),
});

export const authTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string(),
  expires_in_seconds: z.number().int().positive(),
  user: userProfileSchema,
});

export const logoutResponseSchema = z.object({
  status: z.literal("logged_out"),
});

export const loginFormSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Enter your email address or mobile number."),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters."),
});

export const registerFormSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Enter your full name (at least 2 characters)."),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address."),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => val.length === 0 || /^[+\d][\d\s-]{8,17}$/.test(val),
      "Enter a valid Philippine mobile number (e.g. +639171234567).",
    ),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters."),
  home_branch_id: z.string().optional(),
  consent_accepted: z.literal(true, {
    errorMap: () => ({
      message: "You must accept the RA 10173 Data Privacy notice to create an account.",
    }),
  }),
});

export type UserRole = z.infer<typeof userRoleSchema>;
export type UserProfile = z.infer<typeof userProfileSchema>;
export type AuthTokenResponse = z.infer<typeof authTokenResponseSchema>;
export type LogoutResponse = z.infer<typeof logoutResponseSchema>;
export type LoginFormValues = z.infer<typeof loginFormSchema>;
export type RegisterFormValues = z.infer<typeof registerFormSchema>;
