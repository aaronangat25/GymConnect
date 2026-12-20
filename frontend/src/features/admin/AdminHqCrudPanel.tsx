import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import {
  createAdminBranch,
  createAdminPlan,
  createAdminProduct,
  createAdminStaff,
  fetchAdminBranches,
  fetchAdminPlans,
  fetchAdminProducts,
  fetchAdminStaff,
  updateAdminBranch,
  updateAdminPlan,
  updateAdminProduct,
  updateAdminStaff,
} from "../../api/phase6";
import { ModalDialog } from "../../components/ModalDialog";
import { formatDurationLabel, formatPhp, getRoleLabel } from "../../lib/format";
import {
  type AdminBranchRecord,
  type AdminPlanRecord,
  type AdminProductRecord,
  type AdminStaffRecord,
  type UserStatus,
  adminBranchFormSchema,
  adminPlanFormSchema,
  adminProductFormSchema,
  adminStaffCreateFormSchema,
  adminStaffUpdateFormSchema,
} from "../../schemas/phase6";
import type { ProductCategory } from "../../schemas/public";
import { StatusBadge } from "../portal/StatusBadge";

type CrudSubTab = "branches" | "plans" | "products" | "staff";
type StaffRoleOption =
  | "coach"
  | "front_desk"
  | "inventory_staff"
  | "branch_manager"
  | "super_admin";

export interface AdminHqCrudPanelProps {
  accessToken: string;
  onCatalogMutated?: () => void;
}

export function AdminHqCrudPanel({
  accessToken,
  onCatalogMutated,
}: AdminHqCrudPanelProps) {
  const [subTab, setSubTab] = useState<CrudSubTab>("branches");

  const [branches, setBranches] = useState<AdminBranchRecord[]>([]);
  const [plans, setPlans] = useState<AdminPlanRecord[]>([]);
  const [products, setProducts] = useState<AdminProductRecord[]>([]);
  const [staff, setStaff] = useState<AdminStaffRecord[]>([]);
  const [staffEndpointUnavailable, setStaffEndpointUnavailable] =
    useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  // Branch Modal State
  const [branchModalOpen, setBranchModalOpen] = useState<boolean>(false);
  const [editingBranch, setEditingBranch] = useState<AdminBranchRecord | null>(
    null,
  );
  const [bCode, setBCode] = useState<string>("");
  const [bName, setBName] = useState<string>("");
  const [bSlug, setBSlug] = useState<string>("");
  const [bAddress, setBAddress] = useState<string>("");
  const [bCity, setBCity] = useState<string>("");
  const [bLat, setBLat] = useState<string>("14.450000");
  const [bLng, setBLng] = useState<string>("120.950000");
  const [bPhone, setBPhone] = useState<string>("");
  const [bEmail, setBEmail] = useState<string>("");
  const [bDailyHours, setBDailyHours] = useState<string>("05:00 – 23:00");
  const [bIs247, setBIs247] = useState<boolean>(false);
  const [bAmenities, setBAmenities] = useState<string>("");
  const [bCapacity, setBCapacity] = useState<string>("80");
  const [bActive, setBActive] = useState<boolean>(true);

  // Plan Modal State
  const [planModalOpen, setPlanModalOpen] = useState<boolean>(false);
  const [editingPlan, setEditingPlan] = useState<AdminPlanRecord | null>(null);
  const [pCode, setPCode] = useState<string>("");
  const [pName, setPName] = useState<string>("");
  const [pDescription, setPDescription] = useState<string>("");
  const [pDurationDays, setPDurationDays] = useState<string>("30");
  const [pPricePhp, setPPricePhp] = useState<string>("1990");
  const [pScope, setPScope] = useState<"single_branch" | "all_branches">(
    "single_branch",
  );
  const [pWalkIn, setPWalkIn] = useState<boolean>(false);
  const [pFeatures, setPFeatures] = useState<string>("");
  const [pActive, setPActive] = useState<boolean>(true);

  // Product Modal State
  const [productModalOpen, setProductModalOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] =
    useState<AdminProductRecord | null>(null);
  const [prSku, setPrSku] = useState<string>("");
  const [prName, setPrName] = useState<string>("");
  const [prCategory, setPrCategory] = useState<ProductCategory>("supplement");
  const [prVariant, setPrVariant] = useState<string>("");
  const [prDescription, setPrDescription] = useState<string>("");
  const [prPricePhp, setPrPricePhp] = useState<string>("1450");
  const [prImageUrl, setPrImageUrl] = useState<string>("");
  const [prActive, setPrActive] = useState<boolean>(true);

  // Staff Modal State
  const [staffModalOpen, setStaffModalOpen] = useState<boolean>(false);
  const [editingStaff, setEditingStaff] = useState<AdminStaffRecord | null>(null);
  const [sFullName, setSFullName] = useState<string>("");
  const [sEmail, setSEmail] = useState<string>("");
  const [sPhone, setSPhone] = useState<string>("");
  const [sPassword, setSPassword] = useState<string>("");
  const [sRole, setSRole] = useState<StaffRoleOption>("front_desk");
  const [sBranchId, setSBranchId] = useState<string>("");
  const [sStatus, setSStatus] = useState<UserStatus>("active");

  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  const loadAllCatalogs = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErrorMessage(null);
    setStaffEndpointUnavailable(false);
    try {
      const [branchRows, planRows, productRows] = await Promise.all([
        fetchAdminBranches(accessToken),
        fetchAdminPlans(accessToken),
        fetchAdminProducts(accessToken),
      ]);
      setBranches(branchRows);
      setPlans(planRows);
      setProducts(productRows);

      try {
        const staffRows = await fetchAdminStaff(accessToken);
        setStaff(staffRows);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setStaffEndpointUnavailable(true);
          setStaff([]);
        } else {
          throw err;
        }
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load HQ management records.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadAllCatalogs();
  }, [loadAllCatalogs]);

  // --- Branch Modal Handlers ---
  function openBranchModal(branch: AdminBranchRecord | null): void {
    setModalError(null);
    setEditingBranch(branch);
    if (branch) {
      setBCode(branch.code);
      setBName(branch.name);
      setBSlug(branch.slug);
      setBAddress(branch.address);
      setBCity(branch.city);
      setBLat(String(branch.latitude));
      setBLng(String(branch.longitude));
      setBPhone(branch.phone ?? "");
      setBEmail(branch.email ?? "");
      setBDailyHours(branch.opening_hours.daily ?? "05:00 – 23:00");
      setBIs247(Boolean(branch.opening_hours.is_24_7));
      setBAmenities(branch.amenities.join(", "));
      setBCapacity(String(branch.max_capacity));
      setBActive(branch.is_active);
    } else {
      setBCode("");
      setBName("");
      setBSlug("");
      setBAddress("");
      setBCity("Metro Manila");
      setBLat("14.554729");
      setBLng("121.024445");
      setBPhone("+63 2 8800 1000");
      setBEmail("club@ironpulse.ph");
      setBDailyHours("05:00 – 23:00");
      setBIs247(false);
      setBAmenities("Strength Floor, Recovery Lounge, Smart QR Gates");
      setBCapacity("80");
      setBActive(true);
    }
    setBranchModalOpen(true);
  }

  async function handleSaveBranch(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setModalError(null);
    const parsed = adminBranchFormSchema.safeParse({
      code: bCode,
      name: bName,
      slug: bSlug,
      address: bAddress,
      city: bCity,
      latitude: bLat,
      longitude: bLng,
      phone: bPhone,
      email: bEmail,
      daily_hours: bDailyHours,
      is_24_7: bIs247,
      amenities_text: bAmenities,
      max_capacity: bCapacity,
      is_active: bActive,
    });
    if (!parsed.success) {
      setModalError(parsed.error.issues[0]?.message ?? "Check branch fields.");
      return;
    }

    const amenities = parsed.data.amenities_text
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const payload = {
      code: parsed.data.code,
      name: parsed.data.name,
      slug: parsed.data.slug,
      address: parsed.data.address,
      city: parsed.data.city,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      phone: parsed.data.phone,
      email: parsed.data.email,
      opening_hours: {
        daily: parsed.data.is_24_7 ? "24/7" : parsed.data.daily_hours,
        is_24_7: parsed.data.is_24_7,
      },
      amenities,
      max_capacity: parsed.data.max_capacity,
      is_active: parsed.data.is_active,
    };

    setSaving(true);
    try {
      if (editingBranch) {
        await updateAdminBranch(accessToken, editingBranch.id, payload);
        setNoticeMessage(`Updated branch ${payload.name} (audit logged).`);
      } else {
        await createAdminBranch(accessToken, payload);
        setNoticeMessage(`Created branch ${payload.name} (audit logged).`);
      }
      setBranchModalOpen(false);
      await loadAllCatalogs();
      onCatalogMutated?.();
    } catch (error) {
      setModalError(
        error instanceof ApiError
          ? error.message
          : "Unable to save branch record.",
      );
    } finally {
      setSaving(false);
    }
  }

  // --- Plan Modal Handlers ---
  function openPlanModal(plan: AdminPlanRecord | null): void {
    setModalError(null);
    setEditingPlan(plan);
    if (plan) {
      setPCode(plan.code);
      setPName(plan.name);
      setPDescription(plan.description ?? "");
      setPDurationDays(String(plan.duration_days));
      setPPricePhp(String(plan.price_php));
      setPScope(plan.access_scope);
      setPWalkIn(plan.is_walk_in);
      setPFeatures(plan.features.join(", "));
      setPActive(plan.is_active);
    } else {
      setPCode("");
      setPName("");
      setPDescription("");
      setPDurationDays("30");
      setPPricePhp("2400");
      setPScope("single_branch");
      setPWalkIn(false);
      setPFeatures("Smart 60s QR Entry, Locker Room Access");
      setPActive(true);
    }
    setPlanModalOpen(true);
  }

  async function handleSavePlan(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setModalError(null);
    const parsed = adminPlanFormSchema.safeParse({
      code: pCode,
      name: pName,
      description: pDescription,
      duration_days: pDurationDays,
      price_php: pPricePhp,
      access_scope: pScope,
      is_walk_in: pWalkIn,
      features_text: pFeatures,
      is_active: pActive,
    });
    if (!parsed.success) {
      setModalError(parsed.error.issues[0]?.message ?? "Check plan fields.");
      return;
    }

    const payload = {
      code: parsed.data.code,
      name: parsed.data.name,
      description: parsed.data.description,
      duration_days: parsed.data.duration_days,
      price_php: parsed.data.price_php,
      access_scope: parsed.data.access_scope,
      is_walk_in: parsed.data.is_walk_in,
      features: parsed.data.features_text
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean),
      is_active: parsed.data.is_active,
    };

    setSaving(true);
    try {
      if (editingPlan) {
        await updateAdminPlan(accessToken, editingPlan.id, payload);
        setNoticeMessage(`Updated plan ${payload.name} (audit logged).`);
      } else {
        await createAdminPlan(accessToken, payload);
        setNoticeMessage(`Created plan ${payload.name} (audit logged).`);
      }
      setPlanModalOpen(false);
      await loadAllCatalogs();
      onCatalogMutated?.();
    } catch (error) {
      setModalError(
        error instanceof ApiError ? error.message : "Unable to save plan.",
      );
    } finally {
      setSaving(false);
    }
  }

  // --- Product Modal Handlers ---
  function openProductModal(product: AdminProductRecord | null): void {
    setModalError(null);
    setEditingProduct(product);
    if (product) {
      setPrSku(product.sku);
      setPrName(product.name);
      setPrCategory(product.category);
      setPrVariant(product.variant_label ?? "");
      setPrDescription(product.description ?? "");
      setPrPricePhp(String(product.price_php));
      setPrImageUrl(product.image_url ?? "");
      setPrActive(product.is_active);
    } else {
      setPrSku("");
      setPrName("");
      setPrCategory("supplement");
      setPrVariant("");
      setPrDescription("");
      setPrPricePhp("1200");
      setPrImageUrl("");
      setPrActive(true);
    }
    setProductModalOpen(true);
  }

  async function handleSaveProduct(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setModalError(null);
    const parsed = adminProductFormSchema.safeParse({
      sku: prSku,
      name: prName,
      category: prCategory,
      variant_label: prVariant,
      description: prDescription,
      price_php: prPricePhp,
      image_url: prImageUrl,
      is_active: prActive,
    });
    if (!parsed.success) {
      setModalError(parsed.error.issues[0]?.message ?? "Check product fields.");
      return;
    }

    const payload = {
      sku: parsed.data.sku,
      name: parsed.data.name,
      category: parsed.data.category,
      variant_label: parsed.data.variant_label || null,
      description: parsed.data.description,
      price_php: parsed.data.price_php,
      image_url: parsed.data.image_url || null,
      is_active: parsed.data.is_active,
    };

    setSaving(true);
    try {
      if (editingProduct) {
        await updateAdminProduct(accessToken, editingProduct.id, payload);
        setNoticeMessage(`Updated SKU ${payload.sku} (audit logged).`);
      } else {
        await createAdminProduct(accessToken, payload);
        setNoticeMessage(`Created SKU ${payload.sku} (audit logged).`);
      }
      setProductModalOpen(false);
      await loadAllCatalogs();
      onCatalogMutated?.();
    } catch (error) {
      setModalError(
        error instanceof ApiError ? error.message : "Unable to save product.",
      );
    } finally {
      setSaving(false);
    }
  }

  // --- Staff Modal Handlers ---
  function openStaffModal(member: AdminStaffRecord | null): void {
    setModalError(null);
    setEditingStaff(member);
    if (member) {
      setSFullName(member.full_name);
      setSEmail(member.email);
      setSPhone(member.phone ?? "");
      setSPassword("");
      setSRole(
        member.role === "customer" ? "front_desk" : member.role,
      );
      setSBranchId(member.branch_id ?? "");
      setSStatus(member.status);
    } else {
      setSFullName("");
      setSEmail("");
      setSPhone("");
      setSPassword("");
      setSRole("front_desk");
      setSBranchId(branches[0]?.id ?? "");
      setSStatus("active");
    }
    setStaffModalOpen(true);
  }

  async function handleSaveStaff(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setModalError(null);

    if (editingStaff) {
      const parsed = adminStaffUpdateFormSchema.safeParse({
        full_name: sFullName,
        role: sRole,
        branch_id: sBranchId,
        status: sStatus === "suspended" ? "suspended" : "active",
      });
      if (!parsed.success) {
        setModalError(parsed.error.issues[0]?.message ?? "Check staff fields.");
        return;
      }

      setSaving(true);
      try {
        await updateAdminStaff(accessToken, editingStaff.id, {
          full_name: parsed.data.full_name,
          role: parsed.data.role,
          branch_id: parsed.data.branch_id || null,
          status: parsed.data.status,
        });
        setNoticeMessage(`Updated staff account ${parsed.data.full_name} (audit logged).`);
        setStaffModalOpen(false);
        await loadAllCatalogs();
      } catch (error) {
        setModalError(
          error instanceof ApiError ? error.message : "Unable to update staff account.",
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    const parsed = adminStaffCreateFormSchema.safeParse({
      full_name: sFullName,
      email: sEmail,
      phone: sPhone,
      password: sPassword,
      role: sRole,
      branch_id: sBranchId,
      status: sStatus === "suspended" ? "suspended" : "active",
    });
    if (!parsed.success) {
      setModalError(parsed.error.issues[0]?.message ?? "Check staff fields.");
      return;
    }

    setSaving(true);
    try {
      await createAdminStaff(accessToken, {
        full_name: parsed.data.full_name,
        email: parsed.data.email,
        phone: parsed.data.phone || null,
        password: parsed.data.password,
        role: parsed.data.role,
        branch_id: parsed.data.branch_id || null,
        status: parsed.data.status,
      });
      setNoticeMessage(`Created staff account ${parsed.data.full_name} (audit logged).`);
      setStaffModalOpen(false);
      await loadAllCatalogs();
    } catch (error) {
      setModalError(
        error instanceof ApiError ? error.message : "Unable to create staff account.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section
        aria-label="Super Admin HQ management navigation"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E2DF] bg-white p-5"
      >
        <div role="tablist" aria-label="HQ CRUD Domains" className="flex flex-wrap gap-2">
          {(
            [
              { id: "branches", label: `Branches (${branches.length})`, Icon: Building2 },
              { id: "plans", label: `Plans (${plans.length})`, Icon: CreditCard },
              { id: "products", label: `Products (${products.length})`, Icon: Package },
              { id: "staff", label: `Staff & Coaches (${staff.length})`, Icon: Users },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(id)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-[#0A0A0A] text-white"
                    : "border border-[#E2E2DF] bg-[#F5F5F4] text-[#5F5F5C] hover:text-[#111111]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAllCatalogs()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>

          {subTab === "branches" ? (
            <button
              type="button"
              onClick={() => openBranchModal(null)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white hover:bg-[#222222]"
            >
              <Plus className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              New branch
            </button>
          ) : subTab === "plans" ? (
            <button
              type="button"
              onClick={() => openPlanModal(null)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white hover:bg-[#222222]"
            >
              <Plus className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              New plan
            </button>
          ) : subTab === "products" ? (
            <button
              type="button"
              onClick={() => openProductModal(null)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white hover:bg-[#222222]"
            >
              <Plus className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              New product
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openStaffModal(null)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white hover:bg-[#222222]"
            >
              <Plus className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              New staff account
            </button>
          )}
        </div>
      </section>

      {noticeMessage ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3 text-xs text-[#15803D]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{noticeMessage}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-5 py-3 text-xs text-[#DC2626]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {/* Branches Tab */}
      {subTab === "branches" ? (
        <section
          aria-label="IronPulse branches catalog"
          className="grid gap-4 md:grid-cols-2"
        >
          {branches.map((branch) => (
            <article
              key={branch.id}
              className="flex flex-col justify-between rounded-2xl border border-[#E2E2DF] bg-white p-6"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-0.5 text-xs font-medium text-[#111111]">
                    {branch.code}
                  </span>
                  <StatusBadge status={branch.is_active ? "active" : "cancelled"} customLabel={branch.is_active ? "Active" : "Inactive"} />
                </div>
                <h3 className="mt-3 text-base font-medium text-[#111111]">
                  {branch.name}
                </h3>
                <p className="mt-1 text-xs text-[#5F5F5C]">
                  {branch.address} · {branch.city}
                </p>
                <p className="mt-2 text-xs text-[#5F5F5C] tabular-nums">
                  Capacity: {branch.max_capacity} · Hours:{" "}
                  {branch.opening_hours.is_24_7
                    ? "24/7"
                    : branch.opening_hours.daily ?? "06:00 – 22:00"}
                </p>
              </div>
              <div className="mt-4 flex justify-end border-t border-[#E2E2DF] pt-3">
                <button
                  type="button"
                  onClick={() => openBranchModal(branch)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] px-4 text-xs font-medium text-[#111111] hover:border-[#0A0A0A]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit branch
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {/* Plans Tab */}
      {subTab === "plans" ? (
        <section
          aria-label="Membership plans catalog"
          className="grid gap-4 md:grid-cols-2"
        >
          {plans.map((plan) => (
            <article
              key={plan.id}
              className="flex flex-col justify-between rounded-2xl border border-[#E2E2DF] bg-white p-6"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-0.5 text-xs font-medium text-[#111111]">
                    {plan.code}
                  </span>
                  <StatusBadge status={plan.is_active ? "active" : "cancelled"} customLabel={plan.is_active ? "Active" : "Inactive"} />
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-medium text-[#111111]">
                    {plan.name}
                  </h3>
                  <span className="text-lg font-semibold text-[#111111] tabular-nums">
                    {formatPhp(plan.price_php)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5F5F5C]">
                  {formatDurationLabel(plan.duration_days)} ·{" "}
                  {plan.access_scope === "all_branches"
                    ? "All-Branch Pro"
                    : "Single-Branch"}
                  {plan.is_walk_in ? " · Walk-In" : ""}
                </p>
                {plan.description ? (
                  <p className="mt-2 text-xs leading-relaxed text-[#5F5F5C]">
                    {plan.description}
                  </p>
                ) : null}
              </div>
              <div className="mt-4 flex justify-end border-t border-[#E2E2DF] pt-3">
                <button
                  type="button"
                  onClick={() => openPlanModal(plan)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] px-4 text-xs font-medium text-[#111111] hover:border-[#0A0A0A]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit plan
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {/* Products Tab */}
      {subTab === "products" ? (
        <section
          aria-label="Global products catalog"
          className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E2DF] text-xs text-[#5F5F5C]">
                  <th className="pb-3 font-medium">SKU</th>
                  <th className="pb-3 font-medium">Product</th>
                  <th className="pb-3 font-medium">Category</th>
                  <th className="pb-3 text-right font-medium">Price</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E2DF]">
                {products.map((product) => (
                  <tr key={product.id}>
                    <td className="py-3 pr-3 text-xs font-medium text-[#5F5F5C]">
                      {product.sku}
                    </td>
                    <td className="py-3 pr-3">
                      <p className="font-medium text-[#111111]">{product.name}</p>
                      {product.variant_label ? (
                        <p className="text-xs text-[#5F5F5C]">
                          {product.variant_label}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 text-xs capitalize text-[#5F5F5C]">
                      {product.category}
                    </td>
                    <td className="py-3 pr-3 text-right font-semibold text-[#111111] tabular-nums">
                      {formatPhp(product.price_php, true)}
                    </td>
                    <td className="py-3 pr-3">
                      <StatusBadge
                        status={product.is_active ? "active" : "cancelled"}
                        customLabel={product.is_active ? "Active" : "Inactive"}
                      />
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openProductModal(product)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#E2E2DF] px-3.5 text-xs font-medium text-[#111111] hover:border-[#0A0A0A]"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Staff Tab */}
      {subTab === "staff" ? (
        <section
          aria-label="Staff and coach accounts"
          className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
        >
          {staffEndpointUnavailable ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-3 text-xs text-[#B45309]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Staff directory endpoint (<code>GET /api/v1/admin/staff</code>) is awaiting
                backend activation on this server.
              </span>
            </div>
          ) : staff.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#5F5F5C]">
              No staff or coach accounts returned yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E2DF] text-xs text-[#5F5F5C]">
                    <th className="pb-3 font-medium">Name</th>
                    <th className="pb-3 font-medium">Role</th>
                    <th className="pb-3 font-medium">Club Scope</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E2DF]">
                  {staff.map((member) => (
                    <tr key={member.id}>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-[#111111]">
                          {member.full_name}
                        </p>
                        <p className="text-xs text-[#5F5F5C]">{member.email}</p>
                      </td>
                      <td className="py-3 pr-3 text-xs font-medium text-[#111111]">
                        {getRoleLabel(member.role)}
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#5F5F5C]">
                        {member.branch_name ?? "All Branches"}
                      </td>
                      <td className="py-3 pr-3">
                        <StatusBadge status={member.status} />
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openStaffModal(member)}
                          className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#E2E2DF] px-3.5 text-xs font-medium text-[#111111] hover:border-[#0A0A0A]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* Branch Modal */}
      <ModalDialog
        open={branchModalOpen}
        onClose={() => setBranchModalOpen(false)}
        eyebrow="(HQ Branch Registry)"
        title={editingBranch ? "Edit IronPulse Branch" : "Create IronPulse Branch"}
        subtitle="Changes write directly to immutable audit_logs."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveBranch} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Code</span>
              <input
                type="text"
                value={bCode}
                onChange={(e) => setBCode(e.target.value)}
                placeholder="IP-QC"
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Slug</span>
              <input
                type="text"
                value={bSlug}
                onChange={(e) => setBSlug(e.target.value)}
                placeholder="quezon-city"
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Club Name</span>
            <input
              type="text"
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>City</span>
              <input
                type="text"
                value={bCity}
                onChange={(e) => setBCity(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Max Capacity</span>
              <input
                type="number"
                value={bCapacity}
                onChange={(e) => setBCapacity(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm tabular-nums"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Address</span>
            <input
              type="text"
              value={bAddress}
              onChange={(e) => setBAddress(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Latitude</span>
              <input
                type="number"
                step="0.000001"
                value={bLat}
                onChange={(e) => setBLat(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Longitude</span>
              <input
                type="number"
                step="0.000001"
                value={bLng}
                onChange={(e) => setBLng(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm tabular-nums"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Hotline</span>
              <input
                type="text"
                value={bPhone}
                onChange={(e) => setBPhone(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Branch Email</span>
              <input
                type="email"
                value={bEmail}
                onChange={(e) => setBEmail(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Daily Hours</span>
              <input
                type="text"
                value={bDailyHours}
                disabled={bIs247}
                onChange={(e) => setBDailyHours(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm disabled:opacity-50"
              />
            </label>
            <div className="flex items-end gap-4 pb-2.5 text-xs">
              <label className="inline-flex items-center gap-2 font-medium text-[#111111]">
                <input
                  type="checkbox"
                  checked={bIs247}
                  onChange={(e) => setBIs247(e.target.checked)}
                  className="h-4 w-4 accent-[#FF5A1F]"
                />
                24/7 Flagship
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-[#111111]">
                <input
                  type="checkbox"
                  checked={bActive}
                  onChange={(e) => setBActive(e.target.checked)}
                  className="h-4 w-4 accent-[#0A0A0A]"
                />
                Active
              </label>
            </div>
          </div>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Amenities (comma-separated)</span>
            <input
              type="text"
              value={bAmenities}
              onChange={(e) => setBAmenities(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          {modalError ? (
            <p role="alert" className="text-xs font-medium text-[#DC2626]">
              {modalError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBranchModalOpen(false)}
              className="min-h-11 rounded-full border border-[#E2E2DF] px-5 text-xs font-medium text-[#5F5F5C]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-full bg-[#0A0A0A] px-6 text-xs font-medium text-white disabled:opacity-50"
            >
              {saving ? "Saving..." : editingBranch ? "Update branch" : "Create branch"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Plan Modal */}
      <ModalDialog
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        eyebrow="(Membership Tier)"
        title={editingPlan ? "Edit Membership Plan" : "Create Membership Plan"}
        subtitle="Pricing changes are recorded in immutable audit_logs."
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Plan Code</span>
              <input
                type="text"
                value={pCode}
                onChange={(e) => setPCode(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Price (PHP)</span>
              <input
                type="number"
                step="0.01"
                value={pPricePhp}
                onChange={(e) => setPPricePhp(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm tabular-nums"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Plan Name</span>
            <input
              type="text"
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Duration (Days)</span>
              <input
                type="number"
                value={pDurationDays}
                onChange={(e) => setPDurationDays(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Access Scope</span>
              <select
                value={pScope}
                onChange={(e) =>
                  setPScope(e.target.value as "single_branch" | "all_branches")
                }
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              >
                <option value="single_branch">Single Branch</option>
                <option value="all_branches">All Branches</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Description</span>
            <textarea
              rows={2}
              value={pDescription}
              onChange={(e) => setPDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-3 text-sm"
            />
          </label>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Features (comma-separated)</span>
            <input
              type="text"
              value={pFeatures}
              onChange={(e) => setPFeatures(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          <div className="flex items-center gap-5 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-[#111111]">
              <input
                type="checkbox"
                checked={pWalkIn}
                onChange={(e) => setPWalkIn(e.target.checked)}
                className="h-4 w-4 accent-[#FF5A1F]"
              />
              Walk-In Pass
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-[#111111]">
              <input
                type="checkbox"
                checked={pActive}
                onChange={(e) => setPActive(e.target.checked)}
                className="h-4 w-4 accent-[#0A0A0A]"
              />
              Active Plan
            </label>
          </div>

          {modalError ? (
            <p role="alert" className="text-xs font-medium text-[#DC2626]">
              {modalError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPlanModalOpen(false)}
              className="min-h-11 rounded-full border border-[#E2E2DF] px-5 text-xs font-medium text-[#5F5F5C]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-full bg-[#0A0A0A] px-6 text-xs font-medium text-white disabled:opacity-50"
            >
              {saving ? "Saving..." : editingPlan ? "Update plan" : "Create plan"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Product Modal */}
      <ModalDialog
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        eyebrow="(Global Catalog SKU)"
        title={editingProduct ? "Edit Catalog Product" : "Create Catalog Product"}
        subtitle="Price and SKU updates are logged in audit_logs."
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>SKU</span>
              <input
                type="text"
                value={prSku}
                onChange={(e) => setPrSku(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Category</span>
              <select
                value={prCategory}
                onChange={(e) => setPrCategory(e.target.value as ProductCategory)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              >
                <option value="supplement">Supplement</option>
                <option value="apparel">Apparel</option>
                <option value="accessory">Accessory</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Product Name</span>
            <input
              type="text"
              value={prName}
              onChange={(e) => setPrName(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Variant Label</span>
              <input
                type="text"
                value={prVariant}
                onChange={(e) => setPrVariant(e.target.value)}
                placeholder="e.g. Chocolate 2lb / Large"
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#111111]">
              <span>Price (PHP)</span>
              <input
                type="number"
                step="0.01"
                value={prPricePhp}
                onChange={(e) => setPrPricePhp(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm tabular-nums"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Image URL (optional)</span>
            <input
              type="text"
              value={prImageUrl}
              maxLength={500}
              onChange={(e) => setPrImageUrl(e.target.value)}
              placeholder="https://... or /images/..."
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          <label className="block text-xs font-medium text-[#111111]">
            <span>Description</span>
            <textarea
              rows={2}
              value={prDescription}
              onChange={(e) => setPrDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-3 text-sm"
            />
          </label>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111111]">
            <input
              type="checkbox"
              checked={prActive}
              onChange={(e) => setPrActive(e.target.checked)}
              className="h-4 w-4 accent-[#0A0A0A]"
            />
            Active in pickup shop
          </label>

          {modalError ? (
            <p role="alert" className="text-xs font-medium text-[#DC2626]">
              {modalError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="min-h-11 rounded-full border border-[#E2E2DF] px-5 text-xs font-medium text-[#5F5F5C]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-full bg-[#0A0A0A] px-6 text-xs font-medium text-white disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : editingProduct
                  ? "Update product"
                  : "Create product"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Staff Modal */}
      <ModalDialog
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        eyebrow="(Staff RBAC Governance)"
        title={editingStaff ? "Edit Staff Account" : "Create Staff Account"}
        subtitle="Role and branch scope changes are recorded in immutable audit_logs."
      >
        <form onSubmit={handleSaveStaff} className="space-y-4">
          <label className="block text-xs font-medium text-[#111111]">
            <span>Full Name</span>
            <input
              type="text"
              value={sFullName}
              onChange={(e) => setSFullName(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
            />
          </label>

          {!editingStaff ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#111111]">
                <span>Email</span>
                <input
                  type="email"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-[#111111]">
                <span>Initial Password</span>
                <input
                  type="password"
                  value={sPassword}
                  onChange={(e) => setSPassword(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
                />
              </label>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#111111]">
              <span>Role</span>
              <select
                value={sRole}
                onChange={(e) => setSRole(e.target.value as StaffRoleOption)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              >
                <option value="front_desk">Front Desk</option>
                <option value="inventory_staff">Inventory Staff</option>
                <option value="coach">Certified Coach</option>
                <option value="branch_manager">Branch Manager</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-[#111111]">
              <span>Assigned Club</span>
              <select
                value={sBranchId}
                onChange={(e) => setSBranchId(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              >
                <option value="">All Branches (HQ / Roaming)</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {!editingStaff ? (
              <label className="block text-xs font-medium text-[#111111]">
                <span>Phone (optional)</span>
                <input
                  type="text"
                  value={sPhone}
                  onChange={(e) => setSPhone(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
                />
              </label>
            ) : null}

            <label className="block text-xs font-medium text-[#111111]">
              <span>Account Status</span>
              <select
                value={sStatus}
                onChange={(e) => setSStatus(e.target.value as UserStatus)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
          </div>

          {modalError ? (
            <p role="alert" className="text-xs font-medium text-[#DC2626]">
              {modalError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="min-h-11 rounded-full border border-[#E2E2DF] px-5 text-xs font-medium text-[#5F5F5C]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-full bg-[#0A0A0A] px-6 text-xs font-medium text-white disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : editingStaff
                  ? "Update staff"
                  : "Create staff"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
