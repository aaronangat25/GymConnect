import { z } from "zod";

export const apiErrorPayloadSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.unknown()).optional(),
    request_id: z.string().optional(),
  }),
});

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  database: z.enum(["ok", "error"]),
  demo_mode: z.boolean(),
  timestamp: z.string(),
});

export const demoResetResponseSchema = z.object({
  status: z.literal("reset_complete"),
  branches_seeded: z.number().int(),
  plans_seeded: z.number().int(),
  users_seeded: z.number().int(),
  products_seeded: z.number().int(),
  timestamp: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type DemoResetResponse = z.infer<typeof demoResetResponseSchema>;
