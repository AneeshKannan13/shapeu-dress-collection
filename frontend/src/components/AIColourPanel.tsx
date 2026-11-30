"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Sparkles } from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/api";

interface AIColourPanelProps {
  productId: string;
  ai: {
    dominant_colour_name: string;
    dominant_hex: string;
    colour_temperature: string;
    palette: { name: string; hex: string; share: number; temperature: string }[];
    recommended_undertones: string[];
    skin_tone_guidance: Record<string, { label: string; guidance: string }>;
    contrast_tags: string[];
    styling_explanation: string;
    jewellery_colours: string[];
    footwear_colours: string[];
    accessory_colours: string[];
    suggested_occasions: string[];
    personal_recommendation?: {
      badge: string;
      recommendation_label: string;
      contrast_type: string;
      reason: string;
    } | null;
    guidance_note?: string;
  };
}

const SKIN_DEPTHS = ["Fair", "Light", "Medium", "Tan", "Deep", "Very Deep"];

export function AIColourPanel({ productId, ai }: AIColourPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [selectedDepth, setSelectedDepth] = useState<string>("Medium");

  const toggleOpen = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) {
      trackAnalyticsEvent("ai_rec_click", { product_id: productId });
    }
  };

  return (
    <section
      aria-label="SHAPE U Colour Intelligence"
      className="border border-champagne/50 bg-white"
    >
      <button
        type="button"
        onClick={toggleOpen}
        className="w-full px-6 py-4 flex items-center justify-between text-left border-b border-champagne/25 hover:bg-ivory/60 transition-colors"
      >
        <div className="flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-champagne" />
          <div>
            <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
              SHAPE U Colour Intelligence
            </p>
            <h3 className="font-display text-2xl text-obsidian">
              Garment Palette &amp; Styling Guidance
            </h3>
          </div>
        </div>
        <ChevronDown
          className={`w-5 h-5 text-muted transition-transform duration-300 ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Animation 3: AI Colour Discovery sequential swatch & recommendation reveal */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="p-6 space-y-6">
              {/* Personalised Match Banner when Customer Colour Profile exists */}
              {ai.personal_recommendation ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.25, duration: 0.35 }}
                  className="bg-ivory border border-champagne p-4 space-y-1"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-obsidian text-ivory font-ui text-[10px] uppercase tracking-[0.18em] px-2.5 py-1">
                      {ai.personal_recommendation.badge}
                    </span>
                    <span className="text-xs font-ui text-champagne uppercase tracking-wider">
                      {ai.personal_recommendation.recommendation_label}
                    </span>
                  </div>
                  <p className="text-sm text-ink pt-1">{ai.personal_recommendation.reason}</p>
                </motion.div>
              ) : (
                <div className="bg-ivory/80 border border-beige p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-muted">
                    Want personalised colour harmony notes tailored to your undertone and contrast style?
                  </p>
                  <Link
                    href="/colour-studio"
                    className="font-ui text-[11px] uppercase tracking-[0.16em] text-obsidian border-b border-champagne pb-0.5 shrink-0"
                  >
                    Open AI Colour Studio
                  </Link>
                </div>
              )}

              {/* Sequential Garment Palette Swatches */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-ui uppercase tracking-[0.16em] text-muted">
                    AI-Detected Garment Palette
                  </p>
                  <span className="text-xs font-ui capitalize text-ink">
                    Tone: {ai.colour_temperature}
                  </span>
                </div>

                <div className="flex flex-wrap gap-3">
                  {(ai.palette || []).map((swatch, idx) => (
                    <motion.div
                      key={`${swatch.hex}-${idx}`}
                      initial={{ opacity: 0, y: 10, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ delay: idx * 0.1, duration: 0.35 }}
                      className="flex items-center gap-2.5 border border-beige bg-ivory/40 px-3 py-2"
                    >
                      <span
                        className="w-6 h-6 border border-obsidian/15 shrink-0"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <div>
                        <p className="text-xs font-medium text-ink">{swatch.name}</p>
                        <p className="text-[10px] font-ui text-muted uppercase">
                          {idx === 0 ? "Dominant" : "Secondary"} · {swatch.hex}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Undertones & Editorial Explanation */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.3, duration: 0.4 }}
                className="space-y-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-ui uppercase tracking-[0.14em] text-muted">
                    Recommended Undertones:
                  </span>
                  {(ai.recommended_undertones || []).map((ut) => (
                    <span
                      key={ut}
                      className="text-xs font-ui border border-champagne/60 px-2.5 py-0.5 text-ink bg-ivory"
                    >
                      {ut}
                    </span>
                  ))}
                </div>
                <p className="text-sm text-ink leading-relaxed font-sans">
                  {ai.styling_explanation}
                </p>
              </motion.div>

              {/* Inclusive Styling Guidance Across All 6 Skin Tone Depths */}
              <div className="space-y-3 pt-3 border-t border-beige">
                <p className="text-xs font-ui uppercase tracking-[0.16em] text-muted">
                  Explore Styling Across Skin Tone Depths
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SKIN_DEPTHS.map((depth) => (
                    <button
                      key={depth}
                      type="button"
                      onClick={() => setSelectedDepth(depth)}
                      className={`px-3 py-1.5 text-xs font-ui border transition-colors ${
                        selectedDepth === depth
                          ? "bg-obsidian text-ivory border-obsidian"
                          : "bg-white text-ink border-beige hover:border-champagne"
                      }`}
                    >
                      {depth}
                    </button>
                  ))}
                </div>
                {ai.skin_tone_guidance?.[selectedDepth] && (
                  <div className="bg-ivory p-3.5 border-l-2 border-champagne text-sm space-y-1">
                    <p className="font-ui text-[11px] uppercase tracking-[0.14em] text-champagne">
                      {ai.skin_tone_guidance[selectedDepth].label}
                    </p>
                    <p className="text-ink leading-relaxed">
                      {ai.skin_tone_guidance[selectedDepth].guidance}
                    </p>
                  </div>
                )}
              </div>

              {/* Matching Styling Matrix */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-beige text-xs">
                <div>
                  <p className="font-ui uppercase tracking-[0.14em] text-muted mb-1">
                    Matching Jewellery
                  </p>
                  <p className="text-ink">{(ai.jewellery_colours || []).join(" · ")}</p>
                </div>
                <div>
                  <p className="font-ui uppercase tracking-[0.14em] text-muted mb-1">
                    Matching Footwear
                  </p>
                  <p className="text-ink">{(ai.footwear_colours || []).join(" · ")}</p>
                </div>
                <div>
                  <p className="font-ui uppercase tracking-[0.14em] text-muted mb-1">
                    Accessory Accents
                  </p>
                  <p className="text-ink">{(ai.accessory_colours || []).join(" · ")}</p>
                </div>
                <div>
                  <p className="font-ui uppercase tracking-[0.14em] text-muted mb-1">
                    Suggested Occasions
                  </p>
                  <p className="text-ink">{(ai.suggested_occasions || []).join(" · ")}</p>
                </div>
              </div>

              <p className="text-[11px] text-muted italic pt-2 border-t border-beige/60">
                {ai.guidance_note ||
                  "Recommendations are optional fashion styling guidance. Wear any colour that makes you feel confident."}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
