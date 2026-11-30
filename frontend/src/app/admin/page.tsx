"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Boxes,
  FileText,
  LogOut,
  Megaphone,
  Package,
  Palette,
  Settings,
  Shield,
  ShoppingCart,
  Upload,
} from "lucide-react";
import { API_BASE, apiFetch, formatINR, setStoredTokens } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

type AdminTab =
  | "overview"
  | "products"
  | "inventory"
  | "orders"
  | "marketing"
  | "ai"
  | "settings"
  | "audit";

const ORDER_STATUSES = [
  "Pending Payment",
  "Confirmed",
  "Processing",
  "Packed",
  "Shipped",
  "Delivered",
  "Cancelled",
  "Return Requested",
  "Returned",
  "Refunded",
];

export default function AdminPortalPage() {
  const { user, refreshUser, logout } = useStore();
  const [tab, setTab] = useState<AdminTab>("overview");

  // Admin Login Form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dashboard data
  const [period, setPeriod] = useState("all");
  const [overview, setOverview] = useState<any | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [marketingItems, setMarketingItems] = useState<any[]>([]);
  const [aiData, setAiData] = useState<any | null>(null);
  const [siteSettings, setSiteSettings] = useState<Record<string, any>>({});
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // New Product form
  const [newProd, setNewProd] = useState({
    name: "",
    sku: "",
    category_id: "",
    fabric: "Cotton Silk",
    pattern: "Solid",
    fit: "Regular",
    sleeve_type: "Three-Quarter Sleeve",
    neck_type: "V-Neck",
    occasion: "Festive",
    mrp_inr: "1499",
    selling_inr: "1099",
    cost_inr: "620",
    variant_size: "M",
    variant_colour: "Soft Lavender",
    variant_hex: "#C5B4D6",
    variant_stock: "10",
    status: "published",
  });

  // New Coupon form
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    description: "",
    discount_type: "percentage",
    discount_value: "10",
    min_purchase_inr: "999",
  });

  // New Announcement/Instagram item
  const [newMkt, setNewMkt] = useState({
    item_type: "announcement",
    title: "",
    link_url: "/shop",
    image_url: "",
  });

  // AI Override state
  const [aiEdits, setAiEdits] = useState<Record<string, { name: string; hex: string; explanation: string }>>({});
  const [invoiceModal, setInvoiceModal] = useState<any | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadTabData = useCallback(async () => {
    if (!user?.is_admin) return;
    try {
      if (tab === "overview") {
        setOverview(await apiFetch(`/admin/overview?period=${period}`));
      } else if (tab === "products") {
        const [prods, cats, cols] = await Promise.all([
          apiFetch("/admin/products"),
          apiFetch("/admin/categories"),
          apiFetch("/admin/collections"),
        ]);
        setProducts(prods);
        setCategories(cats);
        setCollections(cols);
      } else if (tab === "inventory") {
        setInventory(await apiFetch("/admin/inventory"));
      } else if (tab === "orders") {
        setOrders(await apiFetch("/admin/orders"));
      } else if (tab === "marketing") {
        const [c, m] = await Promise.all([apiFetch("/admin/coupons"), apiFetch("/admin/marketing")]);
        setCoupons(c);
        setMarketingItems(m);
      } else if (tab === "ai") {
        const data = await apiFetch("/admin/ai/overview");
        setAiData(data);
        const edits: Record<string, any> = {};
        (data.analyses || []).forEach((a: any) => {
          edits[a.id] = {
            name: a.dominant_colour_name,
            hex: a.dominant_hex,
            explanation: a.styling_explanation || "",
          };
        });
        setAiEdits(edits);
      } else if (tab === "settings") {
        setSiteSettings(await apiFetch("/admin/settings"));
      } else if (tab === "audit") {
        setAuditLogs(await apiFetch("/admin/audit-logs"));
      }
    } catch (err: any) {
      notify(err.message || "Unable to load section (check role permissions).");
    }
  }, [tab, period, user]);

  useEffect(() => {
    loadTabData();
  }, [loadTabData]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await apiFetch<any>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          mfa_code: mfaCode || null,
          require_admin: true,
        }),
      });
      setStoredTokens(res.access_token, res.refresh_token);
      await refreshUser();
    } catch (err: any) {
      if (String(err.message).toLowerCase().includes("mfa")) {
        setNeedsMfa(true);
      }
      setLoginError(err.message || "Invalid administrator credentials.");
    }
  };

  if (!user || !user.is_admin) {
    return (
      <div className="min-h-screen bg-obsidian text-ivory flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#1B1A18] border border-champagne/50 p-8 space-y-6">
          <div className="space-y-3 text-center">
            <div className="inline-block bg-ivory px-4 py-2.5 border border-champagne/60">
              <img
                src="/brand/shapeu-logo.webp"
                alt="SHAPE U – Dress Collection"
                className="h-16 w-auto object-contain mx-auto"
              />
            </div>
            <p className="font-ui text-[10px] uppercase tracking-[0.26em] text-champagne">
              Restricted Access · RBAC Protected
            </p>
            <h1 className="font-display text-3xl sm:text-4xl text-ivory">SHAPE U Admin Portal</h1>
            <p className="text-xs text-beige/70">
              Sign in with an authorised administrator account.
            </p>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <input
              required
              type="email"
              placeholder="Administrator Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-obsidian border border-champagne/40 px-3.5 py-2.5 text-sm text-ivory placeholder:text-muted focus:outline-none focus:border-champagne"
            />
            <input
              required
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-obsidian border border-champagne/40 px-3.5 py-2.5 text-sm text-ivory placeholder:text-muted focus:outline-none focus:border-champagne"
            />
            {needsMfa && (
              <input
                required
                placeholder="6-Digit Authenticator MFA Code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="w-full bg-obsidian border border-champagne px-3.5 py-2.5 text-sm text-ivory"
              />
            )}
            <button
              type="submit"
              className="w-full bg-champagne text-obsidian font-ui text-xs uppercase tracking-[0.2em] py-3.5 hover:bg-ivory transition-colors"
            >
              Sign In to Admin Portal
            </button>
          </form>

          {loginError && <p className="text-xs text-dustyrose">{loginError}</p>}

          <div className="pt-4 border-t border-champagne/25 text-center text-xs text-beige/60">
            <Link href="/" className="hover:text-champagne underline">
              Return to SHAPE U Storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Action handlers
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/admin/products", {
        method: "POST",
        body: JSON.stringify({
          name: newProd.name,
          sku: newProd.sku,
          category_id: newProd.category_id || null,
          fabric: newProd.fabric,
          pattern: newProd.pattern,
          fit: newProd.fit,
          sleeve_type: newProd.sleeve_type,
          neck_type: newProd.neck_type,
          occasion: newProd.occasion,
          mrp_paise: Math.round(Number(newProd.mrp_inr) * 100),
          selling_price_paise: Math.round(Number(newProd.selling_inr) * 100),
          cost_price_paise: Math.round(Number(newProd.cost_inr) * 100),
          status: newProd.status,
          variants: [
            {
              sku: `${newProd.sku}-${newProd.variant_size}`,
              size: newProd.variant_size,
              colour_name: newProd.variant_colour,
              colour_hex: newProd.variant_hex,
              mrp_paise: Math.round(Number(newProd.mrp_inr) * 100),
              selling_price_paise: Math.round(Number(newProd.selling_inr) * 100),
              cost_price_paise: Math.round(Number(newProd.cost_inr) * 100),
              stock_quantity: Number(newProd.variant_stock),
            },
          ],
        }),
      });
      notify("Product created successfully.");
      setNewProd({ ...newProd, name: "", sku: "" });
      loadTabData();
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleUploadProductImage = async (productId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    form.append("view_type", "front");
    form.append("is_primary", "true");
    form.append("run_ai", "true");
    try {
      const res = await apiFetch<any>(`/admin/products/${productId}/images`, {
        method: "POST",
        body: form,
      });
      notify(
        `Image uploaded & AI detected: ${res.ai_analysis?.dominant_colour_name || "completed"}`
      );
      loadTabData();
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleToggleProductStatus = async (p: any) => {
    const nextStatus = p.status === "published" ? "draft" : "published";
    await apiFetch(`/admin/products/${p.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    notify(`Product ${nextStatus}.`);
    loadTabData();
  };

  const handleDuplicateProduct = async (productId: string) => {
    await apiFetch(`/admin/products/${productId}/duplicate`, { method: "POST" });
    notify("Product duplicated as draft.");
    loadTabData();
  };

  const handleAdjustStock = async (variantId: string, delta: number) => {
    try {
      await apiFetch("/admin/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          variant_id: variantId,
          quantity_delta: delta,
          transaction_type: delta > 0 ? "restock" : "adjustment",
          notes: "Quick adjustment from admin dashboard",
        }),
      });
      notify("Inventory updated.");
      loadTabData();
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: string) => {
    await apiFetch(`/admin/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    notify(`Order updated to ${status}.`);
    loadTabData();
  };

  const handleSaveAiOverride = async (analysisId: string, approvalStatus: string) => {
    const edit = aiEdits[analysisId];
    await apiFetch(`/admin/ai/analyses/${analysisId}`, {
      method: "PATCH",
      body: JSON.stringify({
        dominant_colour_name: edit?.name,
        dominant_hex: edit?.hex,
        styling_explanation: edit?.explanation,
        approval_status: approvalStatus,
      }),
    });
    notify(`AI analysis ${approvalStatus}.`);
    loadTabData();
  };

  const handleRegenerateAi = async (productId: string) => {
    try {
      const res = await apiFetch<any>(`/admin/ai/products/${productId}/regenerate`, { method: "POST" });
      notify(`Regenerated AI analysis: ${res.dominant_colour_name}`);
      loadTabData();
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/admin/settings", { method: "PUT", body: JSON.stringify(siteSettings) });
    notify("Website settings saved.");
  };

  const handleLogoUpload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await apiFetch<any>("/admin/settings/logo", { method: "POST", body: form });
    setSiteSettings((prev) => ({ ...prev, logo_url: res.logo_url }));
    notify("Official SHAPE U logo updated.");
  };

  const navItems: { id: AdminTab; label: string; icon: any }[] = [
    { id: "overview", label: "Overview", icon: BarChart3 },
    { id: "products", label: "Products", icon: Package },
    { id: "inventory", label: "Inventory", icon: Boxes },
    { id: "orders", label: "Orders", icon: ShoppingCart },
    { id: "marketing", label: "Marketing", icon: Megaphone },
    { id: "ai", label: "AI Colour", icon: Palette },
    { id: "settings", label: "Settings", icon: Settings },
    { id: "audit", label: "Audit Logs", icon: Shield },
  ];

  return (
    <div className="min-h-screen bg-ivory flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 bg-obsidian text-ivory border-r border-champagne/35 p-6 flex flex-col justify-between shrink-0">
        <div className="space-y-8">
          <div className="space-y-2">
            <div className="inline-block bg-ivory px-3 py-2 border border-champagne/60">
              <img
                src={siteSettings.logo_url || "/brand/shapeu-logo.webp"}
                alt="SHAPE U"
                className="h-12 w-auto object-contain"
              />
            </div>
            <p className="font-ui text-[10px] uppercase tracking-[0.2em] text-champagne">
              Admin Portal · {user.roles.join(", ")}
            </p>
          </div>
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 text-xs font-ui uppercase tracking-[0.14em] whitespace-nowrap transition-colors ${
                    tab === item.id
                      ? "bg-champagne text-obsidian font-semibold"
                      : "text-beige hover:bg-white/5"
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
            onClick={logout}
            className="inline-flex items-center gap-2 text-dustyrose hover:text-ivory font-ui uppercase tracking-wider text-[11px]"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 p-6 lg:p-10 space-y-8 overflow-x-auto">
        {toast && (
          <div className="bg-obsidian text-ivory border border-champagne px-4 py-3 text-xs font-ui">
            {toast}
          </div>
        )}

        {/* 1. OVERVIEW */}
        {tab === "overview" && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-champagne/30 pb-4">
              <div>
                <p className="font-ui text-[11px] uppercase tracking-[0.2em] text-champagne">
                  Database-Derived Telemetry
                </p>
                <h1 className="font-display text-4xl text-obsidian">Executive Overview</h1>
              </div>
              <div className="flex gap-1.5">
                {["all", "daily", "weekly", "monthly"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-3.5 py-1.5 font-ui text-xs uppercase border ${
                      period === p ? "bg-obsidian text-ivory border-obsidian" : "bg-white border-beige"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {overview && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    ["Total Revenue", formatINR(overview.total_revenue_paise)],
                    ["Total Orders", overview.total_orders],
                    ["Pending Orders", overview.pending_orders],
                    ["Completed Orders", overview.completed_orders],
                    ["Cancelled Orders", overview.cancelled_orders],
                    ["Average Order Value", formatINR(overview.average_order_value_paise)],
                    ["Total Products", overview.total_products],
                    ["Low / Out of Stock", `${overview.low_stock_variants} / ${overview.out_of_stock_variants}`],
                    ["Returning Customers", overview.returning_customers],
                    ["Colour Studio Uses", overview.colour_studio_usage],
                    ["WhatsApp Clicks", overview.whatsapp_order_clicks],
                    ["Conversion Rate", `${overview.conversion_rate_pct}%`],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="bg-white border border-beige p-5">
                      <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-muted">{label}</p>
                      <p className="font-display text-3xl text-obsidian mt-1">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-beige p-5 space-y-3">
                    <h2 className="font-display text-2xl text-obsidian">Best-Selling Products</h2>
                    {overview.best_selling_products.length === 0 ? (
                      <p className="text-xs text-muted">No confirmed sales recorded yet.</p>
                    ) : (
                      overview.best_selling_products.map((p: any) => (
                        <div key={p.id} className="flex justify-between text-xs border-b border-beige/60 py-2">
                          <span>{p.name} ({p.sku})</span>
                          <span className="font-ui font-semibold">{p.sales_count} sold</span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="bg-white border border-beige p-5 space-y-3">
                    <h2 className="font-display text-2xl text-obsidian">Most-Viewed Products</h2>
                    {overview.most_viewed_products.length === 0 ? (
                      <p className="text-xs text-muted">No product views recorded yet.</p>
                    ) : (
                      overview.most_viewed_products.map((p: any) => (
                        <div key={p.id} className="flex justify-between text-xs border-b border-beige/60 py-2">
                          <span>{p.name}</span>
                          <span className="font-ui font-semibold">{p.view_count} views</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* 2. PRODUCTS */}
        {tab === "products" && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-champagne/30 pb-4">
              <h1 className="font-display text-4xl text-obsidian">Product Management</h1>
              <a
                href={`${API_BASE}/admin/products/export-csv`}
                target="_blank"
                rel="noreferrer"
                className="btn-outline py-2 px-4 text-[11px]"
              >
                Export CSV
              </a>
            </div>

            {/* Add Product Form */}
            <form onSubmit={handleCreateProduct} className="bg-white border border-beige p-6 space-y-4">
              <h2 className="font-display text-2xl text-obsidian">Add New Garment</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <input required placeholder="Product Name" value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} className="input-editorial" />
                <input required placeholder="SKU (e.g. SHU-009)" value={newProd.sku} onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })} className="input-editorial" />
                <select value={newProd.category_id} onChange={(e) => setNewProd({ ...newProd, category_id: e.target.value })} className="input-editorial">
                  <option value="">Select Category</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input placeholder="Fabric" value={newProd.fabric} onChange={(e) => setNewProd({ ...newProd, fabric: e.target.value })} className="input-editorial" />
                <input required type="number" placeholder="MRP (₹)" value={newProd.mrp_inr} onChange={(e) => setNewProd({ ...newProd, mrp_inr: e.target.value })} className="input-editorial" />
                <input required type="number" placeholder="Selling Price (₹)" value={newProd.selling_inr} onChange={(e) => setNewProd({ ...newProd, selling_inr: e.target.value })} className="input-editorial" />
                <input type="number" placeholder="Purchase Cost (₹)" value={newProd.cost_inr} onChange={(e) => setNewProd({ ...newProd, cost_inr: e.target.value })} className="input-editorial" />
                <select value={newProd.status} onChange={(e) => setNewProd({ ...newProd, status: e.target.value })} className="input-editorial">
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
                <input placeholder="Initial Size (M)" value={newProd.variant_size} onChange={(e) => setNewProd({ ...newProd, variant_size: e.target.value })} className="input-editorial" />
                <input placeholder="Initial Colour Name" value={newProd.variant_colour} onChange={(e) => setNewProd({ ...newProd, variant_colour: e.target.value })} className="input-editorial" />
                <input placeholder="Hex (#C5B4D6)" value={newProd.variant_hex} onChange={(e) => setNewProd({ ...newProd, variant_hex: e.target.value })} className="input-editorial" />
                <input type="number" placeholder="Initial Stock" value={newProd.variant_stock} onChange={(e) => setNewProd({ ...newProd, variant_stock: e.target.value })} className="input-editorial" />
              </div>
              <button type="submit" className="btn-primary">Create Product &amp; Variant</button>
            </form>

            {/* Product Table */}
            <div className="bg-white border border-beige overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted">
                  <tr>
                    <th className="p-3">Product</th>
                    <th className="p-3">SKU</th>
                    <th className="p-3">Selling / Cost</th>
                    <th className="p-3">Variants</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id} className="border-b border-beige/60">
                      <td className="p-3 font-medium text-obsidian">{p.name}</td>
                      <td className="p-3 font-ui">{p.sku}</td>
                      <td className="p-3 font-ui">
                        {formatINR(p.selling_price_paise)}
                        {p.cost_price_paise ? ` / ${formatINR(p.cost_price_paise)}` : ""}
                      </td>
                      <td className="p-3">{p.variants?.length || 0}</td>
                      <td className="p-3 uppercase font-ui">{p.status}</td>
                      <td className="p-3 flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => handleToggleProductStatus(p)} className="underline">
                          {p.status === "published" ? "Unpublish" : "Publish"}
                        </button>
                        <button type="button" onClick={() => handleDuplicateProduct(p.id)} className="underline">
                          Duplicate
                        </button>
                        <label className="inline-flex items-center gap-1 underline cursor-pointer text-champagne">
                          <Upload className="w-3 h-3" /> Upload + AI
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadProductImage(p.id, f);
                            }}
                          />
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. INVENTORY */}
        {tab === "inventory" && (
          <div className="space-y-6">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-4">
              Inventory Control
            </h1>
            <div className="bg-white border border-beige overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted">
                  <tr>
                    <th className="p-3">Product</th>
                    <th className="p-3">Variant SKU</th>
                    <th className="p-3">Colour / Size</th>
                    <th className="p-3">On Hand</th>
                    <th className="p-3">Reserved</th>
                    <th className="p-3">Available</th>
                    <th className="p-3">Quick Adjust</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.map((v) => (
                    <tr key={v.variant_id} className="border-b border-beige/60">
                      <td className="p-3 font-medium">{v.product_name}</td>
                      <td className="p-3 font-ui">{v.sku}</td>
                      <td className="p-3">{v.colour_name} / {v.size}</td>
                      <td className="p-3 font-ui">{v.stock_quantity}</td>
                      <td className="p-3 font-ui">{v.reserved_quantity}</td>
                      <td className={`p-3 font-ui font-semibold ${v.is_out_of_stock ? "text-red-700" : v.is_low_stock ? "text-champagne" : ""}`}>
                        {v.available_stock}
                      </td>
                      <td className="p-3 flex gap-2">
                        <button type="button" onClick={() => handleAdjustStock(v.variant_id, 5)} className="px-2 py-1 border border-beige hover:border-obsidian">+5</button>
                        <button type="button" onClick={() => handleAdjustStock(v.variant_id, -1)} className="px-2 py-1 border border-beige hover:border-obsidian">-1</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. ORDERS */}
        {tab === "orders" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between border-b border-champagne/30 pb-4">
              <h1 className="font-display text-4xl text-obsidian">Order Management</h1>
              <a
                href={`${API_BASE}/admin/orders/export-csv`}
                target="_blank"
                rel="noreferrer"
                className="btn-outline py-2 px-4 text-[11px]"
              >
                Export CSV
              </a>
            </div>
            <div className="space-y-4">
              {orders.length === 0 ? (
                <p className="text-sm text-muted bg-white border border-beige p-6">No customer orders yet.</p>
              ) : (
                orders.map((o) => (
                  <div key={o.id} className="bg-white border border-beige p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-ui font-semibold text-sm text-obsidian">{o.order_number}</p>
                        <p className="text-xs text-muted">
                          {o.customer_name} · {o.customer_phone} · {o.payment_method.toUpperCase()} ({o.payment_status})
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-ui font-semibold">{formatINR(o.total_paise)}</span>
                        <select
                          value={o.status}
                          onChange={(e) => handleUpdateOrderStatus(o.id, e.target.value)}
                          className="input-editorial w-auto text-xs"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={async () => setInvoiceModal(await apiFetch(`/admin/orders/${o.id}/invoice`))}
                          className="inline-flex items-center gap-1 text-xs underline font-ui"
                        >
                          <FileText className="w-3.5 h-3.5" /> Invoice
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 5. MARKETING */}
        {tab === "marketing" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white border border-beige p-6 space-y-4">
              <h2 className="font-display text-3xl text-obsidian">Coupons</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/admin/coupons", {
                    method: "POST",
                    body: JSON.stringify({
                      code: newCoupon.code,
                      description: newCoupon.description,
                      discount_type: newCoupon.discount_type,
                      discount_value: Number(newCoupon.discount_value),
                      min_purchase_paise: Number(newCoupon.min_purchase_inr) * 100,
                    }),
                  });
                  setNewCoupon({ ...newCoupon, code: "", description: "" });
                  notify("Coupon created.");
                  loadTabData();
                }}
                className="space-y-3 text-xs"
              >
                <input required placeholder="Coupon Code (e.g. FESTIVE15)" value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value })} className="input-editorial uppercase" />
                <input placeholder="Description" value={newCoupon.description} onChange={(e) => setNewCoupon({ ...newCoupon, description: e.target.value })} className="input-editorial" />
                <div className="grid grid-cols-3 gap-2">
                  <select value={newCoupon.discount_type} onChange={(e) => setNewCoupon({ ...newCoupon, discount_type: e.target.value })} className="input-editorial">
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed (paise)</option>
                  </select>
                  <input required type="number" placeholder="Value" value={newCoupon.discount_value} onChange={(e) => setNewCoupon({ ...newCoupon, discount_value: e.target.value })} className="input-editorial" />
                  <input type="number" placeholder="Min ₹" value={newCoupon.min_purchase_inr} onChange={(e) => setNewCoupon({ ...newCoupon, min_purchase_inr: e.target.value })} className="input-editorial" />
                </div>
                <button type="submit" className="btn-primary">Add Coupon</button>
              </form>
              <div className="space-y-2 pt-4 border-t border-beige text-xs">
                {coupons.map((c) => (
                  <div key={c.id} className="flex justify-between py-1.5 border-b border-beige/60">
                    <span><strong>{c.code}</strong> · {c.description}</span>
                    <span>Used: {c.usage_count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-beige p-6 space-y-4">
              <h2 className="font-display text-3xl text-obsidian">Announcements &amp; Instagram</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/admin/marketing", { method: "POST", body: JSON.stringify(newMkt) });
                  setNewMkt({ ...newMkt, title: "", image_url: "" });
                  notify("Marketing item added.");
                  loadTabData();
                }}
                className="space-y-3 text-xs"
              >
                <select value={newMkt.item_type} onChange={(e) => setNewMkt({ ...newMkt, item_type: e.target.value })} className="input-editorial">
                  <option value="announcement">Announcement Bar</option>
                  <option value="hero_banner">Hero Banner</option>
                  <option value="instagram">Curated Instagram Item</option>
                </select>
                <input required placeholder="Title / Announcement Copy" value={newMkt.title} onChange={(e) => setNewMkt({ ...newMkt, title: e.target.value })} className="input-editorial" />
                <input placeholder="Link URL" value={newMkt.link_url} onChange={(e) => setNewMkt({ ...newMkt, link_url: e.target.value })} className="input-editorial" />
                <input placeholder="Image URL (for banner / instagram)" value={newMkt.image_url} onChange={(e) => setNewMkt({ ...newMkt, image_url: e.target.value })} className="input-editorial" />
                <button type="submit" className="btn-primary">Add Item</button>
              </form>
              <div className="space-y-2 pt-4 border-t border-beige text-xs">
                {marketingItems.map((m) => (
                  <div key={m.id} className="flex justify-between items-center py-1.5 border-b border-beige/60 gap-2">
                    <span>[{m.item_type}] {m.title}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/admin/marketing/${m.id}`, { method: "DELETE" });
                        loadTabData();
                      }}
                      className="text-red-700 underline shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 6. AI COLOUR MANAGEMENT */}
        {tab === "ai" && aiData && (
          <div className="space-y-8">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-4">
              SHAPE U Colour Intelligence Dashboard
            </h1>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                ["Products Analysed", aiData.stats.products_analysed],
                ["Pending Jobs", aiData.stats.pending_jobs],
                ["Failed Jobs", aiData.stats.failed_jobs],
                ["Needs Manual Review", aiData.stats.requiring_manual_review],
                ["Approved", aiData.stats.approved_recommendations],
              ].map(([label, val]) => (
                <div key={String(label)} className="bg-white border border-beige p-4">
                  <p className="font-ui text-[10px] uppercase tracking-wider text-muted">{label}</p>
                  <p className="font-display text-3xl text-obsidian mt-1">{val}</p>
                </div>
              ))}
            </div>

            <div className="space-y-4">
              {(aiData.analyses || []).map((a: any) => (
                <div key={a.id} className="bg-white border border-beige p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="w-8 h-8 border border-obsidian/20 shrink-0"
                        style={{ backgroundColor: a.dominant_hex }}
                      />
                      <div>
                        <p className="font-display text-2xl text-obsidian">{a.product_name}</p>
                        <p className="text-xs text-muted font-ui">
                          Status: <strong className="uppercase">{a.approval_status}</strong> · Confidence:{" "}
                          {a.confidence_score} · Temp: {a.colour_temperature}
                          {a.requires_manual_review && " · REQUIRES REVIEW"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRegenerateAi(a.product_id)}
                      className="btn-outline py-1.5 px-4 text-[10px]"
                    >
                      Regenerate CV Analysis
                    </button>
                  </div>

                  {a.review_reason && (
                    <p className="text-xs bg-dustyrose/20 border border-dustyrose px-3 py-2">
                      Review Flag: {a.review_reason}
                    </p>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <input
                      value={aiEdits[a.id]?.name || ""}
                      onChange={(e) =>
                        setAiEdits({ ...aiEdits, [a.id]: { ...aiEdits[a.id], name: e.target.value } })
                      }
                      placeholder="Colour Name"
                      className="input-editorial"
                    />
                    <input
                      value={aiEdits[a.id]?.hex || ""}
                      onChange={(e) =>
                        setAiEdits({ ...aiEdits, [a.id]: { ...aiEdits[a.id], hex: e.target.value } })
                      }
                      placeholder="#RRGGBB"
                      className="input-editorial"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveAiOverride(a.id, "approved")}
                        className="btn-primary py-2 px-4 text-[10px] flex-1"
                      >
                        Save &amp; Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveAiOverride(a.id, "rejected")}
                        className="btn-outline py-2 px-3 text-[10px]"
                      >
                        Reject
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={aiEdits[a.id]?.explanation || ""}
                      onChange={(e) =>
                        setAiEdits({
                          ...aiEdits,
                          [a.id]: { ...aiEdits[a.id], explanation: e.target.value },
                        })
                      }
                      className="input-editorial md:col-span-3"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 7. SETTINGS */}
        {tab === "settings" && (
          <form onSubmit={handleSaveSettings} className="max-w-3xl bg-white border border-beige p-6 space-y-5">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-3">
              Website &amp; Brand Settings
            </h1>

            <div className="p-4 bg-ivory border border-champagne/40 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <img
                  src={siteSettings.logo_url || "/brand/shapeu-logo.webp"}
                  alt="Current SHAPE U Logo"
                  className="h-14 w-auto object-contain"
                />
                <div className="text-xs">
                  <p className="font-semibold text-obsidian">Official Brand Logo</p>
                  <p className="text-muted">Upload the supplied SHAPE U logo file (PNG/WebP/JPEG).</p>
                </div>
              </div>
              <label className="btn-outline py-2 px-4 text-[10px] cursor-pointer">
                Upload Logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLogoUpload(f);
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {[
                ["brand_name", "Brand Name"],
                ["whatsapp_number", "Business WhatsApp Number"],
                ["instagram_url", "Instagram URL"],
                ["support_email", "Support Email"],
                ["shipping_charge_paise", "Shipping Charge (paise)"],
                ["free_shipping_threshold_paise", "Free Shipping Threshold (paise)"],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="block font-ui uppercase text-muted mb-1">{label}</label>
                  <input
                    value={siteSettings[key] ?? ""}
                    onChange={(e) => setSiteSettings({ ...siteSettings, [key]: e.target.value })}
                    className="input-editorial"
                  />
                </div>
              ))}
            </div>

            {[
              ["about_text", "About SHAPE U"],
              ["shipping_policy", "Shipping Policy"],
              ["return_policy", "Return & Exchange Policy"],
              ["privacy_policy", "Privacy Policy"],
              ["terms_and_conditions", "Terms & Conditions"],
            ].map(([key, label]) => (
              <div key={key} className="text-xs">
                <label className="block font-ui uppercase text-muted mb-1">{label}</label>
                <textarea
                  rows={3}
                  value={siteSettings[key] ?? ""}
                  onChange={(e) => setSiteSettings({ ...siteSettings, [key]: e.target.value })}
                  className="input-editorial"
                />
              </div>
            ))}

            <button type="submit" className="btn-primary">Save Settings</button>
          </form>
        )}

        {/* 8. AUDIT LOGS */}
        {tab === "audit" && (
          <div className="space-y-4">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-4">
              Administrator Audit Trail
            </h1>
            <div className="bg-white border border-beige overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted">
                  <tr>
                    <th className="p-3">Timestamp</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Resource</th>
                    <th className="p-3">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={l.id} className="border-b border-beige/60">
                      <td className="p-3 font-ui">{l.created_at}</td>
                      <td className="p-3 font-medium">{l.action}</td>
                      <td className="p-3">{l.resource_type} {l.resource_id ? `(${l.resource_id.slice(0, 8)})` : ""}</td>
                      <td className="p-3">{l.ip_address || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Printable Invoice Modal */}
      {invoiceModal && (
        <div
          className="fixed inset-0 z-50 bg-obsidian/55 flex items-center justify-center p-4"
          onClick={() => setInvoiceModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-champagne max-w-xl w-full p-6 space-y-4 text-xs"
          >
            <div className="flex justify-between items-start border-b border-beige pb-3">
              <div>
                <p className="font-display text-2xl text-obsidian">{invoiceModal.seller.brand}</p>
                <p className="text-muted">Invoice: {invoiceModal.invoice_number}</p>
              </div>
              <button type="button" onClick={() => window.print()} className="btn-outline py-1.5 px-3 text-[10px]">
                Print Invoice
              </button>
            </div>
            <p><strong>Customer:</strong> {invoiceModal.buyer.name} ({invoiceModal.buyer.phone})</p>
            <div className="space-y-1 border-t border-b border-beige py-3">
              {invoiceModal.items.map((it: any, idx: number) => (
                <div key={idx} className="flex justify-between">
                  <span>{it.name} ({it.variant}) × {it.qty}</span>
                  <span>₹{it.line_total_inr}</span>
                </div>
              ))}
            </div>
            <div className="text-right space-y-1 font-ui">
              <p>Subtotal: ₹{invoiceModal.totals.subtotal_inr}</p>
              <p>Discount: −₹{invoiceModal.totals.discount_inr}</p>
              <p>Shipping: ₹{invoiceModal.totals.shipping_inr}</p>
              <p>Tax: ₹{invoiceModal.totals.tax_inr}</p>
              <p className="text-sm font-semibold text-obsidian">Grand Total: ₹{invoiceModal.totals.grand_total_inr}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
