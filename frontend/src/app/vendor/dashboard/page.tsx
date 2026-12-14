"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Boxes,
  ChevronDown,
  Edit3,
  LogOut,
  Package,
  Plus,
  Save,
  Sparkles,
  Store,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch, formatINR } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { getProductStatusDisplay, PRODUCT_STATUS_OPTIONS } from "@/lib/productStatus";
import { translateColourNameTa } from "@/lib/colourTamil";

type VendorTab = "overview" | "products" | "inventory" | "profile";

interface DraftVariant {
  size: string;
  colour_name: string;
  colour_hex: string;
  mrp_inr: string;
  selling_inr: string;
  stock: string;
  customPrice?: boolean;
}

export default function VendorDashboardPage() {
  const router = useRouter();
  const { user, authReady, logout, settings } = useStore();

  const [tab, setTab] = useState<VendorTab>("products");
  const [overview, setOverview] = useState<any | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [profile, setProfile] = useState<any | null>(null);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Add Product Form State (No SKU or Purchase Cost, Base Price Auto-Fills Variants)
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [files, setFiles] = useState<{ file: File; previewUrl: string }[]>([]);
  const [detectingColour, setDetectingColour] = useState(false);
  const [detectedColour, setDetectedColour] = useState<{
    dominant_colour_name: string;
    dominant_hex: string;
    palette?: { name: string; hex: string }[];
  } | null>(null);

  const [newProd, setNewProd] = useState({
    name: "",
    name_ta: "",
    category_id: "",
    collection_id: "",
    short_description: "",
    fabric: "Cotton Silk",
    pattern: "Solid",
    fit: "Regular",
    mrp_inr: "1499",
    selling_inr: "1099",
    status: "published",
  });
  const [draftVariants, setDraftVariants] = useState<DraftVariant[]>([
    { size: "M", colour_name: "", colour_hex: "#B89B5E", mrp_inr: "1499", selling_inr: "1099", stock: "10", customPrice: false },
    { size: "L", colour_name: "", colour_hex: "#B89B5E", mrp_inr: "1499", selling_inr: "1099", stock: "8", customPrice: false },
  ]);

  // Inline Product Details & Variant Editor
  const [expandedProdId, setExpandedProdId] = useState<string | null>(null);
  const [editForms, setEditForms] = useState<Record<string, any>>({});
  const [editVariants, setEditVariants] = useState<Record<string, any[]>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const notify = (text: string, type: "ok" | "err" = "ok") => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => {
    if (authReady && (!user || !user.is_vendor)) {
      router.replace("/account?portal=vendor");
    }
  }, [authReady, user, router]);

  const loadAll = useCallback(async () => {
    if (!user?.is_vendor) return;
    try {
      const [ov, prods, inv, cats, cols, prof] = await Promise.all([
        apiFetch("/vendor/overview"),
        apiFetch<any[]>("/vendor/products"),
        apiFetch<any[]>("/vendor/inventory"),
        apiFetch<any[]>("/vendor/categories"),
        apiFetch<any[]>("/vendor/collections"),
        apiFetch("/vendor/profile"),
      ]);
      setOverview(ov);
      setProducts(prods || []);
      setInventory(inv || []);
      setCategories(cats || []);
      setCollections(cols || []);
      setProfile(prof);

      const forms: Record<string, any> = {};
      const varMap: Record<string, any[]> = {};
      (prods || []).forEach((p: any) => {
        forms[p.id] = {
          name: p.name,
          category_id: p.category_id || "",
          fabric: p.fabric || "",
          short_description: p.short_description || "",
          mrp_inr: String((p.mrp_paise || 0) / 100),
          selling_inr: String((p.selling_price_paise || 0) / 100),
          status: p.status || "published",
        };
        varMap[p.id] = (p.variants || []).map((v: any) => ({
          ...v,
          mrp_inr: String((v.mrp_paise || 0) / 100),
          selling_inr: String((v.selling_price_paise || 0) / 100),
          stock_str: String(v.stock_quantity ?? 0),
        }));
      });
      setEditForms(forms);
      setEditVariants(varMap);
    } catch (err: any) {
      notify(err.message || "Unable to load vendor dashboard.", "err");
    }
  }, [user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleBasePricingChange = (field: "mrp_inr" | "selling_inr", value: string) => {
    setNewProd((prev) => ({ ...prev, [field]: value }));
    setDraftVariants((prev) =>
      prev.map((dv) => (dv.customPrice ? dv : { ...dv, [field]: value }))
    );
  };

  const applyDetectedShade = (name: string, hex: string) => {
    setDetectedColour((prev) =>
      prev ? { ...prev, dominant_colour_name: name, dominant_hex: hex } : { dominant_colour_name: name, dominant_hex: hex }
    );
    setDraftVariants((prev) => prev.map((dv) => ({ ...dv, colour_name: name, colour_hex: hex })));
  };

  const runColourPreview = async (file: File) => {
    setDetectingColour(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<any>("/vendor/ai/preview-colour", { method: "POST", body: fd });
      setDetectedColour(res);
      applyDetectedShade(res.dominant_colour_name || "Standard", res.dominant_hex || "#B89B5E");
      notify(`Detected colour: ${res.dominant_colour_name} — applied to sizes.`);
    } catch {
      // Non-blocking if photo preview fails
    } finally {
      setDetectingColour(false);
    }
  };

  const handleSelectPhotos = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const valid = Array.from(fileList).map((f) => ({ file: f, previewUrl: URL.createObjectURL(f) }));
    const hadNone = files.length === 0;
    setFiles((prev) => [...prev, ...valid]);
    if (hadNone && valid[0]) runColourPreview(valid[0].file);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateMsg(null);
    if (!newProd.name.trim()) {
      setCreateMsg({ type: "err", text: "Please enter the dress name." });
      return;
    }
    setCreating(true);
    try {
      const colDefault = detectedColour?.dominant_colour_name || "Standard";
      const hexDefault = detectedColour?.dominant_hex || "#B89B5E";
      const variantsPayload = draftVariants.map((dv) => ({
        size: dv.size.trim() || "M",
        colour_name: dv.colour_name.trim() || colDefault,
        colour_hex: dv.colour_hex || hexDefault,
        mrp_paise: Math.max(0, Math.round(Number(dv.mrp_inr || newProd.mrp_inr || 0) * 100)),
        selling_price_paise: Math.max(0, Math.round(Number(dv.selling_inr || newProd.selling_inr || 0) * 100)),
        stock_quantity: Math.max(0, Math.round(Number(dv.stock || 0))),
        is_available: true,
      }));

      const created = await apiFetch<any>("/vendor/products", {
        method: "POST",
        body: JSON.stringify({
          name: newProd.name.trim(),
          name_ta: newProd.name_ta.trim() || null,
          category_id: newProd.category_id || null,
          collection_id: newProd.collection_id || null,
          short_description: newProd.short_description.trim() || null,
          fabric: newProd.fabric || null,
          pattern: newProd.pattern || null,
          fit: newProd.fit || null,
          mrp_paise: Math.max(0, Math.round(Number(newProd.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(newProd.selling_inr || 0) * 100)),
          status: newProd.status,
          variants: variantsPayload,
        }),
      });

      if (files.length > 0 && created?.id) {
        for (let i = 0; i < files.length; i++) {
          const fd = new FormData();
          fd.append("file", files[i].file);
          fd.append("view_type", i === 0 ? "front" : i === 1 ? "back" : "detail");
          fd.append("is_primary", i === 0 ? "true" : "false");
          fd.append("run_ai", i === 0 ? "true" : "false");
          await apiFetch(`/vendor/products/${created.id}/images`, { method: "POST", body: fd });
        }
      }

      files.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      setFiles([]);
      setDetectedColour(null);
      setNewProd({ ...newProd, name: "", name_ta: "", short_description: "" });
      const msg = `Added "${created.name}" with ${created.variants?.length || 0} size option(s).`;
      setCreateMsg({ type: "ok", text: msg });
      notify(msg);
      await loadAll();
    } catch (err: any) {
      const msg = err.message || "Unable to add dress.";
      setCreateMsg({ type: "err", text: msg });
      notify(msg, "err");
    } finally {
      setCreating(false);
    }
  };

  const handleSaveProductEdit = async (productId: string) => {
    const f = editForms[productId];
    if (!f) return;
    setSavingId(productId);
    try {
      await apiFetch(`/vendor/products/${productId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: f.name,
          category_id: f.category_id || null,
          fabric: f.fabric || null,
          short_description: f.short_description || null,
          mrp_paise: Math.max(0, Math.round(Number(f.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(f.selling_inr || 0) * 100)),
          status: f.status,
        }),
      });
      notify("Dress details saved.");
      await loadAll();
    } catch (err: any) {
      notify(err.message || "Could not update dress.", "err");
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveVariantEdit = async (v: any) => {
    setSavingId(v.id);
    try {
      await apiFetch(`/vendor/variants/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          size: v.size,
          colour_name: v.colour_name,
          colour_hex: v.colour_hex,
          mrp_paise: Math.max(0, Math.round(Number(v.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(v.selling_inr || 0) * 100)),
          stock_quantity: Math.max(0, Math.round(Number(v.stock_str || 0))),
          is_available: v.is_available,
        }),
      });
      notify(`Saved ${v.colour_name} / ${v.size} (Qty: ${v.stock_str}).`);
      await loadAll();
    } catch (err: any) {
      notify(err.message || "Failed to update size/quantity.", "err");
    } finally {
      setSavingId(null);
    }
  };

  const handleAdjustStock = async (variantId: string, delta: number) => {
    try {
      await apiFetch("/vendor/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({ variant_id: variantId, quantity_delta: delta }),
      });
      notify(`Quantity updated (${delta > 0 ? `+${delta}` : delta}).`);
      await loadAll();
    } catch (err: any) {
      notify(err.message || "Unable to adjust quantity.", "err");
    }
  };

  const handleUploadExtraPhotos = async (productId: string, list: FileList | null) => {
    if (!list || list.length === 0) return;
    try {
      for (let i = 0; i < list.length; i++) {
        const fd = new FormData();
        fd.append("file", list[i]);
        fd.append("view_type", i === 0 ? "front" : "detail");
        fd.append("is_primary", "false");
        fd.append("run_ai", i === 0 ? "true" : "false");
        await apiFetch(`/vendor/products/${productId}/images`, { method: "POST", body: fd });
      }
      notify(`Uploaded ${list.length} new photo(s).`);
      await loadAll();
    } catch (err: any) {
      notify(err.message || "Upload failed.", "err");
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      const updated = await apiFetch("/vendor/profile", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: profile.full_name,
          store_name: profile.store_name,
          contact_phone: profile.contact_phone,
          city: profile.city,
          state: profile.state,
          gst_number: profile.gst_number,
        }),
      });
      setProfile(updated);
      notify("Vendor store details saved.");
    } catch (err: any) {
      notify(err.message || "Could not update profile.", "err");
    }
  };

  const handleSignOut = async () => {
    await logout();
    router.replace("/account?portal=vendor");
  };

  if (!user || !user.is_vendor) {
    return (
      <div className="min-h-screen bg-obsidian text-ivory flex items-center justify-center p-6 text-sm font-ui">
        Verifying vendor partner session...
      </div>
    );
  }

  const filteredProducts = products.filter((p) => {
    if (!search.trim()) return true;
    return p.name.toLowerCase().includes(search.toLowerCase());
  });

  const navItems: { id: VendorTab; label: string; icon: any }[] = [
    { id: "products", label: "My Dresses & Add Product", icon: Package },
    { id: "inventory", label: "Quantity & Stock", icon: Boxes },
    { id: "overview", label: "Store Summary", icon: BarChart3 },
    { id: "profile", label: "Boutique Profile", icon: Store },
  ];

  return (
    <div className="min-h-screen bg-ivory flex flex-col lg:flex-row">
      {/* Sidebar / Mobile Top Bar */}
      <aside className="w-full lg:w-64 bg-obsidian text-ivory border-r border-champagne/35 p-4 lg:p-6 flex flex-col justify-between shrink-0">
        <div className="space-y-4 lg:space-y-6">
          <div className="flex items-center justify-between lg:block">
            <div className="space-y-1.5">
              <div className="inline-block bg-ivory px-3 py-1.5 border border-champagne/60">
                <img
                  src={settings.logo_url || "/brand/shapeu-logo.webp"}
                  alt="SHAPE U"
                  className="h-10 lg:h-12 w-auto object-contain"
                />
              </div>
              <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-champagne truncate max-w-[200px]">
                {profile?.store_name || user.vendor_profile?.store_name || "Vendor Partner"}
              </p>
            </div>
            <div className="flex items-center gap-3 lg:hidden text-xs">
              <Link href="/" className="text-beige underline">Store</Link>
              <button type="button" onClick={handleSignOut} className="text-dustyrose font-ui uppercase text-[10px]">
                Sign Out
              </button>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0 no-scrollbar">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 text-xs font-ui uppercase tracking-[0.11em] whitespace-nowrap transition-colors ${
                    tab === item.id ? "bg-champagne text-obsidian font-semibold" : "text-beige hover:bg-white/5"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-6 border-t border-champagne/25 space-y-3 text-xs hidden lg:block">
          <Link href="/" className="block text-beige/80 hover:text-champagne">
            View Live Storefront →
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 text-dustyrose hover:text-ivory font-ui uppercase tracking-wider text-[11px]"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Vendor Workspace */}
      <main className="flex-1 p-3.5 sm:p-6 lg:p-10 space-y-6 sm:space-y-8 overflow-x-hidden">
        {toast && (
          <div
            className={`px-4 py-3 text-xs font-ui border ${
              toast.type === "ok"
                ? "bg-obsidian text-ivory border-champagne"
                : "bg-dustyrose/30 text-obsidian border-dustyrose"
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* TAB 1: MY DRESSES & ADD PRODUCT */}
        {tab === "products" && (
          <div className="space-y-8">
            <div className="border-b border-champagne/30 pb-4">
              <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                Vendor Partner Catalog
              </p>
              <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
                Add Dresses &amp; Manage Your Stock
              </h1>
            </div>

            {/* Add Product Form */}
            <form onSubmit={handleCreateProduct} className="bg-white border border-beige p-4 sm:p-6 space-y-5">
              <h2 className="font-display text-2xl text-obsidian">Add New Dress</h2>

              {/* Step 1: Multiple Photos + Instant Colour Auto-Fetch */}
              <div className="bg-ivory/70 border border-champagne/45 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-ui text-xs uppercase tracking-wider text-obsidian">
                      1. Upload Garment Photos (Front, Back &amp; Detail)
                    </p>
                    <p className="text-[11px] text-muted">
                      Colour name &amp; shade swatch auto-fill from your first photo.
                    </p>
                  </div>
                  <label className="btn-primary min-h-[42px] py-2 px-4 text-[11px] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {files.length > 0 ? "Add More Photos" : "Select Photos (Multiple)"}
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleSelectPhotos(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {detectingColour && (
                  <p className="text-xs font-ui text-champagne flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Detecting garment colour...
                  </p>
                )}

                {detectedColour && !detectingColour && (
                  <div className="bg-white border border-champagne p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 border border-obsidian/25 shrink-0" style={{ backgroundColor: detectedColour.dominant_hex }} />
                      <div>
                        <p className="font-semibold text-obsidian">
                          {detectedColour.dominant_colour_name}{" "}
                          <span className="font-tamil text-muted font-normal">
                            ({translateColourNameTa(detectedColour.dominant_colour_name)})
                          </span>
                        </p>
                        <p className="text-[10px] text-muted">Auto-applied to all size rows</p>
                      </div>
                    </div>
                  </div>
                )}

                {files.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                    {files.map((item, idx) => (
                      <div key={item.previewUrl} className="relative bg-white border border-beige">
                        <div className="aspect-[3/4] overflow-hidden">
                          <img src={item.previewUrl} alt={`Preview ${idx + 1}`} className="w-full h-full object-cover" />
                        </div>
                        <span className="absolute top-1 left-1 bg-obsidian/85 text-ivory text-[9px] px-1.5 py-0.5 font-ui uppercase">
                          {idx === 0 ? "Primary" : `Photo ${idx + 1}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(item.previewUrl);
                            setFiles(files.filter((_, i) => i !== idx));
                          }}
                          aria-label="Remove photo"
                          className="absolute top-1 right-1 w-5 h-5 bg-white text-red-700 border border-beige flex items-center justify-center"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Step 2: Details & Pricing (No SKU, No Purchase Cost, Auto-fill Prices!) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Dress Name *</label>
                  <input required placeholder="e.g. Floral Cotton Kurti" value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} className="input-editorial" />
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Cloth Style / Category</label>
                  <select value={newProd.category_id} onChange={(e) => setNewProd({ ...newProd, category_id: e.target.value })} className="input-editorial">
                    <option value="">Select Cloth Style</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Base MRP (₹) *</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={newProd.mrp_inr}
                    onChange={(e) => handleBasePricingChange("mrp_inr", e.target.value)}
                    className="input-editorial"
                  />
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Base Selling Price (₹) *</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={newProd.selling_inr}
                    onChange={(e) => handleBasePricingChange("selling_inr", e.target.value)}
                    className="input-editorial font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Fabric</label>
                  <input value={newProd.fabric} onChange={(e) => setNewProd({ ...newProd, fabric: e.target.value })} className="input-editorial" />
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Fit</label>
                  <input value={newProd.fit} onChange={(e) => setNewProd({ ...newProd, fit: e.target.value })} className="input-editorial" />
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Collection</label>
                  <select value={newProd.collection_id} onChange={(e) => setNewProd({ ...newProd, collection_id: e.target.value })} className="input-editorial">
                    <option value="">Optional Collection</option>
                    {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Listing Visibility</label>
                  <select value={newProd.status} onChange={(e) => setNewProd({ ...newProd, status: e.target.value })} className="input-editorial">
                    {PRODUCT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-ui text-xs uppercase text-muted mb-1">Short Description</label>
                <textarea rows={2} placeholder="Describe silhouette, comfort, and fabric details..." value={newProd.short_description} onChange={(e) => setNewProd({ ...newProd, short_description: e.target.value })} className="input-editorial text-xs" />
              </div>

              {/* Step 3: Size & Quantity Rows (Prices auto-filled from Base MRP & Selling Price) */}
              <div className="border-t border-beige pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-ui text-xs uppercase tracking-wider text-obsidian">
                      2. Sizes, Prices &amp; Stock Quantity
                    </p>
                    <p className="text-[11px] text-muted">
                      MRP &amp; Selling Price automatically sync from Base MRP / Base Selling Price above.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftVariants([
                        ...draftVariants,
                        {
                          size: "XL",
                          colour_name: detectedColour?.dominant_colour_name || draftVariants[0]?.colour_name || "",
                          colour_hex: detectedColour?.dominant_hex || draftVariants[0]?.colour_hex || "#B89B5E",
                          mrp_inr: newProd.mrp_inr,
                          selling_inr: newProd.selling_inr,
                          stock: "10",
                          customPrice: false,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-ui text-champagne hover:text-obsidian underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Another Size
                  </button>
                </div>

                <div className="space-y-2">
                  {draftVariants.map((dv, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 items-end bg-ivory/60 border border-beige p-2.5 text-xs"
                    >
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">Size *</label>
                        <input required value={dv.size} onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, size: e.target.value }; setDraftVariants(n); }} className="input-editorial py-1.5" />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">Colour</label>
                        <input value={dv.colour_name} placeholder="Auto from photo" onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, colour_name: e.target.value }; setDraftVariants(n); }} className="input-editorial py-1.5" />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">Swatch</label>
                        <input type="color" value={dv.colour_hex} onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, colour_hex: e.target.value }; setDraftVariants(n); }} className="w-full h-9 border border-beige bg-white p-0.5" />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">MRP (₹) *</label>
                        <input required type="number" step="0.01" value={dv.mrp_inr} onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, mrp_inr: e.target.value, customPrice: true }; setDraftVariants(n); }} className="input-editorial py-1.5" />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">Selling (₹) *</label>
                        <input required type="number" step="0.01" value={dv.selling_inr} onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, selling_inr: e.target.value, customPrice: true }; setDraftVariants(n); }} className="input-editorial py-1.5 font-semibold" />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">Quantity *</label>
                        <input required type="number" min="0" value={dv.stock} onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, stock: e.target.value }; setDraftVariants(n); }} className="input-editorial py-1.5" />
                      </div>
                      <button
                        type="button"
                        disabled={draftVariants.length <= 1}
                        onClick={() => setDraftVariants(draftVariants.filter((_, i) => i !== idx))}
                        aria-label="Remove size row"
                        className="h-9 border border-beige bg-white text-red-700 disabled:opacity-30 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {createMsg && (
                <p className={`text-xs font-ui px-3.5 py-2.5 border ${createMsg.type === "ok" ? "bg-ivory border-champagne text-obsidian" : "bg-dustyrose/25 border-dustyrose text-obsidian"}`}>
                  {createMsg.text}
                </p>
              )}

              <button type="submit" disabled={creating} className="btn-primary w-full sm:w-auto min-h-[44px]">
                <Plus className="w-4 h-4" /> {creating ? "Adding Dress..." : "Add Dress to Storefront"}
              </button>
            </form>

            {/* Vendor Product List & Inline Quantity/Detail Editor */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl text-obsidian">
                  Your Listed Dresses ({filteredProducts.length})
                </h2>
                <input
                  type="search"
                  placeholder="Search your dresses..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="input-editorial w-full sm:w-64 text-xs"
                />
              </div>

              {filteredProducts.length === 0 ? (
                <div className="bg-white border border-beige p-8 text-center text-sm text-muted">
                  No dresses added under your vendor account yet. Use the form above to add your first garment.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredProducts.map((p) => {
                    const stInfo = getProductStatusDisplay(p.status);
                    const totalQty = (p.variants || []).reduce((acc: number, v: any) => acc + (v.available_stock || 0), 0);
                    const expanded = expandedProdId === p.id;
                    const ef = editForms[p.id];
                    const evList = editVariants[p.id] || [];
                    return (
                      <div key={p.id} className="bg-white border border-beige">
                        <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={p.images?.[0]?.url || "/brand/shapeu-logo.webp"}
                              alt={p.name}
                              className="w-14 h-18 object-cover border border-beige bg-ivory shrink-0"
                            />
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-display text-xl text-obsidian truncate">{p.name}</p>
                                <span className={`px-2 py-0.5 text-[10px] font-ui uppercase border ${stInfo.badgeClass}`}>
                                  {stInfo.badge}
                                </span>
                              </div>
                              <p className="text-xs text-muted font-ui">
                                {p.category_name || "General"} · Selling{" "}
                                <strong className="text-obsidian">{formatINR(p.selling_price_paise)}</strong> / MRP{" "}
                                {formatINR(p.mrp_paise)} ·{" "}
                                <strong className={totalQty <= 0 ? "text-red-700" : "text-obsidian"}>
                                  {totalQty} pcs available
                                </strong>
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedProdId(expanded ? null : p.id)}
                              className="btn-outline py-2 px-3 text-[10px] inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              {expanded ? "Hide Details" : "Edit Details & Quantity"}
                              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
                            </button>
                            <label className="inline-flex items-center gap-1 px-3 py-2 border border-beige text-[10px] font-ui uppercase cursor-pointer text-champagne hover:border-champagne">
                              <Upload className="w-3 h-3" /> Add Photos
                              <input
                                type="file"
                                multiple
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  handleUploadExtraPhotos(p.id, e.target.files);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </div>
                        </div>

                        {expanded && ef && (
                          <div className="border-t border-champagne/30 bg-ivory/40 p-4 space-y-5 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              <div>
                                <label className="block font-ui uppercase text-muted mb-1">Dress Name</label>
                                <input value={ef.name} onChange={(e) => setEditForms({ ...editForms, [p.id]: { ...ef, name: e.target.value } })} className="input-editorial" />
                              </div>
                              <div>
                                <label className="block font-ui uppercase text-muted mb-1">Listing Status</label>
                                <select value={ef.status} onChange={(e) => setEditForms({ ...editForms, [p.id]: { ...ef, status: e.target.value } })} className="input-editorial">
                                  {PRODUCT_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block font-ui uppercase text-muted mb-1">Base MRP (₹)</label>
                                <input type="number" step="0.01" value={ef.mrp_inr} onChange={(e) => setEditForms({ ...editForms, [p.id]: { ...ef, mrp_inr: e.target.value } })} className="input-editorial" />
                              </div>
                              <div>
                                <label className="block font-ui uppercase text-muted mb-1">Base Selling Price (₹)</label>
                                <input type="number" step="0.01" value={ef.selling_inr} onChange={(e) => setEditForms({ ...editForms, [p.id]: { ...ef, selling_inr: e.target.value } })} className="input-editorial font-semibold" />
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={savingId === p.id}
                              onClick={() => handleSaveProductEdit(p.id)}
                              className="btn-primary py-2 px-4 text-[11px]"
                            >
                              <Save className="w-3.5 h-3.5" /> Save Dress Details
                            </button>

                            <div className="space-y-2 border-t border-beige pt-3">
                              <p className="font-ui uppercase text-muted text-[10px]">
                                Variant Sizes, Prices &amp; Quantities
                              </p>
                              {evList.map((v, idx) => (
                                <div key={v.id} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end bg-white border border-beige p-2.5">
                                  <div>
                                    <label className="block text-[10px] uppercase text-muted">Size</label>
                                    <input value={v.size} onChange={(e) => { const n = [...evList]; n[idx] = { ...v, size: e.target.value }; setEditVariants({ ...editVariants, [p.id]: n }); }} className="input-editorial py-1" />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] uppercase text-muted">Colour</label>
                                    <input value={v.colour_name} onChange={(e) => { const n = [...evList]; n[idx] = { ...v, colour_name: e.target.value }; setEditVariants({ ...editVariants, [p.id]: n }); }} className="input-editorial py-1" />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] uppercase text-muted">MRP (₹)</label>
                                    <input type="number" step="0.01" value={v.mrp_inr} onChange={(e) => { const n = [...evList]; n[idx] = { ...v, mrp_inr: e.target.value }; setEditVariants({ ...editVariants, [p.id]: n }); }} className="input-editorial py-1" />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] uppercase text-muted">Selling (₹)</label>
                                    <input type="number" step="0.01" value={v.selling_inr} onChange={(e) => { const n = [...evList]; n[idx] = { ...v, selling_inr: e.target.value }; setEditVariants({ ...editVariants, [p.id]: n }); }} className="input-editorial py-1 font-semibold" />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] uppercase text-muted">Stock Qty</label>
                                    <input type="number" min="0" value={v.stock_str} onChange={(e) => { const n = [...evList]; n[idx] = { ...v, stock_str: e.target.value }; setEditVariants({ ...editVariants, [p.id]: n }); }} className="input-editorial py-1" />
                                  </div>
                                  <button
                                    type="button"
                                    disabled={savingId === v.id}
                                    onClick={() => handleSaveVariantEdit(v)}
                                    className="btn-outline py-1.5 px-2 text-[10px]"
                                  >
                                    Update Qty
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: QUANTITY & STOCK DETAILS */}
        {tab === "inventory" && (
          <div className="space-y-5">
            <div className="border-b border-champagne/30 pb-4">
              <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                Live Stock &amp; Quantity Control
              </p>
              <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
                Your Product Quantity Details ({inventory.length})
              </h1>
            </div>

            {inventory.length === 0 ? (
              <div className="bg-white border border-beige p-8 text-center text-sm text-muted">
                Add a dress first to manage size-wise stock quantities.
              </div>
            ) : (
              <>
                {/* Mobile Card Layout */}
                <div className="md:hidden space-y-3">
                  {inventory.map((v) => {
                    const st = getProductStatusDisplay(v.product_status);
                    return (
                      <div key={`mob-${v.variant_id}`} className="bg-white border border-beige p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium text-obsidian">{v.product_name}</p>
                            <p className="text-[11px] text-muted">{v.colour_name} / Size {v.size} · {formatINR(v.selling_price_paise)}</p>
                          </div>
                          <span className={`px-2 py-0.5 text-[10px] font-ui uppercase border shrink-0 ${st.badgeClass}`}>
                            {st.badge}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 bg-ivory p-2 text-center font-ui">
                          <div><p className="text-[10px] text-muted">On Hand</p><p className="font-semibold">{v.stock_quantity}</p></div>
                          <div><p className="text-[10px] text-muted">Reserved</p><p className="font-semibold">{v.reserved_quantity}</p></div>
                          <div>
                            <p className="text-[10px] text-muted">Available</p>
                            <p className={`font-semibold ${v.is_out_of_stock ? "text-red-700" : v.is_low_stock ? "text-champagne" : "text-obsidian"}`}>
                              {v.available_stock}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => handleAdjustStock(v.variant_id, 10)} className="flex-1 py-2 border border-beige bg-ivory hover:border-obsidian">+10 pcs</button>
                          <button type="button" onClick={() => handleAdjustStock(v.variant_id, 1)} className="flex-1 py-2 border border-beige bg-ivory hover:border-obsidian">+1</button>
                          <button type="button" onClick={() => handleAdjustStock(v.variant_id, -1)} className="flex-1 py-2 border border-beige bg-ivory hover:border-obsidian">-1</button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block bg-white border border-beige overflow-x-auto">
                  <table className="w-full text-xs text-left min-w-[680px]">
                    <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted">
                      <tr>
                        <th className="p-3">Dress</th>
                        <th className="p-3">Listing Status</th>
                        <th className="p-3">Colour / Size</th>
                        <th className="p-3">Selling Price</th>
                        <th className="p-3">On Hand</th>
                        <th className="p-3">Reserved</th>
                        <th className="p-3">Available Qty</th>
                        <th className="p-3">Adjust Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventory.map((v) => {
                        const st = getProductStatusDisplay(v.product_status);
                        return (
                          <tr key={v.variant_id} className="border-b border-beige/60">
                            <td className="p-3 font-medium text-obsidian">{v.product_name}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 text-[10px] font-ui uppercase border ${st.badgeClass}`}>
                                {st.badge}
                              </span>
                            </td>
                            <td className="p-3">{v.colour_name} / <strong>{v.size}</strong></td>
                            <td className="p-3 font-ui">{formatINR(v.selling_price_paise)}</td>
                            <td className="p-3 font-ui">{v.stock_quantity}</td>
                            <td className="p-3 font-ui">{v.reserved_quantity}</td>
                            <td className={`p-3 font-ui font-semibold ${v.is_out_of_stock ? "text-red-700" : v.is_low_stock ? "text-champagne" : ""}`}>
                              {v.available_stock} pcs
                            </td>
                            <td className="p-3 flex gap-1.5">
                              <button type="button" onClick={() => handleAdjustStock(v.variant_id, 10)} className="px-2 py-1 border border-beige hover:border-obsidian">+10</button>
                              <button type="button" onClick={() => handleAdjustStock(v.variant_id, 1)} className="px-2 py-1 border border-beige hover:border-obsidian">+1</button>
                              <button type="button" onClick={() => handleAdjustStock(v.variant_id, -1)} className="px-2 py-1 border border-beige hover:border-obsidian">-1</button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: OVERVIEW */}
        {tab === "overview" && overview && (
          <div className="space-y-6">
            <div className="border-b border-champagne/30 pb-4">
              <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                Boutique Performance
              </p>
              <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
                {overview.store_name}
              </h1>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {[
                ["Total Dresses", overview.total_products],
                ["Live on Storefront", overview.live_products],
                ["Hidden Drafts", overview.draft_products],
                ["Total Stock Pieces", overview.total_stock_units],
                ["Low Stock Variants", overview.low_stock_variants],
                ["Out of Stock Variants", overview.out_of_stock_variants],
              ].map(([label, val]) => (
                <div key={String(label)} className="bg-white border border-beige p-4 sm:p-5">
                  <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-muted">{label}</p>
                  <p className="font-display text-3xl text-obsidian mt-1">{val}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: BOUTIQUE PROFILE */}
        {tab === "profile" && profile && (
          <form onSubmit={handleSaveProfile} className="max-w-xl bg-white border border-beige p-5 sm:p-6 space-y-4 text-xs">
            <h1 className="font-display text-3xl text-obsidian border-b border-beige pb-3">
              Boutique &amp; Vendor Profile
            </h1>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Registered Email</label>
              <input disabled value={profile.email} className="input-editorial bg-ivory/70" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Boutique / Store Name *</label>
              <input required value={profile.store_name || ""} onChange={(e) => setProfile({ ...profile, store_name: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Owner Full Name *</label>
              <input required value={profile.full_name || ""} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} className="input-editorial" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-ui uppercase text-muted mb-1">Contact Mobile</label>
                <input value={profile.contact_phone || ""} onChange={(e) => setProfile({ ...profile, contact_phone: e.target.value })} className="input-editorial" />
              </div>
              <div>
                <label className="block font-ui uppercase text-muted mb-1">GST Number</label>
                <input value={profile.gst_number || ""} onChange={(e) => setProfile({ ...profile, gst_number: e.target.value })} className="input-editorial" />
              </div>
              <div>
                <label className="block font-ui uppercase text-muted mb-1">City</label>
                <input value={profile.city || ""} onChange={(e) => setProfile({ ...profile, city: e.target.value })} className="input-editorial" />
              </div>
              <div>
                <label className="block font-ui uppercase text-muted mb-1">State</label>
                <input value={profile.state || ""} onChange={(e) => setProfile({ ...profile, state: e.target.value })} className="input-editorial" />
              </div>
            </div>
            <button type="submit" className="btn-primary w-full sm:w-auto min-h-[44px]">
              <Save className="w-4 h-4" /> Save Boutique Profile
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
