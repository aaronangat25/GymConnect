import {
  type AuthTokenResponse,
  type LogoutResponse,
  type UserProfile,
  authTokenResponseSchema,
  logoutResponseSchema,
  userProfileSchema,
} from "../schemas/auth";
import { apiRequest } from "./client";

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  phone?: string;
  password: string;
  home_branch_id?: string;
  consent_accepted: true;
}

export async function loginUser(payload: LoginPayload): Promise<AuthTokenResponse> {
  return apiRequest("/auth/login", authTokenResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function registerUser(
  payload: RegisterPayload,
): Promise<AuthTokenResponse> {
  return apiRequest("/auth/register", authTokenResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

let inFlightRefreshPromise: Promise<AuthTokenResponse> | null = null;

export async function refreshSession(): Promise<AuthTokenResponse> {
  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = apiRequest("/auth/refresh", authTokenResponseSchema, {
      method: "POST",
    }).finally(() => {
      inFlightRefreshPromise = null;
    });
  }
  return inFlightRefreshPromise;
}

export async function logoutUser(): Promise<LogoutResponse> {
  return apiRequest("/auth/logout", logoutResponseSchema, {
    method: "POST",
  });
}

export async function fetchCurrentUser(accessToken: string): Promise<UserProfile> {
  return apiRequest("/auth/me", userProfileSchema, {
    method: "GET",
    accessToken,
  });
}
