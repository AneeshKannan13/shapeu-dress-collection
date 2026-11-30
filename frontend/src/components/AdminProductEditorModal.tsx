"use client";

import React, { useEffect, useState } from "react";
import { Plus, Save, Trash2, Upload, X } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface AdminProductEditorModalProps {
  product: any;
  categories: any[];
  collections: any[];
  onClose: () => void;
  onUpdated: (msg: string) => void;
}

export function AdminProductEditorModal({
  product,
  categories,
  collections,
  onClose,
  onUpdated,
}: AdminProductEditorModalProps) {
  const [form, setForm] = useState({
    name: product.name || "",
    name_ta: product.name_ta || "",
    category_id: product.category_id || "",
    collection_id: product.collection_id || "",
    short_description: product.short_description || "",
    detailed_description: product.detailed_description || "",
    fabric: product.fabric || "",
    pattern: product.pattern || "",
    fit: product.fit || "",
    sleeve_type: product.sleeve_type || "",
    neck_type: product.neck_type || "",
    occasion: product.occasion || "",
    wash_care: product.wash_care || "",
    mrp_inr: String((product.mrp_paise || 0) / 100),
    selling_inr: String((product.selling_price_paise || 0) / 100),
    cost_inr: product.cost_price_paise != null ? String(product.cost_price_paise / 100) : "",
    tax_pct: String((product.tax_rate_bps ?? 500) / 100),
    shipping_details: product.shipping_details || "",
    return_eligible: product.return_eligible ?? true,
    is_featured: product.is_featured ?? false,
    is_new_arrival: product.is_new_arrival ?? true,
    ai_recommendations_enabled: product.ai_recommendations_enabled ?? true,
    status: product.status || "published",
    supplier_name: product.supplier_name || "",
    seo_title: product.seo_title || "",
    seo_description: product.seo_description || "",
  });

  const [variants, setVariants] = useState<any[]>([]);
  const [images, setImages] = useState<any[]>(product.images || []);
  const [newVariant, setNewVariant] = useState({
    size: "L",
    colour_name: product.variants?.[0]?.colour_name || "Soft Lavender",
    colour_hex: product.variants?.[0]?.colour_hex || "#C5B4D6",
    sku: "",
    mrp_inr: String((product.mrp_paise || 0) / 100),
    selling_inr: String((product.selling_price_paise || 0) / 100),
    cost_inr: product.cost_price_paise != null ? String(product.cost_price_paise / 100) : "",
    stock_quantity: "10",
  });
  const [uploadViewType, setUploadViewType] = useState("front");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setVariants(
      (product.variants || []).map((v: any) => ({
        ...v,
        mrp_inr: String((v.mrp_paise || 0) / 100),
        selling_inr: String((v.selling_price_paise || 0) / 100),
        cost_inr: v.cost_price_paise != null ? String(v.cost_price_paise / 100) : "",
        stock_str: String(v.stock_quantity ?? 0),
      }))
    );
    setImages(product.images || []);
  }, [product]);

  const showMsg = (type: "ok" | "err", text: string) => setStatusMsg({ type, text });

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiFetch(`/admin/products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name.trim(),
          name_ta: form.name_ta.trim() || null,
          category_id: form.category_id || null,
          collection_id: form.collection_id || null,
          short_description: form.short_description || null,
          detailed_description: form.detailed_description || null,
          fabric: form.fabric || null,
          pattern: form.pattern || null,
          fit: form.fit || null,
          sleeve_type: form.sleeve_type || null,
          neck_type: form.neck_type || null,
          occasion: form.occasion || null,
          wash_care: form.wash_care || null,
          mrp_paise: Math.max(0, Math.round(Number(form.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(form.selling_inr || 0) * 100)),
          cost_price_paise: form.cost_inr !== "" ? Math.max(0, Math.round(Number(form.cost_inr) * 100)) : null,
          tax_rate_bps: Math.max(0, Math.round(Number(form.tax_pct || 0) * 100)),
          shipping_details: form.shipping_details || null,
          return_eligible: form.return_eligible,
          is_featured: form.is_featured,
          is_new_arrival: form.is_new_arrival,
          ai_recommendations_enabled: form.ai_recommendations_enabled,
          status: form.status,
          supplier_name: form.supplier_name || null,
          seo_title: form.seo_title || null,
          seo_description: form.seo_description || null,
        }),
      });
      showMsg("ok", "Product details & pricing saved.");
      onUpdated("Product updated successfully.");
    } catch (err: any) {
      showMsg("err", err.message || "Failed to update product.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVariant = async (v: any) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiFetch(`/admin/variants/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          size: v.size,
          colour_name: v.colour_name,
          colour_hex: v.colour_hex,
          mrp_paise: Math.max(0, Math.round(Number(v.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(v.selling_inr || 0) * 100)),
          cost_price_paise: v.cost_inr !== "" ? Math.max(0, Math.round(Number(v.cost_inr) * 100)) : null,
          stock_quantity: Math.max(0, Math.round(Number(v.stock_str || 0))),
          is_available: v.is_available,
        }),
      });
      showMsg("ok", `Saved variant ${v.colour_name} / ${v.size} (₹${v.selling_inr}).`);
      onUpdated("Variant price & stock updated.");
    } catch (err: any) {
      showMsg("err", err.message || "Failed to update variant.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteVariant = async (variantId: string) => {
    if (!window.confirm("Remove this size/colour variant?")) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/variants/${variantId}`, { method: "DELETE" });
      setVariants((prev) => prev.filter((x) => x.id !== variantId));
      showMsg("ok", "Variant removed.");
      onUpdated("Variant removed.");
    } catch (err: any) {
      showMsg("err", err.message || "Failed to delete variant.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const autoSku =
        newVariant.sku.trim() ||
        `${product.sku}-${newVariant.colour_name.slice(0, 3).toUpperCase()}-${newVariant.size.toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`;
      const created = await apiFetch<any>(`/admin/products/${product.id}/variants`, {
        method: "POST",
        body: JSON.stringify({
          sku: autoSku,
          size: newVariant.size.trim(),
          colour_name: newVariant.colour_name.trim(),
          colour_hex: newVariant.colour_hex,
          mrp_paise: Math.max(0, Math.round(Number(newVariant.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(newVariant.selling_inr || 0) * 100)),
          cost_price_paise:
            newVariant.cost_inr !== "" ? Math.max(0, Math.round(Number(newVariant.cost_inr) * 100)) : null,
          stock_quantity: Math.max(0, Math.round(Number(newVariant.stock_quantity || 0))),
          is_available: true,
        }),
      });
      setVariants((prev) => [
        ...prev,
        {
          ...created,
          mrp_inr: String((created.mrp_paise || 0) / 100),
          selling_inr: String((created.selling_price_paise || 0) / 100),
          cost_inr: created.cost_price_paise != null ? String(created.cost_price_paise / 100) : "",
          stock_str: String(created.stock_quantity ?? 0),
        },
      ]);
      setNewVariant({ ...newVariant, sku: "" });
      showMsg("ok", `Added variant ${created.colour_name} / ${created.size}.`);
      onUpdated("New variant added.");
    } catch (err: any) {
      showMsg("err", err.message || "Failed to add variant.");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const files = Array.from(fileList);
      let detectedName = "";
      let detectedHex = "";
      const uploaded: any[] = [];
      for (let i = 0; i < files.length; i++) {
        const fd = new FormData();
        fd.append("file", files[i]);
        fd.append("view_type", i === 0 ? uploadViewType : "detail");
        fd.append("is_primary", images.length === 0 && i === 0 ? "true" : "false");
        fd.append("run_ai", i === 0 ? "true" : "false");
        const res = await apiFetch<any>(`/admin/products/${product.id}/images`, {
          method: "POST",
          body: fd,
        });
        uploaded.push(res.image);
        if (res.ai_analysis?.dominant_colour_name) {
          detectedName = res.ai_analysis.dominant_colour_name;
          detectedHex = res.ai_analysis.dominant_hex || "";
        }
      }
      setImages((prev) => [...prev, ...uploaded]);
      if (detectedName) {
        setNewVariant((prev) => ({
          ...prev,
          colour_name: detectedName,
          colour_hex: detectedHex || prev.colour_hex,
        }));
      }
      showMsg(
        "ok",
        `Uploaded ${uploaded.length} photo${uploaded.length > 1 ? "s" : ""}!${
          detectedName ? ` AI detected colour: ${detectedName} (${detectedHex}).` : ""
        }`
      );
      onUpdated("Product photos uploaded.");
    } catch (err: any) {
      showMsg("err", err.message || "Image upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    setBusy(true);
    try {
      await apiFetch(`/admin/products/${product.id}/images/${imageId}`, { method: "DELETE" });
      setImages((prev) => prev.filter((img) => img.id !== imageId));
      showMsg("ok", "Image removed.");
      onUpdated("Image removed.");
    } catch (err: any) {
      showMsg("err", err.message || "Failed to remove image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-obsidian/65 flex items-start justify-center p-2 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-ivory border border-champagne my-4 p-4 sm:p-8 space-y-8"
      >
        <div className="flex items-center justify-between border-b border-champagne/40 pb-4">
          <div>
            <p className="font-ui text-[10px] uppercase tracking-[0.2em] text-champagne">
              Edit Garment · SKU {product.sku}
            </p>
            <h2 className="font-display text-3xl text-obsidian">{product.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product editor"
            className="w-10 h-10 flex items-center justify-center border border-beige bg-white hover:border-obsidian"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {statusMsg && (
          <div
            className={`px-4 py-3 text-xs font-ui border ${
              statusMsg.type === "ok"
                ? "bg-white border-champagne text-obsidian"
                : "bg-dustyrose/25 border-dustyrose text-obsidian"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Section 1: Core Product Info & Base Pricing */}
        <form onSubmit={handleSaveProduct} className="bg-white border border-beige p-4 sm:p-6 space-y-5">
          <h3 className="font-display text-2xl text-obsidian border-b border-beige pb-2">
            1. Product Details &amp; Base Pricing
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Product Name *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Tamil Name (Optional)</label>
              <input value={form.name_ta} onChange={(e) => setForm({ ...form, name_ta: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="input-editorial">
                <option value="published">Published (Live)</option>
                <option value="draft">Draft (Hidden)</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Category</label>
              <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="input-editorial">
                <option value="">None</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Collection</label>
              <select value={form.collection_id} onChange={(e) => setForm({ ...form, collection_id: e.target.value })} className="input-editorial">
                <option value="">None</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Fabric</label>
              <input value={form.fabric} onChange={(e) => setForm({ ...form, fabric: e.target.value })} className="input-editorial" />
            </div>

            <div>
              <label className="block font-ui uppercase text-muted mb-1">Base MRP (₹) *</label>
              <input required type="number" step="0.01" min="0" value={form.mrp_inr} onChange={(e) => setForm({ ...form, mrp_inr: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Base Selling Price (₹) *</label>
              <input required type="number" step="0.01" min="0" value={form.selling_inr} onChange={(e) => setForm({ ...form, selling_inr: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Purchase Cost (₹ · Admin Only)</label>
              <input type="number" step="0.01" min="0" value={form.cost_inr} onChange={(e) => setForm({ ...form, cost_inr: e.target.value })} className="input-editorial" />
            </div>

            <div>
              <label className="block font-ui uppercase text-muted mb-1">Pattern</label>
              <input value={form.pattern} onChange={(e) => setForm({ ...form, pattern: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Fit</label>
              <input value={form.fit} onChange={(e) => setForm({ ...form, fit: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Sleeve Type</label>
              <input value={form.sleeve_type} onChange={(e) => setForm({ ...form, sleeve_type: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Neck Type</label>
              <input value={form.neck_type} onChange={(e) => setForm({ ...form, neck_type: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Tax / GST (%)</label>
              <input type="number" step="0.5" min="0" value={form.tax_pct} onChange={(e) => setForm({ ...form, tax_pct: e.target.value })} className="input-editorial" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Short Description</label>
              <textarea rows={2} value={form.short_description} onChange={(e) => setForm({ ...form, short_description: e.target.value })} className="input-editorial" />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Wash &amp; Care Instructions</label>
              <textarea rows={2} value={form.wash_care} onChange={(e) => setForm({ ...form, wash_care: e.target.value })} className="input-editorial" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-ui uppercase text-muted mb-1">Detailed Description</label>
              <textarea rows={3} value={form.detailed_description} onChange={(e) => setForm({ ...form, detailed_description: e.target.value })} className="input-editorial" />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.is_featured} onChange={(e) => setForm({ ...form, is_featured: e.target.checked })} />
              Featured Product
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.is_new_arrival} onChange={(e) => setForm({ ...form, is_new_arrival: e.target.checked })} />
              New Arrival
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.return_eligible} onChange={(e) => setForm({ ...form, return_eligible: e.target.checked })} />
              Return Eligible
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.ai_recommendations_enabled} onChange={(e) => setForm({ ...form, ai_recommendations_enabled: e.target.checked })} />
              AI Colour Guidance Enabled
            </label>
          </div>

          <button type="submit" disabled={busy} className="btn-primary">
            <Save className="w-4 h-4" /> {busy ? "Saving..." : "Save Product Details"}
          </button>
        </form>

        {/* Section 2: Variant-Specific Pricing & Stock Manager */}
        <div className="bg-white border border-beige p-4 sm:p-6 space-y-5">
          <div>
            <h3 className="font-display text-2xl text-obsidian">
              2. Size &amp; Colour Variants — Assign Individual Prices &amp; Stock
            </h3>
            <p className="text-xs text-muted mt-0.5">
              Set distinct MRP, Selling Price (₹), Cost, and Stock for every size and colour combination (e.g., M ₹899, XL ₹949, XXL ₹999).
            </p>
          </div>

          <div className="space-y-3">
            {variants.map((v, idx) => (
              <div
                key={v.id}
                className="border border-beige bg-ivory/40 p-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 items-end text-xs"
              >
                <div>
                  <label className="block text-[10px] uppercase text-muted mb-1">Size</label>
                  <input
                    value={v.size}
                    onChange={(e) => {
                      const next = [...variants];
                      next[idx] = { ...v, size: e.target.value };
                      setVariants(next);
                    }}
                    className="input-editorial py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-muted mb-1">Colour</label>
                  <input
                    value={v.colour_name}
                    onChange={(e) => {
                      const next = [...variants];
                      next[idx] = { ...v, colour_name: e.target.value };
                      setVariants(next);
                    }}
                    className="input-editorial py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-muted mb-1">Swatch</label>
                  <input
                    type="color"
                    value={v.colour_hex || "#B89B5E"}
                    onChange={(e) => {
                      const next = [...variants];
                      next[idx] = { ...v, colour_hex: e.target.value };
                      setVariants(next);
                    }}
                    className="w-full h-9 border border-beige bg-white p-0.5 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-muted mb-1">MRP (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={v.mrp_inr}
                    onChange={(e) => {
                      const next = [...variants];
                      next[idx] = { ...v, mrp_inr: e.target.value };
                      setVariants(next);
                    }}
                    className="input-editorial py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-muted mb-1">Selling (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={v.selling_inr}
                    onChange={(e) => {
                      const next = [...variants];
                      next[idx] = { ...v, selling_inr: e.target.value };
                      setVariants(next);
                    }}
                    className="input-editorial py-1.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-muted mb-1">Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={v.stock_str}
                    onChange={(e) => {
                      const next = [...variants];
                      next[idx] = { ...v, stock_str: e.target.value };
                      setVariants(next);
                    }}
                    className="input-editorial py-1.5"
                  />
                </div>
                <div className="flex items-center h-9">
                  <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={v.is_available}
                      onChange={(e) => {
                        const next = [...variants];
                        next[idx] = { ...v, is_available: e.target.checked };
                        setVariants(next);
                      }}
                    />
                    Active
                  </label>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSaveVariant(v)}
                    className="btn-primary py-2 px-3 text-[10px] flex-1"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeleteVariant(v.id)}
                    aria-label="Delete variant"
                    className="p-2 border border-beige text-red-700 hover:border-red-700 bg-white"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Add New Variant Row */}
          <form onSubmit={handleAddVariant} className="border-t border-champagne/30 pt-4 space-y-3">
            <p className="font-ui text-xs uppercase tracking-wider text-obsidian">
              Add Another Size / Colour Variant
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
              <input required placeholder="Size (e.g. XL)" value={newVariant.size} onChange={(e) => setNewVariant({ ...newVariant, size: e.target.value })} className="input-editorial" />
              <input required placeholder="Colour Name" value={newVariant.colour_name} onChange={(e) => setNewVariant({ ...newVariant, colour_name: e.target.value })} className="input-editorial" />
              <input type="color" value={newVariant.colour_hex} onChange={(e) => setNewVariant({ ...newVariant, colour_hex: e.target.value })} className="w-full h-10 border border-beige bg-white p-1" />
              <input required type="number" step="0.01" placeholder="MRP ₹" value={newVariant.mrp_inr} onChange={(e) => setNewVariant({ ...newVariant, mrp_inr: e.target.value })} className="input-editorial" />
              <input required type="number" step="0.01" placeholder="Selling ₹" value={newVariant.selling_inr} onChange={(e) => setNewVariant({ ...newVariant, selling_inr: e.target.value })} className="input-editorial" />
              <input required type="number" min="0" placeholder="Stock" value={newVariant.stock_quantity} onChange={(e) => setNewVariant({ ...newVariant, stock_quantity: e.target.value })} className="input-editorial" />
              <button type="submit" disabled={busy} className="btn-outline py-2 px-3 text-[10px]">
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </form>
        </div>

        {/* Section 3: Product Images & AI Analysis */}
        <div className="bg-white border border-beige p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-2xl text-obsidian">3. Product Photos &amp; AI Analysis</h3>
            <div className="flex items-center gap-2">
              <select
                value={uploadViewType}
                onChange={(e) => setUploadViewType(e.target.value)}
                className="input-editorial w-auto text-xs py-2"
              >
                <option value="front">Front View</option>
                <option value="back">Back View</option>
                <option value="detail">Detail View</option>
                <option value="lifestyle">Lifestyle</option>
              </select>
              <label className="btn-primary py-2 px-4 text-[11px] cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Upload Photos (Multiple) + AI
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadImages(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>

          {images.length === 0 ? (
            <p className="text-xs text-muted">No images uploaded yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {images.map((img) => (
                <div key={img.id} className="border border-beige bg-ivory relative">
                  <div className="aspect-[3/4] overflow-hidden">
                    <img src={img.url} alt={img.alt_text || product.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="p-2 flex items-center justify-between text-[10px] font-ui uppercase">
                    <span>{img.view_type}{img.is_primary ? " · Primary" : ""}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteImage(img.id)}
                      className="text-red-700 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
