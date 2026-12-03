"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Camera,
  Check,
  MoveHorizontal,
  RefreshCw,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch, formatINR, trackAnalyticsEvent } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

interface VirtualFittingStudioModalProps {
  open: boolean;
  onClose: () => void;
  product?: any | null;
  productSlug?: string | null;
  initialVariantId?: string | null;
}

const UPLOAD_GUIDELINES = [
  "Use a clear, well-lit photograph in natural daylight.",
  "Face the camera naturally with shoulders and torso visible.",
  "Use a full-body photograph for full-length maxi dresses or gowns.",
  "Avoid group photographs—include only yourself.",
  "Avoid heavy obstructions (bags, scarves hiding silhouette) and excessive filters.",
];

export function VirtualFittingStudioModal({
  open,
  onClose,
  product: initialProduct = null,
  productSlug = null,
  initialVariantId = null,
}: VirtualFittingStudioModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const { refreshCart, triggerFlyToBag } = useStore();

  const [product, setProduct] = useState<any | null>(initialProduct);
  const [loadingProduct, setLoadingProduct] = useState(false);
  const [selectedColour, setSelectedColour] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [quota, setQuota] = useState<any | null>(null);

  // Customer photo upload state
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [adultChecked, setAdultChecked] = useState(false);

  // Generation & Polling state
  const [generating, setGenerating] = useState(false);
  const [sessionData, setSessionData] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingLook, setSavingLook] = useState(false);
  const [addingToBag, setAddingToBag] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Before-and-After draggable slider state (0 to 100%)
  const [sliderPos, setSliderPos] = useState(55);
  const [draggingSlider, setDraggingSlider] = useState(false);
  const [compareWidth, setCompareWidth] = useState<number>(0);
  const compareRef = useRef<HTMLDivElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const resultImgRef = useRef<HTMLImageElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync product when opened with product or productSlug
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setActionMsg(null);

    apiFetch("/try-on/quota").then(setQuota).catch(() => {});

    if (initialProduct) {
      setProduct(initialProduct);
    } else if (productSlug) {
      setLoadingProduct(true);
      apiFetch(`/products/${productSlug}`)
        .then((p) => setProduct(p))
        .catch(() => setErrorMsg("Unable to load garment details."))
        .finally(() => setLoadingProduct(false));
    }
  }, [open, initialProduct, productSlug]);

  // Select initial colour/variant
  useEffect(() => {
    if (!product?.variants?.length) return;
    const targetVar =
      (initialVariantId && product.variants.find((v: any) => v.id === initialVariantId)) ||
      product.variants.find((v: any) => v.is_available && v.available_stock > 0) ||
      product.variants[0];
    if (targetVar) {
      setSelectedColour(targetVar.colour_name);
      setSelectedVariantId(targetVar.id);
    }
  }, [product, initialVariantId]);

  // Accessible Escape key, body scroll lock, & cleanup polling timer
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, [open, onClose]);

  const variants: any[] = product?.variants || [];
  const distinctColours = Array.from(
    new Map(variants.map((v) => [v.colour_name, v.colour_hex])).entries()
  );
  const sizesForColour = variants.filter((v) => v.colour_name === selectedColour);
  const activeVariant =
    variants.find((v) => v.id === selectedVariantId) ||
    sizesForColour[0] ||
    variants[0] ||
    null;

  const activeGarmentImage =
    activeVariant?.garment_image_url ||
    product?.images?.find(
      (img: any) =>
        img.variant_id === activeVariant?.id ||
        (img.colour_name &&
          activeVariant?.colour_name &&
          img.colour_name.toLowerCase() === activeVariant.colour_name.toLowerCase())
    )?.url ||
    product?.primary_image ||
    "/brand/shapeu-logo.webp";

  const handleSelectPhoto = useCallback(
    (file: File | null) => {
      if (!file) return;
      const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
      if (!validTypes.includes(file.type.toLowerCase()) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
        setErrorMsg("Please upload a JPG, JPEG, PNG, or WebP photograph.");
        return;
      }
      const maxMb = quota?.max_upload_mb || 10;
      if (file.size > maxMb * 1024 * 1024) {
        setErrorMsg(`Photograph exceeds the ${maxMb} MB maximum size limit.`);
        return;
      }
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoFile(file);
      setPhotoPreviewUrl(URL.createObjectURL(file));
      setSessionData(null);
      setErrorMsg(null);
      setActionMsg(null);
    },
    [photoPreviewUrl, quota]
  );

  const handleDeletePhoto = async () => {
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    if (sessionData?.session_id) {
      await apiFetch(`/try-on/session/${sessionData.session_id}`, { method: "DELETE" }).catch(
        () => {}
      );
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    setSessionData(null);
    setGenerating(false);
    setActionMsg("Your photograph and temporary try-on data have been deleted.");
  };

  const pollStatus = useCallback(async (jobId: string) => {
    try {
      const statusRes = await apiFetch<any>(`/try-on/status/${jobId}`);
      setSessionData(statusRes);
      if (statusRes.status === "completed") {
        setGenerating(false);
        setSliderPos(55);
        apiFetch("/try-on/quota").then(setQuota).catch(() => {});
        return;
      }
      if (statusRes.status === "failed" || statusRes.status === "cancelled") {
        setGenerating(false);
        setErrorMsg(
          statusRes.error_message ||
            "Virtual try-on could not process this photograph. Please try another well-lit photo."
        );
        return;
      }
      const delay = Math.max(1200, Number(statusRes.poll_interval_ms || 2000));
      pollTimerRef.current = setTimeout(() => pollStatus(jobId), delay);
    } catch (err: any) {
      setGenerating(false);
      setErrorMsg(err.message || "Lost connection while checking Virtual Try-On status.");
    }
  }, []);

  const handleGenerate = async (overrideVariantId?: string) => {
    const varId = overrideVariantId || activeVariant?.id || "";
    if (!product?.id || !photoFile) {
      setErrorMsg("Please upload your photograph first.");
      return;
    }
    if (!consentChecked || !adultChecked) {
      setErrorMsg(
        "Please confirm both the AI privacy consent and that this is a photograph of yourself (18+)."
      );
      return;
    }

    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    setErrorMsg(null);
    setActionMsg(null);
    setGenerating(true);

    try {
      const fd = new FormData();
      fd.append("product_id", product.id);
      if (varId) fd.append("variant_id", varId);
      fd.append("consent_confirmed", "true");
      fd.append("adult_self_confirmed", "true");
      fd.append("file", photoFile);

      const res = await apiFetch<any>("/try-on/generate", {
        method: "POST",
        body: fd,
      });
      setSessionData(res);

      if (res.status === "completed" && res.result_image_url) {
        setGenerating(false);
        setSliderPos(55);
        apiFetch("/try-on/quota").then(setQuota).catch(() => {});
        return;
      }
      if (res.status === "failed") {
        setGenerating(false);
        setErrorMsg(res.error_message || "Generation failed.");
        return;
      }
      const delay = Math.max(1200, Number(res.poll_interval_ms || 2000));
      pollTimerRef.current = setTimeout(() => pollStatus(res.job_id), delay);
    } catch (err: any) {
      setGenerating(false);
      setErrorMsg(err.message || "Unable to start Virtual Try-On generation.");
    }
  };

  const handleCancelGeneration = async () => {
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    if (sessionData?.session_id) {
      await apiFetch(`/try-on/session/${sessionData.session_id}/cancel`, {
        method: "POST",
      }).catch(() => {});
    }
    setGenerating(false);
    setActionMsg("Generation cancelled.");
  };

  const handleSavePrivately = async () => {
    if (!sessionData?.session_id) return;
    setSavingLook(true);
    try {
      const updated = await apiFetch<any>(
        `/try-on/session/${sessionData.session_id}/save`,
        { method: "POST" }
      );
      setSessionData(updated);
      setActionMsg("Look saved privately in your current session.");
    } catch (err: any) {
      setErrorMsg(err.message || "Could not save look.");
    } finally {
      setSavingLook(false);
    }
  };

  const handleAddToCartFromStudio = async () => {
    if (!product || !activeVariant || !activeVariant.is_available || activeVariant.available_stock <= 0) {
      setErrorMsg("Selected size & colour variant is currently out of stock.");
      return;
    }
    setAddingToBag(true);
    setErrorMsg(null);
    try {
      await apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: product.id,
          variant_id: activeVariant.id,
          quantity: 1,
        }),
      });
      triggerFlyToBag(activeGarmentImage, resultImgRef.current?.getBoundingClientRect());
      trackAnalyticsEvent("tryon_add_to_bag", {
        product_id: product.id,
        metadata: { variant_id: activeVariant.id, colour_name: activeVariant.colour_name },
      });
      await refreshCart();
      setActionMsg(
        `Added ${product.name} (${activeVariant.colour_name} / ${activeVariant.size}) to your bag.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Could not add item to bag.");
    } finally {
      setAddingToBag(false);
    }
  };

  const updateSliderFromPointer = (clientX: number) => {
    const rect = compareRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
    setSliderPos(pct);
  };

  const honestStatusLabel = () => {
    const st = sessionData?.status;
    if (!st || st === "queued") return "Preparing your garment and photograph safely...";
    if (st === "starting") return "Connecting to open-source FASHN VTON v1.5 Studio (free)...";
    if (st === "in_queue") return "Queued in FASHN VTON v1.5 Studio (waiting for worker slot)...";
    if (st === "processing") return "Draping garment onto your silhouette...";
    return "Generating your virtual look...";
  };

  const isCompleted = sessionData?.status === "completed" && Boolean(sessionData?.result_image_url);
  const canBuy = Boolean(
    activeVariant && activeVariant.is_available && activeVariant.available_stock > 0
  );

  // Keep Before/After image overlay width synced cleanly across mobile/tablet resizes
  useEffect(() => {
    if (!open || !isCompleted) return;
    const syncWidth = () => {
      if (compareRef.current) setCompareWidth(compareRef.current.clientWidth);
    };
    syncWidth();
    window.addEventListener("resize", syncWidth);
    return () => window.removeEventListener("resize", syncWidth);
  }, [open, isCompleted]);

  // Smoothly reveal generated look at top of mobile viewport once ready
  useEffect(() => {
    if (isCompleted && modalBodyRef.current) {
      modalBodyRef.current.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    }
  }, [isCompleted, prefersReducedMotion]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.25 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="My Virtual Fitting Studio"
          className="fixed inset-0 z-50 bg-obsidian/75 flex items-center justify-center p-0 sm:p-4 lg:p-6 overflow-hidden"
        >
          {/* Animation 1: Virtual studio curtain-inspired entrance (full-screen 100dvh on mobile) */}
          <motion.div
            ref={modalRef}
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, y: 20, clipPath: "inset(0 0 12% 0)" }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 12, clipPath: "inset(0 0 10% 0)" }
            }
            transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[100dvh] sm:h-auto sm:max-w-6xl sm:max-h-[92vh] bg-ivory border-0 sm:border sm:border-champagne/60 flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Studio Header */}
            <header className="bg-obsidian text-ivory px-3.5 sm:px-7 py-3 sm:py-4 border-b border-champagne/40 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-ui text-[9px] sm:text-[10px] uppercase tracking-[0.18em] sm:tracking-[0.24em] text-champagne flex items-center gap-1.5 truncate">
                    <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="truncate">SHAPE U · Free FASHN VTON v1.5</span>
                  </p>
                  {quota && (
                    <span className="sm:hidden text-[9px] font-ui text-ivory/90 bg-white/10 border border-champagne/40 px-2 py-0.5 shrink-0">
                      {quota.remaining_today}/{quota.daily_limit} free
                    </span>
                  )}
                </div>
                <h2 className="font-display text-xl sm:text-3xl text-ivory truncate mt-0.5">
                  My Virtual Fitting Studio
                </h2>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {quota && (
                  <span className="hidden sm:inline-block text-[11px] font-ui text-beige/85 border border-champagne/40 px-3 py-1">
                    {quota.remaining_today} / {quota.daily_limit} free tries remaining today
                  </span>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Virtual Fitting Studio"
                  className="w-11 h-11 sm:w-9 sm:h-9 border border-champagne/40 flex items-center justify-center text-ivory hover:bg-champagne hover:text-obsidian transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* Studio Body */}
            <div ref={modalBodyRef} className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-6 lg:p-8">
              {loadingProduct || !product ? (
                <div className="py-16 text-center text-sm text-muted">
                  Loading garment for My Virtual Fitting Studio...
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 lg:gap-8">
                  {/* Left Column: Visual Stage (Upload Preview OR Scanning OR Before-After Comparison Slider) */}
                  <div className="lg:col-span-7 space-y-3 sm:space-y-4">
                    <div className="bg-white border border-champagne/40 p-2.5 sm:p-4">
                      {!photoPreviewUrl ? (
                        /* Drag & Drop Upload + Mobile Camera Capture */
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOver(true);
                          }}
                          onDragLeave={() => setDragOver(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOver(false);
                            handleSelectPhoto(e.dataTransfer.files?.[0] || null);
                          }}
                          className={`min-h-[300px] sm:aspect-[3/4] sm:max-h-[540px] w-full mx-auto border border-dashed flex flex-col items-center justify-center p-4 sm:p-6 text-center space-y-4 sm:space-y-5 transition-colors ${
                            dragOver
                              ? "border-obsidian bg-beige/40"
                              : "border-champagne/70 bg-ivory/70"
                          }`}
                        >
                          <div className="w-12 h-12 sm:w-14 sm:h-14 border border-champagne bg-white flex items-center justify-center text-obsidian">
                            <Upload className="w-5 h-5 sm:w-6 sm:h-6" />
                          </div>
                          <div className="space-y-1.5 max-w-md">
                            <p className="font-display text-xl sm:text-2xl text-obsidian">
                              Upload Your Photograph
                            </p>
                            <p className="text-xs text-muted leading-relaxed">
                              Choose a photo (JPG, PNG, WebP up to {quota?.max_upload_mb || 10} MB)
                              or take a quick selfie / full-body shot with your camera.
                            </p>
                          </div>

                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-2.5 sm:gap-3 w-full max-w-md">
                            <label className="btn-primary py-3 px-3 sm:px-5 min-h-[44px] cursor-pointer text-[11px]">
                              <Upload className="w-4 h-4 shrink-0" /> Choose Photo
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  handleSelectPhoto(e.target.files?.[0] || null);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <label className="btn-outline py-3 px-3 sm:px-5 min-h-[44px] cursor-pointer text-[11px] bg-white">
                              <Camera className="w-4 h-4 shrink-0" /> Use Camera
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                capture="user"
                                className="hidden"
                                onChange={(e) => {
                                  handleSelectPhoto(e.target.files?.[0] || null);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </div>

                          {/* Compact collapsible guidelines on mobile, open on desktop */}
                          <details className="sm:hidden text-left text-[11px] text-muted bg-white border border-beige p-3 w-full max-w-md">
                            <summary className="font-ui uppercase tracking-wider text-obsidian text-[10px] cursor-pointer select-none">
                              Photo Guidelines for Best Results ▾
                            </summary>
                            <ul className="space-y-1 mt-2">
                              {UPLOAD_GUIDELINES.map((g) => (
                                <li key={g} className="flex items-start gap-1.5">
                                  <Check className="w-3 h-3 text-champagne shrink-0 mt-0.5" />
                                  <span>{g}</span>
                                </li>
                              ))}
                            </ul>
                          </details>

                          <ul className="hidden sm:block text-left text-[11px] text-muted space-y-1 bg-white border border-beige p-3.5 w-full max-w-md">
                            <li className="font-ui uppercase tracking-wider text-obsidian text-[10px] mb-1">
                              Photo Guidelines for Best Results
                            </li>
                            {UPLOAD_GUIDELINES.map((g) => (
                              <li key={g} className="flex items-start gap-1.5">
                                <Check className="w-3 h-3 text-champagne shrink-0 mt-0.5" />
                                <span>{g}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : isCompleted ? (
                        /* Animation 3: Completed Result + Touch-Smooth Before-and-After Comparison Slider */
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: prefersReducedMotion ? 0 : 0.45 }}
                          className="space-y-2.5 sm:space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] sm:text-[11px] font-ui uppercase tracking-wider">
                            <span className="text-champagne font-semibold">
                              Before &amp; After Virtual Reveal
                            </span>
                            <span className="text-muted">Swipe or slide to compare</span>
                          </div>

                          <div
                            ref={compareRef}
                            onMouseDown={(e) => {
                              setDraggingSlider(true);
                              updateSliderFromPointer(e.clientX);
                            }}
                            onMouseMove={(e) => {
                              if (draggingSlider) updateSliderFromPointer(e.clientX);
                            }}
                            onMouseUp={() => setDraggingSlider(false)}
                            onMouseLeave={() => setDraggingSlider(false)}
                            onTouchStart={(e) => {
                              setDraggingSlider(true);
                              if (e.touches[0]) updateSliderFromPointer(e.touches[0].clientX);
                            }}
                            onTouchMove={(e) => {
                              if (e.touches[0]) updateSliderFromPointer(e.touches[0].clientX);
                            }}
                            onTouchEnd={() => setDraggingSlider(false)}
                            className="relative aspect-[3/4] max-h-[48dvh] sm:max-h-[540px] w-full mx-auto overflow-hidden bg-ivory border border-beige select-none cursor-ew-resize touch-none"
                          >
                            {/* After (Generated Outfit Result) */}
                            <img
                              ref={resultImgRef}
                              src={sessionData.result_image_url}
                              alt={`Virtual try-on look wearing ${product.name}`}
                              className="w-full h-full object-contain bg-ivory pointer-events-none"
                            />

                            {/* Before (Original Photo clipped to sliderPos%) */}
                            <div
                              className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-champagne pointer-events-none"
                              style={{ width: `${sliderPos}%` }}
                            >
                              <img
                                src={photoPreviewUrl}
                                alt="Original customer photograph"
                                className="h-full max-w-none object-contain bg-ivory"
                                style={{
                                  width: compareWidth
                                    ? `${compareWidth}px`
                                    : compareRef.current?.clientWidth
                                    ? `${compareRef.current.clientWidth}px`
                                    : "100%",
                                }}
                              />
                            </div>

                            {/* Corner Labels */}
                            <span className="absolute top-2.5 left-2.5 bg-obsidian/80 text-ivory text-[9px] sm:text-[10px] font-ui uppercase tracking-wider px-2 py-0.5 pointer-events-none">
                              Original
                            </span>
                            <span className="absolute top-2.5 right-2.5 bg-obsidian/85 text-champagne text-[9px] sm:text-[10px] font-ui uppercase tracking-wider px-2 py-0.5 pointer-events-none">
                              Virtual Look
                            </span>

                            {/* Vertical Divider & Drag Handle */}
                            <div
                              className="absolute inset-y-0 w-0.5 bg-champagne pointer-events-none"
                              style={{ left: `${sliderPos}%` }}
                            >
                              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 bg-obsidian text-ivory border border-champagne flex items-center justify-center shadow">
                                <MoveHorizontal className="w-4 h-4" />
                              </div>
                            </div>
                          </div>

                          {/* Accessible Keyboard & Thumb Comparison Range */}
                          <input
                            type="range"
                            min={2}
                            max={98}
                            value={Math.round(sliderPos)}
                            onChange={(e) => setSliderPos(Number(e.target.value))}
                            aria-label="Before and after comparison slider"
                            className="w-full h-7 accent-obsidian cursor-pointer"
                          />
                        </motion.div>
                      ) : (
                        /* Photo Preview + Animation 2: Fabric Shimmer / Scanning Overlay when Generating */
                        <div className="space-y-3">
                          <div className="relative aspect-[3/4] max-h-[48dvh] sm:max-h-[540px] w-full mx-auto overflow-hidden bg-ivory border border-beige">
                            <img
                              src={photoPreviewUrl}
                              alt="Uploaded customer preview"
                              className="w-full h-full object-contain"
                            />

                            {generating && (
                              <div className="absolute inset-0 bg-obsidian/35 flex flex-col justify-between p-4">
                                {!prefersReducedMotion && (
                                  <motion.div
                                    initial={{ y: "-10%" }}
                                    animate={{ y: "105%" }}
                                    transition={{
                                      repeat: Infinity,
                                      duration: 2.0,
                                      ease: "easeInOut",
                                    }}
                                    className="w-full h-24 bg-gradient-to-b from-transparent via-champagne/40 to-transparent border-y border-champagne/70 pointer-events-none"
                                  />
                                )}
                                <div className="mt-auto bg-obsidian/92 text-ivory border border-champagne/60 p-4 space-y-2">
                                  <p className="font-ui text-[10px] uppercase tracking-[0.2em] text-champagne">
                                    Virtual Fitting In Progress
                                  </p>
                                  <p className="text-xs text-ivory">{honestStatusLabel()}</p>
                                  <button
                                    type="button"
                                    onClick={handleCancelGeneration}
                                    className="text-[11px] font-ui uppercase tracking-wider text-dustyrose underline"
                                  >
                                    Cancel Generation
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <label className="inline-flex items-center gap-1.5 font-ui uppercase tracking-wider text-obsidian hover:text-champagne cursor-pointer underline">
                              <RefreshCw className="w-3.5 h-3.5" /> Replace Photo
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  handleSelectPhoto(e.target.files?.[0] || null);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={handleDeletePhoto}
                              className="inline-flex items-center gap-1.5 font-ui uppercase tracking-wider text-red-700 hover:underline"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete My Photo
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Explicit Privacy & Fit Disclaimer */}
                    <p className="text-[11px] text-muted bg-white border border-beige px-4 py-2.5 leading-relaxed">
                      AI-generated previews are for visual styling purposes only. Actual garment
                      appearance, size, fit, fabric and colour may vary. Always check measurements
                      in the{" "}
                      <Link href={`/products/${product.slug}`} className="underline text-obsidian">
                        Size Chart
                      </Link>{" "}
                      before purchasing.
                    </p>
                  </div>

                  {/* Right Column: Selected Product, Colour Variants, Consent & Actions */}
                  <div className="lg:col-span-5 space-y-5">
                    {/* Garment Card */}
                    <div className="bg-white border border-beige p-4 flex gap-4 items-start">
                      <img
                        src={activeGarmentImage}
                        alt={product.name}
                        className="w-20 h-28 object-cover border border-beige bg-ivory shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="font-ui text-[10px] uppercase tracking-[0.18em] text-champagne">
                          Selected Garment · {product.fashn_category || "auto"}
                        </p>
                        <h3 className="font-display text-2xl text-obsidian leading-snug">
                          {product.name}
                        </h3>
                        <p className="font-ui text-base font-semibold text-obsidian">
                          {formatINR(
                            activeVariant?.selling_price_paise ?? product.selling_price_paise
                          )}
                        </p>
                        {activeVariant && (
                          <p className="text-[11px] text-muted font-ui">
                            {activeVariant.colour_name} · Size {activeVariant.size} ·{" "}
                            {canBuy
                              ? `${activeVariant.available_stock} in stock`
                              : "Out of stock"}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Colour Variant Picker (Try Another Colour uses exact colour garment photo) */}
                    {distinctColours.length > 0 && (
                      <div className="bg-white border border-beige p-4 space-y-2.5">
                        <p className="font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
                          {isCompleted ? "Try Another Colour:" : "Available Colours:"}{" "}
                          <span className="text-obsidian font-semibold">{selectedColour}</span>
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {distinctColours.map(([cname, chex]) => {
                            const active = selectedColour === cname;
                            const firstVar =
                              variants.find((v) => v.colour_name === cname && v.is_available) ||
                              variants.find((v) => v.colour_name === cname);
                            return (
                              <button
                                key={cname}
                                type="button"
                                onClick={() => {
                                  setSelectedColour(cname);
                                  if (firstVar) {
                                    setSelectedVariantId(firstVar.id);
                                    if (isCompleted && photoFile) {
                                      handleGenerate(firstVar.id);
                                    }
                                  }
                                }}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 border text-xs font-ui transition-colors ${
                                  active
                                    ? "bg-obsidian text-ivory border-obsidian"
                                    : "bg-ivory/50 text-ink border-beige hover:border-champagne"
                                }`}
                              >
                                <span
                                  className="w-3.5 h-3.5 border border-current"
                                  style={{ backgroundColor: chex || "#B89B5E" }}
                                />
                                {cname}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Size Picker (for direct Add to Cart from Studio) */}
                    {sizesForColour.length > 0 && (
                      <div className="bg-white border border-beige p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="font-ui text-[11px] uppercase tracking-[0.16em] text-muted">
                            Size for Purchase:{" "}
                            <span className="text-obsidian font-semibold">
                              {activeVariant?.size}
                            </span>
                          </p>
                          <Link
                            href={`/products/${product.slug}`}
                            onClick={onClose}
                            className="inline-flex items-center gap-1 text-[11px] font-ui text-champagne underline"
                          >
                            <Ruler className="w-3 h-3" /> Measurement Guide
                          </Link>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {sizesForColour.map((v) => {
                            const unavail = !v.is_available || v.available_stock <= 0;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                disabled={unavail}
                                onClick={() => setSelectedVariantId(v.id)}
                                className={`px-3 py-1.5 border text-xs font-ui ${
                                  v.id === activeVariant?.id
                                    ? "bg-obsidian text-ivory border-obsidian"
                                    : "bg-white text-ink border-beige hover:border-champagne"
                                } ${unavail ? "opacity-40 line-through" : ""}`}
                              >
                                {v.size}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Privacy & Consent Checkboxes */}
                    <div className="bg-white border border-champagne/45 p-4 space-y-3 text-xs">
                      <div className="flex items-start gap-2 text-obsidian">
                        <ShieldCheck className="w-4 h-4 text-champagne shrink-0 mt-0.5" />
                        <p className="font-ui uppercase tracking-wider text-[10px]">
                          Privacy &amp; Responsible AI Processing
                        </p>
                      </div>
                      <label className="flex items-start gap-2.5 cursor-pointer text-ink">
                        <input
                          type="checkbox"
                          checked={consentChecked}
                          onChange={(e) => setConsentChecked(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          I consent to sending my uploaded photo securely over HTTPS to the
                          open-source FASHN VTON v1.5 virtual fitting engine solely to generate
                          this preview. Temporary results expire automatically, are never used
                          for marketing or training, and can be deleted at any time.
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 cursor-pointer text-ink">
                        <input
                          type="checkbox"
                          checked={adultChecked}
                          onChange={(e) => setAdultChecked(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          I confirm I am 18+ and uploading my own photograph (no third-party photos
                          without permission).
                        </span>
                      </label>
                    </div>

                    {errorMsg && (
                      <div className="bg-dustyrose/20 border border-dustyrose px-4 py-3 text-xs text-obsidian">
                        {errorMsg}
                      </div>
                    )}
                    {actionMsg && (
                      <div className="bg-white border border-champagne px-4 py-3 text-xs text-obsidian">
                        {actionMsg}
                      </div>
                    )}

                    {/* Studio Action Buttons */}
                    <div className="space-y-2.5">
                      {!isCompleted ? (
                        <button
                          type="button"
                          disabled={generating || !photoFile || !consentChecked || !adultChecked}
                          onClick={() => handleGenerate()}
                          className="btn-primary w-full"
                        >
                          <Sparkles className="w-4 h-4" />
                          {generating ? "Generating Your Look..." : "Generate My Look"}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={!canBuy || addingToBag}
                            onClick={handleAddToCartFromStudio}
                            className="btn-primary w-full"
                          >
                            <ShoppingBag className="w-4 h-4" />
                            {addingToBag
                              ? "Adding to Bag..."
                              : canBuy
                              ? `Add Selected Product to Cart · ${formatINR(activeVariant.selling_price_paise)}`
                              : "Variant Out of Stock"}
                          </button>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {quota?.allow_save_look !== false && (
                              <button
                                type="button"
                                disabled={savingLook || sessionData?.result_saved_privately}
                                onClick={handleSavePrivately}
                                className="btn-outline w-full py-2.5 text-[11px]"
                              >
                                {sessionData?.result_saved_privately
                                  ? "Saved Privately ✓"
                                  : savingLook
                                  ? "Saving..."
                                  : "Save Look Privately"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleDeletePhoto}
                              className="btn-outline w-full py-2.5 text-[11px] border-red-700/40 text-red-700 hover:bg-red-700 hover:text-white"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete My Photo
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Sticky Quick Action Bar (thumb-friendly bottom controls inside 100dvh studio) */}
            {product && !loadingProduct && (
              <div className="lg:hidden shrink-0 bg-ivory/95 backdrop-blur-md border-t border-champagne/45 px-3.5 py-2.5 safe-pb flex items-center gap-2">
                {!isCompleted ? (
                  <button
                    type="button"
                    disabled={generating || !photoFile}
                    onClick={() => {
                      if (!consentChecked || !adultChecked) {
                        setErrorMsg(
                          "Please confirm both privacy checkboxes above before generating your look."
                        );
                        modalBodyRef.current?.scrollTo({
                          top: modalBodyRef.current.scrollHeight,
                          behavior: prefersReducedMotion ? "auto" : "smooth",
                        });
                        return;
                      }
                      handleGenerate();
                    }}
                    className="btn-primary flex-1 py-3 px-4 min-h-[44px] text-[11px]"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    {generating
                      ? "Generating..."
                      : !photoFile
                      ? "Upload Photo Above"
                      : !consentChecked || !adultChecked
                      ? "Confirm Consent & Generate"
                      : "Generate My Look"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!canBuy || addingToBag}
                      onClick={handleAddToCartFromStudio}
                      className="btn-primary flex-1 py-3 px-3 min-h-[44px] text-[11px]"
                    >
                      <ShoppingBag className="w-4 h-4 shrink-0" />
                      {addingToBag
                        ? "Adding..."
                        : canBuy
                        ? `Add · ${formatINR(activeVariant.selling_price_paise)}`
                        : "Out of Stock"}
                    </button>
                    {quota?.allow_save_look !== false && (
                      <button
                        type="button"
                        disabled={savingLook || sessionData?.result_saved_privately}
                        onClick={handleSavePrivately}
                        className="btn-outline py-3 px-3 min-h-[44px] text-[10px] shrink-0"
                      >
                        {sessionData?.result_saved_privately ? "Saved ✓" : "Save"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDeletePhoto}
                      aria-label="Delete my photo"
                      className="w-11 h-11 border border-red-700/40 text-red-700 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
