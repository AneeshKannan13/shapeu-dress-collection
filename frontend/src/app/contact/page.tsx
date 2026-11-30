"use client";

import React from "react";
import { Instagram, MessageCircle } from "lucide-react";
import { useStore } from "@/context/StoreContext";

export default function ContactPage() {
  const { settings } = useStore();
  const waDigits = String(settings.whatsapp_number || "+917708970473").replace(/[^\d]/g, "");

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div className="border-b border-champagne/30 pb-6 space-y-2">
        <p className="font-ui text-[11px] uppercase tracking-[0.24em] text-champagne">
          Customer Concierge
        </p>
        <h1 className="font-display text-5xl text-obsidian">Contact SHAPE U</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-champagne/40 p-7 space-y-4">
          <MessageCircle className="w-6 h-6 text-champagne" />
          <h2 className="font-display text-3xl text-obsidian">Business WhatsApp</h2>
          <p className="text-sm text-muted">
            Direct sizing assistance, WhatsApp ordering, and order updates.
          </p>
          <p className="font-ui text-base font-semibold text-obsidian">
            {settings.whatsapp_number || "+91 7708970473"}
          </p>
          <a
            href={`https://wa.me/${waDigits}`}
            target="_blank"
            rel="noreferrer"
            className="btn-primary"
          >
            Message on WhatsApp
          </a>
        </div>

        <div className="bg-white border border-beige p-7 space-y-4">
          <Instagram className="w-6 h-6 text-champagne" />
          <h2 className="font-display text-3xl text-obsidian">Instagram</h2>
          <p className="text-sm text-muted">
            New collection launches, styling lookbooks, and festive edits.
          </p>
          <p className="font-ui text-base font-semibold text-obsidian">@the_shapeu</p>
          <a
            href={settings.instagram_url || "https://www.instagram.com/the_shapeu/"}
            target="_blank"
            rel="noreferrer"
            className="btn-outline"
          >
            Visit @the_shapeu
          </a>
        </div>
      </div>

      {(settings.support_email || settings.store_address) && (
        <div className="bg-white border border-beige p-6 text-sm space-y-1">
          {settings.support_email && <p>Email: {settings.support_email}</p>}
          {settings.store_address && <p>Atelier Address: {settings.store_address}</p>}
        </div>
      )}
    </div>
  );
}
