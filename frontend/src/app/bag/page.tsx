"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bookmark, Trash2 } from "lucide-react";
import { apiFetch, formatINR } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

export default function ShoppingBagPage() {
  const { cart, refreshCart } = useStore();
  const [couponCode, setCouponCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const updateQty = async (itemId: string, qty: number) => {
    setBusyId(itemId);
    setMessage(null);
    try {
      await apiFetch(`/cart/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity: qty }),
      });
      await refreshCart();
    } catch (err: any) {
      setMessage(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const toggleSaveForLater = async (itemId: string, saved: boolean) => {
    setBusyId(itemId);
    try {
      await apiFetch(`/cart/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ saved_for_later: saved }),
      });
      await refreshCart();
    } catch (err: any) {
      setMessage(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const removeItem = async (itemId: string) => {
    setBusyId(itemId);
    try {
      await apiFetch(`/cart/items/${itemId}`, { method: "DELETE" });
      await refreshCart();
    } finally {
      setBusyId(null);
    }
  };

  const applyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch("/cart/coupon", {
        method: "POST",
        body: JSON.stringify({ code: couponCode }),
      });
      setCouponCode("");
      await refreshCart();
      setMessage("Coupon applied.");
    } catch (err: any) {
      setMessage(err.message || "Invalid coupon.");
    }
  };

  const removeCoupon = async () => {
    await apiFetch("/cart/coupon", { method: "DELETE" });
    await refreshCart();
  };

  const items = cart?.items || [];
  const saved = cart?.saved_for_later || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="border-b border-champagne/30 pb-5">
        <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">SHAPE U Atelier</p>
        <h1 className="font-display text-4xl sm:text-5xl text-obsidian mt-1">Shopping Bag</h1>
      </div>

      {message && (
        <div className="bg-beige/60 border border-champagne/50 px-4 py-3 text-xs font-ui text-obsidian">
          {message}
        </div>
      )}

      {cart?.stock_issues && cart.stock_issues.length > 0 && (
        <div className="bg-dustyrose/20 border border-dustyrose px-4 py-3 text-xs space-y-1">
          <p className="font-semibold text-obsidian">Stock notice before checkout:</p>
          {cart.stock_issues.map((issue, idx) => (
            <p key={idx}>{issue}</p>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white border border-beige p-12 text-center space-y-4">
          <h2 className="font-display text-3xl text-obsidian">Your bag is currently empty</h2>
          <p className="text-sm text-muted">Explore our latest kurtis, maxis, and coordinated sets.</p>
          <Link href="/shop" className="btn-primary">
            Explore Collection
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Bag Items */}
          <div className="lg:col-span-8 space-y-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-beige p-4 sm:p-5 flex flex-col sm:flex-row gap-5"
              >
                <Link
                  href={`/products/${item.product_slug}`}
                  className="w-28 aspect-[3/4] bg-ivory border border-beige shrink-0 overflow-hidden"
                >
                  <img
                    src={item.image_url || "/brand/shapeu-logo.webp"}
                    alt={item.product_name}
                    className="w-full h-full object-cover"
                  />
                </Link>

                <div className="flex-1 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <Link
                        href={`/products/${item.product_slug}`}
                        className="font-display text-2xl text-obsidian hover:text-champagne"
                      >
                        {item.product_name}
                      </Link>
                      <p className="text-xs text-muted font-ui mt-1">
                        Colour: {item.colour_name} · Size: {item.size} · SKU: {item.sku}
                      </p>
                      {!item.stock_sufficient && (
                        <p className="text-xs text-red-700 mt-1">
                          Only {item.available_stock} unit(s) currently available.
                        </p>
                      )}
                    </div>
                    <p className="font-ui text-base font-semibold text-obsidian shrink-0">
                      {formatINR(item.line_total_paise)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-beige/60">
                    <div className="flex items-center border border-beige">
                      <button
                        type="button"
                        disabled={busyId === item.id || item.quantity <= 1}
                        onClick={() => updateQty(item.id, item.quantity - 1)}
                        className="px-3 py-1 text-sm hover:bg-ivory disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="px-3.5 py-1 text-xs font-ui">{item.quantity}</span>
                      <button
                        type="button"
                        disabled={busyId === item.id || item.quantity >= item.available_stock}
                        onClick={() => updateQty(item.id, item.quantity + 1)}
                        className="px-3 py-1 text-sm hover:bg-ivory disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-4 text-xs font-ui uppercase tracking-wider">
                      <button
                        type="button"
                        onClick={() => toggleSaveForLater(item.id, true)}
                        className="inline-flex items-center gap-1 text-muted hover:text-obsidian"
                      >
                        <Bookmark className="w-3.5 h-3.5" /> Save for Later
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="inline-flex items-center gap-1 text-muted hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Summary Panel */}
          <aside className="lg:col-span-4 bg-white border border-champagne/40 p-6 h-fit space-y-5">
            <h2 className="font-display text-2xl text-obsidian border-b border-champagne/30 pb-3">
              Order Summary
            </h2>

            {/* Coupon Box */}
            <form onSubmit={applyCoupon} className="space-y-2">
              <label className="block font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
                Promotional Coupon
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="Enter code (e.g. SHAPEU10)"
                  className="input-editorial text-xs uppercase"
                />
                <button type="submit" className="btn-outline px-4 py-2 text-[11px] shrink-0">
                  Apply
                </button>
              </div>
              {cart?.coupon && (
                <div className="flex items-center justify-between text-xs bg-ivory border border-champagne/40 px-3 py-2">
                  <span>Applied: <strong>{cart.coupon.code}</strong></span>
                  <button type="button" onClick={removeCoupon} className="underline text-muted">
                    Remove
                  </button>
                </div>
              )}
            </form>

            <dl className="space-y-2.5 text-sm border-t border-beige pt-4">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd className="font-ui">{formatINR(cart?.subtotal_paise || 0)}</dd>
              </div>
              {(cart?.discount_paise || 0) > 0 && (
                <div className="flex justify-between text-champagne">
                  <dt>Discount</dt>
                  <dd className="font-ui">− {formatINR(cart?.discount_paise || 0)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">Shipping</dt>
                <dd className="font-ui">
                  {cart?.shipping_paise === 0 ? "Complimentary" : formatINR(cart?.shipping_paise || 0)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Estimated GST / Tax</dt>
                <dd className="font-ui">{formatINR(cart?.tax_paise || 0)}</dd>
              </div>
              <div className="flex justify-between border-t border-champagne/40 pt-3 text-base font-semibold text-obsidian">
                <dt>Total</dt>
                <dd className="font-ui">{formatINR(cart?.total_paise || 0)}</dd>
              </div>
            </dl>

            <Link
              href={cart?.can_checkout ? "/checkout" : "#"}
              aria-disabled={!cart?.can_checkout}
              className={`btn-primary w-full ${!cart?.can_checkout ? "opacity-45 pointer-events-none" : ""}`}
            >
              Proceed to Checkout
            </Link>
            <p className="text-[11px] text-muted text-center">
              Guest checkout available · Secure UPI, Card, Net Banking &amp; COD options.
            </p>
          </aside>
        </div>
      )}

      {/* Saved for Later */}
      {saved.length > 0 && (
        <section className="border-t border-champagne/30 pt-8 space-y-4">
          <h2 className="font-display text-3xl text-obsidian">Saved for Later ({saved.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {saved.map((item) => (
              <div key={item.id} className="bg-white border border-beige p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="font-display text-xl text-obsidian">{item.product_name}</p>
                  <p className="text-xs text-muted">
                    {item.colour_name} / {item.size} · {formatINR(item.unit_price_paise)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSaveForLater(item.id, false)}
                    className="btn-outline px-3 py-1.5 text-[10px]"
                  >
                    Move to Bag
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="text-xs text-muted hover:text-red-700 px-2"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
