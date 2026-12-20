import { z } from "zod";

import { apiErrorPayloadSchema } from "../schemas/system";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiRequestOptions extends RequestInit {
  accessToken?: string | null;
}

export async function apiRequest<
  TOutput,
  TDef extends z.ZodTypeDef = z.ZodTypeDef,
  TInput = TOutput,
>(
  path: string,
  schema: z.ZodType<TOutput, TDef, TInput>,
  init: ApiRequestOptions = {},
): Promise<TOutput> {
  const { accessToken, ...fetchInit } = init;
  const headers = new Headers(fetchInit.headers);
  if (fetchInit.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchInit,
    headers,
    credentials: "include",
  });

  const rawText = await response.text();
  let parsedJson: unknown = null;
  if (rawText) {
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = null;
    }
  }

  if (!response.ok) {
    const parsedError = apiErrorPayloadSchema.safeParse(parsedJson);
    if (parsedError.success) {
      throw new ApiError(
        response.status,
        parsedError.data.error.code,
        parsedError.data.error.message,
        parsedError.data.error.details ?? {},
      );
    }
    throw new ApiError(
      response.status,
      "HTTP_ERROR",
      `Request failed with status ${response.status}`,
    );
  }

  return schema.parse(parsedJson);
}
