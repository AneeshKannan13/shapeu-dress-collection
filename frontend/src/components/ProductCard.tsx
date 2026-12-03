"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Eye, Heart, RotateCw, Sparkles } from "lucide-react";
import { formatINR } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

export interface ProductCardData {
  id: string;
  name: string;
  name_ta?: string | null;
  slug: string;
  mrp_paise: number;
  selling_price_paise: number;
  discount_percentage: number;
  in_stock: boolean;
  primary_image?: string | null;
  secondary_image?: string | null;
  colours?: { name: string; hex: string }[];
  available_sizes?: string[];
  fabric?: string | null;
  is_demo_data?: boolean;
  virtual_tryon_eligible?: boolean;
  ai_dominant_colour?: { name: string; hex: string; temperature: string } | null;
  personal_colour_match?: {
    badge: string;
    recommendation_label: string;
    reason: string;
  } | null;
}

export function ProductCard({
  product,
  layout = "grid",
}: {
  product: ProductCardData;
  layout?: "grid" | "list";
}) {
  const { lang, t, wishlistIds, toggleWishlist, setQuickViewSlug, openTryOnStudio } = useStore();
  const [showBack, setShowBack] = useState(false);
  const isWishlisted = wishlistIds.includes(product.id);
  const hasBackImage = Boolean(
    product.secondary_image && product.secondary_image !== product.primary_image
  );
  const displayName = lang === "ta" && product.name_ta ? product.name_ta : product.name;

  return (
    <article
      className={`group bg-white border border-beige/80 transition-colors hover:border-champagne/70 ${
        layout === "list"
          ? "grid grid-cols-[120px_1fr] sm:grid-cols-[220px_1fr] gap-4 sm:gap-6 p-3 sm:p-4"
          : "flex flex-col"
      }`}
    >
      {/* Image stage with Animation 2: Front-to-Back switch + gentle zoom + touch controls */}
      <div
        className={`relative overflow-hidden bg-ivory ${
          layout === "list" ? "aspect-[3/4] sm:h-72 sm:aspect-auto" : "aspect-[3/4]"
        }`}
        onMouseEnter={() => hasBackImage && setShowBack(true)}
        onMouseLeave={() => setShowBack(false)}
      >
        <Link href={`/products/${product.slug}`} className="block w-full h-full">
          <motion.img
            src={product.primary_image || "/brand/shapeu-logo.webp"}
            alt={displayName}
            loading="lazy"
            animate={{ opacity: showBack && hasBackImage ? 0 : 1, scale: showBack ? 1.03 : 1 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="w-full h-full object-cover"
          />
          {hasBackImage && (
            <motion.img
              src={product.secondary_image || ""}
              alt={`${displayName} back view`}
              loading="lazy"
              animate={{ opacity: showBack ? 1 : 0, scale: showBack ? 1.04 : 1 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
        </Link>

        {/* Top Badges */}
        <div className="absolute top-2 left-2 sm:top-3 sm:left-3 flex flex-col gap-1 items-start pointer-events-none max-w-[calc(100%-44px)] sm:max-w-[70%]">
          {product.personal_colour_match && (
            <span className="bg-obsidian/90 text-ivory text-[8px] sm:text-[10px] font-ui uppercase tracking-[0.1em] sm:tracking-[0.14em] px-1.5 sm:px-2.5 py-0.5 sm:py-1 border border-champagne/60 truncate max-w-full">
              {product.personal_colour_match.badge}
            </span>
          )}
          {product.virtual_tryon_eligible && (
            <span className="bg-ivory/95 text-obsidian text-[8px] sm:text-[9px] font-ui uppercase tracking-[0.1em] px-1.5 sm:px-2 py-0.5 border border-champagne/70 inline-flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5 text-champagne" /> Virtual Try-On
            </span>
          )}
          {!product.in_stock && (
            <span className="bg-white/95 text-muted text-[8px] sm:text-[10px] font-ui uppercase tracking-[0.1em] px-1.5 sm:px-2.5 py-0.5 sm:py-1 border border-beige">
              {t("out_of_stock")}
            </span>
          )}
        </div>

        {/* Action buttons (Wishlist + Touch Front/Back toggle + Touch Quick View) */}
        <div className="absolute top-2 right-2 sm:top-3 sm:right-3 flex flex-col gap-1.5">
          <button
            type="button"
            aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            onClick={() => toggleWishlist(product.id)}
            className="w-8 h-8 bg-white/95 border border-beige flex items-center justify-center text-obsidian hover:border-champagne transition-colors"
          >
            <Heart
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                isWishlisted ? "fill-dustyrose text-dustyrose" : ""
              }`}
            />
          </button>
          {hasBackImage && (
            <button
              type="button"
              aria-label="Toggle front and back view"
              onClick={() => setShowBack((b) => !b)}
              className="w-8 h-8 bg-white/95 border border-beige flex items-center justify-center text-obsidian hover:border-champagne transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Quick view"
            onClick={() => setQuickViewSlug(product.slug)}
            className="sm:hidden w-8 h-8 bg-white/95 border border-beige flex items-center justify-center text-obsidian"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Desktop Hover Quick View Bar */}
        <button
          type="button"
          onClick={() => setQuickViewSlug(product.slug)}
          className="hidden sm:flex absolute bottom-0 inset-x-0 bg-obsidian/90 text-ivory py-2.5 font-ui text-[11px] uppercase tracking-[0.18em] items-center justify-center gap-2 translate-y-full group-hover:translate-y-0 focus:translate-y-0 transition-transform duration-300"
        >
          <Eye className="w-3.5 h-3.5" />
          {t("quick_view")}
        </button>
      </div>

      {/* Product Metadata (optimized for 2-column mobile grids & spacious desktop) */}
      <div className="p-2.5 sm:p-4 flex flex-col justify-between flex-1 space-y-2 sm:space-y-3">
        <div className="space-y-1">
          {product.fabric && (
            <p className="text-[9px] sm:text-[10px] font-ui uppercase tracking-[0.14em] sm:tracking-[0.18em] text-muted truncate">
              {product.fabric}
            </p>
          )}
          <Link href={`/products/${product.slug}`}>
            <h3 className="font-display text-base sm:text-xl leading-snug text-ink hover:text-champagne transition-colors line-clamp-2">
              {displayName}
            </h3>
          </Link>
        </div>

        <div className="space-y-2">
          {/* Price Row */}
          <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2.5 font-ui">
            <span className="text-xs sm:text-sm font-semibold text-obsidian">
              {formatINR(product.selling_price_paise)}
            </span>
            {product.mrp_paise > product.selling_price_paise && (
              <>
                <span className="text-[10px] sm:text-xs text-muted line-through">
                  {formatINR(product.mrp_paise)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-champagne font-medium">
                  {product.discount_percentage}% off
                </span>
              </>
            )}
          </div>

          {/* Available Colours + Stock */}
          <div className="flex items-center justify-between gap-1 pt-1.5 sm:pt-2 border-t border-beige/60">
            <div className="flex items-center gap-1 min-w-0">
              {(product.colours || []).slice(0, 4).map((c) => (
                <span
                  key={c.name}
                  title={c.name}
                  className="w-3 h-3 sm:w-3.5 sm:h-3.5 border border-obsidian/20 inline-block shrink-0"
                  style={{ backgroundColor: c.hex || "#B89B5E" }}
                />
              ))}
              {product.ai_dominant_colour && (
                <span className="hidden sm:inline text-[10px] text-muted ml-1 truncate max-w-[100px]">
                  {product.ai_dominant_colour.name}
                </span>
              )}
            </div>
            <span
              className={`text-[9px] sm:text-[10px] font-ui uppercase tracking-wider shrink-0 ${
                product.in_stock ? "text-ink" : "text-muted"
              }`}
            >
              {product.in_stock ? t("in_stock") : t("out_of_stock")}
            </span>
          </div>

          {product.virtual_tryon_eligible && (
            <button
              type="button"
              onClick={() => openTryOnStudio({ slug: product.slug })}
              className="w-full min-h-[36px] py-2 px-1.5 border border-champagne/60 bg-ivory/70 hover:bg-obsidian hover:text-ivory text-obsidian text-[9px] sm:text-[10px] font-ui uppercase tracking-[0.09em] sm:tracking-[0.14em] inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 text-champagne shrink-0" /> Try It On Me
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
