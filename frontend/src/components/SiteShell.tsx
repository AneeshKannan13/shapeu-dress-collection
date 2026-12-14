"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Heart,
  Home,
  Menu,
  Palette,
  Search,
  ShoppingBag,
  Store,
  User,
  X,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import { VirtualFittingStudioModal } from "@/components/VirtualFittingStudioModal";

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    lang,
    setLang,
    t,
    user,
    cart,
    wishlistIds,
    settings,
    announcements,
    flyEvent,
    tryOnTarget,
    closeTryOnStudio,
  } = useStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [consentChoice, setConsentChoice] = useState<string | null>("granted");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setConsentChoice(window.localStorage.getItem("shapeu_analytics_consent"));
    }
  }, []);

  if (pathname?.startsWith("/admin") || pathname?.startsWith("/vendor")) {
    return <>{children}</>;
  }

  const navLinks = [
    { label: t("nav_home"), href: "/" },
    { label: t("nav_shop"), href: "/shop" },
    { label: t("nav_new"), href: "/shop?new_arrivals=true" },
    { label: t("nav_maxis"), href: "/shop?category=maxi-dresses" },
    { label: t("nav_tops_kurtis"), href: "/shop?category=tops,kurtis" },
    { label: t("nav_two_piece"), href: "/shop?category=two-piece-sets" },
    { label: t("nav_three_piece"), href: "/shop?category=three-piece-sets" },
    { label: t("nav_colour_studio"), href: "/colour-studio" },
    { label: t("nav_about"), href: "/about" },
    { label: t("nav_contact"), href: "/contact" },
  ];

  const activeAnnouncement = announcements?.[0];
  const whatsappClean = String(settings.whatsapp_number || "+917708970473").replace(/[^\d]/g, "");
  const logoSrc = settings.logo_url || "/brand/shapeu-logo.webp";

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    setSearchOpen(false);
    router.push(q ? `/shop?q=${encodeURIComponent(q)}` : "/shop");
  };

  const setConsent = (choice: "granted" | "denied") => {
    window.localStorage.setItem("shapeu_analytics_consent", choice);
    setConsentChoice(choice);
  };

  return (
    <>
      {/* Announcement Bar */}
      {activeAnnouncement && (
        <div className="bg-obsidian text-ivory border-b border-champagne/30 text-[10px] sm:text-[11px] tracking-[0.12em] sm:tracking-[0.14em] uppercase font-ui">
          <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2 text-center leading-snug">
            {activeAnnouncement.link_url ? (
              <Link href={activeAnnouncement.link_url} className="hover:text-champagne transition-colors">
                {lang === "ta" && activeAnnouncement.title_ta
                  ? activeAnnouncement.title_ta
                  : activeAnnouncement.title}
              </Link>
            ) : (
              <span>
                {lang === "ta" && activeAnnouncement.title_ta
                  ? activeAnnouncement.title_ta
                  : activeAnnouncement.title}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Primary Header (Balanced 3-column layout for dead-center official logo on mobile & desktop) */}
      <header className="sticky top-0 z-40 bg-ivory/95 backdrop-blur-sm border-b border-champagne/30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center h-[72px] sm:h-[88px] gap-2">
            {/* Left: Mobile Menu Trigger + Language Switcher */}
            <div className="flex items-center gap-1.5 sm:gap-3 justify-self-start">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMobileMenuOpen(true)}
                className="xl:hidden w-10 h-10 -ml-2 flex items-center justify-center text-obsidian hover:text-champagne transition-colors"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center border border-champagne/40 text-[10px] sm:text-[11px] font-ui tracking-wider">
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`px-2 py-1 min-h-[28px] transition-colors ${
                    lang === "en" ? "bg-obsidian text-ivory" : "text-muted hover:text-obsidian"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("ta")}
                  className={`px-2 py-1 min-h-[28px] transition-colors ${
                    lang === "ta" ? "bg-obsidian text-ivory" : "text-muted hover:text-obsidian"
                  }`}
                >
                  தமிழ்
                </button>
              </div>
            </div>

            {/* Center: Official Supplied SHAPE U Brand Identity Logo */}
            <Link
              href="/"
              className="flex items-center justify-center py-1.5"
              aria-label="SHAPE U – Dress Collection Home"
            >
              <img
                src={logoSrc}
                alt="SHAPE U – Dress Collection"
                className="h-[54px] sm:h-[68px] w-auto object-contain select-none"
              />
            </Link>

            {/* Right: Utility Icons (No Admin Login link in customer navigation) */}
            <div className="flex items-center gap-1 sm:gap-4 justify-self-end">
              <button
                type="button"
                aria-label="Search products"
                onClick={() => setSearchOpen((s) => !s)}
                className="w-10 h-10 flex items-center justify-center text-obsidian hover:text-champagne transition-colors"
              >
                <Search className="w-[19px] h-[19px]" />
              </button>
              <Link
                href="/account?tab=wishlist"
                aria-label="Wishlist"
                className="relative hidden sm:inline-flex w-9 h-9 items-center justify-center text-obsidian hover:text-champagne transition-colors"
              >
                <Heart className="w-[18px] h-[18px]" />
                {wishlistIds.length > 0 && (
                  <span className="absolute top-0.5 right-0 bg-dustyrose text-obsidian text-[10px] font-ui w-4 h-4 flex items-center justify-center">
                    {wishlistIds.length}
                  </span>
                )}
              </Link>
              <Link
                href={
                  user?.is_admin
                    ? "/admin/dashboard"
                    : user?.is_vendor
                    ? "/vendor/dashboard"
                    : "/account"
                }
                aria-label={
                  user?.is_admin
                    ? "Admin Dashboard"
                    : user?.is_vendor
                    ? "Vendor Portal"
                    : "Customer Account"
                }
                className="hidden sm:inline-flex w-9 h-9 items-center justify-center text-obsidian hover:text-champagne transition-colors"
              >
                <User className="w-[18px] h-[18px]" />
              </Link>
              <Link
                href="/bag"
                id="header-bag-target"
                aria-label="Shopping Bag"
                className="relative inline-flex w-10 h-10 -mr-1.5 sm:mr-0 items-center justify-center text-obsidian hover:text-champagne transition-colors"
              >
                <ShoppingBag className="w-[19px] h-[19px]" />
                {(cart?.item_count || 0) > 0 && (
                  <span className="absolute top-1 right-1 bg-obsidian text-ivory text-[10px] font-ui min-w-[16px] h-4 px-1 flex items-center justify-center">
                    {cart?.item_count}
                  </span>
                )}
              </Link>
            </div>
          </div>

          {/* Desktop Primary Navigation Bar */}
          <nav
            aria-label="Primary Navigation"
            className="hidden xl:flex items-center justify-center gap-6 py-3 border-t border-champagne/20"
          >
            {navLinks.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`font-ui text-[11px] uppercase tracking-[0.14em] transition-colors whitespace-nowrap ${
                    active
                      ? "text-champagne border-b border-champagne pb-0.5"
                      : "text-ink hover:text-champagne"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Search Drawer */}
        <AnimatePresence>
          {searchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="border-t border-champagne/30 bg-white overflow-hidden"
            >
              <form
                onSubmit={handleSearchSubmit}
                className="max-w-3xl mx-auto px-3 sm:px-4 py-3 sm:py-4 flex items-center gap-2 sm:gap-3"
              >
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search kurtis, maxis, fabrics, colours..."
                  className="input-editorial text-sm"
                  autoFocus
                />
                <button type="submit" className="btn-primary py-2.5 px-4 sm:px-6 shrink-0">
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="w-10 h-10 flex items-center justify-center text-muted hover:text-obsidian shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Mobile Full-Height Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-obsidian/50 xl:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.25 }}
              onClick={(e) => e.stopPropagation()}
              className="w-[82vw] max-w-[320px] h-full bg-ivory border-r border-champagne/40 p-5 flex flex-col justify-between overflow-y-auto"
            >
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-champagne/30">
                  <img
                    src={logoSrc}
                    alt="SHAPE U – Dress Collection"
                    className="h-14 w-auto object-contain"
                  />
                  <button
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-10 h-10 flex items-center justify-center text-obsidian"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="mt-4 flex flex-col">
                  {navLinks.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="font-ui text-xs uppercase tracking-[0.16em] text-ink hover:text-champagne py-3.5 border-b border-beige/60"
                    >
                      {item.label}
                    </Link>
                  ))}
                </nav>
              </div>
              <div className="pt-6 text-xs text-muted space-y-1.5">
                <p className="font-editorial italic text-ink">{t("tagline")}</p>
                <p>WhatsApp: {settings.whatsapp_number || "+91 7708970473"}</p>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 pb-20 xl:pb-0">{children}</main>

      {/* Footer */}
      <footer className="bg-obsidian text-ivory border-t border-champagne/40 mt-14 sm:mt-20 pb-20 xl:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 sm:gap-10">
            <div className="space-y-4">
              {/* Warm Ivory Crest Plaque preserves exact official black & gold logo contrast on Obsidian */}
              <div className="inline-block bg-ivory px-4 py-3 border border-champagne/60">
                <img
                  src={logoSrc}
                  alt="SHAPE U – Dress Collection"
                  className="h-16 sm:h-20 w-auto object-contain"
                />
              </div>
              <p className="text-sm text-beige/85 leading-relaxed">
                {t("tagline")} — {t("secondary_tagline")}
              </p>
              <p className="text-xs text-muted leading-relaxed">
                {settings.about_text}
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="font-ui text-xs uppercase tracking-[0.2em] text-champagne">
                Atelier &amp; Shop
              </h3>
              <ul className="space-y-2.5 text-sm text-beige/85">
                <li><Link href="/shop" className="hover:text-champagne">All Collections</Link></li>
                <li><Link href="/shop?new_arrivals=true" className="hover:text-champagne">New Arrivals</Link></li>
                <li><Link href="/colour-studio" className="hover:text-champagne">AI Colour Studio</Link></li>
                <li><Link href="/about" className="hover:text-champagne">About SHAPE U</Link></li>
                <li><Link href="/track-order" className="hover:text-champagne">Order Tracking</Link></li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="font-ui text-xs uppercase tracking-[0.2em] text-champagne">
                Policies &amp; Care
              </h3>
              <ul className="space-y-2.5 text-sm text-beige/85">
                <li><Link href="/policies/shipping" className="hover:text-champagne">Shipping Policy</Link></li>
                <li><Link href="/policies/returns" className="hover:text-champagne">Return &amp; Exchange Policy</Link></li>
                <li><Link href="/policies/privacy" className="hover:text-champagne">Privacy Policy</Link></li>
                <li><Link href="/policies/terms" className="hover:text-champagne">Terms &amp; Conditions</Link></li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="font-ui text-xs uppercase tracking-[0.2em] text-champagne">
                Customer Support
              </h3>
              <ul className="space-y-2.5 text-sm text-beige/85">
                <li>
                  <a
                    href={`https://wa.me/${whatsappClean}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-champagne"
                  >
                    WhatsApp: {settings.whatsapp_number || "+91 7708970473"}
                  </a>
                </li>
                <li>
                  <a
                    href={settings.instagram_url || "https://www.instagram.com/the_shapeu/"}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-champagne"
                  >
                    Instagram: @the_shapeu
                  </a>
                </li>
                <li>
                  <Link href="/contact" className="hover:text-champagne">
                    Contact Atelier
                  </Link>
                </li>
                <li>
                  <Link href="/account?portal=vendor" className="hover:text-champagne text-champagne">
                    Vendor Partner Login
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 sm:mt-14 pt-6 sm:pt-8 border-t border-champagne/25 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-beige/70 text-center sm:text-left">
            <p>&copy; {new Date().getFullYear()} SHAPE U – Dress Collection. All rights reserved.</p>
            <p className="font-ui tracking-[0.14em] uppercase text-champagne">
              {t("developed_by")}
            </p>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (Home, Shop, Colour Studio, Wishlist, Account) */}
      <nav
        aria-label="Mobile Navigation"
        className="xl:hidden fixed bottom-0 inset-x-0 z-40 bg-ivory/95 backdrop-blur-md border-t border-champagne/40 grid grid-cols-5 safe-pb shadow-[0_-4px_18px_rgba(20,20,20,0.06)]"
      >
        {[
          { href: "/", icon: Home, label: t("nav_home") },
          { href: "/shop", icon: Store, label: t("nav_shop") },
          { href: "/colour-studio", icon: Palette, label: "Colour" },
          { href: "/account?tab=wishlist", icon: Heart, label: t("nav_wishlist") },
          {
            href: user?.is_admin
              ? "/admin/dashboard"
              : user?.is_vendor
              ? "/vendor/dashboard"
              : "/account",
            icon: User,
            label: user?.is_admin ? "Admin" : user?.is_vendor ? "Vendor" : t("nav_account"),
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive =
            tab.href === "/"
              ? pathname === "/"
              : pathname?.startsWith(tab.href.split("?")[0]);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 min-h-[56px] text-[10px] font-ui tracking-wider transition-colors ${
                isActive ? "text-obsidian font-semibold" : "text-muted"
              }`}
            >
              {isActive && (
                <span className="absolute top-0 inset-x-4 h-[2px] bg-champagne" />
              )}
              <Icon className={`w-[18px] h-[18px] ${isActive ? "text-champagne" : ""}`} />
              <span className="truncate max-w-[68px]">{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Animation 2: Product Fly-to-Bag Overlay */}
      <AnimatePresence>
        {flyEvent && (
          <motion.img
            key={flyEvent.id}
            src={flyEvent.imageUrl}
            alt=""
            aria-hidden="true"
            initial={{
              position: "fixed",
              left: flyEvent.startX - 28,
              top: flyEvent.startY - 36,
              width: 56,
              height: 72,
              opacity: 0.95,
              zIndex: 80,
              pointerEvents: "none",
            }}
            animate={{
              left: typeof window !== "undefined" ? window.innerWidth - 52 : 800,
              top: 22,
              width: 18,
              height: 22,
              opacity: 0.15,
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="object-cover border border-champagne"
          />
        )}
      </AnimatePresence>

      {/* Animation 2: Animated Quick-View Drawer */}
      <QuickViewDrawer />

      {/* Global My Virtual Fitting Studio Modal */}
      <VirtualFittingStudioModal
        open={Boolean(tryOnTarget)}
        onClose={closeTryOnStudio}
        product={tryOnTarget?.product || null}
        productSlug={tryOnTarget?.slug || null}
        initialVariantId={tryOnTarget?.variantId || null}
      />

      {/* Privacy-Conscious Analytics Consent Banner */}
      {consentChoice === null && (
        <div className="fixed bottom-[68px] xl:bottom-4 inset-x-3 sm:inset-x-auto sm:right-4 z-50 sm:max-w-sm bg-obsidian text-ivory border border-champagne/50 p-4 text-xs space-y-3 shadow-lg">
          <p className="leading-relaxed text-beige">
            We use privacy-conscious storefront analytics to understand product demand. No third-party ad trackers are loaded.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConsent("granted")}
              className="px-3.5 py-2 bg-champagne text-obsidian font-ui uppercase tracking-wider text-[10px]"
            >
              Allow Analytics
            </button>
            <button
              type="button"
              onClick={() => setConsent("denied")}
              className="px-3.5 py-2 border border-beige/40 text-ivory font-ui uppercase tracking-wider text-[10px]"
            >
              Essential Only
            </button>
          </div>
        </div>
      )}
    </>
  );
}
