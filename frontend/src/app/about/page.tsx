"use client";

import React from "react";
import Link from "next/link";
import { useStore } from "@/context/StoreContext";

export default function AboutPage() {
  const { settings } = useStore();
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div className="border-b border-champagne/30 pb-6 space-y-3">
        <p className="font-ui text-[11px] uppercase tracking-[0.24em] text-champagne">
          Our Story · SHAPE U
        </p>
        <h1 className="font-display text-5xl sm:text-6xl text-obsidian">
          Elegance in Every Outfit
        </h1>
        <p className="font-editorial italic text-xl text-muted">
          Your Style. Your Statement.
        </p>
      </div>

      <div className="bg-white border border-beige p-8 space-y-5 text-base text-ink leading-relaxed">
        <p>{settings.about_text}</p>
        <p className="text-sm text-muted">
          Combined with SHAPE U Colour Intelligence, every garment is analysed in perceptual colour space
          to offer inclusive, optional styling inspiration tailored to diverse Indian skin tones and undertones.
        </p>
        <div className="pt-4 flex flex-wrap gap-4">
          <Link href="/shop" className="btn-primary">Explore Collection</Link>
          <Link href="/colour-studio" className="btn-outline">Visit AI Colour Studio</Link>
        </div>
      </div>
    </div>
  );
}
