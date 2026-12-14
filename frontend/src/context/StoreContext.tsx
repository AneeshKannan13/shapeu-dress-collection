"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, getStoredAccessToken, setStoredTokens } from "@/lib/api";
import { DICTIONARY, Lang } from "@/lib/i18n";

export interface AuthUser {
  id: string;
  email: string;
  phone?: string | null;
  full_name: string;
  roles: string[];
  is_admin: boolean;
  is_vendor?: boolean;
  vendor_profile?: {
    id: string;
    store_name: string;
    contact_phone?: string | null;
    city?: string | null;
    state?: string | null;
    gst_number?: string | null;
    status: string;
    is_verified: boolean;
  } | null;
  mfa_enabled: boolean;
  preferred_language: Lang;
}

export interface CartSummary {
  cart_id: string;
  items: any[];
  saved_for_later: any[];
  item_count: number;
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  free_shipping_threshold_paise: number;
  tax_paise: number;
  total_paise: number;
  coupon: { code: string; description?: string } | null;
  stock_issues: string[];
  can_checkout: boolean;
}

export interface FlyToBagEvent {
  id: number;
  imageUrl: string;
  startX: number;
  startY: number;
}

interface StoreContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
  user: AuthUser | null;
  authReady: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  cart: CartSummary | null;
  refreshCart: () => Promise<void>;
  wishlistIds: string[];
  toggleWishlist: (productId: string) => Promise<void>;
  colourProfile: any | null;
  refreshColourProfile: () => Promise<void>;
  settings: Record<string, any>;
  announcements: any[];
  quickViewSlug: string | null;
  setQuickViewSlug: (slug: string | null) => void;
  tryOnTarget: { slug: string; product?: any; variantId?: string | null } | null;
  openTryOnStudio: (target: { slug: string; product?: any; variantId?: string | null }) => void;
  closeTryOnStudio: () => void;
  flyEvent: FlyToBagEvent | null;
  triggerFlyToBag: (imageUrl: string, rect?: DOMRect | null) => void;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [colourProfile, setColourProfile] = useState<any | null>(null);
  const [settings, setSettings] = useState<Record<string, any>>({
    brand_name: "SHAPE U",
    brand_subtitle: "Dress Collection",
    tagline: "Elegance in Every Outfit",
    secondary_tagline: "Your Style. Your Statement.",
    developed_by: "SAGBAG INFOTECH",
    logo_url: "/brand/shapeu-logo.webp",
    instagram_url: "https://www.instagram.com/the_shapeu/",
    whatsapp_number: "+917708970473",
  });
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const [tryOnTarget, setTryOnTarget] = useState<{ slug: string; product?: any; variantId?: string | null } | null>(null);
  const [flyEvent, setFlyEvent] = useState<FlyToBagEvent | null>(null);

  const openTryOnStudio = useCallback(
    (target: { slug: string; product?: any; variantId?: string | null }) => setTryOnTarget(target),
    []
  );
  const closeTryOnStudio = useCallback(() => setTryOnTarget(null), []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("shapeu_lang", l);
      document.body.classList.toggle("lang-ta", l === "ta");
    }
  }, []);

  const t = useCallback(
    (key: string) => DICTIONARY[lang]?.[key] || DICTIONARY.en[key] || key,
    [lang]
  );

  const refreshCart = useCallback(async () => {
    try {
      const data = await apiFetch<CartSummary>("/cart");
      setCart(data);
    } catch {
      // Backend might be offline during static preview
    }
  }, []);

  const refreshColourProfile = useCallback(async () => {
    try {
      const data = await apiFetch<{ profile: any }>("/colour-studio/profile");
      setColourProfile(data.profile || null);
    } catch {
      // ignore
    }
  }, []);

  const refreshWishlist = useCallback(async () => {
    if (!getStoredAccessToken()) {
      setWishlistIds([]);
      return;
    }
    try {
      const items = await apiFetch<any[]>("/wishlist");
      setWishlistIds(items.map((i) => i.product_id));
    } catch {
      setWishlistIds([]);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    if (!getStoredAccessToken()) {
      setUser(null);
      setAuthReady(true);
      return null;
    }
    try {
      const me = await apiFetch<AuthUser>("/auth/me");
      setUser(me);
      await refreshWishlist();
      return me;
    } catch {
      setStoredTokens(null, null);
      setUser(null);
      return null;
    } finally {
      setAuthReady(true);
    }
  }, [refreshWishlist]);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setStoredTokens(null, null);
    setUser(null);
    setWishlistIds([]);
    await refreshCart();
  }, [refreshCart]);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!user) {
        if (typeof window !== "undefined") {
          window.location.href = "/account";
        }
        return;
      }
      if (wishlistIds.includes(productId)) {
        await apiFetch(`/wishlist/${productId}`, { method: "DELETE" });
        setWishlistIds((prev) => prev.filter((id) => id !== productId));
      } else {
        await apiFetch("/wishlist", {
          method: "POST",
          body: JSON.stringify({ product_id: productId }),
        });
        setWishlistIds((prev) => [...prev, productId]);
      }
    },
    [user, wishlistIds]
  );

  const triggerFlyToBag = useCallback((imageUrl: string, rect?: DOMRect | null) => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setFlyEvent({
      id: Date.now(),
      imageUrl,
      startX: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
      startY: rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
    });
    setTimeout(() => setFlyEvent(null), 750);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedLang = window.localStorage.getItem("shapeu_lang") as Lang | null;
      if (savedLang === "en" || savedLang === "ta") {
        setLang(savedLang);
      }
    }
    refreshUser();
    refreshCart();
    refreshColourProfile();
    apiFetch<any>("/storefront/bootstrap")
      .then((b) => {
        if (b?.settings) setSettings((prev) => ({ ...prev, ...b.settings }));
        if (b?.announcements) setAnnouncements(b.announcements);
      })
      .catch(() => {});
  }, [refreshUser, refreshCart, refreshColourProfile, setLang]);

  return (
    <StoreContext.Provider
      value={{
        lang,
        setLang,
        t,
        user,
        authReady,
        refreshUser,
        logout,
        cart,
        refreshCart,
        wishlistIds,
        toggleWishlist,
        colourProfile,
        refreshColourProfile,
        settings,
        announcements,
        quickViewSlug,
        setQuickViewSlug,
        tryOnTarget,
        openTryOnStudio,
        closeTryOnStudio,
        flyEvent,
        triggerFlyToBag,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
