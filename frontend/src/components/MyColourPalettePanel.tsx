"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Camera, Palette, Sparkles, Upload } from "lucide-react";
import { apiFetch, formatINR } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { SKIN_TONE_TA, UNDERTONE_TA, translateColourNameTa } from "@/lib/colourTamil";

interface MyColourPalettePanelProps {
  product: any;
  onTryVariant: (variantId?: string) => void;
}

const SKIN_TONES = [
  { name: "Fair", swatch: "#F3E7DB" },
  { name: "Light", swatch: "#EADABA" },
  { name: "Medium", swatch: "#D7BD96" },
  { name: "Tan", swatch: "#A07E56" },
  { name: "Deep", swatch: "#604134" },
  { name: "Very Deep", swatch: "#3A312A" },
];

const UNDERTONES = ["Warm", "Cool", "Neutral", "Olive", "Uncertain"];
const CONTRASTS = ["Soft", "Balanced", "Bold"];

export function MyColourPalettePanel({ product, onTryVariant }: MyColourPalettePanelProps) {
  const { lang, colourProfile, refreshColourProfile } = useStore();
  const isTa = lang === "ta";

  const [open, setOpen] = useState(false);
  const [skinTone, setSkinTone] = useState<string>(colourProfile?.skin_tone || "Medium");
  const [undertone, setUndertone] = useState<string>(
    colourProfile?.undertone === "Unsure" ? "Uncertain" : colourProfile?.undertone || "Neutral"
  );
  const [contrast, setContrast] = useState<string>(colourProfile?.contrast_preference || "Balanced");
  const [consentPhoto, setConsentPhoto] = useState(false);
  const [saveProfile, setSaveProfile] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runAnalysis = async (photoFile?: File | null, overridden = false) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("product_id", product.id);
      fd.append("contrast_preference", contrast);
      fd.append("save_profile", saveProfile ? "true" : "false");
      fd.append("customer_overridden", overridden ? "true" : "false");
      if (photoFile) {
        if (!consentPhoto) {
          setErrorMsg(
            isTa
              ? "புகைப்படத்தை ஆய்வு செய்வதற்கு முன் சம்மதப் பெட்டியைத் தேர்ந்தெடுக்கவும்."
              : "Please confirm consent before analysing your face photo."
          );
          setBusy(false);
          return;
        }
        fd.append("consent_confirmed", "true");
        fd.append("file", photoFile);
      } else {
        fd.append("skin_tone", skinTone);
        fd.append("undertone", undertone);
        fd.append("consent_confirmed", saveProfile ? "true" : "false");
      }

      const res = await apiFetch<any>("/colour/analyse", {
        method: "POST",
        body: fd,
      });
      setResult(res);
      if (res.skin_tone) setSkinTone(res.skin_tone);
      if (res.estimated_undertone) setUndertone(res.estimated_undertone);
      if (saveProfile) await refreshColourProfile();
    } catch (err: any) {
      setErrorMsg(err.message || "Unable to run My Colour Palette analysis.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="My Colour Palette"
      className={`border border-champagne/55 bg-white ${isTa ? "font-tamil" : ""}`}
    >
      <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-ivory/60 border-b border-champagne/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Palette className="w-5 h-5 text-champagne shrink-0" />
          <div className="min-w-0">
            <p className="font-ui text-[10px] uppercase tracking-[0.2em] text-champagne">
              {isTa ? "என் நிறத் தட்டு · My Colour Palette" : "My Colour Palette"}
            </p>
            <h3 className="font-display text-xl sm:text-2xl text-obsidian">
              {isTa ? "இந்த நிறம் எனக்குப் பொருந்துமா?" : "Will this colour suit me?"}
            </h3>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="btn-outline w-full sm:w-auto min-h-[40px] py-2 px-4 text-[11px] shrink-0"
        >
          {open
            ? isTa
              ? "மறை"
              : "Hide"
            : isTa
            ? "என் நிறத்தைப் பரிசோதி"
            : "Check With My Undertone"}
        </button>
      </div>

      {open && (
        <div className="p-5 sm:p-6 space-y-6">
          <p className="text-xs text-muted leading-relaxed">
            {isTa
              ? "உங்கள் முகப் புகைப்படத்தைத் தற்காலிகமாகப் பகுப்பாய்வு செய்யலாம் அல்லது கீழே உங்கள் சரும நிறம் & அண்டர்டோனை நேரடியாகத் தேர்ந்தெடுக்கலாம். இவை விருப்பத் தேர்வு ஆலோசனைகள் மட்டுமே."
              : "Upload a clear face photograph in natural light or select your skin tone and undertone below. Results are optional fashion styling guidance—never strict rules or beauty rankings."}
          </p>

          {/* Option A: Clear Face Photo Analysis */}
          <div className="bg-ivory border border-beige p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-ui uppercase tracking-wider text-obsidian font-semibold text-[11px]">
                {isTa ? "விருப்பம் 1: முகப் புகைப்படம் மூலம்" : "Option 1: Analyse Clear Face Photograph"}
              </p>
              <span className="text-[10px] text-muted">
                {isTa ? "புகைப்படம் சேமிக்கப்படாது" : "Processed in memory & discarded immediately"}
              </span>
            </div>

            <label className="flex items-start gap-2 cursor-pointer text-ink">
              <input
                type="checkbox"
                checked={consentPhoto}
                onChange={(e) => setConsentPhoto(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {isTa
                  ? "கன்னம் & நெற்றி நிறத் தன்மையை மட்டும் தற்காலிகமாக அளவிட சம்மதிக்கிறேன்."
                  : "I consent to temporary in-memory skin tone & lighting analysis from cheek and forehead regions (no facial recognition, no image stored)."}
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label
                className={`btn-outline min-h-[44px] py-2.5 px-4 text-[11px] cursor-pointer ${
                  !consentPhoto || busy ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <Upload className="w-3.5 h-3.5" />{" "}
                {busy
                  ? isTa
                    ? "பகுப்பாய்வு..."
                    : "Analysing..."
                  : isTa
                  ? "புகைப்படம் பதிவேற்றுக"
                  : "Upload Face Photo"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={!consentPhoto || busy}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) runAnalysis(f, false);
                    e.target.value = "";
                  }}
                />
              </label>
              <label
                className={`btn-outline min-h-[44px] py-2.5 px-4 text-[11px] cursor-pointer ${
                  !consentPhoto || busy ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <Camera className="w-3.5 h-3.5" /> {isTa ? "கேமரா" : "Camera"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="user"
                  disabled={!consentPhoto || busy}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) runAnalysis(f, false);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>

          {/* Option B: Manual Selection / Lighting Correction */}
          <div className="space-y-4 text-xs">
            <p className="font-ui uppercase tracking-wider text-obsidian font-semibold text-[11px]">
              {isTa
                ? "விருப்பம் 2: நேரடித் தேர்வு / வெளிச்சத் திருத்தம்"
                : "Option 2: Manual Selection or Lighting Correction"}
            </p>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {SKIN_TONES.map((st) => (
                <button
                  key={st.name}
                  type="button"
                  onClick={() => setSkinTone(st.name)}
                  className={`p-2 border text-left ${
                    skinTone === st.name
                      ? "border-obsidian bg-ivory ring-1 ring-champagne"
                      : "border-beige bg-white hover:border-champagne"
                  }`}
                >
                  <div className="h-5 w-full border border-obsidian/15 mb-1" style={{ backgroundColor: st.swatch }} />
                  <span className="block text-[11px] font-medium truncate">
                    {isTa ? SKIN_TONE_TA[st.name]?.labelTa || st.name : st.name}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              {UNDERTONES.map((ut) => (
                <button
                  key={ut}
                  type="button"
                  onClick={() => setUndertone(ut)}
                  className={`px-3 py-1.5 border ${
                    undertone === ut
                      ? "bg-obsidian text-ivory border-obsidian"
                      : "bg-white text-ink border-beige hover:border-champagne"
                  }`}
                >
                  {isTa
                    ? UNDERTONE_TA[ut === "Uncertain" ? "Unsure" : ut]?.labelTa || ut
                    : ut}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1.5">
                {CONTRASTS.map((ct) => (
                  <button
                    key={ct}
                    type="button"
                    onClick={() => setContrast(ct)}
                    className={`px-3 py-1 border text-[11px] ${
                      contrast === ct ? "bg-champagne text-obsidian border-champagne font-semibold" : "border-beige"
                    }`}
                  >
                    {ct} Contrast
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveProfile}
                  onChange={(e) => setSaveProfile(e.target.checked)}
                />
                <span>{isTa ? "என் சுயவிவரத்தில் சேமி" : "Save preference with consent"}</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAnalysis(null, true)}
              className="btn-primary w-full sm:w-auto min-h-[44px] py-2.5 px-5"
            >
              <Sparkles className="w-4 h-4" />
              {busy
                ? isTa
                  ? "கணிக்கிறது..."
                  : "Checking Harmony..."
                : isTa
                ? "இந்த உடை நிறத்தைப் பொருத்திப் பார்"
                : "See My Colour Recommendation"}
            </button>
          </div>

          {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}

          {/* Analysis Results */}
          {result && (
            <div className="border-t border-champagne/40 pt-5 space-y-5 text-xs">
              {result.photo_analysis && (
                <div className="bg-ivory border border-beige p-3 flex items-start gap-3">
                  <span
                    className="w-7 h-7 border border-obsidian/20 shrink-0 mt-0.5"
                    style={{ backgroundColor: result.photo_analysis.sampled_hex }}
                  />
                  <div className="space-y-1">
                    <p className="font-semibold text-obsidian">
                      Lighting: {result.photo_analysis.lighting_quality} · Confidence:{" "}
                      {result.photo_analysis.confidence_level}
                    </p>
                    <p className="text-muted">{result.photo_analysis.lighting_notice}</p>
                    <p className="text-[11px] text-muted">{result.photo_analysis.privacy_notice}</p>
                  </div>
                </div>
              )}

              {result.selected_dress_analysis && (
                <div className="bg-obsidian text-ivory p-4 space-y-2 border border-champagne/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="bg-champagne text-obsidian font-ui text-[10px] uppercase tracking-wider px-2.5 py-0.5 font-semibold">
                      {result.selected_dress_analysis.label}
                    </span>
                    <span className="text-[11px] text-beige/80">
                      Undertone: {result.estimated_undertone}
                    </span>
                  </div>
                  <p className="text-sm text-ivory font-semibold">
                    {isTa
                      ? translateColourNameTa(result.selected_dress_analysis.dominant_colour_name)
                      : result.selected_dress_analysis.dominant_colour_name}
                  </p>
                  <p className="text-beige/85 leading-relaxed">
                    {result.selected_dress_analysis.explanation}
                  </p>
                  <div className="pt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onTryVariant()}
                      className="bg-champagne text-obsidian font-ui text-[10px] uppercase tracking-wider px-3 py-1.5 font-semibold hover:bg-ivory"
                    >
                      Try This Dress On Me →
                    </button>
                  </div>
                </div>
              )}

              {/* Suggested Palette */}
              <div className="space-y-2">
                <p className="font-ui uppercase tracking-wider text-muted text-[10px]">
                  {isTa ? "உங்களுக்கான பரிந்துரைக்கப்பட்ட நிறங்கள்" : "Your Suggested Palette"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(result.suggested_palette || []).map((c: any) => (
                    <span
                      key={c.name}
                      className="inline-flex items-center gap-1.5 border border-beige bg-ivory/60 px-2.5 py-1"
                    >
                      <span
                        className="w-3.5 h-3.5 border border-obsidian/20"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span>{isTa ? translateColourNameTa(c.name) : c.name}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Alternative Dress Variants in Stock -> Launch Try-On Immediately */}
              {result.recommended_variants?.length > 0 && (
                <div className="space-y-2.5">
                  <p className="font-ui uppercase tracking-wider text-muted text-[10px]">
                    In-Stock Dresses in Your Palette (Preview in Virtual Fitting Studio)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {result.recommended_variants.slice(0, 4).map((rv: any) => (
                      <div
                        key={rv.variant_id}
                        className="border border-beige p-2.5 flex items-center justify-between gap-2 bg-ivory/40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={rv.primary_image || "/brand/shapeu-logo.webp"}
                            alt={rv.product_name}
                            className="w-10 h-12 object-cover border border-beige shrink-0"
                          />
                          <div className="min-w-0">
                            <Link
                              href={`/products/${rv.product_slug}`}
                              className="font-medium text-obsidian hover:underline block truncate"
                            >
                              {rv.product_name}
                            </Link>
                            <p className="text-[10px] text-muted truncate">
                              {rv.colour_name} · {formatINR(rv.selling_price_paise)} ·{" "}
                              <span className="text-champagne">{rv.label}</span>
                            </p>
                          </div>
                        </div>
                        {rv.product_id === product.id && (
                          <button
                            type="button"
                            onClick={() => onTryVariant(rv.variant_id)}
                            className="px-2 py-1 border border-obsidian text-[10px] font-ui uppercase shrink-0 hover:bg-obsidian hover:text-ivory"
                          >
                            Try
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-muted italic">{result.guidance_disclaimer}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
