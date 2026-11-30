"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Sparkles } from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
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
  const { lang } = useStore();
  const isTa = lang === "ta";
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
      className={`border border-champagne/50 bg-white ${isTa ? "font-tamil" : ""}`}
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
              {isTa ? "SHAPE U AI நிற ஆலோசனை" : "SHAPE U Colour Intelligence"}
            </p>
            <h3
              className={
                isTa
                  ? "text-lg sm:text-xl font-semibold text-obsidian"
                  : "font-display text-2xl text-obsidian"
              }
            >
              {isTa
                ? "இந்த உடைக்கான நிறப் பொருத்தம் & ஸ்டைலிங் வழிகாட்டி"
                : "Garment Palette & Styling Guidance"}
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
              {/* Personalised Match Banner */}
              {ai.personal_recommendation ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.35 }}
                  className="bg-ivory border border-champagne p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-obsidian text-ivory font-ui text-[10px] uppercase tracking-[0.16em] px-2.5 py-1">
                      {isTa ? "உங்கள் நிறப் பொருத்தம்" : ai.personal_recommendation.badge}
                    </span>
                    <span className="text-xs text-champagne font-semibold">
                      {isTa
                        ? RECOMMENDATION_LABEL_TA[ai.personal_recommendation.recommendation_label] ||
                          ai.personal_recommendation.recommendation_label
                        : ai.personal_recommendation.recommendation_label}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-ink pt-1 leading-relaxed">
                    {isTa ? (
                      <>
                        உங்கள் நிறத் தேர்வுக்கு{" "}
                        <strong>{translateColourNameTa(ai.dominant_colour_name)}</strong> ஒரு{" "}
                        <strong>
                          {RECOMMENDATION_LABEL_TA[ai.personal_recommendation.recommendation_label] ||
                            "அழகான நிறச் சேர்க்கை"}
                        </strong>{" "}
                        ஆகும்.
                      </>
                    ) : (
                      ai.personal_recommendation.reason
                    )}
                  </p>
                </motion.div>
              ) : (
                <div className="bg-ivory/80 border border-beige p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-muted leading-relaxed">
                    {isTa
                      ? "உங்கள் சரும நிறத்திற்குப் பொருந்தும் ஆடை நிறங்களை அறிந்துகொள்ள AI நிற ஆலோசனை மையத்தைப் பயன்படுத்துங்கள்."
                      : "Want personalised colour harmony notes tailored to your undertone and contrast style?"}
                  </p>
                  <Link
                    href="/colour-studio"
                    className="font-ui text-[11px] uppercase tracking-[0.14em] text-obsidian border-b border-champagne pb-0.5 shrink-0 font-semibold"
                  >
                    {isTa ? "AI நிற மையம் திற →" : "Open AI Colour Studio"}
                  </Link>
                </div>
              )}

              {/* Sequential Garment Palette Swatches */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-ui uppercase tracking-[0.14em] text-muted">
                    {isTa ? "AI கண்டறிந்த உடை நிறங்கள்" : "AI-Detected Garment Palette"}
                  </p>
                  <span className="text-xs font-ui capitalize text-ink">
                    {isTa
                      ? TEMPERATURE_TA[ai.colour_temperature] || ai.colour_temperature
                      : `Tone: ${ai.colour_temperature}`}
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
                          {isTa ? translateColourNameTa(swatch.name) : swatch.name}
                        </p>
                        <p className="text-[10px] font-ui text-muted uppercase">
                          {idx === 0
                            ? isTa
                              ? "முதன்மை நிறம்"
                              : "Dominant"
                            : isTa
                            ? "துணை நிறம்"
                            : "Secondary"}{" "}
                          · {swatch.hex}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Undertones & Explanation */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-ui uppercase tracking-[0.12em] text-muted">
                    {isTa ? "பரிந்துரைக்கப்படும் அண்டர்டோன்:" : "Recommended Undertones:"}
                  </span>
                  {(ai.recommended_undertones || []).map((ut) => (
                    <span
                      key={ut}
                      className="text-xs border border-champagne/60 px-2.5 py-0.5 text-ink bg-ivory"
                    >
                      {isTa ? UNDERTONE_TA[ut]?.labelTa || ut : ut}
                    </span>
                  ))}
                </div>
                <p className="text-sm text-ink leading-relaxed">
                  {isTa
                    ? buildTamilProductExplanation(
                        ai.dominant_colour_name,
                        ai.colour_temperature,
                        ai.recommended_undertones
                      )
                    : ai.styling_explanation}
                </p>
              </div>

              {/* Visual Demo Look Reference Card */}
              <div className="bg-ivory/70 border border-champagne/40 p-3.5 sm:p-4 flex flex-col sm:flex-row gap-4 items-start">
                <img
                  src={demoLook.image}
                  alt={isTa ? demoLook.outfitTitleTa : demoLook.outfitTitleEn}
                  loading="lazy"
                  className="w-full sm:w-28 aspect-[3/4] object-cover border border-beige shrink-0"
                />
                <div className="space-y-1.5 text-xs">
                  <p className="text-[11px] font-ui uppercase tracking-wider font-semibold text-champagne">
                    {isTa ? "உதாரண தோற்றப் படம்" : "Visual Styling Demo"}
                  </p>
                  <p className="text-sm font-semibold text-obsidian">
                    {isTa ? demoLook.outfitTitleTa : demoLook.outfitTitleEn}
                  </p>
                  <p className="text-ink leading-relaxed">
                    {isTa ? demoLook.explanationTa : demoLook.explanationEn}
                  </p>
                  <p className="text-muted">
                    <strong className="text-obsidian">
                      {isTa ? "நகை & காலணி குறிப்பு:" : "Jewellery & Footwear:"}
                    </strong>{" "}
                    {isTa ? demoLook.jewelleryTa : demoLook.jewelleryEn}
                  </p>
                  <Link
                    href="/colour-studio"
                    className="inline-block text-obsidian underline pt-1 font-medium"
                  >
                    {isTa ? "மேலும் உதாரண உடை படங்களைப் பார்க்க →" : "Explore all visual outfit demos →"}
                  </Link>
                </div>
              </div>

              {/* Inclusive Styling Guidance Across All 6 Skin Tone Depths */}
              <div className="space-y-3 pt-3 border-t border-beige">
                <p className="text-xs font-ui uppercase tracking-[0.14em] text-muted">
                  {isTa
                    ? "ஒவ்வொரு சரும நிறத்திலும் இந்த உடை எப்படித் தோன்றும்?"
                    : "Explore Styling Across Skin Tone Depths"}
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
                      {isTa ? SKIN_TONE_TA[depth]?.labelTa || depth : depth}
                    </button>
                  ))}
                </div>
                {depthInfo && (
                  <div className="bg-ivory p-3.5 border-l-2 border-champagne text-xs sm:text-sm space-y-1">
                    <p className="text-xs font-ui uppercase tracking-wider font-semibold text-champagne">
                      {isTa ? depthTa?.labelTa || depthInfo.label : depthInfo.label}
                    </p>
                    <p className="text-ink leading-relaxed">
                      {isTa ? depthTa?.guidanceTa || depthInfo.guidance : depthInfo.guidance}
                    </p>
                  </div>
                )}
              </div>

              {/* Matching Styling Matrix */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-beige text-xs">
                <div>
                  <p className="font-ui uppercase tracking-[0.12em] text-muted mb-1">
                    {isTa ? "பொருந்தும் நகைகள்" : "Matching Jewellery"}
                  </p>
                  <p className="text-ink">
                    {(ai.jewellery_colours || [])
                      .map((v) => (isTa ? translateTermTa(v) : v))
                      .join(" · ")}
                  </p>
                </div>
                <div>
                  <p className="font-ui uppercase tracking-[0.12em] text-muted mb-1">
                    {isTa ? "பொருந்தும் காலணிகள்" : "Matching Footwear"}
                  </p>
                  <p className="text-ink">
                    {(ai.footwear_colours || [])
                      .map((v) => (isTa ? translateTermTa(v) : v))
                      .join(" · ")}
                  </p>
                </div>
                <div>
                  <p className="font-ui uppercase tracking-[0.12em] text-muted mb-1">
                    {isTa ? "துணைப் பொருட்கள்" : "Accessory Accents"}
                  </p>
                  <p className="text-ink">
                    {(ai.accessory_colours || [])
                      .map((v) => (isTa ? translateTermTa(v) : v))
                      .join(" · ")}
                  </p>
                </div>
                <div>
                  <p className="font-ui uppercase tracking-[0.12em] text-muted mb-1">
                    {isTa ? "அணிய ஏற்ற நிகழ்ச்சிகள்" : "Suggested Occasions"}
                  </p>
                  <p className="text-ink">
                    {(ai.suggested_occasions || [])
                      .map((v) => (isTa ? translateTermTa(v) : v))
                      .join(" · ")}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-muted italic pt-2 border-t border-beige/60">
                {isTa
                  ? "இவை விருப்பமான ஃபேஷன் ஆலோசனைகள் மட்டுமே. உங்களுக்கு தன்னம்பிக்கை தரும் எந்த நிறத்தையும் மகிழ்ச்சியுடன் அணியலாம்."
                  : ai.guidance_note ||
                    "Recommendations are optional fashion styling guidance. Wear any colour that makes you feel confident."}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
