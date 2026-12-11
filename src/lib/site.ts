/** Public base URL for canonical links, sitemaps and share cards. Set NEXT_PUBLIC_SITE_URL in production. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined) ??
  process.env.RENDER_EXTERNAL_URL ??
  "http://localhost:3000"
).replace(/\/$/, "");

export const SITE_NAME = "Book Bee";
/** Shown on legal and contact pages. Set NEXT_PUBLIC_SUPPORT_EMAIL / _PHONE before launch. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || null;
export const SUPPORT_PHONE = process.env.NEXT_PUBLIC_SUPPORT_PHONE || null;
export const LEGAL_UPDATED = "11 December 2026";
export const SITE_TAGLINE = "Buy, rent and sell pre-loved books in Vijayawada";

/**
 * Where Book Bee delivers and collects. PIN-code prefixes, comma-separated.
 * Default 520/521 = Vijayawada and the surrounding NTR/Krishna district.
 * Widen it with NEXT_PUBLIC_SERVICE_PIN_PREFIXES when Book Bee expands.
 */
export const SERVICE_PIN_PREFIXES = (process.env.NEXT_PUBLIC_SERVICE_PIN_PREFIXES || "520,521")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => /^\d{1,6}$/.test(s));
export const SERVICE_AREA = process.env.NEXT_PUBLIC_SERVICE_AREA || "Vijayawada and nearby";

export function isServiceablePin(pin: string) {
  const p = pin.trim();
  return SERVICE_PIN_PREFIXES.some((prefix) => p.startsWith(prefix));
}
