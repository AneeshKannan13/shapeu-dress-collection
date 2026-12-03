"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, List, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { apiFetch, trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { ProductCard } from "@/components/ProductCard";

function ShopCatalogueContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { colourProfile, openTryOnStudio } = useStore();

  const [products, setProducts] = useState<any[]>([]);
  const [facets, setFacets] = useState<any>({});
  const [categories, setCategories] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Read shareable filter state directly from URL searchParams
  const paramsObj = {
    q: searchParams.get("q") || "",
    category: searchParams.get("category") || "",
    collection: searchParams.get("collection") || "",
    min_price: searchParams.get("min_price") || "",
    max_price: searchParams.get("max_price") || "",
    size: searchParams.get("size") || "",
    colour: searchParams.get("colour") || "",
    fabric: searchParams.get("fabric") || "",
    pattern: searchParams.get("pattern") || "",
    sleeve_type: searchParams.get("sleeve_type") || "",
    neck_type: searchParams.get("neck_type") || "",
    occasion: searchParams.get("occasion") || "",
    in_stock: searchParams.get("in_stock") || "",
    undertone: searchParams.get("undertone") || "",
    contrast: searchParams.get("contrast") || "",
    new_arrivals: searchParams.get("new_arrivals") || "",
    my_palette: searchParams.get("my_palette") || "",
    sort: searchParams.get("sort") || "latest",
    page: Number(searchParams.get("page") || "1"),
  };

  const updateFilter = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams.toString());
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== "page") next.set("page", "1");
      router.push(`/shop?${next.toString()}`);
    },
    [router, searchParams]
  );

  const clearFilters = () => {
    router.push("/shop");
  };

  useEffect(() => {
    apiFetch("/categories").then(setCategories).catch(() => { });
    apiFetch("/collections").then(setCollections).catch(() => { });
  }, []);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams();
    Object.entries(paramsObj).forEach(([k, v]) => {
      if (v !== "" && v !== null && v !== undefined) qs.set(k, String(v));
    });
    apiFetch<any>(`/products?${qs.toString()}`)
      .then((res) => {
        setProducts(res.items || []);
        setTotal(res.total || 0);
        setTotalPages(res.total_pages || 1);
        setFacets(res.facets || {});
      })
      .catch(() => {
        setProducts([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));

    if (paramsObj.q) {
      trackAnalyticsEvent("search", { metadata: { query: paramsObj.q } });
    }
    if (paramsObj.category) {
      trackAnalyticsEvent("category_visit", { metadata: { category: paramsObj.category } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  const FilterPanel = (
    <div className="space-y-6 text-sm">
      <div className="flex items-center justify-between border-b border-champagne/30 pb-3">
        <span className="font-ui text-xs uppercase tracking-[0.2em] text-obsidian">Filters</span>
        <button
          type="button"
          onClick={clearFilters}
          className="text-xs font-ui text-muted hover:text-obsidian underline"
        >
          Reset All
        </button>
      </div>

      {/* Personalised Colour Palette Filter */}
      {colourProfile && (
        <div className="p-3.5 bg-ivory border border-champagne/60 space-y-2">
          <div className="flex items-center gap-2 text-xs font-ui uppercase tracking-wider text-champagne">
            <Sparkles className="w-3.5 h-3.5" /> Your Palette ({colourProfile.undertone})
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={paramsObj.my_palette === "true"}
              onChange={(e) => updateFilter("my_palette", e.target.checked ? "true" : "")}
            />
            <span>Filter by My Colour Studio Palette</span>
          </label>
        </div>
      )}

      {/* Category */}
      <div className="space-y-2">
        <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
          Category
        </label>
        <select
          value={paramsObj.category}
          onChange={(e) => updateFilter("category", e.target.value)}
          className="input-editorial"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Collection */}
      <div className="space-y-2">
        <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
          Collection
        </label>
        <select
          value={paramsObj.collection}
          onChange={(e) => updateFilter("collection", e.target.value)}
          className="input-editorial"
        >
          <option value="">All Collections</option>
          {collections.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Price Range (INR) */}
      <div className="space-y-2">
        <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
          Price Range (₹)
        </label>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            placeholder="Min ₹"
            value={paramsObj.min_price}
            onChange={(e) => updateFilter("min_price", e.target.value)}
            className="input-editorial"
          />
          <input
            type="number"
            min={0}
            placeholder="Max ₹"
            value={paramsObj.max_price}
            onChange={(e) => updateFilter("max_price", e.target.value)}
            className="input-editorial"
          />
        </div>
      </div>

      {/* Sizes */}
      <div className="space-y-2">
        <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
          Size
        </label>
        <div className="flex flex-wrap gap-1.5">
          {(facets.sizes || ["XS", "S", "M", "L", "XL", "XXL"]).map((sz: string) => (
            <button
              key={sz}
              type="button"
              onClick={() => updateFilter("size", paramsObj.size === sz ? "" : sz)}
              className={`px-3 py-1 text-xs font-ui border ${paramsObj.size === sz
                ? "bg-obsidian text-ivory border-obsidian"
                : "bg-white text-ink border-beige hover:border-champagne"
                }`}
            >
              {sz}
            </button>
          ))}
        </div>
      </div>

      {/* Colour */}
      <div className="space-y-2">
        <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
          Colour
        </label>
        <select
          value={paramsObj.colour}
          onChange={(e) => updateFilter("colour", e.target.value)}
          className="input-editorial"
        >
          <option value="">All Colours</option>
          {(facets.colours || []).map((c: string) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Skin Undertone Recommendation */}
      <div className="space-y-2">
        <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
          Skin Undertone Harmony
        </label>
        <select
          value={paramsObj.undertone}
          onChange={(e) => updateFilter("undertone", e.target.value)}
          className="input-editorial"
        >
          <option value="">Any Undertone</option>
          {["Warm", "Cool", "Neutral", "Olive"].map((u) => (
            <option key={u} value={u}>
              {u} Undertone
            </option>
          ))}
        </select>
      </div>

      {/* Preferred Colour Contrast */}
      <div className="space-y-2">
        <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
          Preferred Contrast
        </label>
        <select
          value={paramsObj.contrast}
          onChange={(e) => updateFilter("contrast", e.target.value)}
          className="input-editorial"
        >
          <option value="">Any Contrast</option>
          {["Soft", "Balanced", "Bold"].map((c) => (
            <option key={c} value={c}>
              {c} Contrast
            </option>
          ))}
        </select>
      </div>

      {/* Fabric, Pattern, Sleeve, Neck, Occasion */}
      {[
        { key: "fabric", label: "Fabric", list: facets.fabrics || [] },
        { key: "pattern", label: "Pattern", list: facets.patterns || [] },
        { key: "sleeve_type", label: "Sleeve Type", list: facets.sleeve_types || [] },
        { key: "neck_type", label: "Neck Type", list: facets.neck_types || [] },
        { key: "occasion", label: "Occasion", list: facets.occasions || [] },
      ].map((f) => (
        <div key={f.key} className="space-y-2">
          <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
            {f.label}
          </label>
          <select
            value={(paramsObj as any)[f.key]}
            onChange={(e) => updateFilter(f.key, e.target.value)}
            className="input-editorial"
          >
            <option value="">All {f.label}s</option>
            {f.list.map((opt: string) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      ))}

      {/* Availability */}
      <label className="flex items-center gap-2 text-xs cursor-pointer pt-2 border-t border-beige">
        <input
          type="checkbox"
          checked={paramsObj.in_stock === "true"}
          onChange={(e) => updateFilter("in_stock", e.target.checked ? "true" : "")}
        />
        <span>In Stock Only</span>
      </label>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-6 sm:py-12">
      {/* Header */}
      <div className="border-b border-champagne/30 pb-5 sm:pb-6 mb-6 sm:mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-ui text-[10px] sm:text-[11px] uppercase tracking-[0.22em] text-champagne">
            SHAPE U Catalogue
          </p>
          <h1 className="font-display text-3xl sm:text-5xl text-obsidian mt-1">
            {paramsObj.colour
              ? `Shades of ${paramsObj.colour}`
              : paramsObj.new_arrivals === "true"
                ? "New Arrivals"
                : "Dress Collection"}
          </h1>
          <p className="text-xs text-muted mt-1.5 sm:mt-2 font-ui">
            Showing {products.length} of {total} curated piece{total === 1 ? "" : "s"}
          </p>
        </div>

        {/* Controls: Mobile filter trigger, Sort, Grid/List */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden btn-outline min-h-[40px] py-2 px-3.5 text-[11px] shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Filters
          </button>

          <select
            aria-label="Sort products"
            value={paramsObj.sort}
            onChange={(e) => updateFilter("sort", e.target.value)}
            className="input-editorial flex-1 sm:flex-initial min-w-0 sm:min-w-[190px] min-h-[40px] text-xs font-ui"
          >
            <option value="latest">Sort: Latest Arrivals</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="best_selling">Best Selling</option>
            <option value="rating">Customer Ratings</option>
          </select>

          <div className="flex border border-beige bg-white">
            <button
              type="button"
              aria-label="Grid view"
              onClick={() => setViewMode("grid")}
              className={`p-2.5 ${viewMode === "grid" ? "bg-obsidian text-ivory" : "text-muted"}`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="List view"
              onClick={() => setViewMode("list")}
              className={`p-2.5 ${viewMode === "list" ? "bg-obsidian text-ivory" : "text-muted"}`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <aside className="hidden lg:block lg:col-span-3 bg-white border border-beige p-5 h-fit sticky top-32">
          {FilterPanel}
        </aside>

        <div className="lg:col-span-9">
          {loading ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="aspect-[3/4] bg-beige/40 animate-pulse" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="bg-white border border-beige p-8 sm:p-12 text-center space-y-4">
              <p className="font-display text-3xl text-obsidian">No garments match these filters</p>
              <p className="text-sm text-muted">
                Adjust or clear your selections to explore the full SHAPE U collection.
              </p>
              <button type="button" onClick={clearFilters} className="btn-outline">
                Clear All Filters
              </button>
            </div>
          ) : (
            <>
              <div
                className={
                  viewMode === "grid"
                    ? "grid grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-6"
                    : "flex flex-col gap-4 sm:gap-5"
                }
              >
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} layout={viewMode} />
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-2">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
                    <button
                      key={pg}
                      type="button"
                      onClick={() => updateFilter("page", String(pg))}
                      className={`w-10 h-10 font-ui text-xs border ${pg === paramsObj.page
                        ? "bg-obsidian text-ivory border-obsidian"
                        : "bg-white text-ink border-beige hover:border-champagne"
                        }`}
                    >
                      {pg}
                    </button>
                  ))}
                </div>
              )}

              {/* End of Dress Listing: Interactive Virtual Fitting Room Preview */}
              {products.some((p) => p.virtual_tryon_eligible) && (
                <section
                  aria-label="Virtual Fitting Preview"
                  className="mt-10 sm:mt-14 bg-obsidian text-ivory border border-champagne/50 p-4 sm:p-8 space-y-5 sm:space-y-6"
                >
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4 border-b border-champagne/25 pb-4 sm:pb-5">
                    <div className="space-y-1.5">
                      <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5" /> My Virtual Fitting Studio
                      </p>
                      <h2 className="font-display text-2xl sm:text-4xl text-ivory">
                        See How These Dresses Look When You Wear Them
                      </h2>
                      <p className="text-xs sm:text-sm text-beige/80 max-w-2xl leading-relaxed">
                        Select any eligible dress below to upload your photo or use your camera and preview the outfit virtually for free.
                      </p>
                    </div>
                    <span className="sm:hidden text-[10px] font-ui uppercase tracking-[0.16em] text-champagne">
                      Swipe dresses →
                    </span>
                  </div>

                  <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 no-scrollbar sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:pb-0">
                    {products
                      .filter((p) => p.virtual_tryon_eligible)
                      .slice(0, 4)
                      .map((p) => (
                        <div
                          key={`tryon-end-${p.id}`}
                          className="min-w-[62vw] max-w-[220px] snap-start shrink-0 sm:min-w-0 sm:max-w-none bg-[#1B1A18] border border-champagne/30 flex flex-col justify-between"
                        >
                          <div className="aspect-[3/4] overflow-hidden bg-ivory">
                            <img
                              src={p.primary_image || "/brand/shapeu-logo.webp"}
                              alt={p.name}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-2.5 sm:p-3 space-y-2">
                            <p className="font-display text-sm sm:text-base text-ivory truncate">{p.name}</p>
                            <button
                              type="button"
                              onClick={() => openTryOnStudio({ slug: p.slug })}
                              className="w-full min-h-[40px] py-2 bg-champagne text-obsidian font-ui text-[10px] uppercase tracking-[0.14em] font-semibold hover:bg-ivory transition-colors inline-flex items-center justify-center gap-1.5"
                            >
                              <Sparkles className="w-3 h-3" /> Try It On Me
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filters Drawer */}
      {mobileFiltersOpen && (
        <div
          className="fixed inset-0 z-50 bg-obsidian/50 lg:hidden flex justify-end"
          onClick={() => setMobileFiltersOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-80 max-w-[90vw] bg-ivory h-full overflow-y-auto p-6 border-l border-champagne/40"
          >
            <div className="flex justify-end mb-3">
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setMobileFiltersOpen(false)}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {FilterPanel}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ShopPage() {
  return (
    <Suspense fallback={<div className="max-w-7xl mx-auto px-4 py-16 text-sm text-muted">Loading collection...</div>}>
      <ShopCatalogueContent />
    </Suspense>
  );
}
