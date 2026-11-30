"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Lock, MessageCircle } from "lucide-react";
import { apiFetch, formatINR, trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

export default function CheckoutPage() {
  const { user, cart, refreshCart, settings } = useStore();
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [form, setForm] = useState({
    customer_name: "",
    customer_phone: "",
    email: "",
    line1: "",
    line2: "",
    landmark: "",
    city: "",
    state: "Tamil Nadu",
    pin_code: "",
    delivery_instructions: "",
    payment_method: "razorpay",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<any | null>(null);
  const [pendingRazorpay, setPendingRazorpay] = useState<any | null>(null);

  useEffect(() => {
    trackAnalyticsEvent("checkout_start");
    if (user) {
      setForm((prev) => ({
        ...prev,
        customer_name: prev.customer_name || user.full_name || "",
        customer_phone: prev.customer_phone || user.phone || "",
        email: prev.email || user.email || "",
      }));
      apiFetch<any[]>("/auth/addresses")
        .then((list) => {
          setSavedAddresses(list);
          const def = list.find((a) => a.is_default) || list[0];
          if (def) {
            setForm((prev) => ({
              ...prev,
              customer_name: def.recipient_name,
              customer_phone: def.phone,
              line1: def.line1,
              line2: def.line2 || "",
              landmark: def.landmark || "",
              city: def.city,
              state: def.state,
              pin_code: def.pin_code,
            }));
          }
        })
        .catch(() => {});
    }
  }, [user]);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const idempotencyKey = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await apiFetch<any>("/checkout", {
        method: "POST",
        body: JSON.stringify({
          customer_name: form.customer_name,
          customer_phone: form.customer_phone,
          email: form.email,
          shipping_address: {
            line1: form.line1,
            line2: form.line2 || null,
            landmark: form.landmark || null,
            city: form.city,
            state: form.state,
            pin_code: form.pin_code,
            country: "India",
          },
          delivery_instructions: form.delivery_instructions || null,
          payment_method: form.payment_method,
          idempotency_key: idempotencyKey,
        }),
      });
      await refreshCart();

      if (form.payment_method === "razorpay" && res.razorpay) {
        setPendingRazorpay({ order: res.order, razorpay: res.razorpay });
      } else {
        setConfirmedOrder(res.order);
      }
    } catch (err: any) {
      setError(err.message || "Checkout failed. Please review your details and stock availability.");
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    const waDigits = String(settings.whatsapp_number || "+917708970473").replace(/[^\d]/g, "");
    const waText = encodeURIComponent(
      `Hello SHAPE U, I placed order ${confirmedOrder.order_number} (Total: ${formatINR(
        confirmedOrder.total_paise
      )}). Please assist me with confirmation.`
    );
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <div className="bg-white border border-champagne p-8 space-y-6 text-center">
          <CheckCircle2 className="w-12 h-12 text-champagne mx-auto" />
          <div className="space-y-2">
            <p className="font-ui text-xs uppercase tracking-[0.2em] text-champagne">Order Received</p>
            <h1 className="font-display text-4xl text-obsidian">Thank You, {confirmedOrder.customer_name}</h1>
            <p className="text-sm text-muted">
              Order Number: <strong className="text-obsidian">{confirmedOrder.order_number}</strong> · Status:{" "}
              <strong className="text-obsidian">{confirmedOrder.status}</strong>
            </p>
          </div>
          <div className="text-left border-t border-b border-beige py-4 text-sm space-y-2">
            {(confirmedOrder.items || []).map((it: any) => (
              <div key={it.id} className="flex justify-between">
                <span>
                  {it.product_name} ({it.colour_name}/{it.size}) × {it.quantity}
                </span>
                <span className="font-ui">{formatINR(it.line_total_paise)}</span>
              </div>
            ))}
            <div className="flex justify-between font-semibold pt-2 border-t border-beige">
              <span>Grand Total</span>
              <span className="font-ui">{formatINR(confirmedOrder.total_paise)}</span>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href={`/track-order?order=${confirmedOrder.order_number}`} className="btn-primary">
              Track Order
            </Link>
            {confirmedOrder.payment_method === "whatsapp" && (
              <a
                href={`https://wa.me/${waDigits}?text=${waText}`}
                target="_blank"
                rel="noreferrer"
                className="btn-outline"
              >
                <MessageCircle className="w-4 h-4" /> Continue on WhatsApp
              </a>
            )}
            <Link href="/shop" className="btn-outline">
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (pendingRazorpay) {
    const { order, razorpay } = pendingRazorpay;
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white border border-champagne p-8 space-y-5">
          <div className="flex items-center gap-2 text-champagne font-ui text-xs uppercase tracking-widest">
            <Lock className="w-4 h-4" /> Razorpay Payment ({razorpay.mode.toUpperCase()} MODE)
          </div>
          <h1 className="font-display text-3xl text-obsidian">Complete Payment for {order.order_number}</h1>
          <p className="text-sm text-muted">
            Gateway Order ID: <code className="text-obsidian">{razorpay.order_id}</code> · Amount:{" "}
            <strong className="text-obsidian">{formatINR(razorpay.amount_paise)}</strong>
          </p>
          <p className="text-xs text-muted leading-relaxed bg-ivory border border-beige p-4">
            Supports UPI, Debit/Credit Cards, and Net Banking via Razorpay. No raw card details are ever handled or stored by SHAPE U. Payment confirmation requires a valid backend-signed HMAC verification or Razorpay webhook. Configure live merchant keys in server environment variables for production transactions.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href={`/track-order?order=${order.order_number}`} className="btn-primary">
              View Order Status
            </Link>
            <Link href="/shop" className="btn-outline">
              Return to Store
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="border-b border-champagne/30 pb-5 mb-8">
        <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">Secure Checkout</p>
        <h1 className="font-display text-4xl sm:text-5xl text-obsidian mt-1">Delivery &amp; Payment</h1>
        {!user && (
          <p className="text-xs text-muted mt-2">
            Checking out as a guest.{" "}
            <Link href="/account" className="underline text-obsidian">
              Sign in
            </Link>{" "}
            to use saved addresses.
          </p>
        )}
      </div>

      {error && (
        <div className="mb-6 bg-dustyrose/25 border border-dustyrose px-4 py-3 text-xs text-obsidian">
          {error}
        </div>
      )}

      <form onSubmit={handleCheckout} className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-8">
          {/* Saved Address Quick-Fill */}
          {savedAddresses.length > 0 && (
            <div className="bg-white border border-beige p-5 space-y-3">
              <p className="font-ui text-xs uppercase tracking-[0.16em] text-muted">Saved Addresses</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        customer_name: addr.recipient_name,
                        customer_phone: addr.phone,
                        line1: addr.line1,
                        line2: addr.line2 || "",
                        landmark: addr.landmark || "",
                        city: addr.city,
                        state: addr.state,
                        pin_code: addr.pin_code,
                      }))
                    }
                    className="text-left p-3 border border-beige hover:border-champagne text-xs space-y-0.5 bg-ivory/50"
                  >
                    <p className="font-semibold text-obsidian">{addr.label} · {addr.recipient_name}</p>
                    <p className="text-muted">{addr.line1}, {addr.city} – {addr.pin_code}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Customer & Shipping Fields */}
          <div className="bg-white border border-beige p-6 space-y-4">
            <h2 className="font-display text-2xl text-obsidian border-b border-beige pb-2">
              1. Customer &amp; Delivery Address
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">Full Name *</label>
                <input
                  required
                  value={form.customer_name}
                  onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                  className="input-editorial"
                />
              </div>
              <div>
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">Mobile Number *</label>
                <input
                  required
                  value={form.customer_phone}
                  onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
                  placeholder="+91"
                  className="input-editorial"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">Email *</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="input-editorial"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">Street Address *</label>
                <input
                  required
                  value={form.line1}
                  onChange={(e) => setForm({ ...form, line1: e.target.value })}
                  placeholder="Door No., Building, Street"
                  className="input-editorial"
                />
              </div>
              <div>
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">Area / Line 2</label>
                <input
                  value={form.line2}
                  onChange={(e) => setForm({ ...form, line2: e.target.value })}
                  className="input-editorial"
                />
              </div>
              <div>
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">Landmark</label>
                <input
                  value={form.landmark}
                  onChange={(e) => setForm({ ...form, landmark: e.target.value })}
                  className="input-editorial"
                />
              </div>
              <div>
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">City *</label>
                <input
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="input-editorial"
                />
              </div>
              <div>
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">State *</label>
                <input
                  required
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="input-editorial"
                />
              </div>
              <div>
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">PIN Code *</label>
                <input
                  required
                  value={form.pin_code}
                  onChange={(e) => setForm({ ...form, pin_code: e.target.value })}
                  placeholder="6-digit PIN"
                  className="input-editorial"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-ui uppercase tracking-wider text-muted mb-1">
                  Delivery Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={form.delivery_instructions}
                  onChange={(e) => setForm({ ...form, delivery_instructions: e.target.value })}
                  className="input-editorial"
                />
              </div>
            </div>
          </div>

          {/* Payment Options */}
          <div className="bg-white border border-beige p-6 space-y-4">
            <h2 className="font-display text-2xl text-obsidian border-b border-beige pb-2">
              2. Payment Method
            </h2>
            <div className="space-y-3">
              {[
                {
                  id: "razorpay",
                  title: "UPI, Debit / Credit Cards & Net Banking (Razorpay)",
                  desc: "Encrypted payment gateway with server-side signature verification.",
                },
                ...(settings.cod_enabled !== false
                  ? [
                      {
                        id: "cod",
                        title: "Cash on Delivery (COD)",
                        desc: "Pay in cash or UPI upon delivery where available.",
                      },
                    ]
                  : []),
                {
                  id: "whatsapp",
                  title: "WhatsApp-Assisted Ordering",
                  desc: "Reserve your order and finalize payment directly with SHAPE U on WhatsApp.",
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-3 p-4 border cursor-pointer ${
                    form.payment_method === opt.id
                      ? "border-obsidian bg-ivory"
                      : "border-beige bg-white hover:border-champagne"
                  }`}
                >
                  <input
                    type="radio"
                    name="payment_method"
                    checked={form.payment_method === opt.id}
                    onChange={() => setForm({ ...form, payment_method: opt.id })}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm font-medium text-obsidian">{opt.title}</p>
                    <p className="text-xs text-muted mt-0.5">{opt.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right Summary */}
        <aside className="lg:col-span-5 bg-white border border-champagne/40 p-6 h-fit space-y-5">
          <h2 className="font-display text-2xl text-obsidian border-b border-champagne/30 pb-3">
            Bag Summary ({cart?.item_count || 0} items)
          </h2>
          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {(cart?.items || []).map((it) => (
              <div key={it.id} className="flex justify-between text-xs border-b border-beige/60 pb-2">
                <div>
                  <p className="font-medium text-obsidian">{it.product_name}</p>
                  <p className="text-muted">
                    {it.colour_name} / {it.size} × {it.quantity}
                  </p>
                </div>
                <span className="font-ui">{formatINR(it.line_total_paise)}</span>
              </div>
            ))}
          </div>

          <dl className="space-y-2 text-sm pt-2">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-ui">{formatINR(cart?.subtotal_paise || 0)}</dd>
            </div>
            {(cart?.discount_paise || 0) > 0 && (
              <div className="flex justify-between text-champagne">
                <dt>Coupon Discount</dt>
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
              <dt className="text-muted">Tax (GST)</dt>
              <dd className="font-ui">{formatINR(cart?.tax_paise || 0)}</dd>
            </div>
            <div className="flex justify-between border-t border-champagne/40 pt-3 font-semibold text-base text-obsidian">
              <dt>Grand Total</dt>
              <dd className="font-ui">{formatINR(cart?.total_paise || 0)}</dd>
            </div>
          </dl>

          <button
            type="submit"
            disabled={submitting || !cart?.can_checkout}
            className="btn-primary w-full"
          >
            {submitting ? "Placing Order..." : "Place Order"}
          </button>
        </aside>
      </form>
    </div>
  );
}
