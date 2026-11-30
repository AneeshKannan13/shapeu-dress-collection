"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Camera, Check, Palette, ShieldCheck, Sliders, Sparkles } from "lucide-react";
import { apiFetch, trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { ProductCard } from "@/components/ProductCard";

const SKIN_TONES = [
  { name: "Fair", swatch: "#F3E7DB", mst: 2 },
  { name: "Light", swatch: "#EADABA", mst: 4 },
  { name: "Medium", swatch: "#D7BD96", mst: 5 },
  { name: "Tan", swatch: "#A07E56", mst: 6 },
  { name: "Deep", swatch: "#604134", mst: 8 },
  { name: "Very Deep", swatch: "#3A312A", mst: 9 },
];

const UNDERTONES = ["Warm", "Cool", "Neutral", "Olive", "Unsure"];
const CONTRASTS = [
  { key: "Soft", desc: "Tonal, gentle transitions close to your natural depth." },
  { key: "Balanced", desc: "Poised contrast suitable for day-to-evening dressing." },
  { key: "Bold", desc: "Crisp, striking separation between garment and skin depth." },
];
const FAV_COLOURS = [
  "Soft Lavender",
  "Dusty Rose",
  "Emerald Green",
  "Terracotta",
  "Champagne Gold",
  "Burgundy",
  "Midnight Navy",
  "Mustard Yellow",
  "Sage Green",
  "Ivory",
];
const STYLES = ["Minimal Editorial", "Festive Traditional", "Contemporary Co-ords", "Flowing Maxis", "Everyday Cotton"];

export default function ColourStudioPage() {
  const { refreshColourProfile } = useStore();
  const [method, setMethod] = useState<"manual" | "photo">("manual");
  const [skinTone, setSkinTone] = useState("Medium");
  const [undertone, setUndertone] = useState("Neutral");
  const [contrast, setContrast] = useState("Balanced");
  const [favColours, setFavColours] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);

  // Undertone helper quiz
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizVein, setQuizVein] = useState("");
  const [quizMetal, setQuizMetal] = useState("");

  // Optional ephemeral selfie state
  const [consentChecked, setConsentChecked] = useState(false);
  const [analyzingSelfie, setAnalyzingSelfie] = useState(false);
  const [selfieResult, setSelfieResult] = useState<any | null>(null);
  const [selfieError, setSelfieError] = useState<string | null>(null);

  // Saved result
  const [saving, setSaving] = useState(false);
  const [savedProfile, setSavedProfile] = useState<any | null>(null);
  const [recommendedProducts, setRecommendedProducts] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<any>("/colour-studio/profile")
      .then((res) => {
        if (res?.profile) {
          setSavedProfile(res.profile);
          setSkinTone(res.profile.skin_tone);
          setUndertone(res.profile.undertone);
          setContrast(res.profile.contrast_preference);
          setFavColours(res.profile.favourite_colours || []);
          setStyles(res.profile.preferred_styles || []);
          setRecommendedProducts(res.recommended_products || []);
        }
      })
      .catch(() => {});
  }, []);

  const applyQuizEstimate = () => {
    if (quizVein === "green" && quizMetal === "gold") setUndertone("Warm");
    else if (quizVein === "blue" && quizMetal === "silver") setUndertone("Cool");
    else if (quizVein === "olive") setUndertone("Olive");
    else if (quizVein === "unsure" || quizMetal === "unsure") setUndertone("Unsure");
    else setUndertone("Neutral");
    setShowQuiz(false);
  };

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    if (list.includes(item)) setList(list.filter((i) => i !== item));
    else setList([...list, item]);
  };

  const handleSelfieUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!consentChecked) {
      setSelfieError("Please review and check the explicit consent confirmation before uploading.");
      return;
    }
    setAnalyzingSelfie(true);
    setSelfieError(null);
    setSelfieResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("consent_confirmed", "true");
      const res = await apiFetch<any>("/colour-studio/selfie-analyze", {
        method: "POST",
        body: form,
      });
      setSelfieResult(res);
      if (res.approximate_skin_tone) setSkinTone(res.approximate_skin_tone);
      if (res.approximate_undertone) setUndertone(res.approximate_undertone);
    } catch (err: any) {
      setSelfieError(err.message || "Could not process photo. Please use manual selection instead.");
    } finally {
      setAnalyzingSelfie(false);
      e.target.value = "";
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const mst = SKIN_TONES.find((s) => s.name === skinTone)?.mst || 5;
      const res = await apiFetch<any>("/colour-studio/profile", {
        method: "POST",
        body: JSON.stringify({
          skin_tone: skinTone,
          monk_skin_tone: mst,
          undertone,
          contrast_preference: contrast,
          favourite_colours: favColours,
          preferred_styles: styles,
          source_method: selfieResult ? "photo_assisted" : "manual",
        }),
      });
      setSavedProfile(res.profile);
      setRecommendedProducts(res.recommended_products || []);
      trackAnalyticsEvent("colour_pref_select", {
        metadata: { skin_tone: skinTone, undertone, contrast },
      });
      await refreshColourProfile();
      setStatusMsg("Your personal SHAPE U colour palette has been updated.");
    } catch (err: any) {
      setStatusMsg(err.message || "Unable to generate palette.");
    } finally {
      setSaving(false);
    }
  };

  const palette = savedProfile?.recommended_palette;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14">
      {/* Editorial Intro */}
      <header className="max-w-3xl space-y-4 border-b border-champagne/30 pb-8">
        <p className="font-ui text-[11px] uppercase tracking-[0.24em] text-champagne flex items-center gap-2">
          <Palette className="w-4 h-4" /> SHAPE U Personal AI Colour Studio
        </p>
        <h1 className="font-display text-5xl sm:text-6xl text-obsidian leading-tight">
          Your Colours. Your Confidence.
        </h1>
        <p className="text-sm sm:text-base text-muted leading-relaxed">
          Explore shades that harmonize with your undertone and preferred contrast. Recommendations are
          optional fashion styling suggestions—never scientific assessments, rankings, or rigid rules.
        </p>
      </header>

      {/* Method Tabs */}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setMethod("manual")}
          className={`inline-flex items-center gap-2 px-6 py-3 border font-ui text-xs uppercase tracking-[0.16em] ${
            method === "manual"
              ? "bg-obsidian text-ivory border-obsidian"
              : "bg-white text-ink border-beige hover:border-champagne"
          }`}
        >
          <Sliders className="w-4 h-4" /> Method 1: Manual Colour Selection
        </button>
        <button
          type="button"
          onClick={() => setMethod("photo")}
          className={`inline-flex items-center gap-2 px-6 py-3 border font-ui text-xs uppercase tracking-[0.16em] ${
            method === "photo"
              ? "bg-obsidian text-ivory border-obsidian"
              : "bg-white text-ink border-beige hover:border-champagne"
          }`}
        >
          <Camera className="w-4 h-4" /> Method 2: Optional Photo-Assisted Estimate
        </button>
      </div>

      {/* Method 2 Panel: Ephemeral Consent-Gated Selfie Analysis */}
      {method === "photo" && (
        <section className="bg-white border border-champagne/50 p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-champagne shrink-0 mt-0.5" />
            <div className="space-y-2 text-sm">
              <h2 className="font-display text-2xl text-obsidian">
                Privacy-First Temporary Photo Colour Sampling
              </h2>
              <ul className="list-disc pl-5 text-xs text-muted space-y-1">
                <li>Completely optional—you can use the entire website and Colour Studio without uploading a photo.</li>
                <li>Your image is processed strictly in temporary memory and discarded immediately after colour sampling.</li>
                <li>No photos are saved, and we never perform facial recognition or infer ethnicity, race, identity, or attractiveness.</li>
                <li>Lighting, camera white balance, and makeup can shift colours; you can review and manually edit any result below.</li>
              </ul>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-ink bg-ivory border border-beige p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I explicitly consent to temporary in-memory colour sampling of my uploaded photo for optional fashion styling suggestions.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <label
              className={`btn-primary cursor-pointer ${
                !consentChecked || analyzingSelfie ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <Camera className="w-4 h-4" />
              {analyzingSelfie ? "Sampling Colours..." : "Upload Photo (Max 5 MB)"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={!consentChecked || analyzingSelfie}
                onChange={handleSelfieUpload}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={() => setMethod("manual")}
              className="text-xs font-ui uppercase tracking-wider text-muted underline"
            >
              Skip photo and select manually
            </button>
          </div>

          {/* Real live processing progress indicator (only shown during real API work) */}
          {analyzingSelfie && (
            <div className="space-y-1.5">
              <div className="h-1 w-full bg-beige overflow-hidden">
                <motion.div
                  initial={{ x: "-100%" }}
                  animate={{ x: "100%" }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
                  className="h-full w-1/3 bg-champagne"
                />
              </div>
              <p className="text-xs text-muted font-ui">
                Analysing colour tones in temporary memory...
              </p>
            </div>
          )}

          {selfieError && <p className="text-xs text-red-700">{selfieError}</p>}

          {selfieResult && (
            <div className="bg-ivory border border-champagne p-4 space-y-2 text-xs">
              <div className="flex items-center gap-3">
                <span
                  className="w-7 h-7 border border-obsidian/20 shrink-0"
                  style={{ backgroundColor: selfieResult.sampled_hex }}
                />
                <div>
                  <p className="font-medium text-obsidian">
                    Starting Estimate: {selfieResult.approximate_skin_tone} depth ·{" "}
                    {selfieResult.approximate_undertone} undertone
                  </p>
                  <p className="text-muted">{selfieResult.privacy_notice}</p>
                </div>
              </div>
              <p className="text-muted italic">{selfieResult.lighting_notice}</p>
              <p className="text-obsidian font-medium">
                Review or manually refine your selections in the form below, then generate your palette.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Profile Builder Form (Manual Selection + Manual Override for Photo Estimate) */}
      <form onSubmit={handleSaveProfile} className="bg-white border border-beige p-6 sm:p-8 space-y-8">
        {/* 1. Skin Tone Depth */}
        <div className="space-y-3">
          <label className="block font-ui text-xs uppercase tracking-[0.18em] text-obsidian">
            1. Approximate Skin Tone Depth
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {SKIN_TONES.map((st) => (
              <button
                key={st.name}
                type="button"
                onClick={() => setSkinTone(st.name)}
                className={`p-3 border text-left transition-colors ${
                  skinTone === st.name
                    ? "border-obsidian bg-ivory ring-1 ring-champagne"
                    : "border-beige bg-white hover:border-champagne"
                }`}
              >
                <div
                  className="w-full h-10 border border-obsidian/10 mb-2"
                  style={{ backgroundColor: st.swatch }}
                />
                <span className="text-xs font-ui text-obsidian">{st.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Undertone + Simple Questionnaire */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block font-ui text-xs uppercase tracking-[0.18em] text-obsidian">
              2. Skin Undertone
            </label>
            <button
              type="button"
              onClick={() => setShowQuiz((q) => !q)}
              className="text-xs font-ui text-champagne underline"
            >
              {showQuiz ? "Hide Undertone Guide" : "Not sure? Take a 2-step undertone check"}
            </button>
          </div>

          {showQuiz && (
            <div className="bg-ivory border border-champagne/40 p-4 space-y-3 text-xs">
              <p className="font-medium text-obsidian">Quick Optional Undertone Helper</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <p className="text-muted mb-1">In daylight, wrist veins appear mostly:</p>
                  <select
                    value={quizVein}
                    onChange={(e) => setQuizVein(e.target.value)}
                    className="input-editorial text-xs"
                  >
                    <option value="">Choose...</option>
                    <option value="green">Greenish / Warm</option>
                    <option value="blue">Blue or Purplish / Cool</option>
                    <option value="both">A mix of both / Neutral</option>
                    <option value="olive">Muted green-grey / Olive</option>
                    <option value="unsure">Hard to tell / Unsure</option>
                  </select>
                </div>
                <div>
                  <p className="text-muted mb-1">Which jewellery finish usually feels effortless?</p>
                  <select
                    value={quizMetal}
                    onChange={(e) => setQuizMetal(e.target.value)}
                    className="input-editorial text-xs"
                  >
                    <option value="">Choose...</option>
                    <option value="gold">Yellow or Antique Gold</option>
                    <option value="silver">Silver or Pearl</option>
                    <option value="both">Both Gold and Silver</option>
                    <option value="unsure">Unsure</option>
                  </select>
                </div>
              </div>
              <button type="button" onClick={applyQuizEstimate} className="btn-outline py-2 px-4 text-[10px]">
                Apply Suggestion
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            {UNDERTONES.map((ut) => (
              <button
                key={ut}
                type="button"
                onClick={() => setUndertone(ut)}
                className={`px-5 py-2.5 border text-xs font-ui uppercase tracking-wider ${
                  undertone === ut
                    ? "bg-obsidian text-ivory border-obsidian"
                    : "bg-white text-ink border-beige hover:border-champagne"
                }`}
              >
                {ut}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Contrast Preference */}
        <div className="space-y-3">
          <label className="block font-ui text-xs uppercase tracking-[0.18em] text-obsidian">
            3. Preferred Colour Contrast
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {CONTRASTS.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setContrast(c.key)}
                className={`p-4 border text-left space-y-1 ${
                  contrast === c.key
                    ? "border-obsidian bg-ivory ring-1 ring-champagne"
                    : "border-beige bg-white hover:border-champagne"
                }`}
              >
                <p className="font-ui text-xs uppercase tracking-wider text-obsidian font-semibold">
                  {c.key} Contrast
                </p>
                <p className="text-xs text-muted">{c.desc}</p>
              </button>
            ))}
          </div>
        </div>

        {/* 4. Favourite Colours & Styles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <label className="block font-ui text-xs uppercase tracking-[0.18em] text-obsidian">
              4. Favourite Colours (Optional)
            </label>
            <div className="flex flex-wrap gap-2">
              {FAV_COLOURS.map((col) => {
                const selected = favColours.includes(col);
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => toggleItem(favColours, setFavColours, col)}
                    className={`px-3 py-1.5 text-xs border inline-flex items-center gap-1 ${
                      selected
                        ? "bg-obsidian text-ivory border-obsidian"
                        : "bg-white text-ink border-beige hover:border-champagne"
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />} {col}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="block font-ui text-xs uppercase tracking-[0.18em] text-obsidian">
              5. Preferred Fashion Style (Optional)
            </label>
            <div className="flex flex-wrap gap-2">
              {STYLES.map((st) => {
                const selected = styles.includes(st);
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => toggleItem(styles, setStyles, st)}
                    className={`px-3 py-1.5 text-xs border inline-flex items-center gap-1 ${
                      selected
                        ? "bg-obsidian text-ivory border-obsidian"
                        : "bg-white text-ink border-beige hover:border-champagne"
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />} {st}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2">
          <button type="submit" disabled={saving} className="btn-primary">
            <Sparkles className="w-4 h-4" />
            {saving ? "Generating Palette..." : "Generate My Personal Palette"}
          </button>
          {statusMsg && <span className="text-xs font-ui text-ink">{statusMsg}</span>}
        </div>
      </form>

      {/* Animation 3: Personal Colour Palette Sequential Reveal & Recommended Products */}
      {palette && (
        <section className="space-y-10">
          <div className="bg-obsidian text-ivory border border-champagne/50 p-6 sm:p-10 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-champagne/25 pb-6">
              <div>
                <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                  Your Personalised Palette
                </p>
                <h2 className="font-editorial text-3xl sm:text-4xl mt-1">
                  {palette.skin_tone} Depth · {palette.undertone} Undertone · {palette.contrast_preference} Contrast
                </h2>
                <p className="text-sm text-beige/80 mt-2 max-w-2xl">{palette.styling_note}</p>
              </div>
              <Link
                href="/shop?my_palette=true"
                className="bg-champagne text-obsidian font-ui text-xs uppercase tracking-[0.18em] px-6 py-3.5 hover:bg-ivory transition-colors shrink-0 text-center"
              >
                Shop Catalogue with My Palette
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Complementary Clothing Colours */}
              <div className="lg:col-span-2 space-y-3">
                <h3 className="font-ui text-xs uppercase tracking-[0.18em] text-champagne">
                  Complementary Clothing Shades
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {(palette.complementary_clothing_colours || []).map((c: any, idx: number) => (
                    <motion.div
                      key={c.name}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.08, duration: 0.35 }}
                      className="border border-champagne/30 bg-[#1B1A18] p-3 flex items-center gap-3"
                    >
                      <span
                        className="w-8 h-8 border border-ivory/25 shrink-0"
                        style={{ backgroundColor: c.hex }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-ivory truncate">{c.name}</p>
                        <p className="text-[10px] font-ui text-beige/60">{c.hex}</p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Neutrals & Jewellery */}
              <div className="space-y-6">
                <div className="space-y-2.5">
                  <h3 className="font-ui text-xs uppercase tracking-[0.18em] text-champagne">
                    Neutral Essentials
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {(palette.neutral_suggestions || []).map((n: any) => (
                      <span
                        key={n.name}
                        className="inline-flex items-center gap-2 border border-champagne/30 px-2.5 py-1.5 text-xs bg-[#1B1A18]"
                      >
                        <span
                          className="w-3.5 h-3.5 border border-ivory/30"
                          style={{ backgroundColor: n.hex }}
                        />
                        {n.name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-ui text-xs uppercase tracking-[0.18em] text-champagne">
                    Jewellery Finishes
                  </h3>
                  <p className="text-sm text-beige">
                    {(palette.jewellery_suggestions || []).join(" · ")}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Recommended SHAPE U Products */}
          {recommendedProducts.length > 0 && (
            <div className="space-y-6">
              <div className="flex items-end justify-between">
                <div>
                  <p className="font-ui text-[11px] uppercase tracking-[0.2em] text-champagne">
                    Curated For Your Profile
                  </p>
                  <h2 className="font-display text-4xl text-obsidian mt-1">
                    Recommended SHAPE U Pieces
                  </h2>
                </div>
                <Link href="/shop?my_palette=true" className="font-ui text-xs uppercase tracking-wider border-b border-champagne pb-0.5">
                  Explore All Matches
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {recommendedProducts.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
