"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useStore } from "@/context/StoreContext";

const POLICY_MAP: Record<string, { title: string; settingKey: string }> = {
  shipping: { title: "Shipping Policy", settingKey: "shipping_policy" },
  returns: { title: "Return & Exchange Policy", settingKey: "return_policy" },
  privacy: { title: "Privacy Policy", settingKey: "privacy_policy" },
  terms: { title: "Terms & Conditions", settingKey: "terms_and_conditions" },
};

export default function PolicyPage() {
  const params = useParams();
  const type = String(params?.type || "privacy");
  const { settings } = useStore();
  const cfg = POLICY_MAP[type] || POLICY_MAP.privacy;

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <div className="border-b border-champagne/30 pb-4">
        <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">
          SHAPE U – Dress Collection
        </p>
        <h1 className="font-display text-4xl sm:text-5xl text-obsidian mt-1">{cfg.title}</h1>
      </div>
      <div className="bg-white border border-beige p-8 text-sm text-ink leading-relaxed whitespace-pre-line">
        {settings[cfg.settingKey] || "This policy is configurable from the SHAPE U Administrator Settings."}
      </div>
    </div>
  );
}
