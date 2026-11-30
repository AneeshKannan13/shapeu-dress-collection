"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Sparkles } from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/api";
import {
  RECOMMENDATION_LABEL_TA,
  SKIN_TONE_TA,
  TEMPERATURE_TA,
  UNDERTONE_TA,
  buildTamilProductExplanation,
  buildTamilSkinDepthGuidance,
  getDemoLookForProduct,
  translateColourNameTa,
  translateTermTa,
} from "@/lib/colourTamil";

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

  const demoLook = getDemoLookForProduct(
    ai.colour_temperature,
    ai.recommended_undertones,
    ai.dominant_colour_name
  );

  const depthInfo = ai.skin_tone_guidance?.[selectedDepth];
  const depthTa = depthInfo
    ? buildTamilSkinDepthGuidance(selectedDepth, ai.dominant_colour_name, depthInfo.label)
    : null;

  return (
    <section
      aria-label="SHAPE U Colour Intelligence"
      className="border border-champagne/50 bg-white font-tamil"
    >
      <button
        type="button"
        onClick={toggleOpen}
        className="w-full px-5 sm:px-6 py-4 flex items-center justify-between text-left border-b border-champagne/25 hover:bg-ivory/60 transition-colors"
      >
        <div className="flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-champagne shrink-0" />
          <div>
            <p className="font-ui text-[10px] uppercase tracking-[0.2em] text-champagne">
              SHAPE U AI நிற ஆலோசனை · Colour Intelligence
            </p>
            <h3 className="text-lg sm:text-xl font-semibold text-obsidian">
              இந்த உடைக்கான நிறப் பொருத்தம் &amp; ஸ்டைலிங் வழிகாட்டி
            </h3>
          </div>
        </div>
        <ChevronDown
          className={`w-5 h-5 text-muted transition-transform duration-300 shrink-0 ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="p-5 sm:p-6 space-y-6">
              {/* Personalised Match Banner when Customer Colour Profile exists */}
              {ai.personal_recommendation ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.35 }}
                  className="bg-ivory border border-champagne p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-obsidian text-ivory text-[11px] px-2.5 py-1 font-medium">
                      உங்கள் நிறப் பொருத்தம் · {ai.personal_recommendation.badge}
                    </span>
                    <span className="text-xs text-champagne font-semibold">
                      {RECOMMENDATION_LABEL_TA[ai.personal_recommendation.recommendation_label] ||
                        ai.personal_recommendation.recommendation_label}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-ink pt-1 leading-relaxed">
                    உங்கள் நிறத் தேர்வுக்கு{" "}
                    <strong>{translateColourNameTa(ai.dominant_colour_name)}</strong> ஒரு{" "}
                    <strong>
                      {RECOMMENDATION_LABEL_TA[ai.personal_recommendation.recommendation_label] ||
                        "அழகான நிறச் சேர்க்கை"}
                    </strong>{" "}
                    ஆகும்.
                  </p>
                  <p className="text-[11px] text-muted font-sans">
                    {ai.personal_recommendation.reason}
                  </p>
                </motion.div>
              ) : (
                <div className="bg-ivory/80 border border-beige p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-ink leading-relaxed">
                    உங்கள் சரும நிறத்திற்குப் பொருந்தும் ஆடை நிறங்களை அறிந்துகொள்ள AI நிற ஆலோசனை மையத்தைப் பயன்படுத்துங்கள்.
                  </p>
                  <Link
                    href="/colour-studio"
                    className="text-xs font-semibold text-obsidian border-b border-champagne pb-0.5 shrink-0"
                  >
                    AI நிற மையம் திற →
                  </Link>
                </div>
              )}

              {/* Sequential Garment Palette Swatches */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-obsidian">
                    AI கண்டறிந்த உடை நிறங்கள் (Garment Palette)
                  </p>
                  <span className="text-xs text-champagne font-medium">
                    {TEMPERATURE_TA[ai.colour_temperature] || ai.colour_temperature}
                  </span>
                </div>

                <div className="flex flex-wrap gap-3">
                  {(ai.palette || []).map((swatch, idx) => (
                    <motion.div
                      key={`${swatch.hex}-${idx}`}
                      initial={{ opacity: 0, y: 10, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ delay: idx * 0.08, duration: 0.3 }}
                      className="flex items-center gap-2.5 border border-beige bg-ivory/40 px-3 py-2"
                    >
                      <span
                        className="w-6 h-6 border border-obsidian/15 shrink-0"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <div>
                        <p className="text-xs font-semibold text-ink">
                          {translateColourNameTa(swatch.name)}
                        </p>
                        <p className="text-[10px] font-ui text-muted">
                          {idx === 0 ? "முதன்மை நிறம்" : "துணை நிறம்"} · {swatch.name}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Undertones & Tamil Explanation */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-muted">
                    பரிந்துரைக்கப்படும் அண்டர்டோன்:
                  </span>
                  {(ai.recommended_undertones || []).map((ut) => (
                    <span
                      key={ut}
                      className="text-xs border border-champagne/60 px-2.5 py-0.5 text-ink bg-ivory"
                    >
                      {UNDERTONE_TA[ut]?.labelTa || ut} ({ut})
                    </span>
                  ))}
                </div>
                <p className="text-sm text-ink leading-relaxed">
                  {buildTamilProductExplanation(
                    ai.dominant_colour_name,
                    ai.colour_temperature,
                    ai.recommended_undertones
                  )}
                </p>
                <p className="text-xs text-muted font-sans leading-relaxed">
                  {ai.styling_explanation}
                </p>
              </div>

              {/* Visual Demo Look Reference Card so users easily visualize pairing */}
              <div className="bg-ivory/70 border border-champagne/40 p-3.5 sm:p-4 flex flex-col sm:flex-row gap-4 items-start">
                <img
                  src={demoLook.image}
                  alt={demoLook.outfitTitleTa}
                  loading="lazy"
                  className="w-full sm:w-28 aspect-[3/4] object-cover border border-beige shrink-0"
                />
                <div className="space-y-1.5 text-xs">
                  <p className="text-[11px] font-semibold text-champagne">
                    உதாரண தோற்றப் படம் · Visual Styling Demo
                  </p>
                  <p className="text-sm font-semibold text-obsidian">{demoLook.outfitTitleTa}</p>
                  <p className="text-ink leading-relaxed">{demoLook.explanationTa}</p>
                  <p className="text-muted">
                    <strong className="text-obsidian">நகை &amp; காலணி குறிப்பு:</strong>{" "}
                    {demoLook.jewelleryTa}
                  </p>
                  <Link
                    href="/colour-studio"
                    className="inline-block text-obsidian underline pt-1 font-medium"
                  >
                    மேலும் உதாரண உடை படங்களைப் பார்க்க →
                  </Link>
                </div>
              </div>

              {/* Inclusive Styling Guidance Across All 6 Skin Tone Depths (Tamil) */}
              <div className="space-y-3 pt-3 border-t border-beige">
                <p className="text-xs font-semibold text-obsidian">
                  ஒவ்வொரு சரும நிறத்திலும் இந்த உடை எப்படித் தோன்றும்? (தொட்டுப் பார்க்கவும்)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SKIN_DEPTHS.map((depth) => (
                    <button
                      key={depth}
                      type="button"
                      onClick={() => setSelectedDepth(depth)}
                      className={`px-3 py-1.5 text-xs border transition-colors ${
                        selectedDepth === depth
                          ? "bg-obsidian text-ivory border-obsidian"
                          : "bg-white text-ink border-beige hover:border-champagne"
                      }`}
                    >
                      {SKIN_TONE_TA[depth]?.labelTa || depth}
                    </button>
                  ))}
                </div>
                {depthTa && depthInfo && (
                  <div className="bg-ivory p-3.5 border-l-2 border-champagne text-xs sm:text-sm space-y-1">
                    <p className="text-xs font-semibold text-champagne">
                      {depthTa.labelTa} ({depthInfo.label})
                    </p>
                    <p className="text-ink leading-relaxed">{depthTa.guidanceTa}</p>
                  </div>
                )}
              </div>

              {/* Matching Styling Matrix (Tamil) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-beige text-xs">
                <div>
                  <p className="font-semibold text-muted mb-1">பொருந்தும் நகைகள் (Jewellery)</p>
                  <p className="text-ink">
                    {(ai.jewellery_colours || []).map(translateTermTa).join(" · ")}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-muted mb-1">பொருந்தும் காலணிகள் (Footwear)</p>
                  <p className="text-ink">
                    {(ai.footwear_colours || []).map(translateTermTa).join(" · ")}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-muted mb-1">துணைப் பொருட்கள் (Accessories)</p>
                  <p className="text-ink">
                    {(ai.accessory_colours || []).map(translateTermTa).join(" · ")}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-muted mb-1">அணிய ஏற்ற நிகழ்ச்சிகள் (Occasions)</p>
                  <p className="text-ink">
                    {(ai.suggested_occasions || []).map(translateTermTa).join(" · ")}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-muted italic pt-2 border-t border-beige/60">
                இவை விருப்பமான ஃபேஷன் ஆலோசனைகள் மட்டுமே. உங்களுக்கு தன்னம்பிக்கை தரும் எந்த நிறத்தையும் மகிழ்ச்சியுடன் அணியலாம்.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
