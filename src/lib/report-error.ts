"use client";

/**
 * Sends browser crashes to /api/client-error so they show up in the server logs next to
 * server errors (and in Sentry later, once it's set up). Capped per page so one broken
 * loop can't flood the endpoint; never throws.
 */
let sent = 0;
const seen = new Set<string>();

export function reportClientError(error: unknown, source: string) {
  try {
    if (typeof window === "undefined" || sent >= 5) return;
    const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Unknown error");
    const key = `${source}:${e.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    sent++;
    const body = JSON.stringify({
      source,
      message: e.message.slice(0, 500),
      digest: (e as Error & { digest?: string }).digest,
      stack: e.stack?.split("\n").slice(0, 8).join("\n").slice(0, 2000),
      path: location.pathname,
      viewport: `${innerWidth}x${innerHeight}`,
    });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/client-error", blob)) {
      void fetch("/api/client-error", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    /* reporting must never break the page */
  }
}