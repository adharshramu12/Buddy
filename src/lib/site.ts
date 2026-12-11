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
