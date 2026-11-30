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

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, setLang, t, cart, wishlistIds, settings, announcements, flyEvent } = useStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [consentChoice, setConsentChoice] = useState<string | null>("granted");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setConsentChoice(window.localStorage.getItem("shapeu_analytics_consent"));
    }
  }, []);

  // Admin portal uses its own dedicated layout chrome
  if (pathname?.startsWith("/admin")) {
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
        <div className="bg-obsidian text-ivory border-b border-champagne/30 text-[11px] tracking-[0.14em] uppercase font-ui">
          <div className="max-w-7xl mx-auto px-4 py-2 text-center">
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

      {/* Primary Header */}
      <header className="sticky top-0 z-40 bg-ivory/95 backdrop-blur-sm border-b border-champagne/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            {/* Mobile Menu Trigger + Language */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMobileMenuOpen(true)}
                className="xl:hidden p-1.5 text-obsidian hover:text-champagne transition-colors"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center border border-champagne/40 text-[11px] font-ui tracking-wider">
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`px-2 py-1 transition-colors ${
                    lang === "en" ? "bg-obsidian text-ivory" : "text-muted hover:text-obsidian"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("ta")}
                  className={`px-2 py-1 transition-colors ${
                    lang === "ta" ? "bg-obsidian text-ivory" : "text-muted hover:text-obsidian"
                  }`}
                >
                  தமிழ்
                </button>
              </div>
            </div>

            {/* Supplied SHAPE U Brand Identity Logo Slot */}
            <Link href="/" className="flex items-center justify-center" aria-label="SHAPE U Home">
              <img
                src={settings.logo_url || "/brand/shapeu-logo.svg"}
                alt="SHAPE U – Dress Collection"
                className="h-12 w-auto object-contain"
              />
            </Link>

            {/* Right Utility Icons (No Admin Login link here per spec) */}
            <div className="flex items-center gap-4 sm:gap-5">
              <button
                type="button"
                aria-label="Search products"
                onClick={() => setSearchOpen((s) => !s)}
                className="text-obsidian hover:text-champagne transition-colors"
              >
                <Search className="w-[18px] h-[18px]" />
              </button>
              <Link
                href="/account?tab=wishlist"
                aria-label="Wishlist"
                className="relative hidden sm:inline-flex text-obsidian hover:text-champagne transition-colors"
              >
                <Heart className="w-[18px] h-[18px]" />
                {wishlistIds.length > 0 && (
                  <span className="absolute -top-2 -right-2 bg-dustyrose text-obsidian text-[10px] font-ui w-4 h-4 flex items-center justify-center">
                    {wishlistIds.length}
                  </span>
                )}
              </Link>
              <Link
                href="/account"
                aria-label="Customer Account"
                className="hidden sm:inline-flex text-obsidian hover:text-champagne transition-colors"
              >
                <User className="w-[18px] h-[18px]" />
              </Link>
              <Link
                href="/bag"
                id="header-bag-target"
                aria-label="Shopping Bag"
                className="relative inline-flex text-obsidian hover:text-champagne transition-colors"
              >
                <ShoppingBag className="w-[18px] h-[18px]" />
                {(cart?.item_count || 0) > 0 && (
                  <span className="absolute -top-2 -right-2 bg-obsidian text-ivory text-[10px] font-ui w-4 h-4 flex items-center justify-center">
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
                className="max-w-3xl mx-auto px-4 py-4 flex items-center gap-3"
              >
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search kurtis, maxis, fabrics, colours or SKU..."
                  className="input-editorial"
                  autoFocus
                />
                <button type="submit" className="btn-primary py-2.5 px-6 shrink-0">
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="p-2 text-muted hover:text-obsidian"
                >
                  <X className="w-5 h-5" />
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Mobile Full-Height Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-obsidian/45 xl:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.25 }}
              onClick={(e) => e.stopPropagation()}
              className="w-80 max-w-[85vw] h-full bg-ivory border-r border-champagne/40 p-6 flex flex-col justify-between overflow-y-auto"
            >
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-champagne/30">
                  <span className="font-display text-xl tracking-[0.2em]">SHAPE U</span>
                  <button
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="mt-6 flex flex-col gap-4">
                  {navLinks.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="font-ui text-xs uppercase tracking-[0.16em] text-ink hover:text-champagne py-1 border-b border-beige/60"
                    >
                      {item.label}
                    </Link>
                  ))}
                </nav>
              </div>
              <div className="pt-6 text-xs text-muted space-y-1">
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
      <footer className="bg-obsidian text-ivory border-t border-champagne/40 mt-20 pb-20 xl:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
            <div className="space-y-4">
              <p className="font-display text-3xl tracking-[0.24em] text-ivory">SHAPE U</p>
              <p className="text-[11px] font-ui uppercase tracking-[0.22em] text-champagne">
                Dress Collection
              </p>
              <p className="text-sm text-beige/80 leading-relaxed">
                {t("tagline")} — {t("secondary_tagline")}
              </p>
              <p className="text-xs text-muted">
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
              </ul>
            </div>
          </div>

          <div className="mt-14 pt-8 border-t border-champagne/25 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-beige/70">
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
        className="xl:hidden fixed bottom-0 inset-x-0 z-40 bg-ivory/98 border-t border-champagne/40 grid grid-cols-5 py-2"
      >
        {[
          { href: "/", icon: Home, label: t("nav_home") },
          { href: "/shop", icon: Store, label: t("nav_shop") },
          { href: "/colour-studio", icon: Palette, label: "Colour" },
          { href: "/account?tab=wishlist", icon: Heart, label: t("nav_wishlist") },
          { href: "/account", icon: User, label: t("nav_account") },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-ui tracking-wider ${
                isActive ? "text-champagne" : "text-ink"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[64px]">{tab.label}</span>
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

      {/* Privacy-Conscious Analytics Consent Banner */}
      {consentChoice === null && (
        <div className="fixed bottom-16 xl:bottom-4 right-4 z-50 max-w-sm bg-obsidian text-ivory border border-champagne/50 p-4 text-xs space-y-3 shadow-lg">
          <p className="leading-relaxed text-beige">
            We use privacy-conscious storefront analytics to understand product demand. No third-party ad trackers are loaded.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConsent("granted")}
              className="px-3.5 py-1.5 bg-champagne text-obsidian font-ui uppercase tracking-wider text-[10px]"
            >
              Allow Analytics
            </button>
            <button
              type="button"
              onClick={() => setConsent("denied")}
              className="px-3.5 py-1.5 border border-beige/40 text-ivory font-ui uppercase tracking-wider text-[10px]"
            >
              Essential Only
            </button>
          </div>
        </div>
      )}
    </>
  );
}
