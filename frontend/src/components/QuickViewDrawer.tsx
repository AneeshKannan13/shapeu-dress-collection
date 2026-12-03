"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X } from "lucide-react";
import { apiFetch, formatINR, trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

export function QuickViewDrawer() {
  const { quickViewSlug, setQuickViewSlug, refreshCart, triggerFlyToBag, openTryOnStudio, t } = useStore();
  const [product, setProduct] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!quickViewSlug) {
      setProduct(null);
      setMessage(null);
      return;
    }
    setLoading(true);
    apiFetch(`/products/${quickViewSlug}`)
      .then((data) => {
        setProduct(data);
        const firstAvail =
          data.variants?.find((v: any) => v.is_available && v.available_stock > 0) ||
          data.variants?.[0];
        setSelectedVariantId(firstAvail?.id || "");
      })
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [quickViewSlug]);

  const selectedVariant = product?.variants?.find((v: any) => v.id === selectedVariantId);

  const handleAdd = async () => {
    if (!product || !selectedVariant) return;
    setAdding(true);
    setMessage(null);
    try {
      await apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: product.id,
          variant_id: selectedVariant.id,
          quantity: 1,
        }),
      });
      triggerFlyToBag(
        product.primary_image || "/brand/shapeu-logo.webp",
        imgRef.current?.getBoundingClientRect()
      );
      trackAnalyticsEvent("add_to_bag", { product_id: product.id });
      await refreshCart();
      setMessage("Added to your shopping bag.");
    } catch (err: any) {
      setMessage(err.message || "Unable to add item.");
    } finally {
      setAdding(false);
    }
  };

  return (
    <AnimatePresence>
      {quickViewSlug && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setQuickViewSlug(null)}
          className="fixed inset-0 z-50 bg-obsidian/50 flex justify-end"
        >
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-ivory h-full overflow-y-auto border-l border-champagne/40 p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-champagne/30">
                <span className="font-ui text-xs uppercase tracking-[0.2em] text-muted">
                  Quick View
                </span>
                <button
                  type="button"
                  aria-label="Close quick view"
                  onClick={() => setQuickViewSlug(null)}
                  className="text-ink hover:text-champagne"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {loading && (
                <div className="py-16 text-center text-sm text-muted">Loading garment details...</div>
              )}

              {!loading && product && (
                <div className="mt-5 space-y-5">
                  <div className="aspect-[3/4] bg-white border border-beige overflow-hidden">
                    <img
                      ref={imgRef}
                      src={product.primary_image || "/brand/shapeu-logo.webp"}
                      alt={product.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div>
                    <p className="text-[11px] font-ui uppercase tracking-[0.18em] text-muted">
                      SKU: {selectedVariant?.sku || product.sku}
                    </p>
                    <h2 className="font-display text-3xl text-obsidian mt-1">{product.name}</h2>
                    <div className="flex items-baseline gap-3 mt-2 font-ui">
                      <span className="text-lg font-semibold text-obsidian">
                        {formatINR(selectedVariant?.selling_price_paise ?? product.selling_price_paise)}
                      </span>
                      {(selectedVariant?.mrp_paise ?? product.mrp_paise) >
                        (selectedVariant?.selling_price_paise ?? product.selling_price_paise) && (
                        <span className="text-sm text-muted line-through">
                          {formatINR(selectedVariant?.mrp_paise ?? product.mrp_paise)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Variant Selector */}
                  <div className="space-y-2">
                    <p className="text-xs font-ui uppercase tracking-[0.15em] text-muted">
                      Select Variant (Colour / Size)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(product.variants || []).map((v: any) => {
                        const disabled = !v.is_available || v.available_stock <= 0;
                        const active = v.id === selectedVariantId;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => setSelectedVariantId(v.id)}
                            className={`text-left px-3 py-2 border text-xs font-ui transition-colors ${
                              active
                                ? "border-obsidian bg-obsidian text-ivory"
                                : "border-beige bg-white text-ink hover:border-champagne"
                            } ${disabled ? "opacity-40 line-through cursor-not-allowed" : ""}`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 border border-current shrink-0"
                                style={{ backgroundColor: v.colour_hex }}
                              />
                              <span>
                                {v.colour_name} / {v.size}
                              </span>
                            </div>
                            <div className="text-[11px] opacity-85 mt-0.5">
                              {formatINR(v.selling_price_paise)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {message && (
                    <p className="text-xs font-ui text-obsidian bg-beige/70 border border-champagne/40 px-3 py-2">
                      {message}
                    </p>
                  )}

                  <div className="space-y-2.5 pt-2 safe-pb">
                    {product.virtual_tryon_eligible && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickViewSlug(null);
                          openTryOnStudio({
                            slug: product.slug,
                            product,
                            variantId: selectedVariant?.id || null,
                          });
                        }}
                        className="w-full min-h-[44px] py-2.5 px-4 border border-champagne bg-white hover:bg-obsidian hover:text-ivory text-obsidian font-ui text-xs uppercase tracking-[0.16em] inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Sparkles className="w-4 h-4 text-champagne" /> Try It On Me
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!selectedVariant || !selectedVariant.is_available || adding}
                      onClick={handleAdd}
                      className="btn-primary w-full min-h-[44px]"
                    >
                      {adding ? "Adding..." : t("add_to_bag")}
                    </button>
                    <Link
                      href={`/products/${product.slug}`}
                      onClick={() => setQuickViewSlug(null)}
                      className="btn-outline w-full min-h-[44px]"
                    >
                      View Full Details &amp; AI Colour Guide
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
