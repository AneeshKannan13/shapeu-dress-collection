"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Eye, Heart, RotateCw } from "lucide-react";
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
  const { lang, t, wishlistIds, toggleWishlist, setQuickViewSlug } = useStore();
  const [showBack, setShowBack] = useState(false);
  const isWishlisted = wishlistIds.includes(product.id);
  const hasBackImage = Boolean(product.secondary_image && product.secondary_image !== product.primary_image);
  const displayName = lang === "ta" && product.name_ta ? product.name_ta : product.name;

  return (
    <article
      className={`group bg-white border border-beige/80 transition-colors hover:border-champagne/70 ${
        layout === "list" ? "grid grid-cols-1 sm:grid-cols-[240px_1fr] gap-6 p-4" : "flex flex-col"
      }`}
    >
      {/* Image stage with Animation 2: Front-to-Back switch + gentle zoom + touch toggle */}
      <div
        className={`relative overflow-hidden bg-ivory ${
          layout === "list" ? "aspect-[3/4] sm:h-72 sm:aspect-auto" : "aspect-[3/4]"
        }`}
        onMouseEnter={() => hasBackImage && setShowBack(true)}
        onMouseLeave={() => setShowBack(false)}
      >
        <Link href={`/products/${product.slug}`} className="block w-full h-full">
          <motion.img
            src={product.primary_image || "/brand/shapeu-logo.svg"}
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
        <div className="absolute top-3 left-3 flex flex-col gap-1.5 items-start pointer-events-none">
          {product.personal_colour_match && (
            <span className="bg-obsidian/90 text-ivory text-[10px] font-ui uppercase tracking-[0.14em] px-2.5 py-1 border border-champagne/60">
              {product.personal_colour_match.badge}
            </span>
          )}
          {!product.in_stock && (
            <span className="bg-white/95 text-muted text-[10px] font-ui uppercase tracking-[0.14em] px-2.5 py-1 border border-beige">
              {t("out_of_stock")}
            </span>
          )}
        </div>

        {/* Action buttons (Wishlist + Touch Front/Back toggle) */}
        <div className="absolute top-3 right-3 flex flex-col gap-2">
          <button
            type="button"
            aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            onClick={() => toggleWishlist(product.id)}
            className="w-8 h-8 bg-white/95 border border-beige flex items-center justify-center text-obsidian hover:border-champagne transition-colors"
          >
            <Heart
              className={`w-4 h-4 ${isWishlisted ? "fill-dustyrose text-dustyrose" : ""}`}
            />
          </button>
          {hasBackImage && (
            <button
              type="button"
              aria-label="Toggle front and back view"
              onClick={() => setShowBack((b) => !b)}
              className="w-8 h-8 bg-white/95 border border-beige flex items-center justify-center text-obsidian hover:border-champagne transition-colors sm:opacity-0 sm:group-hover:opacity-100"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Quick View Bar */}
        <button
          type="button"
          onClick={() => setQuickViewSlug(product.slug)}
          className="absolute bottom-0 inset-x-0 bg-obsidian/90 text-ivory py-2.5 font-ui text-[11px] uppercase tracking-[0.18em] flex items-center justify-center gap-2 translate-y-full group-hover:translate-y-0 focus:translate-y-0 transition-transform duration-300"
        >
          <Eye className="w-3.5 h-3.5" />
          {t("quick_view")}
        </button>
      </div>

      {/* Product Metadata */}
      <div className="p-4 flex flex-col justify-between flex-1 space-y-3">
        <div className="space-y-1.5">
          {product.fabric && (
            <p className="text-[10px] font-ui uppercase tracking-[0.18em] text-muted">
              {product.fabric}
            </p>
          )}
          <Link href={`/products/${product.slug}`}>
            <h3 className="font-display text-xl leading-snug text-ink hover:text-champagne transition-colors">
              {displayName}
            </h3>
          </Link>
        </div>

        <div className="space-y-2.5">
          {/* Price Row */}
          <div className="flex items-baseline gap-2.5 font-ui">
            <span className="text-sm font-semibold text-obsidian">
              {formatINR(product.selling_price_paise)}
            </span>
            {product.mrp_paise > product.selling_price_paise && (
              <>
                <span className="text-xs text-muted line-through">
                  {formatINR(product.mrp_paise)}
                </span>
                <span className="text-[11px] text-champagne font-medium">
                  {product.discount_percentage}% off
                </span>
              </>
            )}
          </div>

          {/* Available Colours + Stock */}
          <div className="flex items-center justify-between pt-2 border-t border-beige/60">
            <div className="flex items-center gap-1.5">
              {(product.colours || []).slice(0, 5).map((c) => (
                <span
                  key={c.name}
                  title={c.name}
                  className="w-3.5 h-3.5 border border-obsidian/20 inline-block"
                  style={{ backgroundColor: c.hex || "#B89B5E" }}
                />
              ))}
              {product.ai_dominant_colour && (
                <span className="text-[10px] text-muted ml-1 truncate max-w-[110px]">
                  {product.ai_dominant_colour.name}
                </span>
              )}
            </div>
            <span
              className={`text-[10px] font-ui uppercase tracking-wider ${
                product.in_stock ? "text-ink" : "text-muted"
              }`}
            >
              {product.in_stock ? t("in_stock") : t("out_of_stock")}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
