"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch, formatINR, setStoredTokens } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

function AccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") || "profile";
  const initialPortal = searchParams.get("portal") === "vendor" ? "vendor" : "customer";
  const { user, refreshUser, logout, colourProfile } = useStore();

  const [portalType, setPortalType] = useState<"customer" | "vendor">(initialPortal);
  const [authMode, setAuthMode] = useState<"login" | "register" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [storeName, setStoreName] = useState("");
  const [vendorCity, setVendorCity] = useState("");
  const [vendorState, setVendorState] = useState("Tamil Nadu");
  const [gstNumber, setGstNumber] = useState("");
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [providers, setProviders] = useState<any>({});

  const [tab, setTab] = useState(initialTab);
  const [orders, setOrders] = useState<any[]>([]);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [wishlist, setWishlist] = useState<any[]>([]);
  const [newAddr, setNewAddr] = useState({
    label: "Home",
    recipient_name: "",
    phone: "",
    line1: "",
    landmark: "",
    city: "",
    state: "Tamil Nadu",
    pin_code: "",
    is_default: true,
  });
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/auth/providers").then(setProviders).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    if (user.is_admin) {
      router.replace("/admin/dashboard");
      return;
    }
    if (user.is_vendor) {
      router.replace("/vendor/dashboard");
      return;
    }
    setProfileName(user.full_name || "");
    setProfilePhone(user.phone || "");
    apiFetch<any[]>("/orders").then(setOrders).catch(() => {});
    apiFetch<any[]>("/auth/addresses").then(setAddresses).catch(() => {});
    apiFetch<any[]>("/wishlist").then(setWishlist).catch(() => {});
  }, [user, router]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    setAuthBusy(true);
    try {
      if (authMode === "login") {
        const submittedEmail = email.trim();
        const submittedPassword = password;
        setPassword("");
        const res = await apiFetch<any>("/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: submittedEmail,
            password: submittedPassword,
            require_vendor: portalType === "vendor",
          }),
        });
        setStoredTokens(res.access_token, res.refresh_token);
        const me = await refreshUser();
        if (me?.is_admin) {
          router.replace("/admin/dashboard");
          return;
        }
        if (me?.is_vendor) {
          router.replace("/vendor/dashboard");
          return;
        }
      } else if (authMode === "register") {
        const res = await apiFetch<any>("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email: email.trim(),
            password,
            full_name: fullName,
            phone: phone || null,
            account_type: portalType,
            store_name: portalType === "vendor" ? storeName.trim() : null,
            city: portalType === "vendor" ? vendorCity.trim() || null : null,
            state: portalType === "vendor" ? vendorState.trim() || null : null,
            gst_number: portalType === "vendor" ? gstNumber.trim() || null : null,
          }),
        });
        setStoredTokens(res.access_token, res.refresh_token);
        const me = await refreshUser();
        if (me?.is_vendor) {
          router.replace("/vendor/dashboard");
          return;
        }
      } else {
        const res = await apiFetch<any>("/auth/password-reset/request", {
          method: "POST",
          body: JSON.stringify({ email: email.trim() }),
        });
        setAuthMsg(res.message);
      }
    } catch (err: any) {
      setAuthMsg(err.message || "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    await apiFetch("/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ full_name: profileName, phone: profilePhone }),
    });
    await refreshUser();
    setFeedback("Profile updated.");
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/auth/addresses", { method: "POST", body: JSON.stringify(newAddr) });
    const list = await apiFetch<any[]>("/auth/addresses");
    setAddresses(list);
    setNewAddr({
      label: "Home",
      recipient_name: "",
      phone: "",
      line1: "",
      landmark: "",
      city: "",
      state: "Tamil Nadu",
      pin_code: "",
      is_default: false,
    });
    setFeedback("Delivery address saved.");
  };

  const handleDeleteAddress = async (id: string) => {
    await apiFetch(`/auth/addresses/${id}`, { method: "DELETE" });
    setAddresses((prev) => prev.filter((a) => a.id !== id));
  };

  const handleCancelOrder = async (orderId: string) => {
    await apiFetch(`/orders/${orderId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: "Customer requested cancellation" }),
    });
    const list = await apiFetch<any[]>("/orders");
    setOrders(list);
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm("Are you sure you want to permanently delete your SHAPE U customer account?")) {
      return;
    }
    await apiFetch("/auth/me", { method: "DELETE" });
    setStoredTokens(null, null);
    await refreshUser();
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-10 sm:py-16">
        <div className="bg-white border border-champagne/45 p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">
              SHAPE U Atelier
            </p>
            <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
              {authMode === "login"
                ? portalType === "vendor"
                  ? "Vendor Partner Sign In"
                  : "Customer Sign In"
                : authMode === "register"
                ? portalType === "vendor"
                  ? "Register Vendor Boutique"
                  : "Create Customer Account"
                : "Reset Password"}
            </h1>
          </div>

          {/* Customer vs Vendor Partner Portal Switcher */}
          {authMode !== "reset" && (
            <div className="grid grid-cols-2 border border-champagne/50 bg-ivory p-1 gap-1 text-xs font-ui uppercase tracking-wider">
              <button
                type="button"
                onClick={() => {
                  setPortalType("customer");
                  setAuthMsg(null);
                }}
                className={`py-2.5 min-h-[40px] transition-colors ${
                  portalType === "customer"
                    ? "bg-obsidian text-ivory font-semibold"
                    : "text-muted hover:text-obsidian"
                }`}
              >
                Customer Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setPortalType("vendor");
                  setAuthMsg(null);
                }}
                className={`py-2.5 min-h-[40px] transition-colors ${
                  portalType === "vendor"
                    ? "bg-obsidian text-ivory font-semibold"
                    : "text-muted hover:text-obsidian"
                }`}
              >
                Vendor Login
              </button>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            {authMode === "register" && (
              <>
                {portalType === "vendor" && (
                  <input
                    required
                    placeholder="Boutique / Business Store Name *"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="input-editorial"
                  />
                )}
                <input
                  required
                  placeholder={portalType === "vendor" ? "Owner Full Name *" : "Full Name *"}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="input-editorial"
                />
                <input
                  placeholder={portalType === "vendor" ? "Business Mobile Number" : "Mobile Number (optional)"}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input-editorial"
                />
                {portalType === "vendor" && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        placeholder="City"
                        value={vendorCity}
                        onChange={(e) => setVendorCity(e.target.value)}
                        className="input-editorial"
                      />
                      <input
                        placeholder="State"
                        value={vendorState}
                        onChange={(e) => setVendorState(e.target.value)}
                        className="input-editorial"
                      />
                    </div>
                    <input
                      placeholder="GST Number (Optional)"
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value)}
                      className="input-editorial"
                    />
                  </>
                )}
              </>
            )}
            <input
              required
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-editorial"
            />
            {authMode !== "reset" && (
              <input
                required
                type="password"
                minLength={8}
                placeholder="Password (min 8 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-editorial"
              />
            )}
            <button type="submit" disabled={authBusy} className="btn-primary w-full min-h-[44px]">
              {authBusy
                ? "Please wait..."
                : authMode === "login"
                ? portalType === "vendor"
                  ? "Sign In to Vendor Portal"
                  : "Sign In as Customer"
                : authMode === "register"
                ? portalType === "vendor"
                  ? "Create Vendor Account"
                  : "Register Customer Account"
                : "Send Reset Instructions"}
            </button>
          </form>

          {authMsg && <p className="text-xs text-ink bg-ivory border border-beige p-3">{authMsg}</p>}

          {(providers.google_oauth || providers.mobile_otp) && (
            <div className="pt-2 border-t border-beige text-xs text-muted text-center">
              Additional configured providers active.
            </div>
          )}

          <div className="flex flex-col gap-2 text-center text-xs font-ui text-muted pt-3 border-t border-beige">
            {authMode !== "register" ? (
              <button type="button" onClick={() => setAuthMode("register")} className="hover:text-obsidian underline">
                {portalType === "vendor"
                  ? "New vendor partner? Register your boutique"
                  : "New to SHAPE U? Create a customer account"}
              </button>
            ) : (
              <button type="button" onClick={() => setAuthMode("login")} className="hover:text-obsidian underline">
                Already have an account? Sign in
              </button>
            )}
            {authMode === "login" && (
              <button type="button" onClick={() => setAuthMode("reset")} className="hover:text-obsidian">
                Forgot password?
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (user.is_admin || user.is_vendor) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center px-4 text-sm font-ui text-muted">
        Opening SHAPE U {user.is_admin ? "Admin Dashboard" : "Vendor Portal"}...
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-champagne/30 pb-5">
        <div>
          <p className="font-ui text-[11px] uppercase tracking-[0.22em] text-champagne">Customer Account</p>
          <h1 className="font-display text-4xl text-obsidian mt-1">Welcome, {user.full_name}</h1>
        </div>
        <button type="button" onClick={logout} className="btn-outline py-2 px-5 text-[11px] self-start sm:self-auto">
          Logout
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-beige pb-3">
        {[
          { id: "profile", label: "Profile" },
          { id: "orders", label: `Orders (${orders.length})` },
          { id: "addresses", label: `Addresses (${addresses.length})` },
          { id: "wishlist", label: `Wishlist (${wishlist.length})` },
          { id: "colour", label: "Saved Colour Palette" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 font-ui text-xs uppercase tracking-[0.14em] border ${
              tab === t.id ? "bg-obsidian text-ivory border-obsidian" : "bg-white text-ink border-beige"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {feedback && <p className="text-xs bg-beige/60 border border-champagne/40 px-4 py-2.5">{feedback}</p>}

      {tab === "profile" && (
        <div className="max-w-xl bg-white border border-beige p-6 space-y-6">
          <form onSubmit={handleProfileSave} className="space-y-4">
            <div>
              <label className="block text-xs font-ui uppercase text-muted mb-1">Email</label>
              <input disabled value={user.email} className="input-editorial bg-ivory/70" />
            </div>
            <div>
              <label className="block text-xs font-ui uppercase text-muted mb-1">Full Name</label>
              <input value={profileName} onChange={(e) => setProfileName(e.target.value)} className="input-editorial" />
            </div>
            <div>
              <label className="block text-xs font-ui uppercase text-muted mb-1">Mobile Number</label>
              <input value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} className="input-editorial" />
            </div>
            <button type="submit" className="btn-primary">Save Changes</button>
          </form>

          {!user.is_admin && (
            <div className="pt-6 border-t border-beige">
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="text-xs font-ui uppercase tracking-wider text-red-700 underline"
              >
                Delete My Account Permanently
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "orders" && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <p className="text-sm text-muted bg-white border border-beige p-6">You have not placed any orders yet.</p>
          ) : (
            orders.map((o) => (
              <div key={o.id} className="bg-white border border-beige p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-beige pb-3">
                  <div>
                    <p className="font-ui text-sm font-semibold text-obsidian">{o.order_number}</p>
                    <p className="text-xs text-muted">
                      Status: <strong className="text-obsidian">{o.status}</strong> · Payment: {o.payment_method.toUpperCase()} ({o.payment_status})
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-ui font-semibold text-obsidian">{formatINR(o.total_paise)}</span>
                    {["Pending Payment", "Confirmed", "Processing"].includes(o.status) && (
                      <button
                        type="button"
                        onClick={() => handleCancelOrder(o.id)}
                        className="text-xs text-red-700 underline font-ui"
                      >
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5 text-xs">
                  {(o.items || []).map((it: any) => (
                    <div key={it.id} className="flex justify-between">
                      <span>{it.product_name} ({it.colour_name} / {it.size}) × {it.quantity}</span>
                      <span>{formatINR(it.line_total_paise)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "addresses" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-3">
            {addresses.map((a) => (
              <div key={a.id} className="bg-white border border-beige p-4 flex justify-between items-start gap-4 text-sm">
                <div>
                  <p className="font-semibold text-obsidian">{a.label} · {a.recipient_name}</p>
                  <p className="text-xs text-muted">{a.line1}, {a.city}, {a.state} – {a.pin_code}</p>
                  <p className="text-xs text-muted">{a.phone}</p>
                </div>
                <button type="button" onClick={() => handleDeleteAddress(a.id)} className="text-xs text-red-700 underline">
                  Delete
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddAddress} className="bg-white border border-beige p-6 space-y-3">
            <h3 className="font-display text-2xl text-obsidian">Add Delivery Address</h3>
            <input required placeholder="Label (Home / Office)" value={newAddr.label} onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })} className="input-editorial" />
            <input required placeholder="Recipient Name" value={newAddr.recipient_name} onChange={(e) => setNewAddr({ ...newAddr, recipient_name: e.target.value })} className="input-editorial" />
            <input required placeholder="Phone" value={newAddr.phone} onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })} className="input-editorial" />
            <input required placeholder="Address Line 1" value={newAddr.line1} onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })} className="input-editorial" />
            <div className="grid grid-cols-3 gap-2">
              <input required placeholder="City" value={newAddr.city} onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })} className="input-editorial" />
              <input required placeholder="State" value={newAddr.state} onChange={(e) => setNewAddr({ ...newAddr, state: e.target.value })} className="input-editorial" />
              <input required placeholder="PIN" value={newAddr.pin_code} onChange={(e) => setNewAddr({ ...newAddr, pin_code: e.target.value })} className="input-editorial" />
            </div>
            <button type="submit" className="btn-primary w-full">Save Address</button>
          </form>
        </div>
      )}

      {tab === "wishlist" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {wishlist.length === 0 ? (
            <p className="text-sm text-muted bg-white border border-beige p-6 sm:col-span-2">
              Your wishlist is empty.
            </p>
          ) : (
            wishlist.map((w) => (
              <Link key={w.id} href={`/products/${w.slug}`} className="bg-white border border-beige overflow-hidden">
                <div className="aspect-[3/4] bg-ivory">
                  <img src={w.primary_image || "/brand/shapeu-logo.webp"} alt={w.name} className="w-full h-full object-cover" />
                </div>
                <div className="p-4">
                  <p className="font-display text-xl text-obsidian">{w.name}</p>
                  <p className="text-xs font-ui mt-1">{formatINR(w.selling_price_paise)}</p>
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {tab === "colour" && (
        <div className="bg-white border border-beige p-6 space-y-4 max-w-2xl">
          {colourProfile ? (
            <>
              <h2 className="font-display text-3xl text-obsidian">
                {colourProfile.skin_tone} Depth · {colourProfile.undertone} Undertone · {colourProfile.contrast_preference} Contrast
              </h2>
              <div className="flex flex-wrap gap-2">
                {(colourProfile.recommended_palette?.complementary_clothing_colours || []).map((c: any) => (
                  <span key={c.name} className="inline-flex items-center gap-2 border border-beige px-3 py-1.5 text-xs">
                    <span className="w-3.5 h-3.5 border border-obsidian/20" style={{ backgroundColor: c.hex }} />
                    {c.name}
                  </span>
                ))}
              </div>
              <div className="flex gap-3 pt-2">
                <Link href="/shop?my_palette=true" className="btn-primary">Shop My Palette</Link>
                <Link href="/colour-studio" className="btn-outline">Update Preferences</Link>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted">You have not created a personal colour profile yet.</p>
              <Link href="/colour-studio" className="btn-primary">Launch AI Colour Studio</Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="max-w-7xl mx-auto px-4 py-16 text-sm text-muted">Loading account...</div>}>
      <AccountContent />
    </Suspense>
  );
}
