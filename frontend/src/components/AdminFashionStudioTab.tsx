"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Save, Sparkles, Upload } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface AdminFashionStudioTabProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export function AdminFashionStudioTab({ onNotify }: AdminFashionStudioTabProps) {
  const [analytics, setAnalytics] = useState<any | null>(null);
  const [aiSettings, setAiSettings] = useState<any | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [savingCfg, setSavingCfg] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [a, s, p] = await Promise.all([
        apiFetch("/admin/ai/analytics"),
        apiFetch("/admin/ai/settings"),
        apiFetch("/admin/products"),
      ]);
      setAnalytics(a);
      setAiSettings(s);
      setProducts(p || []);
    } catch (err: any) {
      onNotify(err.message || "Unable to load AI Fashion Studio data.", "err");
    }
  }, [onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiSettings) return;
    setSavingCfg(true);
    try {
      const updated = await apiFetch("/admin/ai/settings", {
        method: "PATCH",
        body: JSON.stringify({
          ai_features_enabled: Boolean(aiSettings.ai_features_enabled),
          virtual_tryon_global_enabled: Boolean(aiSettings.virtual_tryon_global_enabled),
          tryon_provider: aiSettings.tryon_provider || "fashn_vton_1_5",
          fashn_vton_space_url: aiSettings.fashn_vton_space_url || "",
          fashn_model_name: aiSettings.fashn_model_name,
          fashn_generation_mode: aiSettings.fashn_generation_mode,
          tryon_daily_limit_per_customer: Number(aiSettings.tryon_daily_limit_per_customer),
          tryon_max_upload_mb: Number(aiSettings.tryon_max_upload_mb),
          tryon_daily_spend_limit_usd: Number(aiSettings.tryon_daily_spend_limit_usd),
          tryon_monthly_spend_limit_usd: Number(aiSettings.tryon_monthly_spend_limit_usd),
          tryon_allow_save_look: Boolean(aiSettings.tryon_allow_save_look),
          tryon_retention_hours: Number(aiSettings.tryon_retention_hours),
        }),
      });
      setAiSettings(updated);
      onNotify("AI Fashion Studio settings saved.");
    } catch (err: any) {
      onNotify(err.message || "Failed to update AI settings.", "err");
    } finally {
      setSavingCfg(false);
    }
  };

  const handleUpdateProductTryOn = async (productId: string, patch: Record<string, any>) => {
    try {
      await apiFetch(`/admin/products/${productId}/try-on`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, ...patch } : p))
      );
      onNotify("Product Virtual Try-On settings updated.");
    } catch (err: any) {
      onNotify(err.message || "Unable to update product Try-On settings.", "err");
    }
  };

  const handleVariantGarmentUpload = async (variantId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      await apiFetch(`/admin/variants/${variantId}/garment-image`, {
        method: "POST",
        body: fd,
      });
      onNotify("Uploaded dedicated garment image for colour variant.");
      loadAll();
    } catch (err: any) {
      onNotify(err.message || "Failed to upload garment image.", "err");
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-champagne/30 pb-4">
        <div>
          <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> FASHN VTON v1.5 (Open-Source) &amp; Colour Intelligence
          </p>
          <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
            AI Fashion Studio
          </h1>
        </div>
        {aiSettings && (
          <span
            className={`px-3 py-1.5 text-xs font-ui border ${
              aiSettings.fashn_api_configured
                ? "bg-ivory border-champagne text-obsidian"
                : "bg-dustyrose/25 border-dustyrose text-obsidian"
            }`}
          >
            {(aiSettings.tryon_provider || "fashn_vton_1_5") === "fashn_vton_1_5"
              ? "Free Open-Source FASHN VTON v1.5 Active (Zero Payment)"
              : aiSettings.fashn_api_configured
              ? `FASHN Key Active${
                  aiSettings.fashn_credits
                    ? ` · ${aiSettings.fashn_credits.total} credits left`
                    : ""
                }`
              : "FASHN_API_KEY Not Configured Yet"}
          </span>
        )}
      </div>

      {/* Spending Alert Banner */}
      {analytics?.spending_alert && (
        <div className="bg-dustyrose/20 border border-dustyrose px-4 py-3 text-xs text-obsidian flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{analytics.spending_alert}</span>
        </div>
      )}

      {/* Module 1: AI Analytics (Real Metrics Only, Zero Customer Photos Exposed) */}
      {analytics && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl text-obsidian">AI Analytics &amp; Budget Usage</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              ["Total Requests", analytics.total_requests],
              ["Successful Looks", analytics.successful_generations],
              ["Failed Requests", analytics.failed_generations],
              ["Avg Duration", analytics.average_duration_ms ? `${(analytics.average_duration_ms / 1000).toFixed(1)}s` : "0s"],
              ["Credits Consumed", analytics.credits_consumed],
              ["Est. Total Cost", `$${Number(analytics.estimated_cost_usd || 0).toFixed(3)}`],
              ["Try-On → Bag Rate", `${analytics.tryon_to_cart_conversion_pct}%`],
              ["Try-On → Order Rate", `${analytics.tryon_to_purchase_conversion_pct}%`],
            ].map(([label, val]) => (
              <div key={String(label)} className="bg-white border border-beige p-4">
                <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-muted">{label}</p>
                <p className="font-display text-2xl text-obsidian mt-1">{val}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-white border border-beige p-4 space-y-2">
              <p className="font-ui uppercase tracking-wider text-muted text-[10px]">
                Most Frequently Tried Products
              </p>
              {analytics.most_tried_products?.length ? (
                analytics.most_tried_products.map((tp: any) => (
                  <div key={tp.product_id} className="flex justify-between py-1 border-b border-beige/60">
                    <span>{tp.product_name}</span>
                    <span className="font-ui font-semibold">{tp.count}</span>
                  </div>
                ))
              ) : (
                <p className="text-muted">No recorded try-on generations yet.</p>
              )}
            </div>

            <div className="bg-white border border-beige p-4 space-y-2">
              <p className="font-ui uppercase tracking-wider text-muted text-[10px]">
                Most Frequently Tried Colours
              </p>
              {analytics.most_tried_colours?.length ? (
                analytics.most_tried_colours.map((tc: any) => (
                  <div key={tc.colour_name} className="flex justify-between py-1 border-b border-beige/60">
                    <span>{tc.colour_name}</span>
                    <span className="font-ui font-semibold">{tc.count}</span>
                  </div>
                ))
              ) : (
                <p className="text-muted">No colour try-on stats recorded yet.</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Module 2: AI Configuration */}
      {aiSettings && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-champagne/45 p-5 sm:p-6 space-y-5">
          <h2 className="font-display text-2xl text-obsidian border-b border-beige pb-2">
            AI Configuration &amp; Cost Guardrails
          </h2>

          <div className="flex flex-wrap gap-6 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(aiSettings.ai_features_enabled)}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, ai_features_enabled: e.target.checked })
                }
              />
              <span>Enable AI Features Globally</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(aiSettings.virtual_tryon_global_enabled)}
                onChange={(e) =>
                  setAiSettings({
                    ...aiSettings,
                    virtual_tryon_global_enabled: e.target.checked,
                  })
                }
              />
              <span>Enable Virtual Try-On Storewide</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(aiSettings.tryon_allow_save_look)}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, tryon_allow_save_look: e.target.checked })
                }
              />
              <span>Allow Private Look Saving (With Consent)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Try-On Engine</label>
              <select
                value={aiSettings.tryon_provider || "fashn_vton_1_5"}
                onChange={(e) => {
                  const nextProvider = e.target.value;
                  setAiSettings({
                    ...aiSettings,
                    tryon_provider: nextProvider,
                    fashn_model_name:
                      nextProvider === "fashn_vton_1_5" ? "fashn-v1.5" : "tryon-v1.6",
                  });
                }}
                className="input-editorial"
              >
                <option value="fashn_vton_1_5">
                  FASHN VTON v1.5 (Open-Source · Free)
                </option>
                <option value="fashn_api">FASHN Commercial API (Paid Key)</option>
              </select>
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Model Version</label>
              <select
                value={aiSettings.fashn_model_name || "fashn-v1.5"}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, fashn_model_name: e.target.value })
                }
                className="input-editorial"
              >
                <option value="fashn-v1.5">fashn-v1.5 (Open-Source Apache-2.0)</option>
                <option value="tryon-v1.6">tryon-v1.6 (Paid Cloud API)</option>
                <option value="tryon-max">tryon-max (Paid Cloud API)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-ui uppercase text-muted mb-1">
                Optional Space / Self-Hosted GPU URL Override
              </label>
              <input
                type="url"
                placeholder="Default: official/community FASHN VTON v1.5 Spaces"
                value={aiSettings.fashn_vton_space_url ?? ""}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, fashn_vton_space_url: e.target.value })
                }
                className="input-editorial"
              />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">Generation Mode</label>
              <select
                value={aiSettings.fashn_generation_mode || "balanced"}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, fashn_generation_mode: e.target.value })
                }
                className="input-editorial"
              >
                <option value="balanced">Balanced (Recommended Default)</option>
                <option value="performance">Performance (Fastest)</option>
                <option value="quality">Quality (Highest Fidelity)</option>
              </select>
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">
                Daily Customer Limit
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={aiSettings.tryon_daily_limit_per_customer ?? 3}
                onChange={(e) =>
                  setAiSettings({
                    ...aiSettings,
                    tryon_daily_limit_per_customer: e.target.value,
                  })
                }
                className="input-editorial"
              />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">
                Max Upload Size (MB)
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={aiSettings.tryon_max_upload_mb ?? 10}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, tryon_max_upload_mb: e.target.value })
                }
                className="input-editorial"
              />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">
                Daily Spending Limit ($)
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={aiSettings.tryon_daily_spend_limit_usd ?? 10}
                onChange={(e) =>
                  setAiSettings({
                    ...aiSettings,
                    tryon_daily_spend_limit_usd: e.target.value,
                  })
                }
                className="input-editorial"
              />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">
                Monthly Spending Limit ($)
              </label>
              <input
                type="number"
                step="1"
                min={0}
                value={aiSettings.tryon_monthly_spend_limit_usd ?? 100}
                onChange={(e) =>
                  setAiSettings({
                    ...aiSettings,
                    tryon_monthly_spend_limit_usd: e.target.value,
                  })
                }
                className="input-editorial"
              />
            </div>
            <div>
              <label className="block font-ui uppercase text-muted mb-1">
                Temp Retention (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={aiSettings.tryon_retention_hours ?? 24}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, tryon_retention_hours: e.target.value })
                }
                className="input-editorial"
              />
            </div>
          </div>

          <button type="submit" disabled={savingCfg} className="btn-primary w-full sm:w-auto min-h-[44px]">
            <Save className="w-4 h-4" />
            {savingCfg ? "Saving AI Settings..." : "Save AI Configuration"}
          </button>
        </form>
      )}

      {/* Module 3: Product Try-On Approval, Category Mapping & Variant Images */}
      <section className="space-y-3">
        <h2 className="font-display text-xl sm:text-2xl text-obsidian">
          Product Try-On Eligibility, Category &amp; Variant Images
        </h2>

        {/* Mobile Card View for Easy Touch Control */}
        <div className="md:hidden space-y-3">
          {products.map((p) => (
            <div key={`mob-${p.id}`} className="bg-white border border-beige p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={p.images?.[0]?.url || "/brand/shapeu-logo.webp"}
                    alt={p.name}
                    className="w-11 h-14 object-cover border border-beige shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-obsidian truncate">{p.name}</p>
                    <p className="text-[10px] text-muted">{p.category_name || "Uncategorized"}</p>
                  </div>
                </div>
                <Link
                  href={`/products/${p.slug}`}
                  target="_blank"
                  className="text-obsidian underline font-ui text-[10px] uppercase shrink-0"
                >
                  Preview
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateProductTryOn(p.id, {
                      virtual_tryon_enabled: !p.virtual_tryon_enabled,
                    })
                  }
                  className={`min-h-[38px] px-2.5 py-1.5 border text-[10px] font-ui uppercase ${
                    p.virtual_tryon_enabled
                      ? "bg-obsidian text-ivory border-obsidian"
                      : "bg-white text-muted border-beige"
                  }`}
                >
                  {p.virtual_tryon_enabled ? "Try-On Enabled" : "Try-On Disabled"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateProductTryOn(p.id, {
                      tryon_approved: !p.tryon_approved,
                    })
                  }
                  className={`min-h-[38px] px-2.5 py-1.5 border text-[10px] font-ui uppercase inline-flex items-center justify-center gap-1 ${
                    p.tryon_approved
                      ? "bg-ivory border-champagne text-obsidian"
                      : "bg-dustyrose/20 border-dustyrose text-obsidian"
                  }`}
                >
                  {p.tryon_approved && <Check className="w-3 h-3" />}
                  {p.tryon_approved ? "Approved" : "Needs Testing"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-ui uppercase text-muted mb-1">Category</label>
                  <select
                    value={p.fashn_category || "auto"}
                    onChange={(e) =>
                      handleUpdateProductTryOn(p.id, { fashn_category: e.target.value })
                    }
                    className="input-editorial py-1.5 text-[11px]"
                  >
                    <option value="auto">auto</option>
                    <option value="tops">tops</option>
                    <option value="bottoms">bottoms</option>
                    <option value="one-pieces">one-pieces</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-ui uppercase text-muted mb-1">Photo Type</label>
                  <select
                    value={p.garment_photo_type || "auto"}
                    onChange={(e) =>
                      handleUpdateProductTryOn(p.id, { garment_photo_type: e.target.value })
                    }
                    className="input-editorial py-1.5 text-[11px]"
                  >
                    <option value="auto">auto</option>
                    <option value="flat-lay">flat-lay</option>
                    <option value="model">model</option>
                  </select>
                </div>
              </div>

              {(p.variants || []).length > 0 && (
                <div className="border-t border-beige/60 pt-2 space-y-1.5">
                  <p className="text-[10px] font-ui uppercase text-muted">Variant Garment Images</p>
                  {(p.variants || []).slice(0, 4).map((v: any) => (
                    <div key={v.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <span
                          className="w-2.5 h-2.5 border border-obsidian/20 inline-block shrink-0"
                          style={{ backgroundColor: v.colour_hex || "#B89B5E" }}
                        />
                        {v.colour_name}/{v.size}
                      </span>
                      <label className="inline-flex items-center gap-1 text-champagne underline cursor-pointer shrink-0 py-1">
                        <Upload className="w-3 h-3" />
                        {v.garment_image_url ? "Replace" : "Upload"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleVariantGarmentUpload(v.id, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="hidden md:block bg-white border border-beige overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[820px]">
            <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted text-[10px]">
              <tr>
                <th className="p-3">Garment</th>
                <th className="p-3">Try-On Enabled</th>
                <th className="p-3">Tested &amp; Approved</th>
                <th className="p-3">FASHN Category</th>
                <th className="p-3">Photo Type</th>
                <th className="p-3">Variant Colour Images</th>
                <th className="p-3">Test</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className="border-b border-beige/60 align-top">
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={p.images?.[0]?.url || "/brand/shapeu-logo.webp"}
                        alt={p.name}
                        className="w-9 h-12 object-cover border border-beige shrink-0"
                      />
                      <div>
                        <p className="font-medium text-obsidian">{p.name}</p>
                        <p className="text-[10px] text-muted">{p.category_name || "Uncategorized"}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateProductTryOn(p.id, {
                          virtual_tryon_enabled: !p.virtual_tryon_enabled,
                        })
                      }
                      className={`px-2.5 py-1 border text-[10px] font-ui uppercase ${
                        p.virtual_tryon_enabled
                          ? "bg-obsidian text-ivory border-obsidian"
                          : "bg-white text-muted border-beige"
                      }`}
                    >
                      {p.virtual_tryon_enabled ? "Enabled" : "Disabled"}
                    </button>
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateProductTryOn(p.id, {
                          tryon_approved: !p.tryon_approved,
                        })
                      }
                      className={`px-2.5 py-1 border text-[10px] font-ui uppercase inline-flex items-center gap-1 ${
                        p.tryon_approved
                          ? "bg-ivory border-champagne text-obsidian"
                          : "bg-dustyrose/20 border-dustyrose text-obsidian"
                      }`}
                    >
                      {p.tryon_approved && <Check className="w-3 h-3" />}
                      {p.tryon_approved ? "Approved" : "Needs Testing"}
                    </button>
                  </td>
                  <td className="p-3">
                    <select
                      value={p.fashn_category || "auto"}
                      onChange={(e) =>
                        handleUpdateProductTryOn(p.id, { fashn_category: e.target.value })
                      }
                      className="input-editorial py-1 text-[11px]"
                    >
                      <option value="auto">auto</option>
                      <option value="tops">tops</option>
                      <option value="bottoms">bottoms</option>
                      <option value="one-pieces">one-pieces</option>
                    </select>
                  </td>
                  <td className="p-3">
                    <select
                      value={p.garment_photo_type || "auto"}
                      onChange={(e) =>
                        handleUpdateProductTryOn(p.id, { garment_photo_type: e.target.value })
                      }
                      className="input-editorial py-1 text-[11px]"
                    >
                      <option value="auto">auto</option>
                      <option value="flat-lay">flat-lay</option>
                      <option value="model">model</option>
                    </select>
                  </td>
                  <td className="p-3 space-y-1.5">
                    {(p.variants || []).slice(0, 4).map((v: any) => (
                      <div key={v.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 truncate max-w-[110px]">
                          <span
                            className="w-2.5 h-2.5 border border-obsidian/20 inline-block shrink-0"
                            style={{ backgroundColor: v.colour_hex || "#B89B5E" }}
                          />
                          {v.colour_name}/{v.size}
                        </span>
                        <label className="inline-flex items-center gap-1 text-champagne underline cursor-pointer shrink-0">
                          <Upload className="w-3 h-3" />
                          {v.garment_image_url ? "Replace" : "Upload"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleVariantGarmentUpload(v.id, f);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>
                    ))}
                  </td>
                  <td className="p-3">
                    <Link
                      href={`/products/${p.slug}`}
                      target="_blank"
                      className="text-obsidian underline font-ui text-[10px] uppercase"
                    >
                      Preview
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
