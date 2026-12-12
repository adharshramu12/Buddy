import type { CartKind, PlatformSettings } from "./types";

export interface PricedLine {
  kind: CartKind;
  price: number | null;
  rentalFee: number | null;
  deposit: number | null;
}

/**
 * Mirrors public.quote_order() in supabase/migrations. The database function is
 * authoritative at checkout; this is only for showing the shopper an estimate.
 * Deposits are kept separate from everything else — they are held, not earned.
 */
export function computeTotals(lines: PricedLine[], s: PlatformSettings) {
  let purchase = 0;
  let rentalFees = 0;
  let deposits = 0;
  for (const l of lines) {
    if (l.kind === "buy") purchase += l.price ?? 0;
    else {
      rentalFees += l.rentalFee ?? 0;
      deposits += l.deposit ?? 0;
    }
  }
  const goods = purchase + rentalFees;
  const delivery = lines.length === 0 || goods >= s.freeDeliveryOver ? 0 : s.deliveryFee;
  const platformFee = Math.round(purchase * s.platformFeeRate);
  const charges = goods + delivery + platformFee;
  return { purchase, rentalFees, deposits, delivery, platformFee, charges, total: charges + deposits };
}

export const inr = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : "₹" + Math.round(n).toLocaleString("en-IN");

export function dueDate(from: Date, days: number) {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d;
}

/** Book Bee promises 2–3 days; the date shown is the later one, so it's a promise we keep. */
export const DELIVERY_DAYS = 3;

/** "Mon, 15 Dec": the latest day an order placed now arrives (Vijayawada time). */
export function arrivesBy(from: Date) {
  return dueDate(from, DELIVERY_DAYS).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** How much more the bag needs for free delivery; 0 when it's already free (or empty). */
export function freeDeliveryGap(lines: PricedLine[], s: PlatformSettings) {
  const t = computeTotals(lines, s);
  return t.delivery > 0 ? Math.max(0, s.freeDeliveryOver - t.purchase - t.rentalFees) : 0;
}

export const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
