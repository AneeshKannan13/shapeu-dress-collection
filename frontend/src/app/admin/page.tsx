"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { apiFetch, setStoredTokens } from "@/lib/api";
import { useStore } from "@/context/StoreContext";

export default function AdminLoginPage() {
  const router = useRouter();
  const { user, refreshUser } = useStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If already logged in as admin, go straight to the dedicated /admin/dashboard page
  useEffect(() => {
    if (user?.is_admin) {
      router.replace("/admin/dashboard");
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<any>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password,
          mfa_code: mfaCode || null,
          require_admin: true,
        }),
      });
      setStoredTokens(res.access_token, res.refresh_token);
      await refreshUser();
      router.push("/admin/dashboard");
    } catch (err: any) {
      if (String(err.message).toLowerCase().includes("mfa")) {
        setNeedsMfa(true);
      }
      setError(err.message || "Invalid administrator credentials.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-obsidian text-ivory flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1B1A18] border border-champagne/55 p-7 sm:p-9 space-y-6">
        <div className="space-y-3 text-center">
          <div className="inline-block bg-ivory px-4 py-2.5 border border-champagne/60">
            <img
              src="/brand/shapeu-logo.webp"
              alt="SHAPE U – Dress Collection"
              className="h-16 w-auto object-contain mx-auto"
            />
          </div>
          <p className="font-ui text-[10px] uppercase tracking-[0.26em] text-champagne flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3" /> Administrator Access · RBAC Protected
          </p>
          <h1 className="font-display text-3xl sm:text-4xl text-ivory">Admin Sign In</h1>
          <p className="text-xs text-beige/75">
            Sign in to open the dedicated SHAPE U Management Dashboard.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-ui text-[10px] uppercase tracking-[0.18em] text-beige/70 mb-1.5">
              Administrator Email
            </label>
            <input
              required
              type="email"
              autoComplete="username"
              placeholder="aneeshkannan013@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-obsidian border border-champagne/40 px-3.5 py-2.5 text-sm text-ivory placeholder:text-muted focus:outline-none focus:border-champagne"
            />
          </div>

          <div>
            <label className="block font-ui text-[10px] uppercase tracking-[0.18em] text-beige/70 mb-1.5">
              Password
            </label>
            <input
              required
              type="password"
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-obsidian border border-champagne/40 px-3.5 py-2.5 text-sm text-ivory placeholder:text-muted focus:outline-none focus:border-champagne"
            />
          </div>

          {needsMfa && (
            <div>
              <label className="block font-ui text-[10px] uppercase tracking-[0.18em] text-champagne mb-1.5">
                Authenticator MFA Code
              </label>
              <input
                required
                placeholder="6-Digit Code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="w-full bg-obsidian border border-champagne px-3.5 py-2.5 text-sm text-ivory"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full bg-champagne text-obsidian font-ui text-xs uppercase tracking-[0.2em] py-3.5 hover:bg-ivory transition-colors disabled:opacity-50"
          >
            {busy ? "Signing In..." : "Open Admin Dashboard"}
          </button>
        </form>

        {error && (
          <p className="text-xs text-dustyrose bg-obsidian/70 border border-dustyrose/40 px-3 py-2.5">
            {error}
          </p>
        )}

        <div className="pt-4 border-t border-champagne/25 text-center text-xs text-beige/65">
          <Link href="/" className="hover:text-champagne underline">
            Return to SHAPE U Storefront
          </Link>
        </div>
      </div>
    </div>
  );
}
