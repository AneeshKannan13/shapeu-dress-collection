"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Heart, MessageCircle, Ruler, Share2, Sparkles, Star, ZoomIn, X } from "lucide-react";
import { apiFetch, formatINR, trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { AIColourPanel } from "@/components/AIColourPanel";
import { MyColourPalettePanel } from "@/components/MyColourPalettePanel";
import { ProductCard } from "@/components/ProductCard";

export default function ProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const slug = String(params?.slug || "");
  const { lang, t, user, wishlistIds, toggleWishlist, refreshCart, triggerFlyToBag, openTryOnStudio } = useStore();

  const [product, setProduct] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [selectedColour, setSelectedColour] = useState<string>("");
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [quantity, setQuantity] = useState(1);
  const [sizeChartOpen, setSizeChartOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Review form state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);

  const mainImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiFetch(`/products/${slug}`)
      .then((data) => {
        setProduct(data);
        const variants = data.variants || [];
        const firstAvail = variants.find((v: any) => v.is_available && v.available_stock > 0) || variants[0];
        if (firstAvail) {
          setSelectedColour(firstAvail.colour_name);
          setSelectedSize(firstAvail.size);
        }
        trackAnalyticsEvent("product_view", { product_id: data.id });
      })
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center text-sm text-muted">
        Loading garment atelier details...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-display text-4xl text-obsidian">Garment Not Found</h1>
        <p className="text-sm text-muted">This piece may have been archived or moved.</p>
        <Link href="/shop" className="btn-primary">
          Return to Shop
        </Link>
      </div>
    );
  }

  const variants: any[] = product.variants || [];
  const distinctColours = Array.from(
    new Map(variants.map((v) => [v.colour_name, v.colour_hex])).entries()
  );
  const sizesForColour = variants.filter((v) => v.colour_name === selectedColour);
  const selectedVariant =
    variants.find((v) => v.colour_name === selectedColour && v.size === selectedSize) ||
    sizesForColour[0] ||
    variants[0];

  const canBuy = Boolean(selectedVariant && selectedVariant.is_available && selectedVariant.available_stock > 0);
  const images = product.images || [];
  const activeImage = images[activeImgIdx]?.url || product.primary_image || "/brand/shapeu-logo.webp";
  const displayName = lang === "ta" && product.name_ta ? product.name_ta : product.name;
  const isWishlisted = wishlistIds.includes(product.id);

  // Build exact dynamic WhatsApp order URL including live quantity & current URL
  const whatsappClean = String(product.whatsapp_number || "+917708970473").replace(/[^\d]/g, "");
  const pageUrl =
    typeof window !== "undefined" ? window.location.href : `http://localhost:3000/products/${product.slug}`;
  const priceDisplay = formatINR(selectedVariant?.selling_price_paise ?? product.selling_price_paise);
  const whatsappMessage = encodeURIComponent(
    `Hello SHAPE U, I would like to order:\nProduct: ${product.name}\nSKU: ${
      selectedVariant?.sku || product.sku
    }\nSize: ${selectedVariant?.size || "Standard"}\nColour: ${
      selectedVariant?.colour_name || "Default"
    }\nQuantity: ${quantity}\nPrice: ${priceDisplay}\nLink: ${pageUrl}`
  );
  const whatsappHref = `https://wa.me/${whatsappClean}?text=${whatsappMessage}`;

  const handleAddToBag = async (redirectCheckout = false) => {
    if (!canBuy || !selectedVariant) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: product.id,
          variant_id: selectedVariant.id,
          quantity,
        }),
      });
      triggerFlyToBag(activeImage, mainImgRef.current?.getBoundingClientRect());
      trackAnalyticsEvent("add_to_bag", { product_id: product.id });
      await refreshCart();
      if (redirectCheckout) {
        router.push("/checkout");
      } else {
        setFeedback("Added to your shopping bag.");
      }
    } catch (err: any) {
      setFeedback(err.message || "Could not add to bag.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: product.name, url: pageUrl });
        return;
      } catch {
        // fallback copy
      }
    }
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(pageUrl);
      setFeedback("Product link copied to clipboard.");
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewStatus(null);
    try {
      await apiFetch(`/products/${product.id}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          rating: reviewRating,
          title: reviewTitle,
          comment: reviewComment,
        }),
      });
      setReviewStatus("Thank you! Your review has been published.");
      setReviewTitle("");
      setReviewComment("");
      const updated = await apiFetch(`/products/${slug}`);
      setProduct(updated);
    } catch (err: any) {
      setReviewStatus(err.message || "Unable to submit review.");
    }
  };

  // JSON-LD Product & Breadcrumb Structured Data
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: selectedVariant?.sku || product.sku,
    image: images.map((i: any) => i.url),
    description: product.short_description,
    brand: { "@type": "Brand", name: product.brand || "SHAPE U" },
    offers: {
      "@type": "Offer",
      priceCurrency: "INR",
      price: ((selectedVariant?.selling_price_paise ?? product.selling_price_paise) / 100).toFixed(2),
      availability: canBuy ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: pageUrl,
    },
  };

  return (
    <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-10 pb-28 lg:pb-12 space-y-10 sm:space-y-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="text-[11px] sm:text-xs font-ui uppercase tracking-[0.12em] sm:tracking-[0.16em] text-muted flex flex-wrap gap-1.5 sm:gap-2">
        <Link href="/" className="hover:text-obsidian">Home</Link>
        <span>/</span>
        <Link href="/shop" className="hover:text-obsidian">Shop</Link>
        {product.category && (
          <>
            <span>/</span>
            <Link href={`/shop?category=${product.category.slug}`} className="hover:text-obsidian">
              {product.category.name}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="text-obsidian">{displayName}</span>
      </nav>

      {/* Main Product Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
        {/* Left: Editorial Gallery with Zoom + Front/Back switcher + Video */}
        <div className="lg:col-span-6 space-y-4">
          <div
            onClick={() => setZoomed((z) => !z)}
            className="relative aspect-[3/4] bg-white border border-beige overflow-hidden cursor-zoom-in group"
          >
            <img
              ref={mainImgRef}
              src={activeImage}
              alt={images[activeImgIdx]?.alt_text || displayName}
              className={`w-full h-full object-cover transition-transform duration-500 ${
                zoomed ? "scale-150 cursor-zoom-out" : "group-hover:scale-105"
              }`}
            />
            <span className="absolute bottom-3 right-3 bg-white/90 border border-beige px-2.5 py-1 text-[10px] font-ui uppercase tracking-wider flex items-center gap-1.5">
              <ZoomIn className="w-3.5 h-3.5" /> {zoomed ? "Reset Zoom" : "Click to Zoom"}
            </span>
            {images[activeImgIdx]?.view_type && (
              <span className="absolute top-3 left-3 bg-obsidian/85 text-ivory px-2.5 py-1 text-[10px] font-ui uppercase tracking-widest">
                {images[activeImgIdx].view_type} view
              </span>
            )}
          </div>

          {/* Thumbnails */}
          {images.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
              {images.map((img: any, idx: number) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    setActiveImgIdx(idx);
                    setZoomed(false);
                  }}
                  className={`aspect-[3/4] border overflow-hidden bg-white ${
                    idx === activeImgIdx ? "border-obsidian ring-1 ring-champagne" : "border-beige"
                  }`}
                >
                  <img src={img.url} alt={img.alt_text || displayName} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Optional Product Video */}
          {product.videos?.length > 0 && (
            <div className="border border-beige bg-white p-3 space-y-2">
              <p className="font-ui text-[10px] uppercase tracking-[0.18em] text-muted">Garment Drape Video</p>
              <video
                src={product.videos[0].url}
                poster={product.videos[0].poster_url || undefined}
                controls
                className="w-full aspect-video bg-obsidian"
              />
            </div>
          )}
        </div>

        {/* Right: Product Information & Purchase Actions */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-2 border-b border-champagne/30 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-ui text-[11px] uppercase tracking-[0.2em] text-champagne">
                {product.brand} · SKU: {selectedVariant?.sku || product.sku}
              </span>
              {product.is_demo_data && (
                <span className="text-[10px] font-ui uppercase tracking-wider bg-beige px-2 py-0.5 text-ink">
                  {t("demo_notice")}
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl sm:text-5xl text-obsidian leading-tight">
              {displayName}
            </h1>
            <p className="text-xs text-muted font-ui">Product ID: {product.id.slice(0, 8).toUpperCase()}</p>

            {/* Variant-specific Price */}
            <div className="flex items-baseline gap-3 pt-2 font-ui">
              <span className="text-2xl font-semibold text-obsidian">
                {formatINR(selectedVariant?.selling_price_paise ?? product.selling_price_paise)}
              </span>
              {(selectedVariant?.mrp_paise ?? product.mrp_paise) >
                (selectedVariant?.selling_price_paise ?? product.selling_price_paise) && (
                <>
                  <span className="text-base text-muted line-through">
                    {formatINR(selectedVariant?.mrp_paise ?? product.mrp_paise)}
                  </span>
                  <span className="text-xs uppercase tracking-wider text-champagne font-semibold">
                    {selectedVariant?.discount_percentage ?? product.discount_percentage}% OFF
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-muted">Inclusive of applicable taxes calculated at checkout.</p>
          </div>

          {/* Colour Selection */}
          <div className="space-y-2.5">
            <p className="text-xs font-ui uppercase tracking-[0.16em] text-muted">
              Colour: <span className="text-obsidian font-medium">{selectedColour}</span>
            </p>
            <div className="flex flex-wrap gap-2.5">
              {distinctColours.map(([cname, chex]) => (
                <button
                  key={cname}
                  type="button"
                  onClick={() => {
                    setSelectedColour(cname);
                    const matching = variants.find((v) => v.colour_name === cname && v.is_available) || variants.find((v) => v.colour_name === cname);
                    if (matching) setSelectedSize(matching.size);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 border text-xs font-ui transition-colors ${
                    selectedColour === cname
                      ? "border-obsidian bg-obsidian text-ivory"
                      : "border-beige bg-white text-ink hover:border-champagne"
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 border border-current"
                    style={{ backgroundColor: chex || "#B89B5E" }}
                  />
                  {cname}
                </button>
              ))}
            </div>
          </div>

          {/* Size Selection with Size Chart */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-ui uppercase tracking-[0.16em] text-muted">
                Size: <span className="text-obsidian font-medium">{selectedSize}</span>
              </p>
              {product.size_chart && (
                <button
                  type="button"
                  onClick={() => setSizeChartOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-ui text-obsidian border-b border-champagne hover:text-champagne"
                >
                  <Ruler className="w-3.5 h-3.5" /> {t("size_chart")}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {sizesForColour.map((v) => {
                const unavailable = !v.is_available || v.available_stock <= 0;
                const active = v.size === selectedSize;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={unavailable}
                    onClick={() => {
                      setSelectedSize(v.size);
                      setQuantity(1);
                    }}
                    className={`min-w-[68px] px-4 py-2.5 border text-center font-ui text-xs transition-colors ${
                      active
                        ? "border-obsidian bg-obsidian text-ivory"
                        : "border-beige bg-white text-ink hover:border-champagne"
                    } ${unavailable ? "opacity-40 line-through cursor-not-allowed" : ""}`}
                  >
                    <div>{v.size}</div>
                    <div className="text-[10px] opacity-80">{formatINR(v.selling_price_paise)}</div>
                  </button>
                );
              })}
            </div>

            <p className="text-xs font-ui">
              {canBuy ? (
                <span className="text-ink">
                  In stock · {selectedVariant.available_stock} unit(s) available
                </span>
              ) : (
                <span className="text-dustyrose font-medium">
                  This size/colour combination is currently unavailable.
                </span>
              )}
            </p>
          </div>

          {/* Try It On Me — Virtual Fitting Studio Trigger (Positioned right below Colour & Size, above Add to Bag) */}
          <div className="pt-1">
            {product.virtual_tryon_eligible ? (
              <button
                type="button"
                onClick={() =>
                  openTryOnStudio({
                    slug: product.slug,
                    product,
                    variantId: selectedVariant?.id || null,
                  })
                }
                className="w-full min-h-[46px] py-3 px-4 sm:px-6 border border-champagne bg-ivory hover:bg-obsidian hover:text-ivory text-obsidian font-ui text-[11px] sm:text-xs uppercase tracking-[0.14em] sm:tracking-[0.2em] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-champagne shrink-0" /> Try It On Me · Virtual Fitting Studio
              </button>
            ) : (
              <div className="bg-ivory/80 border border-beige px-4 py-2.5 text-[11px] text-muted">
                {product.virtual_tryon_enabled && !product.tryon_approved
                  ? "Virtual Try-On for layered ethnic silhouettes is awaiting boutique testing approval to ensure accurate drape previews."
                  : "Virtual Try-On is currently disabled for this garment."}
              </div>
            )}
          </div>

          {/* Quantity & Primary Buttons */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-4">
              <div className="flex items-center border border-beige bg-white">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-2.5 text-sm hover:bg-ivory"
                >
                  −
                </button>
                <span className="px-4 py-2.5 text-sm font-ui">{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() =>
                    setQuantity((q) => Math.min(selectedVariant?.available_stock || 1, q + 1))
                  }
                  className="px-3.5 py-2.5 text-sm hover:bg-ivory"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={!canBuy || submitting}
                onClick={() => handleAddToBag(false)}
                className="btn-primary flex-1"
              >
                {submitting ? "Adding..." : t("add_to_bag")}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={!canBuy || submitting}
                onClick={() => handleAddToBag(true)}
                className="btn-outline w-full"
              >
                {t("buy_now")}
              </button>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackAnalyticsEvent("whatsapp_click", {
                    product_id: product.id,
                    metadata: { sku: selectedVariant?.sku, quantity },
                  })
                }
                className="btn-outline w-full border-obsidian/40 hover:border-obsidian"
              >
                <MessageCircle className="w-4 h-4" /> {t("order_whatsapp")}
              </a>
            </div>

            <div className="flex items-center gap-6 pt-1 text-xs font-ui uppercase tracking-[0.14em]">
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                className="inline-flex items-center gap-1.5 text-ink hover:text-champagne"
              >
                <Heart className={`w-4 h-4 ${isWishlisted ? "fill-dustyrose text-dustyrose" : ""}`} />
                {isWishlisted ? "Saved in Wishlist" : "Add to Wishlist"}
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 text-ink hover:text-champagne"
              >
                <Share2 className="w-4 h-4" /> Share Product
              </button>
            </div>

            {feedback && (
              <p className="text-xs font-ui bg-beige/60 border border-champagne/40 px-4 py-2.5 text-obsidian">
                {feedback}
              </p>
            )}
          </div>

          {/* Garment Specifications */}
          <div className="border-t border-champagne/30 pt-6 space-y-4 text-sm">
            {product.short_description && <p className="text-ink leading-relaxed">{product.short_description}</p>}
            {product.detailed_description && (
              <p className="text-muted leading-relaxed">{product.detailed_description}</p>
            )}

            <dl className="grid grid-cols-2 gap-y-2.5 gap-x-6 pt-2 text-xs">
              {[
                ["Fabric", product.fabric],
                ["Pattern", product.pattern],
                ["Fit", product.fit],
                ["Sleeve", product.sleeve_type],
                ["Neck", product.neck_type],
                ["Occasion", product.occasion],
              ]
                .filter(([, val]) => Boolean(val))
                .map(([label, val]) => (
                  <div key={String(label)} className="border-b border-beige/70 pb-1.5">
                    <dt className="font-ui uppercase tracking-wider text-muted">{label}</dt>
                    <dd className="text-ink mt-0.5">{val}</dd>
                  </div>
                ))}
            </dl>

            <div className="space-y-1.5 text-xs text-muted pt-2">
              {product.wash_care && (
                <p>
                  <strong className="text-ink font-ui uppercase tracking-wider">Wash &amp; Care:</strong>{" "}
                  {product.wash_care}
                </p>
              )}
              <p>
                <strong className="text-ink font-ui uppercase tracking-wider">Delivery:</strong>{" "}
                {product.shipping_details || "Standard pan-India tracked shipping configured by SHAPE U."}
              </p>
              <p>
                <strong className="text-ink font-ui uppercase tracking-wider">Returns:</strong>{" "}
                {product.return_eligible
                  ? `Eligible for return/exchange within ${product.return_window_days} days per store policy.`
                  : "Non-returnable item."}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Independent AI Module: My Colour Palette — "Will this colour suit me?" */}
      <MyColourPalettePanel
        product={product}
        onTryVariant={(vid) =>
          openTryOnStudio({
            slug: product.slug,
            product,
            variantId: vid || selectedVariant?.id || null,
          })
        }
      />

      {/* SHAPE U Colour Intelligence Panel (Animation 3) */}
      {product.ai_colour_intelligence && (
        <AIColourPanel productId={product.id} ai={product.ai_colour_intelligence} />
      )}

      {/* Real Customer Reviews (No fabricated reviews) */}
      <section className="border-t border-champagne/30 pt-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="font-ui text-[11px] uppercase tracking-[0.2em] text-champagne">
              Verified Feedback
            </p>
            <h2 className="font-display text-3xl text-obsidian mt-1">
              Customer Reviews ({product.review_count || 0})
            </h2>
          </div>
          {product.review_count > 0 && (
            <div className="flex items-center gap-1.5 text-sm font-ui">
              <Star className="w-4 h-4 fill-champagne text-champagne" />
              <span>{product.average_rating.toFixed(1)} / 5</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            {(product.reviews || []).length === 0 ? (
              <p className="text-sm text-muted bg-white border border-beige p-6">
                No customer reviews have been submitted for this garment yet.
              </p>
            ) : (
              product.reviews.map((r: any) => (
                <div key={r.id} className="bg-white border border-beige p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-obsidian">{r.reviewer_name}</span>
                    {r.is_verified_purchase && (
                      <span className="text-[10px] font-ui uppercase tracking-wider text-champagne">
                        Verified Purchase
                      </span>
                    )}
                  </div>
                  <div className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-3.5 h-3.5 ${
                          n <= r.rating ? "fill-champagne text-champagne" : "text-beige"
                        }`}
                      />
                    ))}
                  </div>
                  {r.title && <p className="font-medium text-sm text-ink">{r.title}</p>}
                  {r.comment && <p className="text-sm text-muted">{r.comment}</p>}
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-beige p-6 space-y-4">
            <h3 className="font-display text-2xl text-obsidian">Write a Review</h3>
            {user ? (
              <form onSubmit={handleReviewSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">
                    Rating
                  </label>
                  <select
                    value={reviewRating}
                    onChange={(e) => setReviewRating(Number(e.target.value))}
                    className="input-editorial"
                  >
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={r}>
                        {r} Stars
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  placeholder="Headline (optional)"
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  className="input-editorial"
                />
                <textarea
                  rows={3}
                  placeholder="Share your thoughts on fit, fabric, and colour..."
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  className="input-editorial"
                />
                <button type="submit" className="btn-primary w-full">
                  Submit Review
                </button>
                {reviewStatus && <p className="text-xs text-ink">{reviewStatus}</p>}
              </form>
            ) : (
              <p className="text-sm text-muted">
                Please{" "}
                <Link href="/account" className="text-obsidian underline">
                  sign in to your account
                </Link>{" "}
                to share a verified customer review.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Related Products */}
      {product.related_products?.length > 0 && (
        <section className="border-t border-champagne/30 pt-12 space-y-6">
          <h2 className="font-display text-3xl text-obsidian">You May Also Appreciate</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            {product.related_products.map((rp: any) => (
              <ProductCard key={rp.id} product={rp} />
            ))}
          </div>
        </section>
      )}

      {/* Mobile Sticky Quick Purchase & Try-On Bar (sits cleanly above bottom nav on small screens) */}
      <div className="lg:hidden fixed bottom-[57px] inset-x-0 z-30 bg-ivory/95 backdrop-blur-md border-t border-champagne/50 px-3 py-2 flex items-center gap-2 shadow-[0_-4px_14px_rgba(20,20,20,0.08)]">
        <div className="min-w-0 max-w-[92px]">
          <p className="text-[9px] font-ui uppercase text-muted truncate">
            {selectedVariant?.colour_name} / {selectedVariant?.size}
          </p>
          <p className="font-ui text-sm font-semibold text-obsidian truncate">
            {formatINR(selectedVariant?.selling_price_paise ?? product.selling_price_paise)}
          </p>
        </div>
        {product.virtual_tryon_eligible && (
          <button
            type="button"
            onClick={() =>
              openTryOnStudio({
                slug: product.slug,
                product,
                variantId: selectedVariant?.id || null,
              })
            }
            aria-label="Try It On Me"
            className="min-h-[42px] px-2.5 border border-champagne bg-white text-obsidian font-ui text-[10px] uppercase tracking-wider inline-flex items-center gap-1 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-champagne" /> Try On
          </button>
        )}
        <button
          type="button"
          disabled={!canBuy || submitting}
          onClick={() => handleAddToBag(false)}
          className="btn-primary flex-1 min-h-[42px] py-2.5 px-2.5 text-[10px] sm:text-[11px] tracking-[0.14em]"
        >
          {submitting ? "Adding..." : canBuy ? t("add_to_bag") : t("out_of_stock")}
        </button>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noreferrer"
          aria-label="Order via WhatsApp"
          onClick={() =>
            trackAnalyticsEvent("whatsapp_click", {
              product_id: product.id,
              metadata: { sku: selectedVariant?.sku, quantity },
            })
          }
          className="w-[42px] h-[42px] border border-obsidian bg-white flex items-center justify-center text-obsidian shrink-0"
        >
          <MessageCircle className="w-4 h-4" />
        </a>
      </div>

      {/* Size Chart Modal */}
      {sizeChartOpen && product.size_chart && (
        <div
          className="fixed inset-0 z-50 bg-obsidian/55 flex items-center justify-center p-4"
          onClick={() => setSizeChartOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-ivory border border-champagne max-w-xl w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-champagne/30 pb-3">
              <div>
                <h3 className="font-display text-2xl text-obsidian">{product.size_chart.name}</h3>
                <p className="text-xs text-muted uppercase font-ui">Unit: {product.size_chart.unit}</p>
              </div>
              <button type="button" onClick={() => setSizeChartOpen(false)} aria-label="Close size chart">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-champagne/40 font-ui uppercase text-muted">
                    {product.size_chart.columns.map((col: string) => (
                      <th key={col} className="py-2 px-3">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {product.size_chart.rows.map((row: string[], i: number) => (
                    <tr key={i} className="border-b border-beige/60">
                      {row.map((cell, j) => (
                        <td key={j} className="py-2 px-3 text-ink">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {product.size_chart.notes && (
              <p className="text-xs text-muted">{product.size_chart.notes}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
