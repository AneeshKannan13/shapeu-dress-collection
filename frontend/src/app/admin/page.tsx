"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/context/StoreContext";

/**
 * Unified single-login redirect:
 * - Authenticated administrators go straight to /admin/dashboard.
 * - Everyone else goes straight to the single Sign In page (/account).
 * No second/duplicate login screen is shown.
 */
export default function AdminEntryRedirect() {
  const router = useRouter();
  const { user, authReady } = useStore();

  useEffect(() => {
    if (!authReady) return;
    if (user?.is_admin) {
      router.replace("/admin/dashboard");
    } else {
      router.replace("/account");
    }
  }, [authReady, user, router]);

  return (
    <div className="min-h-screen bg-ivory text-obsidian flex items-center justify-center p-6 text-sm font-ui">
      Redirecting...
    </div>
  );
}
