"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Boxes,
  ChevronDown,
  Edit3,
  FileText,
  FolderTree,
  Layers,
  LogOut,
  Megaphone,
  Package,
  Palette,
  Plus,
  Settings,
  Shield,
  ShoppingCart,
  Sparkles,
  Store,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { API_BASE, apiFetch, formatINR } from "@/lib/api";
import { useStore } from "@/context/StoreContext";
import { AdminProductEditorModal } from "@/components/AdminProductEditorModal";
import { AdminFashionStudioTab } from "@/components/AdminFashionStudioTab";
import { getProductStatusDisplay, PRODUCT_STATUS_OPTIONS } from "@/lib/productStatus";
import { translateColourNameTa } from "@/lib/colourTamil";

type AdminTab =
  | "products"
  | "vendors"
  | "styles"
  | "inventory"
  | "orders"
  | "catalog"
  | "overview"
  | "marketing"
  | "fashion_studio"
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

interface DraftVariant {
  size: string;
  colour_name: string;
  colour_hex: string;
  mrp_inr: string;
  selling_inr: string;
  stock: string;
  customPrice?: boolean;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, authReady, logout } = useStore();
  const [tab, setTab] = useState<AdminTab>("products");

  // Data stores
  const [period, setPeriod] = useState("all");
  const [overview, setOverview] = useState<any | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [expandedVendorId, setExpandedVendorId] = useState<string | null>(null);
  const [selectedVendorFilter, setSelectedVendorFilter] = useState<string>("all");
  const [productSearch, setProductSearch] = useState("");
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [styleAvailability, setStyleAvailability] = useState<any[]>([]);
  const [selectedStyleSlug, setSelectedStyleSlug] = useState<string>("all");
  const [categories, setCategories] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderEdits, setOrderEdits] = useState<
    Record<string, { status: string; carrier: string; tracking_number: string; internal_notes: string }>
  >({});
  const [coupons, setCoupons] = useState<any[]>([]);
  const [marketingItems, setMarketingItems] = useState<any[]>([]);
  const [aiData, setAiData] = useState<any | null>(null);
  const [siteSettings, setSiteSettings] = useState<Record<string, any>>({});
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Add Product form state
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [createFormMsg, setCreateFormMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [newProdFiles, setNewProdFiles] = useState<{ file: File; previewUrl: string }[]>([]);
  const [detectingColour, setDetectingColour] = useState(false);
  const [detectedColour, setDetectedColour] = useState<{
    dominant_colour_name: string;
    dominant_hex: string;
    colour_temperature?: string;
    palette?: { name: string; hex: string }[];
  } | null>(null);
  const [newProd, setNewProd] = useState({
    name: "",
    name_ta: "",
    vendor_id: "",
    category_id: "",
    collection_id: "",
    short_description: "",
    fabric: "Cotton Silk",
    pattern: "Solid",
    fit: "Regular",
    sleeve_type: "Three-Quarter Sleeve",
    neck_type: "V-Neck",
    wash_care: "Gentle cold hand wash separately.",
    mrp_inr: "1499",
    selling_inr: "1099",
    status: "published",
  });
  const [draftVariants, setDraftVariants] = useState<DraftVariant[]>([
    { size: "M", colour_name: "", colour_hex: "#B89B5E", mrp_inr: "1499", selling_inr: "1099", stock: "10", customPrice: false },
    { size: "L", colour_name: "", colour_hex: "#B89B5E", mrp_inr: "1499", selling_inr: "1099", stock: "8", customPrice: false },
  ]);

  const [newCat, setNewCat] = useState({ name: "", name_ta: "", description: "", show_on_homepage: true });
  const [newCol, setNewCol] = useState({ name: "", name_ta: "", collection_type: "featured", description: "" });
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    description: "",
    discount_type: "percentage",
    discount_value: "10",
    min_purchase_inr: "999",
  });
  const [newMkt, setNewMkt] = useState({
    item_type: "announcement",
    title: "",
    link_url: "/shop",
    image_url: "",
  });
  const [aiEdits, setAiEdits] = useState<Record<string, { name: string; hex: string; explanation: string }>>({});
  const [invoiceModal, setInvoiceModal] = useState<any | null>(null);

  const notify = (text: string, type: "ok" | "err" = "ok") => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  // Auth gate: wait until auth session finishes checking before redirecting to unified login
  useEffect(() => {
    if (authReady && (!user || !user.is_admin)) {
      router.replace("/account");
    }
  }, [authReady, user, router]);

  const loadTabData = useCallback(async () => {
    if (!user?.is_admin) return;
    try {
      if (tab === "overview") {
        setOverview(await apiFetch(`/admin/overview?period=${period}`));
      } else if (tab === "products" || tab === "catalog") {
        const [prods, cats, cols, vlist] = await Promise.all([
          apiFetch("/admin/products"),
          apiFetch("/admin/categories"),
          apiFetch("/admin/collections"),
          apiFetch("/admin/vendors").catch(() => []),
        ]);
        setProducts(prods);
        setCategories(cats);
        setCollections(cols);
        setVendors(vlist || []);
        setEditingProduct((prev: any) =>
          prev ? prods.find((p: any) => p.id === prev.id) || null : null
        );
      } else if (tab === "vendors") {
        setVendors(await apiFetch("/admin/vendors"));
      } else if (tab === "styles") {
        setStyleAvailability(await apiFetch("/admin/availability-by-style"));
      } else if (tab === "inventory") {
        setInventory(await apiFetch("/admin/inventory"));
      } else if (tab === "orders") {
        const qs = orderStatusFilter ? `?status_filter=${encodeURIComponent(orderStatusFilter)}` : "";
        const list = await apiFetch<any[]>(`/admin/orders${qs}`);
        setOrders(list);
        const edits: Record<string, any> = {};
        list.forEach((o) => {
          edits[o.id] = {
            status: o.status,
            carrier: o.shipments?.[0]?.carrier || "",
            tracking_number: o.shipments?.[0]?.tracking_number || "",
            internal_notes: o.internal_notes || "",
          };
        });
        setOrderEdits(edits);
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
      notify(err.message || "Unable to load section.", "err");
    }
  }, [tab, period, orderStatusFilter, user]);

  useEffect(() => {
    loadTabData();
  }, [loadTabData]);

  const handleSignOut = async () => {
    await logout();
    router.replace("/account");
  };

  if (!user || !user.is_admin) {
    return (
      <div className="min-h-screen bg-obsidian text-ivory flex items-center justify-center p-6 text-sm font-ui">
        Verifying administrator session...
      </div>
    );
  }

  // Automatically detect colour from the primary product photo via Computer Vision
  const runAutoColourDetection = async (file: File) => {
    setDetectingColour(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<any>("/admin/ai/preview-colour", {
        method: "POST",
        body: fd,
      });
      setDetectedColour(res);
      const detName = res.dominant_colour_name || "Standard";
      const detHex = res.dominant_hex || "#B89B5E";
      setDraftVariants((prev) =>
        prev.map((dv) => ({
          ...dv,
          colour_name: detName,
          colour_hex: detHex,
        }))
      );
      notify(`AI detected colour: ${detName} (${detHex}) — auto-filled for all sizes!`);
    } catch (err: any) {
      notify(err.message || "Could not auto-detect colour from image.", "err");
    } finally {
      setDetectingColour(false);
    }
  };

  const handleSelectProductPhotos = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added = Array.from(fileList).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    const hadNone = newProdFiles.length === 0;
    const nextList = [...newProdFiles, ...added];
    setNewProdFiles(nextList);
    // Run automatic AI colour extraction on the first photo immediately
    if (hadNone || !detectedColour) {
      await runAutoColourDetection(added[0].file);
    }
  };

  const handleRemoveDraftPhoto = (idx: number) => {
    const target = newProdFiles[idx];
    if (target) URL.revokeObjectURL(target.previewUrl);
    const nextList = newProdFiles.filter((_, i) => i !== idx);
    setNewProdFiles(nextList);
    if (nextList.length === 0) {
      setDetectedColour(null);
    } else if (idx === 0) {
      runAutoColourDetection(nextList[0].file);
    }
  };

  const applyDetectedShadeToVariants = (colourName: string, colourHex: string) => {
    setDetectedColour((prev) =>
      prev ? { ...prev, dominant_colour_name: colourName, dominant_hex: colourHex } : { dominant_colour_name: colourName, dominant_hex: colourHex }
    );
    setDraftVariants((prev) => prev.map((dv) => ({ ...dv, colour_name: colourName, colour_hex: colourHex })));
  };

  const handleBasePricingChange = (field: "mrp_inr" | "selling_inr", value: string) => {
    setNewProd((prev) => ({ ...prev, [field]: value }));
    setDraftVariants((prev) =>
      prev.map((dv) => (dv.customPrice ? dv : { ...dv, [field]: value }))
    );
  };

  // Handlers
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingProduct(true);
    setCreateFormMsg(null);
    try {
      const fallbackColourName = detectedColour?.dominant_colour_name || "Standard";
      const fallbackColourHex = detectedColour?.dominant_hex || "#B89B5E";

      const variantsPayload = draftVariants.map((dv) => {
        const colName = dv.colour_name.trim() || fallbackColourName;
        const colHex = dv.colour_hex || fallbackColourHex;
        return {
          size: dv.size.trim() || "M",
          colour_name: colName,
          colour_hex: colHex,
          mrp_paise: Math.max(0, Math.round(Number(dv.mrp_inr || newProd.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(dv.selling_inr || newProd.selling_inr || 0) * 100)),
          stock_quantity: Math.max(0, Math.round(Number(dv.stock || 0))),
          is_available: true,
        };
      });

      const created = await apiFetch<any>("/admin/products", {
        method: "POST",
        body: JSON.stringify({
          name: newProd.name.trim(),
          name_ta: newProd.name_ta.trim() || null,
          vendor_id: newProd.vendor_id || null,
          category_id: newProd.category_id || null,
          collection_id: newProd.collection_id || null,
          short_description: newProd.short_description.trim() || null,
          fabric: newProd.fabric || null,
          pattern: newProd.pattern || null,
          fit: newProd.fit || null,
          sleeve_type: newProd.sleeve_type || null,
          neck_type: newProd.neck_type || null,
          occasion: null,
          wash_care: newProd.wash_care || null,
          mrp_paise: Math.max(0, Math.round(Number(newProd.mrp_inr || 0) * 100)),
          selling_price_paise: Math.max(0, Math.round(Number(newProd.selling_inr || 0) * 100)),
          status: newProd.status,
          variants: variantsPayload,
        }),
      });

      let extraNote = "";
      if (newProdFiles.length > 0 && created?.id) {
        let uploadedCount = 0;
        let aiColourName = detectedColour?.dominant_colour_name || "";
        for (let i = 0; i < newProdFiles.length; i++) {
          const item = newProdFiles[i];
          const fd = new FormData();
          fd.append("file", item.file);
          fd.append("view_type", i === 0 ? "front" : i === 1 ? "back" : "detail");
          fd.append("is_primary", i === 0 ? "true" : "false");
          fd.append("run_ai", i === 0 ? "true" : "false");
          const imgRes = await apiFetch<any>(`/admin/products/${created.id}/images`, {
            method: "POST",
            body: fd,
          });
          uploadedCount += 1;
          if (imgRes.ai_analysis?.dominant_colour_name) {
            aiColourName = imgRes.ai_analysis.dominant_colour_name;
          }
        }
        extraNote = ` · Uploaded ${uploadedCount} photo${uploadedCount > 1 ? "s" : ""}${aiColourName ? ` (AI Colour: ${aiColourName})` : ""}.`;
      }

      const msg = `Added "${created.name}" (${created.variants?.length || 0} sizes)${extraNote}`;
      setCreateFormMsg({ type: "ok", text: msg });
      notify(msg);
      newProdFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      setNewProd({ ...newProd, name: "", name_ta: "", short_description: "" });
      setNewProdFiles([]);
      setDetectedColour(null);
      await loadTabData();
    } catch (err: any) {
      const errText = err.message || "Unable to create product.";
      setCreateFormMsg({ type: "err", text: errText });
      notify(errText, "err");
    } finally {
      setCreatingProduct(false);
    }
  };

  const handleUploadProductImages = async (productId: string, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const files = Array.from(fileList);
      let aiColour = "";
      for (let i = 0; i < files.length; i++) {
        const form = new FormData();
        form.append("file", files[i]);
        form.append("view_type", i === 0 ? "front" : i === 1 ? "back" : "detail");
        form.append("is_primary", i === 0 ? "true" : "false");
        form.append("run_ai", i === 0 ? "true" : "false");
        const res = await apiFetch<any>(`/admin/products/${productId}/images`, {
          method: "POST",
          body: form,
        });
        if (res.ai_analysis?.dominant_colour_name) {
          aiColour = res.ai_analysis.dominant_colour_name;
        }
      }
      notify(
        `Uploaded ${files.length} photo${files.length > 1 ? "s" : ""}${
          aiColour ? ` · AI detected: ${aiColour}` : ""
        }`
      );
      loadTabData();
    } catch (err: any) {
      notify(err.message, "err");
    }
  };

  const handleToggleProductStatus = async (p: any) => {
    const nextStatus = p.status === "published" ? "draft" : "published";
    await apiFetch(`/admin/products/${p.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    notify(nextStatus === "published" ? `"${p.name}" is now Live on Store.` : `"${p.name}" moved to Hidden Draft.`);
    loadTabData();
  };

  const handleUpdateVendor = async (vendorUserId: string, patch: any, label: string) => {
    try {
      await apiFetch(`/admin/vendors/${vendorUserId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      notify(label);
      loadTabData();
    } catch (err: any) {
      notify(err.message || "Could not update vendor status.", "err");
    }
  };

  const handleDeleteProduct = async (p: any) => {
    if (!window.confirm(`Permanently remove "${p.name}"?`)) return;
    try {
      await apiFetch(`/admin/products/${p.id}?hard=true`, { method: "DELETE" });
      notify(`Removed "${p.name}".`);
      loadTabData();
    } catch (err: any) {
      notify(err.message, "err");
    }
  };

  const handleAdjustStock = async (variantId: string, delta: number) => {
    try {
      await apiFetch("/admin/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          variant_id: variantId,
          quantity_delta: delta,
          transaction_type: delta > 0 ? "restock" : "adjustment",
          notes: "Stock adjustment from admin dashboard",
        }),
      });
      notify("Quantity updated.");
      loadTabData();
    } catch (err: any) {
      notify(err.message, "err");
    }
  };

  const handleToggleVariantAvailability = async (variantId: string, currentAvail: boolean) => {
    try {
      await apiFetch(`/admin/variants/${variantId}`, {
        method: "PATCH",
        body: JSON.stringify({ is_available: !currentAvail }),
      });
      notify(!currentAvail ? "Marked variant Available." : "Marked variant Unavailable.");
      loadTabData();
    } catch (err: any) {
      notify(err.message, "err");
    }
  };

  const handleSaveOrderDetails = async (orderId: string) => {
    const edit = orderEdits[orderId];
    if (!edit) return;
    try {
      await apiFetch(`/admin/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: edit.status,
          carrier: edit.carrier || null,
          tracking_number: edit.tracking_number || null,
          internal_notes: edit.internal_notes || null,
        }),
      });
      notify(`Order updated (${edit.status}).`);
      loadTabData();
    } catch (err: any) {
      notify(err.message, "err");
    }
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
      notify(err.message, "err");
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

  const filteredProducts = products.filter((p) => {
    if (selectedVendorFilter !== "all") {
      if (selectedVendorFilter === "house" && p.vendor_id) return false;
      if (selectedVendorFilter !== "house" && p.vendor_id !== selectedVendorFilter) return false;
    }
    if (!productSearch.trim()) return true;
    const q = productSearch.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      (p.vendor_name || "").toLowerCase().includes(q)
    );
  });

  const visibleStyles =
    selectedStyleSlug === "all"
      ? styleAvailability
      : styleAvailability.filter((s) => s.slug === selectedStyleSlug);

  const navItems: { id: AdminTab; label: string; icon: any }[] = [
    { id: "products", label: "Add / Edit Products", icon: Package },
    { id: "vendors", label: "Vendors & Products", icon: Store },
    { id: "styles", label: "Cloth Style Availability", icon: Layers },
    { id: "inventory", label: "Check Quantity", icon: Boxes },
    { id: "orders", label: "Orders & Status", icon: ShoppingCart },
    { id: "catalog", label: "Categories", icon: FolderTree },
    { id: "overview", label: "Analytics", icon: BarChart3 },
    { id: "marketing", label: "Marketing", icon: Megaphone },
    { id: "fashion_studio", label: "AI Fashion Studio", icon: Sparkles },
    { id: "ai", label: "AI Colour", icon: Palette },
    { id: "settings", label: "Settings", icon: Settings },
    { id: "audit", label: "Audit Logs", icon: Shield },
  ];

  return (
    <div className="min-h-screen bg-ivory flex flex-col lg:flex-row">
      {/* Dedicated Admin Sidebar */}
      <aside className="w-full lg:w-64 bg-obsidian text-ivory border-r border-champagne/35 p-4 lg:p-6 flex flex-col justify-between shrink-0">
        <div className="space-y-4 lg:space-y-6">
          <div className="flex items-center justify-between lg:block">
            <div className="space-y-1.5">
              <div className="inline-block bg-ivory px-3 py-1.5 border border-champagne/60">
                <img
                  src={siteSettings.logo_url || "/brand/shapeu-logo.webp"}
                  alt="SHAPE U"
                  className="h-10 lg:h-12 w-auto object-contain"
                />
              </div>
              <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-champagne">
                {user.email} · {user.roles[0]}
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
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 text-dustyrose hover:text-ivory font-ui uppercase tracking-wider text-[11px]"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Dedicated Admin Workspace */}
      <main className="flex-1 p-4 sm:p-6 lg:p-10 space-y-8 overflow-x-auto">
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

        {/* 1. ADD / EDIT / REMOVE PRODUCTS & ASSIGN PRICES */}
        {tab === "products" && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-champagne/30 pb-4">
              <div>
                <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                  SHAPE U Admin Dashboard
                </p>
                <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
                  Add, Edit, Remove Products &amp; Assign Prices
                </h1>
              </div>
              <a
                href={`${API_BASE}/admin/products/export-csv`}
                target="_blank"
                rel="noreferrer"
                className="btn-outline py-2 px-4 text-[11px]"
              >
                Export CSV
              </a>
            </div>

            <form onSubmit={handleCreateProduct} className="bg-white border border-champagne/40 p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige pb-3">
                <h2 className="font-display text-2xl text-obsidian">Add New Product</h2>
                <span className="text-[11px] font-ui text-muted">
                  Upload photos first to auto-detect colour, then fill Size, MRP, Selling Price &amp; Quantity
                </span>
              </div>

              {/* Step 1: Multiple Product Photos + Instant AI Colour Auto-Fetch */}
              <div className="bg-ivory/70 border border-champagne/45 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-ui text-xs uppercase tracking-wider text-obsidian font-semibold">
                      1. Upload Product Photos (Multiple Allowed) — Auto Colour Fetch
                    </p>
                    <p className="text-[11px] text-muted mt-0.5">
                      Select one or multiple photos (Front, Back, Detail). Colour &amp; colour name are detected automatically.
                    </p>
                  </div>
                  <label className="btn-primary py-2 px-4 text-[11px] cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    {newProdFiles.length > 0 ? "Add More Photos" : "Select Photos (Multiple)"}
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleSelectProductPhotos(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {/* Live AI Detected Colour Display */}
                {detectingColour && (
                  <div className="flex items-center gap-2 text-xs font-ui text-champagne bg-white border border-champagne/40 px-3.5 py-2.5">
                    <Sparkles className="w-4 h-4 animate-pulse" />
                    <span>Detecting garment colour from uploaded photo...</span>
                  </div>
                )}

                {detectedColour && !detectingColour && (
                  <div className="bg-white border border-champagne p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="w-10 h-10 border border-obsidian/25 shrink-0"
                        style={{ backgroundColor: detectedColour.dominant_hex }}
                      />
                      <div>
                        <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-champagne flex items-center gap-1">
                          <Sparkles className="w-3 h-3" /> Auto-Detected Product Colour
                        </p>
                        <p className="text-sm font-semibold text-obsidian">
                          {detectedColour.dominant_colour_name}{" "}
                          <span className="font-tamil text-xs font-normal text-muted">
                            ({translateColourNameTa(detectedColour.dominant_colour_name)})
                          </span>
                        </p>
                        <p className="text-[11px] font-ui text-muted uppercase">
                          {detectedColour.dominant_hex} · Auto-applied to all size rows below
                        </p>
                      </div>
                    </div>

                    {detectedColour.palette && detectedColour.palette.length > 1 && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-ui uppercase text-muted">Other Detected Shades (Click to switch):</p>
                        <div className="flex flex-wrap gap-1.5">
                          {detectedColour.palette.slice(0, 4).map((sw) => (
                            <button
                              key={`${sw.name}-${sw.hex}`}
                              type="button"
                              onClick={() => applyDetectedShadeToVariants(sw.name, sw.hex)}
                              className="inline-flex items-center gap-1.5 border border-beige bg-ivory/60 hover:border-obsidian px-2 py-1 text-[11px]"
                            >
                              <span
                                className="w-3 h-3 border border-obsidian/20"
                                style={{ backgroundColor: sw.hex }}
                              />
                              <span>{sw.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Multiple Uploaded Photo Previews */}
                {newProdFiles.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-3">
                    {newProdFiles.map((item, idx) => (
                      <div key={item.previewUrl} className="relative bg-white border border-beige">
                        <div className="aspect-[3/4] overflow-hidden bg-ivory">
                          <img
                            src={item.previewUrl}
                            alt={`Product preview ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <span className="absolute top-1.5 left-1.5 bg-obsidian/85 text-ivory text-[9px] font-ui uppercase px-1.5 py-0.5">
                          {idx === 0 ? "Primary" : `Photo ${idx + 1}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftPhoto(idx)}
                          aria-label="Remove photo"
                          className="absolute top-1.5 right-1.5 w-5 h-5 bg-white/95 border border-beige text-red-700 flex items-center justify-center hover:bg-red-50"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Step 2: Core Product Details (No SKU, No Purchase Cost, Base MRP/Selling Auto-Fill Variants) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Product Name *</label>
                  <input required placeholder="e.g. Royal Silk Anarkali" value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} className="input-editorial" />
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Tamil Name (தமிழ் பெயர்)</label>
                  <input placeholder="தமிழ் பெயர்" value={newProd.name_ta} onChange={(e) => setNewProd({ ...newProd, name_ta: e.target.value })} className="input-editorial" />
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Cloth Style / Category</label>
                  <select value={newProd.category_id} onChange={(e) => setNewProd({ ...newProd, category_id: e.target.value })} className="input-editorial">
                    <option value="">Select Cloth Style</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-ui uppercase text-muted mb-1">Seller / Vendor Account</label>
                  <select value={newProd.vendor_id} onChange={(e) => setNewProd({ ...newProd, vendor_id: e.target.value })} className="input-editorial">
                    <option value="">SHAPE U House Collection</option>
                    {vendors.map((v) => (
                      <option key={v.user_id} value={v.user_id}>
                        {v.store_name} ({v.full_name})
                      </option>
                    ))}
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
                  <label className="block font-ui uppercase text-muted mb-1">Collection</label>
                  <select value={newProd.collection_id} onChange={(e) => setNewProd({ ...newProd, collection_id: e.target.value })} className="input-editorial">
                    <option value="">Select Collection</option>
                    {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-ui uppercase text-muted mb-1">Listing Status (Visibility)</label>
                  <select value={newProd.status} onChange={(e) => setNewProd({ ...newProd, status: e.target.value })} className="input-editorial">
                    {PRODUCT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Step 3: Size, MRP, Selling Price & Quantity (Auto-filled from Base Pricing & Photo Colour) */}
              <div className="border-t border-beige pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-ui text-xs uppercase tracking-wider text-obsidian">
                      2. Fill Size, MRP, Selling Price &amp; Quantity
                    </p>
                    <p className="text-[11px] text-muted">
                      Colour auto-fills from the uploaded photo, and Base MRP / Selling Price above automatically fill every size row.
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
                    <Plus className="w-3.5 h-3.5" /> Add Another Size Row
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
                        <input required placeholder="S / M / L / XL" value={dv.size} onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, size: e.target.value }; setDraftVariants(n); }} className="input-editorial py-1.5" />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">Auto Colour Name</label>
                        <input placeholder="Auto from photo" value={dv.colour_name} onChange={(e) => { const n = [...draftVariants]; n[idx] = { ...dv, colour_name: e.target.value }; setDraftVariants(n); }} className="input-editorial py-1.5" />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-muted mb-0.5">Colour</label>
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
                        className="h-9 border border-beige bg-white text-red-700 disabled:opacity-30 flex items-center justify-center"
                        aria-label="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {createFormMsg && (
                <p className={`text-xs font-ui px-3.5 py-2.5 border ${createFormMsg.type === "ok" ? "bg-ivory border-champagne text-obsidian" : "bg-dustyrose/25 border-dustyrose text-obsidian"}`}>
                  {createFormMsg.text}
                </p>
              )}

              <button type="submit" disabled={creatingProduct} className="btn-primary">
                <Plus className="w-4 h-4" /> {creatingProduct ? "Adding Product..." : "Add Product"}
              </button>
            </form>

            {/* Manage Products Table */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl text-obsidian">
                  All Products ({filteredProducts.length})
                </h2>
                <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                  <select
                    value={selectedVendorFilter}
                    onChange={(e) => setSelectedVendorFilter(e.target.value)}
                    className="input-editorial w-full sm:w-52 text-xs"
                  >
                    <option value="all">All Sellers &amp; Vendors</option>
                    <option value="house">SHAPE U House Collection</option>
                    {vendors.map((v) => (
                      <option key={v.user_id} value={v.user_id}>
                        Vendor: {v.store_name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    placeholder="Search by dress or vendor name..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="input-editorial w-full sm:w-64 text-xs"
                  />
                </div>
              </div>

              <div className="bg-white border border-beige overflow-x-auto">
                <table className="w-full text-xs text-left min-w-[780px]">
                  <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted">
                    <tr>
                      <th className="p-3">Product</th>
                      <th className="p-3">Vendor / Seller</th>
                      <th className="p-3">Cloth Style</th>
                      <th className="p-3">Selling / MRP</th>
                      <th className="p-3">Total Qty</th>
                      <th className="p-3">Visibility Status</th>
                      <th className="p-3">Manage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((p) => {
                      const totalQty = (p.variants || []).reduce((acc: number, v: any) => acc + (v.available_stock || 0), 0);
                      const stInfo = getProductStatusDisplay(p.status);
                      return (
                        <tr key={p.id} className="border-b border-beige/60 hover:bg-ivory/40">
                          <td className="p-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={p.images?.[0]?.url || "/brand/shapeu-logo.webp"}
                                alt={p.name}
                                className="w-10 h-12 object-cover border border-beige bg-ivory shrink-0"
                              />
                              <div>
                                <p className="font-medium text-obsidian">{p.name}</p>
                                <p className="text-[10px] text-muted">{p.fabric || "Boutique Fabric"}</p>
                              </div>
                            </div>
                          </td>
                          <td className="p-3">
                            <span className="font-medium text-obsidian">{p.vendor_name || "SHAPE U House Collection"}</span>
                            {p.vendor_email && (
                              <p className="text-[10px] text-muted">{p.vendor_email}</p>
                            )}
                          </td>
                          <td className="p-3">{p.category_name || "—"}</td>
                          <td className="p-3 font-ui">
                            <span className="font-semibold text-obsidian">{formatINR(p.selling_price_paise)}</span>
                            <span className="text-muted"> / {formatINR(p.mrp_paise)}</span>
                          </td>
                          <td className="p-3 font-ui font-semibold">{totalQty} units ({p.variants?.length || 0} variants)</td>
                          <td className="p-3">
                            <span className={`inline-block px-2 py-0.5 text-[10px] font-ui uppercase border ${stInfo.badgeClass}`}>
                              {stInfo.badge}
                            </span>
                            <p className="text-[10px] text-muted mt-0.5">{stInfo.description}</p>
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingProduct(p)}
                                className="inline-flex items-center gap-1 bg-obsidian text-ivory px-2.5 py-1.5 font-ui uppercase text-[10px] hover:bg-champagne hover:text-obsidian transition-colors"
                              >
                                <Edit3 className="w-3 h-3" /> Edit / Prices
                              </button>
                              <button type="button" onClick={() => handleToggleProductStatus(p)} className="underline">
                                {p.status === "published" ? "Hide from Store" : "Make Live"}
                              </button>
                              <label className="inline-flex items-center gap-1 underline cursor-pointer text-champagne">
                                <Upload className="w-3 h-3" /> Photos
                                <input
                                  type="file"
                                  multiple
                                  accept="image/jpeg,image/png,image/webp"
                                  className="hidden"
                                  onChange={(e) => {
                                    handleUploadProductImages(p.id, e.target.files);
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                              <button type="button" onClick={() => handleDeleteProduct(p)} className="text-red-700 underline">
                                Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 1B. VENDORS DIRECTORY & VENDOR PRODUCT DETAILS */}
        {tab === "vendors" && (
          <div className="space-y-6">
            <div className="border-b border-champagne/30 pb-4">
              <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                Multi-Vendor Partner Network
              </p>
              <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
                All Vendors &amp; Vendor Product Details ({vendors.length})
              </h1>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                ["Registered Vendors", vendors.length],
                ["Active Boutiques", vendors.filter((v) => v.status === "active").length],
                ["Vendor Products", vendors.reduce((s, v) => s + (v.product_count || 0), 0)],
                ["Vendor Stock Units", vendors.reduce((s, v) => s + (v.total_available_units || 0), 0)],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="bg-white border border-beige p-4">
                  <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-muted">{lbl}</p>
                  <p className="font-display text-3xl text-obsidian mt-1">{val}</p>
                </div>
              ))}
            </div>

            {vendors.length === 0 ? (
              <div className="bg-white border border-beige p-8 text-center text-sm text-muted">
                No vendor partners have registered yet. Sellers can sign up via Vendor Login at{" "}
                <span className="text-obsidian font-medium">/account?portal=vendor</span>.
              </div>
            ) : (
              <div className="space-y-4">
                {vendors.map((v) => {
                  const isOpen = expandedVendorId === v.user_id;
                  return (
                    <div key={v.user_id} className="bg-white border border-beige">
                      <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-2xl text-obsidian">{v.store_name}</h2>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-ui uppercase border ${
                                v.status === "active"
                                  ? "bg-ivory border-champagne text-obsidian font-semibold"
                                  : "bg-dustyrose/25 border-dustyrose text-obsidian"
                              }`}
                            >
                              {v.status === "active" ? "Active Partner" : v.status === "suspended" ? "Paused" : "Pending"}
                            </span>
                            {v.is_verified && (
                              <span className="px-2 py-0.5 text-[10px] font-ui uppercase bg-obsidian text-ivory">
                                Verified
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted">
                            Owner: <strong className="text-ink">{v.full_name}</strong> · {v.email}
                            {v.phone ? ` · ${v.phone}` : ""}
                            {v.city || v.state ? ` · ${[v.city, v.state].filter(Boolean).join(", ")}` : ""}
                            {v.gst_number ? ` · GST: ${v.gst_number}` : ""}
                          </p>
                          <p className="text-xs font-ui text-obsidian pt-0.5">
                            {v.product_count} Dresses ({v.live_product_count} Live) · {v.total_available_units} Total Available Pieces
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedVendorId(isOpen ? null : v.user_id)}
                            className="btn-primary py-2 px-3.5 text-[10px]"
                          >
                            {isOpen ? "Hide Products" : `View Products (${v.product_count})`}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateVendor(
                                v.user_id,
                                { status: v.status === "active" ? "suspended" : "active" },
                                v.status === "active" ? `Paused vendor ${v.store_name}.` : `Activated vendor ${v.store_name}.`
                              )
                            }
                            className="btn-outline py-2 px-3 text-[10px]"
                          >
                            {v.status === "active" ? "Pause Vendor" : "Activate Vendor"}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="border-t border-champagne/30 bg-ivory/40 p-4 space-y-3">
                          {(v.products || []).length === 0 ? (
                            <p className="text-xs text-muted">This vendor has not listed any products yet.</p>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {(v.products || []).map((vp: any) => {
                                const vpStatus = getProductStatusDisplay(vp.status);
                                const vpQty = (vp.variants || []).reduce((a: number, x: any) => a + (x.available_stock || 0), 0);
                                return (
                                  <div key={vp.id} className="bg-white border border-beige p-3 flex gap-3 items-start text-xs">
                                    <img
                                      src={vp.images?.[0]?.url || "/brand/shapeu-logo.webp"}
                                      alt={vp.name}
                                      className="w-14 h-18 object-cover border border-beige shrink-0"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex items-start justify-between gap-2">
                                        <p className="font-semibold text-obsidian truncate">{vp.name}</p>
                                        <span className={`px-1.5 py-0.5 text-[9px] font-ui uppercase border shrink-0 ${vpStatus.badgeClass}`}>
                                          {vpStatus.badge}
                                        </span>
                                      </div>
                                      <p className="text-muted">
                                        {vp.category_name || "Uncategorized"} · {vp.fabric || "—"}
                                      </p>
                                      <p className="font-ui text-obsidian">
                                        Selling <strong>{formatINR(vp.selling_price_paise)}</strong> / MRP {formatINR(vp.mrp_paise)} ·{" "}
                                        <strong>{vpQty} pcs</strong>
                                      </p>
                                      <div className="flex flex-wrap gap-1 pt-1">
                                        {(vp.variants || []).map((vr: any) => (
                                          <span key={vr.id} className="px-1.5 py-0.5 bg-ivory border border-beige text-[10px]">
                                            {vr.colour_name}/{vr.size}: {vr.available_stock}
                                          </span>
                                        ))}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setEditingProduct(vp)}
                                        className="text-champagne underline font-ui text-[10px] uppercase pt-1"
                                      >
                                        Edit Dress Details
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 2. CLOTH STYLE-WISE AVAILABILITY */}
        {tab === "styles" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-champagne/30 pb-4">
              <div>
                <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                  Live Stock By Dress Style
                </p>
                <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
                  Cloth Style-Wise Availability
                </h1>
              </div>
              <select
                value={selectedStyleSlug}
                onChange={(e) => setSelectedStyleSlug(e.target.value)}
                className="input-editorial w-auto text-xs"
              >
                <option value="all">All Cloth Styles ({styleAvailability.length})</option>
                {styleAvailability.map((st) => (
                  <option key={st.slug} value={st.slug}>
                    {st.style_name} ({st.total_available} available)
                  </option>
                ))}
              </select>
            </div>

            {/* Summary Cards Per Cloth Style */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {styleAvailability.map((st) => (
                <button
                  key={st.slug}
                  type="button"
                  onClick={() => setSelectedStyleSlug(selectedStyleSlug === st.slug ? "all" : st.slug)}
                  className={`text-left p-4 border transition-colors ${
                    selectedStyleSlug === st.slug
                      ? "bg-obsidian text-ivory border-obsidian"
                      : "bg-white text-ink border-beige hover:border-champagne"
                  }`}
                >
                  <p className="font-display text-xl sm:text-2xl">{st.style_name}</p>
                  {st.style_name_ta && (
                    <p className="text-[11px] opacity-75">{st.style_name_ta}</p>
                  )}
                  <div className="mt-3 flex items-baseline justify-between font-ui text-xs">
                    <span>{st.product_count} designs</span>
                    <span className="font-semibold text-champagne">{st.total_available} pcs</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {Object.entries(st.size_breakdown || {}).map(([sz, qty]) => (
                      <span
                        key={sz}
                        className={`text-[10px] px-1.5 py-0.5 border font-ui ${
                          selectedStyleSlug === st.slug
                            ? "border-champagne/50 text-beige"
                            : "border-beige bg-ivory text-ink"
                        }`}
                      >
                        {sz}: {String(qty)}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>

            {/* Detailed Style Tables with Direct Availability Toggle & Quantity Controls */}
            <div className="space-y-6">
              {visibleStyles.map((st) => (
                <div key={st.slug} className="bg-white border border-beige">
                  <div className="px-4 sm:px-5 py-3.5 bg-ivory border-b border-champagne/30 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-2xl text-obsidian">
                        {st.style_name} {st.style_name_ta ? `· ${st.style_name_ta}` : ""}
                      </h2>
                      <p className="text-xs text-muted font-ui">
                        Available: {st.total_available} · Reserved: {st.total_reserved} · Low Stock Variants: {st.low_stock_variants} · Out of Stock: {st.out_of_stock_variants}
                      </p>
                    </div>
                  </div>
                  {st.items.length === 0 ? (
                    <p className="p-4 text-xs text-muted">No products assigned to this cloth style yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left min-w-[680px]">
                        <thead className="border-b border-beige font-ui uppercase text-muted text-[10px]">
                          <tr>
                            <th className="p-3">Garment</th>
                            <th className="p-3">Fabric / Fit</th>
                            <th className="p-3">Colour / Size</th>
                            <th className="p-3">Price</th>
                            <th className="p-3">Available Qty</th>
                            <th className="p-3">Status</th>
                            <th className="p-3">Quick Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {st.items.map((it: any) => (
                            <tr key={it.variant_id} className="border-b border-beige/60">
                              <td className="p-3 font-medium text-obsidian">{it.product_name}</td>
                              <td className="p-3 text-muted">{it.fabric || "—"} {it.fit ? `/ ${it.fit}` : ""}</td>
                              <td className="p-3">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="w-3 h-3 border border-obsidian/20 inline-block" style={{ backgroundColor: it.colour_hex }} />
                                  {it.colour_name} / <strong>{it.size}</strong>
                                </span>
                              </td>
                              <td className="p-3 font-ui">{formatINR(it.selling_price_paise)}</td>
                              <td className={`p-3 font-ui font-semibold ${it.available_stock <= 0 ? "text-red-700" : it.available_stock <= it.low_stock_threshold ? "text-champagne" : "text-obsidian"}`}>
                                {it.available_stock} / {it.stock_quantity}
                              </td>
                              <td className="p-3">
                                <span className={`px-2 py-0.5 text-[10px] font-ui uppercase border ${it.is_available && it.available_stock > 0 ? "border-champagne bg-ivory text-obsidian" : "border-dustyrose bg-dustyrose/20 text-obsidian"}`}>
                                  {it.is_available && it.available_stock > 0 ? "Available" : "Unavailable"}
                                </span>
                              </td>
                              <td className="p-3 flex flex-wrap items-center gap-1.5">
                                <button type="button" onClick={() => handleAdjustStock(it.variant_id, 5)} className="px-2 py-1 border border-beige hover:border-obsidian">+5</button>
                                <button type="button" onClick={() => handleAdjustStock(it.variant_id, -1)} className="px-2 py-1 border border-beige hover:border-obsidian">-1</button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleVariantAvailability(it.variant_id, it.is_available)}
                                  className="px-2.5 py-1 border border-champagne text-[10px] font-ui uppercase hover:bg-obsidian hover:text-ivory"
                                >
                                  {it.is_available ? "Disable" : "Enable"}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. CHECK QUANTITY / INVENTORY */}
        {tab === "inventory" && (
          <div className="space-y-6">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-4">
              Check Quantity &amp; Stock Control
            </h1>
            <div className="bg-white border border-beige overflow-x-auto">
              <table className="w-full text-xs text-left min-w-[640px]">
                <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted">
                  <tr>
                    <th className="p-3">Product</th>
                    <th className="p-3">Vendor / Seller</th>
                    <th className="p-3">Colour / Size</th>
                    <th className="p-3">On Hand</th>
                    <th className="p-3">Reserved</th>
                    <th className="p-3">Available</th>
                    <th className="p-3">Adjust Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.map((v) => (
                    <tr key={v.variant_id} className="border-b border-beige/60">
                      <td className="p-3 font-medium">{v.product_name}</td>
                      <td className="p-3 text-muted">{v.vendor_name || "SHAPE U House Collection"}</td>
                      <td className="p-3">{v.colour_name} / {v.size}</td>
                      <td className="p-3 font-ui">{v.stock_quantity}</td>
                      <td className="p-3 font-ui">{v.reserved_quantity}</td>
                      <td className={`p-3 font-ui font-semibold ${v.is_out_of_stock ? "text-red-700" : v.is_low_stock ? "text-champagne" : ""}`}>
                        {v.available_stock}
                      </td>
                      <td className="p-3 flex gap-1.5">
                        <button type="button" onClick={() => handleAdjustStock(v.variant_id, 10)} className="px-2 py-1 border border-beige hover:border-obsidian">+10</button>
                        <button type="button" onClick={() => handleAdjustStock(v.variant_id, 1)} className="px-2 py-1 border border-beige hover:border-obsidian">+1</button>
                        <button type="button" onClick={() => handleAdjustStock(v.variant_id, -1)} className="px-2 py-1 border border-beige hover:border-obsidian">-1</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. FULL ORDER DETAILS & ORDER STATUS */}
        {tab === "orders" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-champagne/30 pb-4">
              <div>
                <p className="font-ui text-[10px] uppercase tracking-[0.22em] text-champagne">
                  Fulfilment &amp; Dispatch
                </p>
                <h1 className="font-display text-3xl sm:text-4xl text-obsidian">
                  Order Details &amp; Order Status ({orders.length})
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className="input-editorial w-auto text-xs"
                >
                  <option value="">All Statuses</option>
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
                <a
                  href={`${API_BASE}/admin/orders/export-csv`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-outline py-2 px-4 text-[11px]"
                >
                  Export CSV
                </a>
              </div>
            </div>

            <div className="space-y-4">
              {orders.length === 0 ? (
                <div className="bg-white border border-beige p-8 text-center text-sm text-muted">
                  No orders found for this filter yet. Customer orders placed on the storefront will appear here with full items, address, and tracking controls.
                </div>
              ) : (
                orders.map((o) => {
                  const expanded = expandedOrderId === o.id;
                  const edit = orderEdits[o.id] || {
                    status: o.status,
                    carrier: "",
                    tracking_number: "",
                    internal_notes: "",
                  };
                  const addr = o.shipping_address || {};
                  return (
                    <div key={o.id} className="bg-white border border-beige">
                      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                        <button
                          type="button"
                          onClick={() => setExpandedOrderId(expanded ? null : o.id)}
                          className="text-left flex items-center gap-3"
                        >
                          <ChevronDown className={`w-4 h-4 text-champagne transition-transform ${expanded ? "rotate-180" : ""}`} />
                          <div>
                            <p className="font-ui font-semibold text-sm text-obsidian">
                              {o.order_number} · <span className="text-champagne">{o.status}</span>
                            </p>
                            <p className="text-xs text-muted">
                              {o.customer_name} · {o.customer_phone} · {o.payment_method.toUpperCase()} ({o.payment_status})
                            </p>
                          </div>
                        </button>
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-ui font-semibold text-obsidian">{formatINR(o.total_paise)}</span>
                          <button
                            type="button"
                            onClick={() => setExpandedOrderId(expanded ? null : o.id)}
                            className="btn-outline py-1.5 px-3 text-[10px]"
                          >
                            {expanded ? "Hide Details" : "View Details & Status"}
                          </button>
                          <button
                            type="button"
                            onClick={async () => setInvoiceModal(await apiFetch(`/admin/orders/${o.id}/invoice`))}
                            className="inline-flex items-center gap-1 text-xs underline font-ui"
                          >
                            <FileText className="w-3.5 h-3.5" /> Invoice
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="border-t border-champagne/30 bg-ivory/40 p-4 sm:p-6 space-y-5 text-xs">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="bg-white border border-beige p-4 space-y-1">
                              <p className="font-ui uppercase text-[10px] tracking-wider text-champagne">Customer &amp; Shipping Address</p>
                              <p className="font-semibold text-obsidian">{o.customer_name}</p>
                              <p>{o.customer_phone} {o.guest_email ? `· ${o.guest_email}` : ""}</p>
                              <p className="text-muted">
                                {[addr.line1, addr.line2, addr.landmark, addr.city, addr.state, addr.pin_code]
                                  .filter(Boolean)
                                  .join(", ")}
                              </p>
                              {o.delivery_instructions && (
                                <p className="text-obsidian pt-1">Note: {o.delivery_instructions}</p>
                              )}
                            </div>

                            <div className="bg-white border border-beige p-4 space-y-1.5">
                              <p className="font-ui uppercase text-[10px] tracking-wider text-champagne">Ordered Items</p>
                              {(o.items || []).map((it: any, i: number) => (
                                <div key={i} className="flex justify-between border-b border-beige/50 pb-1">
                                  <span>{it.product_name} ({it.colour_name} / {it.size}) × {it.quantity}</span>
                                  <span className="font-ui">{formatINR(it.line_total_paise)}</span>
                                </div>
                              ))}
                              <div className="flex justify-between font-semibold pt-1">
                                <span>Total (incl. shipping &amp; tax)</span>
                                <span className="font-ui">{formatINR(o.total_paise)}</span>
                              </div>
                            </div>
                          </div>

                          {/* Status, Tracking & Notes Update Form */}
                          <div className="bg-white border border-champagne/40 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                            <div>
                              <label className="block font-ui uppercase text-[10px] text-muted mb-1">Order Status</label>
                              <select
                                value={edit.status}
                                onChange={(e) => setOrderEdits({ ...orderEdits, [o.id]: { ...edit, status: e.target.value } })}
                                className="input-editorial text-xs"
                              >
                                {ORDER_STATUSES.map((st) => (
                                  <option key={st} value={st}>{st}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block font-ui uppercase text-[10px] text-muted mb-1">Courier / Carrier</label>
                              <input
                                placeholder="e.g. DTDC / Delhivery"
                                value={edit.carrier}
                                onChange={(e) => setOrderEdits({ ...orderEdits, [o.id]: { ...edit, carrier: e.target.value } })}
                                className="input-editorial text-xs"
                              />
                            </div>
                            <div>
                              <label className="block font-ui uppercase text-[10px] text-muted mb-1">Tracking Number</label>
                              <input
                                placeholder="AWB / Tracking ID"
                                value={edit.tracking_number}
                                onChange={(e) => setOrderEdits({ ...orderEdits, [o.id]: { ...edit, tracking_number: e.target.value } })}
                                className="input-editorial text-xs"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSaveOrderDetails(o.id)}
                              className="btn-primary py-2.5 text-[11px]"
                            >
                              Update Order Status
                            </button>
                            <div className="sm:col-span-2 lg:col-span-4">
                              <label className="block font-ui uppercase text-[10px] text-muted mb-1">Internal Admin Notes</label>
                              <input
                                placeholder="Packing note, WhatsApp confirmation note..."
                                value={edit.internal_notes}
                                onChange={(e) => setOrderEdits({ ...orderEdits, [o.id]: { ...edit, internal_notes: e.target.value } })}
                                className="input-editorial text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* 5. CATEGORIES & COLLECTIONS */}
        {tab === "catalog" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white border border-beige p-5 sm:p-6 space-y-5">
              <h1 className="font-display text-3xl text-obsidian border-b border-champagne/30 pb-3">
                Cloth Styles / Categories ({categories.length})
              </h1>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/admin/categories", { method: "POST", body: JSON.stringify(newCat) });
                  setNewCat({ name: "", name_ta: "", description: "", show_on_homepage: true });
                  notify("Category created.");
                  loadTabData();
                }}
                className="space-y-3 text-xs"
              >
                <input required placeholder="Style / Category Name" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} className="input-editorial" />
                <input placeholder="Tamil Name (தமிழ் பெயர்)" value={newCat.name_ta} onChange={(e) => setNewCat({ ...newCat, name_ta: e.target.value })} className="input-editorial" />
                <input placeholder="Description" value={newCat.description} onChange={(e) => setNewCat({ ...newCat, description: e.target.value })} className="input-editorial" />
                <button type="submit" className="btn-primary">Add Category</button>
              </form>
              <div className="space-y-2 pt-3 border-t border-beige text-xs">
                {categories.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2 border-b border-beige/60">
                    <div>
                      <p className="font-medium text-obsidian">{c.name}</p>
                      <p className="text-muted">{c.name_ta || `/${c.slug}`}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete "${c.name}"?`)) return;
                        await apiFetch(`/admin/categories/${c.id}`, { method: "DELETE" });
                        notify("Category removed.");
                        loadTabData();
                      }}
                      className="text-red-700 underline"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-beige p-5 sm:p-6 space-y-5">
              <h1 className="font-display text-3xl text-obsidian border-b border-champagne/30 pb-3">
                Collections ({collections.length})
              </h1>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/admin/collections", { method: "POST", body: JSON.stringify(newCol) });
                  setNewCol({ name: "", name_ta: "", collection_type: "featured", description: "" });
                  notify("Collection created.");
                  loadTabData();
                }}
                className="space-y-3 text-xs"
              >
                <input required placeholder="Collection Name" value={newCol.name} onChange={(e) => setNewCol({ ...newCol, name: e.target.value })} className="input-editorial" />
                <input placeholder="Tamil Name" value={newCol.name_ta} onChange={(e) => setNewCol({ ...newCol, name_ta: e.target.value })} className="input-editorial" />
                <select value={newCol.collection_type} onChange={(e) => setNewCol({ ...newCol, collection_type: e.target.value })} className="input-editorial">
                  <option value="featured">Featured</option>
                  <option value="festive">Festive</option>
                  <option value="seasonal">Seasonal</option>
                  <option value="custom">Custom</option>
                </select>
                <input placeholder="Description" value={newCol.description} onChange={(e) => setNewCol({ ...newCol, description: e.target.value })} className="input-editorial" />
                <button type="submit" className="btn-primary">Add Collection</button>
              </form>
              <div className="space-y-2 pt-3 border-t border-beige text-xs">
                {collections.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2 border-b border-beige/60">
                    <div>
                      <p className="font-medium text-obsidian">{c.name}</p>
                      <p className="text-muted uppercase text-[10px]">{c.collection_type}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete "${c.name}"?`)) return;
                        await apiFetch(`/admin/collections/${c.id}`, { method: "DELETE" });
                        notify("Collection removed.");
                        loadTabData();
                      }}
                      className="text-red-700 underline"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 6. OVERVIEW */}
        {tab === "overview" && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-champagne/30 pb-4">
              <h1 className="font-display text-4xl text-obsidian">Store Analytics</h1>
              <div className="flex gap-1.5">
                {["all", "daily", "weekly", "monthly"].map((p) => (
                  <button key={p} type="button" onClick={() => setPeriod(p)} className={`px-3.5 py-1.5 font-ui text-xs uppercase border ${period === p ? "bg-obsidian text-ivory border-obsidian" : "bg-white border-beige"}`}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
            {overview && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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
                  <div key={String(label)} className="bg-white border border-beige p-4 sm:p-5">
                    <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-muted">{label}</p>
                    <p className="font-display text-2xl sm:text-3xl text-obsidian mt-1">{value}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 7. MARKETING */}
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
                <input required placeholder="Coupon Code" value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value })} className="input-editorial uppercase" />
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
              <div className="space-y-2 pt-3 border-t border-beige text-xs">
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
                  notify("Item added.");
                  loadTabData();
                }}
                className="space-y-3 text-xs"
              >
                <select value={newMkt.item_type} onChange={(e) => setNewMkt({ ...newMkt, item_type: e.target.value })} className="input-editorial">
                  <option value="announcement">Announcement Bar</option>
                  <option value="hero_banner">Hero Banner</option>
                  <option value="instagram">Instagram Lookbook</option>
                </select>
                <input required placeholder="Title" value={newMkt.title} onChange={(e) => setNewMkt({ ...newMkt, title: e.target.value })} className="input-editorial" />
                <input placeholder="Link URL" value={newMkt.link_url} onChange={(e) => setNewMkt({ ...newMkt, link_url: e.target.value })} className="input-editorial" />
                <input placeholder="Image URL" value={newMkt.image_url} onChange={(e) => setNewMkt({ ...newMkt, image_url: e.target.value })} className="input-editorial" />
                <button type="submit" className="btn-primary">Add Item</button>
              </form>
              <div className="space-y-2 pt-3 border-t border-beige text-xs">
                {marketingItems.map((m) => (
                  <div key={m.id} className="flex justify-between py-1.5 border-b border-beige/60 gap-2">
                    <span>[{m.item_type}] {m.title}</span>
                    <button type="button" onClick={async () => { await apiFetch(`/admin/marketing/${m.id}`, { method: "DELETE" }); loadTabData(); }} className="text-red-700 underline">Remove</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 7B. AI FASHION STUDIO (Virtual Try-On + Configuration + Real Analytics) */}
        {tab === "fashion_studio" && <AdminFashionStudioTab onNotify={notify} />}

        {/* 8. AI COLOUR MANAGEMENT */}
        {tab === "ai" && aiData && (
          <div className="space-y-6">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-4">
              AI Colour Review Queue
            </h1>
            <div className="space-y-4">
              {(aiData.analyses || []).map((a: any) => (
                <div key={a.id} className="bg-white border border-beige p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 border border-obsidian/20 shrink-0" style={{ backgroundColor: a.dominant_hex }} />
                      <div>
                        <p className="font-display text-2xl text-obsidian">{a.product_name}</p>
                        <p className="text-xs text-muted font-ui">
                          {a.approval_status} · Confidence {a.confidence_score} · {a.colour_temperature}
                        </p>
                      </div>
                    </div>
                    <button type="button" onClick={() => handleRegenerateAi(a.product_id)} className="btn-outline py-1.5 px-3 text-[10px]">
                      Regenerate AI
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                    <input value={aiEdits[a.id]?.name || ""} onChange={(e) => setAiEdits({ ...aiEdits, [a.id]: { ...aiEdits[a.id], name: e.target.value } })} className="input-editorial" />
                    <input value={aiEdits[a.id]?.hex || ""} onChange={(e) => setAiEdits({ ...aiEdits, [a.id]: { ...aiEdits[a.id], hex: e.target.value } })} className="input-editorial" />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => handleSaveAiOverride(a.id, "approved")} className="btn-primary py-2 px-3 text-[10px] flex-1">Approve</button>
                      <button type="button" onClick={() => handleSaveAiOverride(a.id, "rejected")} className="btn-outline py-2 px-3 text-[10px]">Reject</button>
                    </div>
                    <textarea rows={2} value={aiEdits[a.id]?.explanation || ""} onChange={(e) => setAiEdits({ ...aiEdits, [a.id]: { ...aiEdits[a.id], explanation: e.target.value } })} className="input-editorial md:col-span-3" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 9. SETTINGS */}
        {tab === "settings" && (
          <form onSubmit={handleSaveSettings} className="max-w-3xl bg-white border border-beige p-6 space-y-5">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-3">
              Website &amp; Brand Settings
            </h1>
            <div className="p-4 bg-ivory border border-champagne/40 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <img src={siteSettings.logo_url || "/brand/shapeu-logo.webp"} alt="SHAPE U Logo" className="h-14 w-auto object-contain" />
                <div className="text-xs">
                  <p className="font-semibold text-obsidian">Official Brand Logo</p>
                  <p className="text-muted">Upload PNG/WebP/JPEG</p>
                </div>
              </div>
              <label className="btn-outline py-2 px-4 text-[10px] cursor-pointer">
                Upload Logo
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleLogoUpload(f); }} />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {[
                ["brand_name", "Brand Name"],
                ["whatsapp_number", "WhatsApp Number"],
                ["instagram_url", "Instagram URL"],
                ["support_email", "Support Email"],
                ["shipping_charge_paise", "Shipping Charge (paise)"],
                ["free_shipping_threshold_paise", "Free Shipping Threshold (paise)"],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="block font-ui uppercase text-muted mb-1">{label}</label>
                  <input value={siteSettings[key] ?? ""} onChange={(e) => setSiteSettings({ ...siteSettings, [key]: e.target.value })} className="input-editorial" />
                </div>
              ))}
            </div>
            <button type="submit" className="btn-primary">Save Settings</button>
          </form>
        )}

        {/* 10. AUDIT LOGS */}
        {tab === "audit" && (
          <div className="space-y-4">
            <h1 className="font-display text-4xl text-obsidian border-b border-champagne/30 pb-4">Audit Logs</h1>
            <div className="bg-white border border-beige overflow-x-auto">
              <table className="w-full text-xs text-left min-w-[540px]">
                <thead className="bg-ivory border-b border-champagne/30 font-ui uppercase text-muted">
                  <tr>
                    <th className="p-3">Time</th>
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
                      <td className="p-3">{l.resource_type}</td>
                      <td className="p-3">{l.ip_address || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {editingProduct && (
        <AdminProductEditorModal
          product={editingProduct}
          categories={categories}
          collections={collections}
          onClose={() => setEditingProduct(null)}
          onUpdated={(msg) => {
            notify(msg);
            loadTabData();
          }}
        />
      )}

      {invoiceModal && (
        <div className="fixed inset-0 z-50 bg-obsidian/55 flex items-center justify-center p-4" onClick={() => setInvoiceModal(null)}>
          <div onClick={(e) => e.stopPropagation()} className="bg-white border border-champagne max-w-xl w-full p-6 space-y-4 text-xs">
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
              <p className="text-sm font-semibold text-obsidian">Grand Total: ₹{invoiceModal.totals.grand_total_inr}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
