"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Camera, Check, Palette, ShieldCheck, Sliders, Sparkles } from "lucide-react";
import { apiFetch, trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { ProductCard } from "@/components/ProductCard";
import {
  COLOUR_DEMO_LOOKS,
  CONTRAST_TA,
  SKIN_TONE_TA,
  UNDERTONE_TA,
  buildTamilPaletteNote,
  translateColourNameTa,
  translateTermTa,
} from "@/lib/colourTamil";

const SKIN_TONES = [
  { name: "Fair", swatch: "#F3E7DB", mst: 2 },
  { name: "Light", swatch: "#EADABA", mst: 4 },
  { name: "Medium", swatch: "#D7BD96", mst: 5 },
  { name: "Tan", swatch: "#A07E56", mst: 6 },
  { name: "Deep", swatch: "#604134", mst: 8 },
  { name: "Very Deep", swatch: "#3A312A", mst: 9 },
];

const UNDERTONES: { key: string; hintEn: string }[] = [
  { key: "Warm", hintEn: "Golden, yellow, or peachy natural undertone" },
  { key: "Cool", hintEn: "Pink, rosy, or subtle bluish natural undertone" },
  { key: "Neutral", hintEn: "Balanced blend of both warm and cool tones" },
  { key: "Olive", hintEn: "Muted green-golden or earthy natural cast" },
  { key: "Unsure", hintEn: "Versatile suggestions that flatter across undertones" },
];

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

const STYLES = [
  { en: "Minimal Editorial", ta: "எளிமையான நவீன உடை" },
  { en: "Festive Traditional", ta: "பண்டிகை பாரம்பரியம்" },
  { en: "Contemporary Co-ords", ta: "நவீன கோ-ஆர்ட் செட்" },
  { en: "Flowing Maxis", ta: "நீளமான மேக்ஸி உடைகள்" },
  { en: "Everyday Cotton", ta: "தினசரி காட்டன் உடை" },
];

export default function ColourStudioPage() {
  const { lang, refreshColourProfile } = useStore();
  const isTa = lang === "ta";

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
      setSelfieError(
        isTa
          ? "புகைப்படம் பதிவேற்றுவதற்கு முன் சம்மதப் பெட்டியைத் தேர்ந்தெடுக்கவும்."
          : "Please review and check the explicit consent confirmation before uploading."
      );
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
      setSelfieError(
        err.message ||
          (isTa
            ? "புகைப்படத்தைச் செயலாக்க முடியவில்லை. கீழே நேரடியாகத் தேர்ந்தெடுக்கவும்."
            : "Could not process photo. Please use manual selection instead.")
      );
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
      setStatusMsg(
        isTa
          ? "உங்கள் தனிப்பட்ட SHAPE U நிறப் பரிந்துரைகள் புதுப்பிக்கப்பட்டன!"
          : "Your personal SHAPE U colour palette has been updated."
      );
    } catch (err: any) {
      setStatusMsg(
        err.message ||
          (isTa ? "நிறப் பட்டியலை உருவாக்க முடியவில்லை." : "Unable to generate palette.")
      );
    } finally {
      setSaving(false);
    }
  };

  const palette = savedProfile?.recommended_palette;

  return (
    <div
      className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-12 ${
        isTa ? "font-tamil" : ""
      }`}
    >
      {/* Editorial Intro (Switches between EN and Tamil via top language switcher) */}
      <header className="max-w-3xl space-y-3 border-b border-champagne/30 pb-7">
        <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne flex items-center gap-2">
          <Palette className="w-4 h-4" />{" "}
          {isTa ? "SHAPE U AI நிற ஆலோசனை மையம்" : "SHAPE U Personal AI Colour Studio"}
        </p>
        <h1
          className={
            isTa
              ? "text-3xl sm:text-5xl font-semibold text-obsidian leading-tight"
              : "font-display text-5xl sm:text-6xl text-obsidian leading-tight"
          }
        >
          {isTa ? "உங்கள் நிறம். உங்கள் தன்னம்பிக்கை." : "Your Colours. Your Confidence."}
        </h1>
        <p className="text-sm sm:text-base text-muted leading-relaxed">
          {isTa
            ? "உங்கள் சரும நிறம் மற்றும் அண்டர்டோனுக்கு அழகாகப் பொருந்தும் ஆடை நிறங்களை எளிதாக அறிந்து கொள்ளுங்கள். கீழே உள்ள உதாரண உடை படங்களைப் பார்த்து, உங்களுக்குப் பிடித்த நிறத் தேர்வை எளிதில் புரிந்து கொள்ளலாம்."
            : "Explore shades that harmonise with your undertone and preferred contrast. Browse the visual outfit lookbook below to see how colours and jewellery pair naturally. Recommendations are optional fashion styling guidance—never rankings or beauty scores."}
        </p>
      </header>

      {/* Visual Demo Outfit Lookbook Guide */}
      <section className="space-y-5">
        <div className="space-y-1">
          <p className="font-ui text-[11px] uppercase tracking-[0.2em] text-champagne">
            {isTa ? "உதாரண உடை படங்கள்" : "Visual Outfit Demo Guide"}
          </p>
          <h2
            className={
              isTa
                ? "text-2xl sm:text-3xl font-semibold text-obsidian"
                : "font-display text-3xl sm:text-4xl text-obsidian"
            }
          >
            {isTa
              ? "எந்த நிறம் எப்படி இருக்கும்? — நேரில் பார்த்துப் புரிந்துகொள்ளுங்கள்"
              : "See How Shades & Undertones Pair in Real Outfits"}
          </h2>
          <p className="text-xs sm:text-sm text-muted">
            {isTa
              ? "ஒவ்வொரு உதாரணப் படத்தையும் தொட்டால், அந்த அண்டர்டோன் தானாகவே கீழே தேர்ந்தெடுக்கப்படும்."
              : "Click any outfit look below to automatically select that undertone in your personal palette builder."}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {COLOUR_DEMO_LOOKS.map((look) => {
            const isActive = undertone === look.undertone;
            return (
              <div
                key={look.id}
                onClick={() => setUndertone(look.undertone)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setUndertone(look.undertone);
                }}
                className={`group cursor-pointer bg-white border transition-all flex flex-col ${
                  isActive
                    ? "border-obsidian ring-1 ring-champagne shadow-sm"
                    : "border-beige hover:border-champagne"
                }`}
              >
                <div className="relative aspect-[3/4] overflow-hidden bg-ivory">
                  <img
                    src={look.image}
                    alt={isTa ? look.outfitTitleTa : look.outfitTitleEn}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-obsidian/85 text-ivory px-2.5 py-1 text-[11px]">
                    <span
                      className="w-3 h-3 border border-ivory/50 shrink-0"
                      style={{ backgroundColor: look.swatchHex }}
                    />
                    <span>{isTa ? look.colourTa : look.colourEn}</span>
                  </div>
                  {isActive && (
                    <span className="absolute top-3 right-3 bg-champagne text-obsidian px-2 py-0.5 text-[10px] font-ui uppercase tracking-wider font-semibold">
                      {isTa ? "தேர்ந்தெடுக்கப்பட்டது" : "Selected"}
                    </span>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-ui uppercase tracking-wider font-semibold text-champagne">
                      {isTa ? look.undertoneBadgeTa : look.undertoneBadgeEn}
                    </p>
                    <h3 className="text-sm font-semibold text-obsidian leading-snug">
                      {isTa ? look.outfitTitleTa : look.outfitTitleEn}
                    </h3>
                    <p className="text-xs text-ink leading-relaxed pt-1">
                      {isTa ? look.explanationTa : look.explanationEn}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2.5 border-t border-beige text-[11px]">
                    <p className="text-muted">
                      <span className="text-obsidian font-medium">
                        {isTa ? "சரும நிறம்:" : "Skin Depth:"}
                      </span>{" "}
                      {isTa ? look.bestDepthsTa : look.bestDepthsEn}
                    </p>
                    <p className="text-muted">
                      <span className="text-obsidian font-medium">
                        {isTa ? "பொருந்தும் நகை:" : "Jewellery:"}
                      </span>{" "}
                      {isTa ? look.jewelleryTa : look.jewelleryEn}
                    </p>
                    <div className="pt-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-obsidian underline">
                        {isTa ? "இந்த அண்டர்டோனைத் தேர்வு செய்" : "Use this undertone"}
                      </span>
                      <Link
                        href={`/shop?colour=${encodeURIComponent(look.shopQuery)}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-[11px] text-champagne hover:text-obsidian font-medium"
                      >
                        {isTa ? "உடைகள் பார் →" : "Shop Shade →"}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Method Tabs */}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setMethod("manual")}
          className={`inline-flex items-center gap-2 px-5 py-3 border text-xs ${
            isTa ? "" : "font-ui uppercase tracking-[0.16em]"
          } ${
            method === "manual"
              ? "bg-obsidian text-ivory border-obsidian"
              : "bg-white text-ink border-beige hover:border-champagne"
          }`}
        >
          <Sliders className="w-4 h-4" />{" "}
          {isTa ? "முறை 1: நேரடி நிறத் தேர்வு" : "Method 1: Manual Colour Selection"}
        </button>
        <button
          type="button"
          onClick={() => setMethod("photo")}
          className={`inline-flex items-center gap-2 px-5 py-3 border text-xs ${
            isTa ? "" : "font-ui uppercase tracking-[0.16em]"
          } ${
            method === "photo"
              ? "bg-obsidian text-ivory border-obsidian"
              : "bg-white text-ink border-beige hover:border-champagne"
          }`}
        >
          <Camera className="w-4 h-4" />{" "}
          {isTa
            ? "முறை 2: புகைப்படம் மூலம் நிறக் கணிப்பு"
            : "Method 2: Optional Photo-Assisted Estimate"}
        </button>
      </div>

      {/* Method 2 Panel: Ephemeral Consent-Gated Selfie Analysis */}
      {method === "photo" && (
        <section className="bg-white border border-champagne/50 p-5 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-champagne shrink-0 mt-0.5" />
            <div className="space-y-2 text-sm">
              <h2
                className={
                  isTa ? "text-xl sm:text-2xl font-semibold text-obsidian" : "font-display text-2xl text-obsidian"
                }
              >
                {isTa
                  ? "பாதுகாப்பான தற்காலிக புகைப்பட நிறப் பகுப்பாய்வு"
                  : "Privacy-First Temporary Photo Colour Sampling"}
              </h2>
              <ul className="list-disc pl-5 text-xs text-muted space-y-1.5">
                {isTa ? (
                  <>
                    <li>இது முற்றிலும் விருப்பத் தேர்வு மட்டுமே — புகைப்படம் இல்லாமலும் நிற ஆலோசனையைப் பயன்படுத்தலாம்.</li>
                    <li>உங்கள் புகைப்படம் தற்காலிக நினைவகத்தில் மட்டுமே பகுப்பாய்வு செய்யப்பட்டு உடனடியாக அழிக்கப்படும்.</li>
                    <li>எந்தப் புகைப்படமும் சேமிக்கப்படாது; முக அடையாளம் (Facial Recognition) செய்யப்படாது.</li>
                    <li>வெளிச்சம் மற்றும் கேமரா மாறுபாட்டால் நிறம் சிறிது மாறலாம் — கீழே நீங்களே எளிதில் மாற்றிக்கொள்ளலாம்.</li>
                  </>
                ) : (
                  <>
                    <li>Completely optional—you can use the entire website and Colour Studio without uploading a photo.</li>
                    <li>Your image is processed strictly in temporary memory and discarded immediately after colour sampling.</li>
                    <li>No photos are saved, and we never perform facial recognition or infer ethnicity, race, identity, or attractiveness.</li>
                    <li>Lighting, camera white balance, and makeup can shift colours; you can review and manually edit any result below.</li>
                  </>
                )}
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
              {isTa
                ? "நிற ஆலோசனைக்காக மட்டும் எனது புகைப்படத்தை தற்காலிகமாகப் பகுப்பாய்வு செய்ய முழு சம்மதம் அளிக்கிறேன்."
                : "I explicitly consent to temporary in-memory colour sampling of my uploaded photo for optional fashion styling suggestions."}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <label
              className={`btn-primary cursor-pointer ${
                isTa ? "normal-case tracking-normal text-xs" : ""
              } ${!consentChecked || analyzingSelfie ? "opacity-50 pointer-events-none" : ""}`}
            >
              <Camera className="w-4 h-4" />
              {analyzingSelfie
                ? isTa
                  ? "நிறத்தைக் கணிக்கிறது..."
                  : "Sampling Colours..."
                : isTa
                ? "புகைப்படம் பதிவேற்றுக (Max 5 MB)"
                : "Upload Photo (Max 5 MB)"}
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
              className="text-xs text-muted underline"
            >
              {isTa ? "புகைப்படம் வேண்டாம் — நேரடியாகத் தேர்வு செய்" : "Skip photo and select manually"}
            </button>
          </div>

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
              <p className="text-xs text-muted">
                {isTa
                  ? "நிறத் தன்மையைத் தற்காலிகமாகப் பகுப்பாய்வு செய்கிறது..."
                  : "Analysing colour tones in temporary memory..."}
              </p>
            </div>
          )}

          {selfieError && <p className="text-xs text-red-700">{selfieError}</p>}

          {selfieResult && (
            <div className="bg-ivory border border-champagne p-4 space-y-2 text-xs">
              <div className="flex items-center gap-3">
                <span
                  className="w-8 h-8 border border-obsidian/20 shrink-0"
                  style={{ backgroundColor: selfieResult.sampled_hex }}
                />
                <div>
                  <p className="font-semibold text-obsidian">
                    {isTa
                      ? `கணிக்கப்பட்ட நிறம்: ${SKIN_TONE_TA[selfieResult.approximate_skin_tone]?.labelTa || selfieResult.approximate_skin_tone} · ${UNDERTONE_TA[selfieResult.approximate_undertone]?.labelTa || selfieResult.approximate_undertone}`
                      : `Starting Estimate: ${selfieResult.approximate_skin_tone} depth · ${selfieResult.approximate_undertone} undertone`}
                  </p>
                  <p className="text-muted">
                    {isTa
                      ? "உங்கள் புகைப்படம் உடனடியாக நீக்கப்பட்டது."
                      : selfieResult.privacy_notice}
                  </p>
                </div>
              </div>
              <p className="text-obsidian font-medium">
                {isTa
                  ? 'கீழே உள்ள படிவத்தில் உங்கள் விருப்பப்படி சரிபார்த்து, "எனது நிறப் பட்டியலை உருவாக்கு" பொத்தானை அழுத்தவும்.'
                  : "Review or manually refine your selections in the form below, then generate your palette."}
              </p>
            </div>
          )}
        </section>
      )}

      {/* Profile Builder Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-beige p-5 sm:p-8 space-y-8"
      >
        {/* 1. Skin Tone Depth */}
        <div className="space-y-3">
          <label
            className={`block text-obsidian ${
              isTa ? "text-sm font-semibold" : "font-ui text-xs uppercase tracking-[0.18em]"
            }`}
          >
            {isTa ? "1. உங்கள் சரும நிறத்தைத் தேர்ந்தெடுக்கவும்" : "1. Approximate Skin Tone Depth"}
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
                <span className="block text-xs font-semibold text-obsidian">
                  {isTa ? SKIN_TONE_TA[st.name]?.labelTa || st.name : st.name}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Undertone + Optional Questionnaire */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              className={`block text-obsidian ${
                isTa ? "text-sm font-semibold" : "font-ui text-xs uppercase tracking-[0.18em]"
              }`}
            >
              {isTa ? "2. உங்கள் சரும அண்டர்டோன்" : "2. Skin Undertone"}
            </label>
            <button
              type="button"
              onClick={() => setShowQuiz((q) => !q)}
              className="text-xs text-champagne underline font-medium"
            >
              {showQuiz
                ? isTa
                  ? "வழிகாட்டியை மறை"
                  : "Hide Undertone Guide"
                : isTa
                ? "உங்கள் அண்டர்டோன் தெரியவில்லையா? 2 எளிய கேள்விகள் மூலம் அறிக"
                : "Not sure? Take a 2-step undertone check"}
            </button>
          </div>

          {showQuiz && (
            <div className="bg-ivory border border-champagne/40 p-4 space-y-3 text-xs">
              <p className="font-semibold text-obsidian">
                {isTa ? "எளிய அண்டர்டோன் கண்டறியும் வழிகாட்டி" : "Quick Optional Undertone Helper"}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <p className="text-muted mb-1">
                    {isTa
                      ? "பகல் வெளிச்சத்தில் உங்கள் மணிக்கட்டு நரம்புகள் எந்த நிறத்தில் தெரிகின்றன?"
                      : "In daylight, wrist veins appear mostly:"}
                  </p>
                  <select
                    value={quizVein}
                    onChange={(e) => setQuizVein(e.target.value)}
                    className="input-editorial text-xs"
                  >
                    <option value="">{isTa ? "தேர்ந்தெடுக்கவும்..." : "Choose..."}</option>
                    <option value="green">{isTa ? "பச்சை நிறம் போல (வெப்பமான)" : "Greenish / Warm"}</option>
                    <option value="blue">{isTa ? "நீலம் அல்லது ஊதா போல (குளிர்ந்த)" : "Blue or Purplish / Cool"}</option>
                    <option value="both">{isTa ? "இரண்டும் கலந்த நிறம் (சமநிலை)" : "A mix of both / Neutral"}</option>
                    <option value="olive">{isTa ? "மென் பச்சை-சாம்பல் நிறம் (ஆலிவ்)" : "Muted green-grey / Olive"}</option>
                    <option value="unsure">{isTa ? "தெளிவாகத் தெரியவில்லை" : "Hard to tell / Unsure"}</option>
                  </select>
                </div>
                <div>
                  <p className="text-muted mb-1">
                    {isTa
                      ? "எந்த நகை உங்களுக்கு இயல்பாக அழகாகப் பொருந்தும்?"
                      : "Which jewellery finish usually feels effortless?"}
                  </p>
                  <select
                    value={quizMetal}
                    onChange={(e) => setQuizMetal(e.target.value)}
                    className="input-editorial text-xs"
                  >
                    <option value="">{isTa ? "தேர்ந்தெடுக்கவும்..." : "Choose..."}</option>
                    <option value="gold">{isTa ? "மஞ்சள் / பழமையான தங்க நகைகள்" : "Yellow or Antique Gold"}</option>
                    <option value="silver">{isTa ? "வெள்ளி அல்லது முத்து நகைகள்" : "Silver or Pearl"}</option>
                    <option value="both">{isTa ? "தங்கம், வெள்ளி இரண்டும் பொருந்தும்" : "Both Gold and Silver"}</option>
                    <option value="unsure">{isTa ? "உறுதியாகத் தெரியவில்லை" : "Unsure"}</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={applyQuizEstimate}
                className={`btn-outline py-2 px-4 ${isTa ? "text-xs normal-case tracking-normal" : "text-[10px]"}`}
              >
                {isTa ? "கணிப்பைப் பயன்படுத்து" : "Apply Suggestion"}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {UNDERTONES.map((ut) => {
              const info = UNDERTONE_TA[ut.key];
              return (
                <button
                  key={ut.key}
                  type="button"
                  onClick={() => setUndertone(ut.key)}
                  className={`p-3 border text-left transition-colors space-y-1 ${
                    undertone === ut.key
                      ? "bg-obsidian text-ivory border-obsidian"
                      : "bg-white text-ink border-beige hover:border-champagne"
                  }`}
                >
                  <p className="text-xs font-semibold">
                    {isTa ? info?.labelTa || ut.key : ut.key}
                  </p>
                  <p
                    className={`text-[11px] leading-snug ${
                      undertone === ut.key ? "text-beige/80" : "text-muted"
                    }`}
                  >
                    {isTa ? info?.hintTa : ut.hintEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Contrast Preference */}
        <div className="space-y-3">
          <label
            className={`block text-obsidian ${
              isTa ? "text-sm font-semibold" : "font-ui text-xs uppercase tracking-[0.18em]"
            }`}
          >
            {isTa ? "3. உங்களுக்குப் பிடித்த நிற முரண்" : "3. Preferred Colour Contrast"}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {CONTRASTS.map((c) => {
              const ctTa = CONTRAST_TA[c.key];
              return (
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
                  <p className="text-xs text-obsidian font-semibold">
                    {isTa ? ctTa?.labelTa || c.key : `${c.key} Contrast`}
                  </p>
                  <p className="text-xs text-muted leading-relaxed">
                    {isTa ? ctTa?.descTa || c.desc : c.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Favourite Colours & Styles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <label
              className={`block text-obsidian ${
                isTa ? "text-sm font-semibold" : "font-ui text-xs uppercase tracking-[0.18em]"
              }`}
            >
              {isTa ? "4. உங்களுக்குப் பிடித்த நிறங்கள் (விருப்பம்)" : "4. Favourite Colours (Optional)"}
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
                    {selected && <Check className="w-3 h-3" />}{" "}
                    {isTa ? translateColourNameTa(col) : col}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <label
              className={`block text-obsidian ${
                isTa ? "text-sm font-semibold" : "font-ui text-xs uppercase tracking-[0.18em]"
              }`}
            >
              {isTa ? "5. விருப்பமான உடை வகை (விருப்பம்)" : "5. Preferred Fashion Style (Optional)"}
            </label>
            <div className="flex flex-wrap gap-2">
              {STYLES.map((st) => {
                const selected = styles.includes(st.en);
                return (
                  <button
                    key={st.en}
                    type="button"
                    onClick={() => toggleItem(styles, setStyles, st.en)}
                    className={`px-3 py-1.5 text-xs border inline-flex items-center gap-1 ${
                      selected
                        ? "bg-obsidian text-ivory border-obsidian"
                        : "bg-white text-ink border-beige hover:border-champagne"
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />} {isTa ? st.ta : st.en}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2">
          <button
            type="submit"
            disabled={saving}
            className={`btn-primary ${isTa ? "normal-case tracking-normal text-sm" : ""}`}
          >
            <Sparkles className="w-4 h-4" />
            {saving
              ? isTa
                ? "உங்கள் நிறப் பட்டியல் தயாராகிறது..."
                : "Generating Palette..."
              : isTa
              ? "எனது நிறப் பட்டியலை உருவாக்கு"
              : "Generate My Personal Palette"}
          </button>
          {statusMsg && <span className="text-xs text-ink font-medium">{statusMsg}</span>}
        </div>
      </form>

      {/* Personal Colour Palette Reveal */}
      {palette && (
        <section className="space-y-10">
          <div className="bg-obsidian text-ivory border border-champagne/50 p-6 sm:p-10 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-champagne/25 pb-6">
              <div className="space-y-2">
                <p className="font-ui text-[11px] uppercase tracking-[0.2em] text-champagne">
                  {isTa ? "உங்கள் தனிப்பட்ட நிறப் பட்டியல்" : "Your Personalised Palette"}
                </p>
                <h2
                  className={
                    isTa ? "text-2xl sm:text-3xl font-semibold" : "font-editorial text-3xl sm:text-4xl"
                  }
                >
                  {isTa
                    ? `${SKIN_TONE_TA[palette.skin_tone]?.labelTa || palette.skin_tone} · ${UNDERTONE_TA[palette.undertone]?.labelTa || palette.undertone} · ${CONTRAST_TA[palette.contrast_preference]?.labelTa || palette.contrast_preference}`
                    : `${palette.skin_tone} Depth · ${palette.undertone} Undertone · ${palette.contrast_preference} Contrast`}
                </h2>
                <p className="text-sm text-beige/90 max-w-2xl leading-relaxed">
                  {isTa
                    ? buildTamilPaletteNote(
                        palette.skin_tone,
                        palette.undertone,
                        palette.contrast_preference
                      )
                    : palette.styling_note}
                </p>
              </div>
              <Link
                href="/shop?my_palette=true"
                className={`bg-champagne text-obsidian font-semibold px-6 py-3.5 hover:bg-ivory transition-colors shrink-0 text-center ${
                  isTa ? "text-xs sm:text-sm" : "font-ui text-xs uppercase tracking-[0.18em]"
                }`}
              >
                {isTa ? "எனக்குப் பொருந்தும் உடைகளைப் பார் →" : "Shop Catalogue with My Palette"}
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-3">
                <h3 className="text-xs font-semibold text-champagne uppercase tracking-wider">
                  {isTa ? "உங்களுக்கு அழகாகப் பொருந்தும் ஆடை நிறங்கள்" : "Complementary Clothing Shades"}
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
                        className="w-9 h-9 border border-ivory/25 shrink-0"
                        style={{ backgroundColor: c.hex }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ivory truncate">
                          {isTa ? translateColourNameTa(c.name) : c.name}
                        </p>
                        <p className="text-[10px] font-ui text-beige/65 truncate">{c.hex}</p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-champagne uppercase tracking-wider">
                    {isTa ? "எப்போதும் பொருந்தும் அடிப்படை நிறங்கள்" : "Neutral Essentials"}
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
                        {isTa ? translateColourNameTa(n.name) : n.name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-champagne uppercase tracking-wider">
                    {isTa ? "பொருந்தும் நகை வகைகள்" : "Jewellery Finishes"}
                  </h3>
                  <p className="text-sm text-beige leading-relaxed">
                    {(palette.jewellery_suggestions || [])
                      .map((j: string) => (isTa ? translateTermTa(j) : j))
                      .join(" · ")}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {recommendedProducts.length > 0 && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="font-ui text-[11px] uppercase tracking-[0.2em] text-champagne">
                    {isTa ? "உங்களுக்காகத் தேர்ந்தெடுக்கப்பட்டவை" : "Curated For Your Profile"}
                  </p>
                  <h2
                    className={
                      isTa
                        ? "text-2xl sm:text-3xl font-semibold text-obsidian mt-1"
                        : "font-display text-4xl text-obsidian mt-1"
                    }
                  >
                    {isTa ? "உங்களுக்குப் பொருந்தும் SHAPE U உடைகள்" : "Recommended SHAPE U Pieces"}
                  </h2>
                </div>
                <Link
                  href="/shop?my_palette=true"
                  className="text-xs text-obsidian border-b border-champagne pb-0.5 font-ui uppercase tracking-wider"
                >
                  {isTa ? "அனைத்தையும் பார்க்க →" : "Explore All Matches"}
                </Link>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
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
