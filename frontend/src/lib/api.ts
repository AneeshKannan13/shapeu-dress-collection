export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  (typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1"
    ? "/api/v1"
    : "http://localhost:8000/api/v1");

export const MEDIA_BASE =
  process.env.NEXT_PUBLIC_MEDIA_URL?.replace(/\/$/, "") ||
  (typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1"
    ? "/media"
    : "http://localhost:8000/media");

export function formatINR(paise: number): string {
  const inr = (paise || 0) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: inr % 1 === 0 ? 0 : 2,
  }).format(inr);
}

export function getSessionToken(): string {
  if (typeof window === "undefined") return "";
  let tok = window.localStorage.getItem("shapeu_session_token");
  if (!tok) {
    tok = "shu_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    window.localStorage.setItem("shapeu_session_token", tok);
  }
  return tok;
}

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("shapeu_access_token");
}

export function setStoredTokens(access: string | null, refresh?: string | null) {
  if (typeof window === "undefined") return;
  if (access) window.localStorage.setItem("shapeu_access_token", access);
  else window.localStorage.removeItem("shapeu_access_token");
  if (refresh !== undefined) {
    if (refresh) window.localStorage.setItem("shapeu_refresh_token", refresh);
    else window.localStorage.removeItem("shapeu_refresh_token");
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const token = getStoredAccessToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const sessionToken = getSessionToken();
  if (sessionToken && !headers.has("X-Session-Token")) {
    headers.set("X-Session-Token", sessionToken);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
    ...options,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      message = err.detail || err.message || message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export function trackAnalyticsEvent(
  event_type: string,
  payload: { product_id?: string; category_id?: string; metadata?: Record<string, any> } = {}
) {
  if (typeof window === "undefined") return;
  const consent = window.localStorage.getItem("shapeu_analytics_consent");
  if (consent === "denied") return;
  apiFetch("/analytics/events", {
    method: "POST",
    body: JSON.stringify({
      event_type,
      product_id: payload.product_id,
      category_id: payload.category_id,
      metadata: payload.metadata || {},
      consent_granted: true,
    }),
  }).catch(() => {});
}
