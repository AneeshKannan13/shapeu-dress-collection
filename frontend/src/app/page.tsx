"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Instagram, Palette } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { EditorialHero } from "@/components/EditorialHero";
import { ProductCard } from "@/components/ProductCard";

export default function HomePage() {
  const { lang, t } = useStore();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch("/storefront/bootstrap")
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  const categories = data?.categories || [];
  const newArrivals = data?.new_arrivals || [];
  const collections = data?.featured_collections || [];
  const swatches = data?.colour_swatches || [];
  const instagramItems = data?.instagram_items || [];
  const heroSlides = (newArrivals || [])
    .filter((p: any) => p.primary_image)
    .slice(0, 4)
    .map((p: any) => ({
      title: lang === "ta" && p.name_ta ? p.name_ta : p.name,
      image_url: p.primary_image,
      slug: p.slug,
    }));

  return (
    <div>
      {/* 1. Editorial Fashion Hero (GSAP Animation 1) */}
      <EditorialHero slides={heroSlides} />

      {/* 2. Shop by Category */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-7 sm:mb-10">
          <div>
            <p className="font-ui text-[10px] sm:text-[11px] uppercase tracking-[0.22em] text-champagne">
              Curated Wardrobe
            </p>
            <h2 className="font-display text-3xl sm:text-5xl text-obsidian mt-1">
              {t("section_categories")}
            </h2>
            <p className="text-xs sm:text-sm text-muted mt-1.5">{t("section_categories_sub")}</p>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 font-ui text-xs uppercase tracking-[0.18em] text-obsidian hover:text-champagne border-b border-champagne pb-1 self-start sm:self-auto"
          >
            {t("view_all")} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="aspect-[3/4] bg-beige/40 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {categories.map((cat: any, idx: number) => (
              <Link
                key={cat.id}
                href={`/shop?category=${cat.slug}`}
                className={`group relative overflow-hidden border border-beige bg-white ${
                  idx === 0 ? "col-span-2 md:col-span-2 md:row-span-1" : ""
                }`}
              >
                <div className={`overflow-hidden bg-ivory ${idx === 0 ? "aspect-[16/10]" : "aspect-[3/4]"}`}>
                  <img
                    src={cat.image_url || "/brand/shapeu-logo.webp"}
                    alt={cat.name}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </div>
                <div className="p-3 sm:p-4 border-t border-champagne/25 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg sm:text-2xl text-obsidian group-hover:text-champagne transition-colors truncate">
                      {lang === "ta" && cat.name_ta ? cat.name_ta : cat.name}
                    </h3>
                    {cat.description && (
                      <p className="hidden sm:block text-xs text-muted line-clamp-1 mt-0.5">{cat.description}</p>
                    )}
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-champagne shrink-0" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="editorial-divider" />
      </div>

      {/* 3. New Arrivals (2-column boutique mobile grid) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-7 sm:mb-10">
          <div>
            <p className="font-ui text-[10px] sm:text-[11px] uppercase tracking-[0.22em] text-champagne">
              Latest Editions
            </p>
            <h2 className="font-display text-3xl sm:text-5xl text-obsidian mt-1">
              {t("section_new_arrivals")}
            </h2>
            <p className="text-xs sm:text-sm text-muted mt-1.5">{t("section_new_arrivals_sub")}</p>
          </div>
          <Link
            href="/shop?new_arrivals=true"
            className="inline-flex items-center gap-2 font-ui text-xs uppercase tracking-[0.18em] text-obsidian hover:text-champagne border-b border-champagne pb-1 self-start sm:self-auto"
          >
            {t("view_all")} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          {newArrivals.map((prod: any) => (
            <ProductCard key={prod.id} product={prod} />
          ))}
        </div>
      </section>

      {/* 4. AI Colour Studio Editorial Introduction */}
      <section className="bg-obsidian text-ivory border-y border-champagne/40 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 text-champagne font-ui text-[11px] uppercase tracking-[0.24em]">
                <Palette className="w-4 h-4" />
                <span>{t("ai_studio_eyebrow")}</span>
              </div>
              <h2 className="font-editorial text-4xl sm:text-5xl leading-tight text-ivory">
                {t("ai_studio_headline")}
              </h2>
              <p className="text-beige/85 leading-relaxed max-w-xl">
                {t("ai_studio_desc")}
              </p>
              <div className="pt-2">
                <Link
                  href="/colour-studio"
                  className="inline-flex items-center gap-2 bg-champagne text-obsidian font-ui text-xs uppercase tracking-[0.2em] px-8 py-4 hover:bg-ivory transition-colors rounded-[2px]"
                >
                  {t("ai_studio_cta")} <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {/* Curated Tactile Colour Harmony Swatch Composition */}
            <div className="lg:col-span-6">
              <div className="border border-champagne/40 p-6 bg-[#1B1A18] space-y-5">
                <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                  Explainable Garment &amp; Undertone Harmony
                </p>
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { name: "Soft Lavender", hex: "#C5B4D6" },
                    { name: "Dusty Rose", hex: "#C69B98" },
                    { name: "Emerald", hex: "#1B6B4F" },
                    { name: "Terracotta", hex: "#B85D43" },
                    { name: "Champagne", hex: "#B89B5E" },
                    { name: "Burgundy", hex: "#561D2A" },
                    { name: "Midnight", hex: "#1B2541" },
                    { name: "Warm Ivory", hex: "#FAF7F0" },
                  ].map((s) => (
                    <Link
                      key={s.name}
                      href={`/shop?colour=${encodeURIComponent(s.name)}`}
                      className="group space-y-2"
                    >
                      <div
                        className="aspect-square border border-ivory/20 transition-transform duration-300 group-hover:-translate-y-1"
                        style={{ backgroundColor: s.hex }}
                      />
                      <p className="text-[10px] font-ui uppercase tracking-wider text-beige/80 truncate">
                        {s.name}
                      </p>
                    </Link>
                  ))}
                </div>
                <p className="text-xs text-beige/70 border-t border-champagne/25 pt-4">
                  Every garment is analysed via computer vision in CIELAB colour space for transparent contrast and undertone styling suggestions—never beauty scores.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Featured Collections (Asymmetrical Editorial Layout) */}
      {collections.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="mb-10">
            <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">
              Seasonal &amp; Festive Stories
            </p>
            <h2 className="font-display text-4xl sm:text-5xl text-obsidian mt-1">
              {t("section_collections")}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {collections.map((col: any, idx: number) => (
              <Link
                key={col.id}
                href={`/shop?collection=${col.slug}`}
                className={`group border border-champagne/35 bg-white flex flex-col justify-between ${
                  idx === 1 ? "md:translate-y-6" : ""
                }`}
              >
                <div className="aspect-[4/5] overflow-hidden bg-ivory">
                  <img
                    src={col.banner_image_url || "/brand/shapeu-logo.webp"}
                    alt={col.name}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </div>
                <div className="p-6 space-y-2">
                  <p className="font-ui text-[10px] uppercase tracking-[0.2em] text-champagne">
                    {col.collection_type}
                  </p>
                  <h3 className="font-editorial text-2xl text-obsidian group-hover:text-champagne transition-colors">
                    {lang === "ta" && col.name_ta ? col.name_ta : col.name}
                  </h3>
                  <p className="text-sm text-muted leading-relaxed">{col.description}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 6. Shop by Colour Interactive Swatches */}
      {swatches.length > 0 && (
        <section className="bg-beige/35 border-y border-champagne/30 py-16 mt-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-10">
              <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">
                Curated Shades
              </p>
              <h2 className="font-display text-4xl text-obsidian mt-1">
                {t("section_shop_colour")}
              </h2>
              <p className="text-sm text-muted mt-2">{t("section_shop_colour_sub")}</p>
            </div>
            <div className="flex overflow-x-auto sm:flex-wrap gap-2.5 sm:gap-4 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 no-scrollbar">
              {swatches.map((sw: any) => (
                <Link
                  key={sw.name}
                  href={`/shop?colour=${encodeURIComponent(sw.name)}`}
                  className="group shrink-0 flex items-center gap-2.5 sm:gap-3 bg-white border border-beige px-3.5 sm:px-4 py-2.5 hover:border-obsidian transition-colors"
                >
                  <span
                    className="w-5 h-5 border border-obsidian/20 shrink-0"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <span className="font-ui text-xs uppercase tracking-[0.12em] text-ink group-hover:text-obsidian whitespace-nowrap">
                    {sw.name}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. Curated Instagram Section (Zero fabricated engagement metrics) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">
              Community &amp; Lookbook
            </p>
            <h2 className="font-display text-4xl text-obsidian mt-1">
              {t("section_instagram")}
            </h2>
          </div>
          <a
            href={data?.settings?.instagram_url || "https://www.instagram.com/the_shapeu/"}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 font-ui text-xs uppercase tracking-[0.18em] text-obsidian hover:text-champagne border-b border-champagne pb-1 self-start sm:self-auto"
          >
            <Instagram className="w-4 h-4" /> Follow @the_shapeu
          </a>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {instagramItems.map((item: any) => (
            <a
              key={item.id}
              href={item.link_url || "https://www.instagram.com/the_shapeu/"}
              target="_blank"
              rel="noreferrer"
              className="group relative aspect-[3/4] overflow-hidden border border-beige bg-white"
            >
              <img
                src={item.image_url || "/brand/shapeu-logo.webp"}
                alt={item.title || "SHAPE U Instagram Look"}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              {item.title && (
                <div className="absolute inset-x-0 bottom-0 bg-obsidian/80 text-ivory px-3 py-2 text-xs font-ui opacity-0 group-hover:opacity-100 transition-opacity">
                  {item.title}
                </div>
              )}
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
