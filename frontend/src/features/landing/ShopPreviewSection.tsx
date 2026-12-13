import { AlertTriangle, Ban, CheckCircle2 } from "lucide-react";

import { formatNutritionHighlights, formatPhp } from "../../lib/format";
import type {
  Branch,
  ProductCategory,
  ShopCatalogResponse,
} from "../../schemas/public";

export interface ShopPreviewSectionProps {
  branches: Branch[];
  selectedBranchId: string;
  onSelectBranchId: (branchId: string) => void;
  category: ProductCategory | "";
  onCategoryChange: (category: ProductCategory | "") => void;
  catalog: ShopCatalogResponse | null;
  loading: boolean;
}

const CATEGORY_TABS: readonly { value: ProductCategory | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "supplement", label: "Supplements" },
  { value: "apparel", label: "Apparel" },
  { value: "accessory", label: "Accessories" },
] as const;

export function ShopPreviewSection({
  branches,
  selectedBranchId,
  onSelectBranchId,
  category,
  onCategoryChange,
  catalog,
  loading,
}: ShopPreviewSectionProps) {
  const items = catalog?.items ?? [];

  return (
    <section id="shop" className="bg-[#0A0A0A] pb-24 pt-10 text-white sm:pb-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Hairline Separator inside Dark Obsidian Band */}
        <div className="border-t border-white/[0.08] pt-14 sm:pt-16">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs font-normal text-[#9E9E9E]">(Counter Pickup)</p>
              <h3 className="mt-3 text-2xl font-medium leading-[1.12] tracking-[-0.03em] text-white sm:text-4xl">
                Supplements &amp; gear,{" "}
                <span className="font-editorial">live by branch counter.</span>
              </h3>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label htmlFor="shop-branch-select" className="sr-only">
                Select branch counter
              </label>
              <select
                id="shop-branch-select"
                value={selectedBranchId}
                onChange={(e) => onSelectBranchId(e.target.value)}
                className="min-h-11 rounded-full border border-white/15 bg-[#141414] px-4 py-2 text-xs font-medium text-white focus:border-white/40 focus:outline-none"
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>

              <div
                role="group"
                aria-label="Filter counter catalog by category"
                className="flex flex-wrap gap-1.5 sm:flex-nowrap"
              >
                {CATEGORY_TABS.map((tab) => {
                  const active = category === tab.value;
                  return (
                    <button
                      key={tab.label}
                      type="button"
                      onClick={() => onCategoryChange(tab.value)}
                      className={`min-h-11 shrink-0 rounded-full border px-4 py-2 text-xs font-medium transition ${
                        active
                          ? "border-white bg-white text-[#111111]"
                          : "border-white/15 bg-[#141414] text-white/75 hover:border-white/35 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {catalog ? (
            <p className="mt-6 text-xs text-[#9E9E9E] tabular-nums">
              Showing live stock at <span className="text-white">{catalog.branch_name}</span> ·{" "}
              {items.length} {items.length === 1 ? "item" : "items"}
            </p>
          ) : null}

          {/* Products Grid */}
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {loading ? (
              [0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-56 rounded-2xl border border-white/[0.08] bg-[#141414] p-6"
                  aria-busy="true"
                >
                  <div className="h-3 w-20 rounded-full bg-white/10" />
                  <div className="mt-4 h-5 w-44 rounded-full bg-white/10" />
                  <div className="mt-6 h-10 w-full rounded-xl bg-white/[0.05]" />
                </div>
              ))
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#141414] p-8 text-sm text-[#9E9E9E] sm:col-span-2 lg:col-span-3">
                No items available for this branch and category. Try selecting &ldquo;All&rdquo;.
              </div>
            ) : (
              items.map((product) => {
                const nutrition = formatNutritionHighlights(product.nutrition_facts);
                const outOfStock = product.stock_qty <= 0;
                const lowStock = !outOfStock && product.is_low_stock;

                return (
                  <article
                    key={product.id}
                    className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#141414] p-6 transition hover:border-white/20"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs capitalize text-[#9E9E9E]">
                          {product.category}
                        </span>
                        {outOfStock ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
                            <Ban className="h-3 w-3" aria-hidden="true" />
                            Out of stock
                          </span>
                        ) : lowStock ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#FF5A1F]/40 bg-[#FF5A1F]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#FF8A5C] tabular-nums">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Low stock ({product.stock_qty})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/80 tabular-nums">
                            <CheckCircle2 className="h-3 w-3 text-white/60" aria-hidden="true" />
                            {product.stock_qty} in stock
                          </span>
                        )}
                      </div>

                      <h4 className="mt-3 text-lg font-medium tracking-[-0.02em] text-white">
                        {product.name}
                      </h4>
                      {product.variant_label ? (
                        <p className="mt-0.5 text-xs text-[#9E9E9E]">{product.variant_label}</p>
                      ) : null}

                      {product.description ? (
                        <p className="mt-3 text-xs leading-relaxed text-[#9E9E9E]">
                          {product.description}
                        </p>
                      ) : null}

                      {nutrition.length > 0 ? (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {nutrition.map((fact) => (
                            <span
                              key={fact}
                              className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] text-white/75"
                            >
                              {fact}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-6 flex items-baseline justify-between border-t border-white/[0.08] pt-4">
                      <span className="text-lg font-semibold text-white tabular-nums">
                        {formatPhp(product.price_php)}
                      </span>
                      <span className="text-xs text-[#9E9E9E]">Counter pickup</span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
