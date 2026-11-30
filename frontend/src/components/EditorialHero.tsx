"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useStore } from "@/context/StoreContext";

gsap.registerPlugin(ScrollTrigger);

interface EditorialHeroProps {
  slides: { title: string; image_url: string; slug?: string }[];
}

export function EditorialHero({ slides }: EditorialHeroProps) {
  const { t } = useStore();
  const sectionRef = useRef<HTMLElement | null>(null);
  const imgWrapRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const heroImages =
    slides.length > 0
      ? slides
      : [
          { title: "SHAPE U Atelier", image_url: "/brand/shapeu-logo.webp" },
        ];

  // Animation 1: Editorial Hero Reveal with GSAP + ScrollTrigger (honours prefers-reduced-motion)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !sectionRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from(".hero-reveal-line", {
        yPercent: 110,
        opacity: 0,
        duration: 0.95,
        stagger: 0.14,
        ease: "power3.out",
      });
      gsap.from(".hero-fade-in", {
        y: 22,
        opacity: 0,
        duration: 0.85,
        delay: 0.35,
        stagger: 0.12,
        ease: "power2.out",
      });
      if (imgWrapRef.current) {
        gsap.to(imgWrapRef.current, {
          yPercent: 8,
          ease: "none",
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        });
      }
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  // Slow restrained editorial slide cross-fade
  useEffect(() => {
    if (heroImages.length <= 1) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % heroImages.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [heroImages.length]);

  return (
    <section
      ref={sectionRef}
      className="relative border-b border-champagne/30 overflow-hidden bg-ivory"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Asymmetrical Editorial Typography Column (7 cols) */}
          <div className="lg:col-span-7 space-y-5 sm:space-y-8">
            <div className="overflow-hidden">
              <p className="hero-reveal-line font-ui text-[10px] sm:text-[11px] uppercase tracking-[0.24em] sm:tracking-[0.28em] text-champagne">
                {t("hero_eyebrow")}
              </p>
            </div>

            <div className="space-y-1">
              <div className="overflow-hidden">
                <h1 className="hero-reveal-line font-display text-[2.45rem] sm:text-6xl lg:text-7xl font-normal leading-[1.06] text-obsidian tracking-[-0.01em]">
                  {t("hero_headline")}
                </h1>
              </div>
            </div>

            <p className="hero-fade-in text-sm sm:text-lg text-muted max-w-xl leading-relaxed font-sans">
              {t("hero_sub")}
            </p>

            <div className="hero-fade-in grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-3 sm:gap-4 pt-1">
              <Link href="/shop" className="btn-primary px-4 sm:px-7 text-[11px] sm:text-xs text-center">
                {t("hero_cta_explore")}
              </Link>
              <Link href="/colour-studio" className="btn-outline px-4 sm:px-7 text-[11px] sm:text-xs text-center">
                {t("hero_cta_colours")}
              </Link>
            </div>

            <div className="hero-fade-in pt-4 sm:pt-6 border-t border-champagne/30 flex flex-wrap gap-3 sm:gap-8 text-[10px] sm:text-xs font-ui uppercase tracking-[0.14em] sm:tracking-[0.16em] text-muted">
              <span>{t("tagline")}</span>
              <span className="text-champagne">·</span>
              <span>{t("secondary_tagline")}</span>
            </div>
          </div>

          {/* Asymmetrical Large Editorial Garment Stage (5 cols) */}
          <div className="lg:col-span-5 max-w-[360px] sm:max-w-[440px] lg:max-w-none w-full mx-auto">
            <div className="relative border border-champagne/50 bg-white p-3">
              <div
                ref={imgWrapRef}
                className="relative aspect-[3/4] w-full overflow-hidden bg-ivory"
              >
                {heroImages.map((slide, idx) => (
                  <img
                    key={`${slide.image_url}-${idx}`}
                    src={slide.image_url}
                    alt={slide.title}
                    className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${
                      idx === activeIdx ? "opacity-100" : "opacity-0"
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between pt-3 px-1">
                <span className="font-editorial italic text-sm text-ink truncate">
                  {heroImages[activeIdx]?.title}
                </span>
                {heroImages.length > 1 && (
                  <div className="flex items-center gap-2">
                    {heroImages.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        aria-label={`Show look ${i + 1}`}
                        onClick={() => setActiveIdx(i)}
                        className={`h-[2px] transition-all ${
                          i === activeIdx ? "w-6 bg-obsidian" : "w-3 bg-beige"
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
