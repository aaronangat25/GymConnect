import {
  type Branch,
  type Coach,
  type MembershipPlan,
  type ProductCategory,
  type ShopCatalogResponse,
  branchesResponseSchema,
  coachesResponseSchema,
  membershipPlansResponseSchema,
  shopCatalogResponseSchema,
} from "../schemas/public";
import { apiRequest } from "./client";

export async function fetchBranches(): Promise<Branch[]> {
  return apiRequest("/branches", branchesResponseSchema, { method: "GET" });
}

export async function fetchPlans(): Promise<MembershipPlan[]> {
  return apiRequest("/plans", membershipPlansResponseSchema, { method: "GET" });
}

export interface FetchCoachesParams {
  branch_id?: string;
  specialty?: string;
}

export async function fetchCoaches(
  params: FetchCoachesParams = {},
): Promise<Coach[]> {
  const query = new URLSearchParams();
  if (params.branch_id) {
    query.set("branch_id", params.branch_id);
  }
  if (params.specialty) {
    query.set("specialty", params.specialty);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/coaches${suffix}`, coachesResponseSchema, { method: "GET" });
}

export interface FetchShopProductsParams {
  branch_id?: string;
  category?: ProductCategory | "";
  search?: string;
}

export async function fetchShopProducts(
  params: FetchShopProductsParams = {},
): Promise<ShopCatalogResponse> {
  const query = new URLSearchParams();
  if (params.branch_id) {
    query.set("branch_id", params.branch_id);
  }
  if (params.category) {
    query.set("category", params.category);
  }
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`/shop/products${suffix}`, shopCatalogResponseSchema, {
    method: "GET",
  });
}
