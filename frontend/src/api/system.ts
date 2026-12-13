import {
  type DemoResetResponse,
  type HealthResponse,
  demoResetResponseSchema,
  healthResponseSchema,
} from "../schemas/system";
import { apiRequest } from "./client";

export async function fetchSystemHealth(): Promise<HealthResponse> {
  return apiRequest("/health", healthResponseSchema);
}

export async function triggerDemoReset(): Promise<DemoResetResponse> {
  return apiRequest("/demo/reset", demoResetResponseSchema, {
    method: "POST",
  });
}
