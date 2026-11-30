"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch, formatINR } from "@/lib/api";

function TrackOrderContent() {
  const searchParams = useSearchParams();
  const [orderNumber, setOrderNumber] = useState(searchParams.get("order") || "");
  const [email, setEmail] = useState("");
  const [order, setOrder] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const lookup = async (ordNum: string, em?: string) => {
    if (!ordNum.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const qs = em ? `?email=${encodeURIComponent(em)}` : "";
      const data = await apiFetch(`/orders/track/${encodeURIComponent(ordNum.trim())}${qs}`);
      setOrder(data);
    } catch (err: any) {
      setOrder(null);
      setError(err.message || "Order not found.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initial = searchParams.get("order");
    if (initial) lookup(initial);
  }, [searchParams]);

  return (
    <div className="max-w-3xl mx-auto px-4 py-14 space-y-8">
      <div className="border-b border-champagne/30 pb-5">
        <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">Order Tracking</p>
        <h1 className="font-display text-4xl sm:text-5xl text-obsidian mt-1">Track Your SHAPE U Order</h1>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          lookup(orderNumber, email);
        }}
        className="bg-white border border-beige p-6 grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        <input
          required
          placeholder="Order Number (e.g. SHU-...)"
          value={orderNumber}
          onChange={(e) => setOrderNumber(e.target.value)}
          className="input-editorial"
        />
        <input
          type="email"
          placeholder="Email (optional)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="input-editorial"
        />
        <button type="submit" disabled={loading} className="btn-primary">
          {loading ? "Searching..." : "Track Order"}
        </button>
      </form>

      {error && <p className="text-xs text-red-700">{error}</p>}

      {order && (
        <div className="bg-white border border-champagne/50 p-6 space-y-5">
          <div className="flex flex-wrap justify-between gap-2 border-b border-beige pb-4">
            <div>
              <p className="font-ui text-xs uppercase text-muted">Order Number</p>
              <p className="font-display text-3xl text-obsidian">{order.order_number}</p>
            </div>
            <div className="text-right">
              <p className="font-ui text-xs uppercase text-muted">Status</p>
              <p className="font-ui text-sm font-semibold text-champagne uppercase tracking-wider">
                {order.status}
              </p>
            </div>
          </div>

          {order.shipments?.length > 0 && (
            <div className="bg-ivory border border-beige p-4 text-xs space-y-1">
              <p className="font-ui uppercase tracking-wider text-obsidian">Shipment Tracking</p>
              <p>Carrier: {order.shipments[0].carrier || "Assigned soon"}</p>
              <p>Tracking Number: {order.shipments[0].tracking_number || "Pending"}</p>
              {order.shipments[0].tracking_url && (
                <a
                  href={order.shipments[0].tracking_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-champagne underline"
                >
                  Open Carrier Tracking
                </a>
              )}
            </div>
          )}

          <div className="space-y-2 text-sm">
            {(order.items || []).map((it: any) => (
              <div key={it.id} className="flex justify-between border-b border-beige/60 pb-2">
                <span>
                  {it.product_name} ({it.colour_name}/{it.size}) × {it.quantity}
                </span>
                <span className="font-ui">{formatINR(it.line_total_paise)}</span>
              </div>
            ))}
            <div className="flex justify-between font-semibold pt-2">
              <span>Total</span>
              <span className="font-ui">{formatINR(order.total_paise)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense fallback={<div className="max-w-3xl mx-auto px-4 py-14 text-sm text-muted">Loading tracker...</div>}>
      <TrackOrderContent />
    </Suspense>
  );
}
