/**
 * Book Bee's price guide: what a used copy is fairly worth today.
 *
 *   fair price = cover price × condition share × demand
 *
 * - Condition share: a 10/10 copy is worth about 65% of the cover price, a 5/10 about 40%.
 * - Market: once a category has enough sales, the guide leans 30% towards what those books
 *   actually sold for (scaled to this copy's condition).
 * - Demand: readers with the book in their cart and recent sales push the price up (to +15%);
 *   several unsold copies already listed pull it down (to −10%).
 * - Never above 80% of the cover price: a used copy has to be a clear saving on a new one.
 *
 * Shared by the sell form, the verification queue and the book page, so everyone sees the
 * same numbers. Pure and synchronous: signals come from price_signals() in the database.
 */

export interface PriceSignals {
  /** Other copies of this book live right now. */
  activeCopies: number;
  /** Readers with a copy of this book in their cart. */
  inCarts: number;
  /** Copies of this book bought or rented in the last 90 days. */
  sold90d: number;
  categorySold90d: number;
  categoryActive: number;
  /** Median sale price ÷ cover price in this category (last 180 days), when there's enough data. */
  categoryRatio: number | null;
}

export const NO_SIGNALS: PriceSignals = { activeCopies: 0, inCarts: 0, sold90d: 0, categorySold90d: 0, categoryActive: 0, categoryRatio: null };

export type DemandLevel = "high" | "rising" | "steady" | "low";

export interface PriceGuide {
  buy: { low: number; suggested: number; high: number };
  rent: { fee: number; days: number; deposit: number };
  demand: DemandLevel;
  /** Plain-English reasons, shown to sellers and verifiers. */
  reasons: string[];
  originalPrice: number;
}

const CONDITION_SHARE: Record<number, number> = { 10: 0.65, 9: 0.6, 8: 0.55, 7: 0.5, 6: 0.45, 5: 0.4, 4: 0.34, 3: 0.28, 2: 0.22, 1: 0.16 };
const MAX_SHARE = 0.8;
const MIN_PRICE = 29;
const MIN_FEE = 25;

const clampCondition = (c: number) => Math.min(10, Math.max(1, Math.round(c || 1)));

/** Friendly retail prices: ₹149, ₹199, ₹49. */
export function charm(n: number, min = MIN_PRICE) {
  const r = n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;
  return Math.max(min, r - 1);
}

export function demandOf(s: PriceSignals): { level: DemandLevel; multiplier: number; reasons: string[] } {
  const reasons: string[] = [];
  if (s.inCarts) reasons.push(`${s.inCarts} ${s.inCarts === 1 ? "reader has" : "readers have"} this book in their cart`);
  if (s.sold90d) reasons.push(`${s.sold90d} ${s.sold90d === 1 ? "copy" : "copies"} bought or rented in the last 90 days`);
  if (s.activeCopies === 0) reasons.push("No other copy is listed right now");
  else reasons.push(`${s.activeCopies} other ${s.activeCopies === 1 ? "copy is" : "copies are"} listed right now`);

  const interest = s.inCarts + 2 * s.sold90d;
  const turnover = s.categoryActive > 0 ? s.categorySold90d / s.categoryActive : s.categorySold90d > 0 ? 1 : 0;
  if (interest >= 4 && s.activeCopies <= 1) return { level: "high", multiplier: 1.15, reasons };
  if (interest >= 2 || (turnover >= 0.75 && s.activeCopies === 0)) {
    if (!interest) reasons.push("Books in this category are selling quickly");
    return { level: "rising", multiplier: 1.07, reasons };
  }
  if (s.activeCopies >= 3 && interest === 0) return { level: "low", multiplier: 0.9, reasons };
  return { level: "steady", multiplier: 1, reasons };
}

export function priceGuide(input: { originalPrice: number | null | undefined; condition: number; rentalDays?: number | null; signals?: PriceSignals | null }): PriceGuide | null {
  const original = Number(input.originalPrice);
  if (!Number.isFinite(original) || original < 10) return null;
  const condition = clampCondition(input.condition);
  const s = input.signals ?? NO_SIGNALS;
  const share = CONDITION_SHARE[condition];
  const reasons = [`Condition ${condition}/10: about ${Math.round(share * 100)}% of the cover price`];

  let base = original * share;
  if (s.categoryRatio && s.categoryRatio > 0) {
    // Category ratio reflects an average ~7/10 copy (share 0.5); scale it to this copy.
    const market = original * Math.min(s.categoryRatio, MAX_SHARE) * (share / 0.5);
    base = base * 0.7 + market * 0.3;
    reasons.push(`Books in this category sell for about ${Math.round(s.categoryRatio * 100)}% of the cover price`);
  }

  const d = demandOf(s);
  reasons.push(...d.reasons);
  const cap = original * MAX_SHARE;
  const raw = Math.min(base * d.multiplier, cap);
  const suggested = Math.min(charm(raw), Math.floor(original));
  const low = Math.min(charm(raw * 0.85), suggested);
  const high = Math.max(suggested, Math.min(charm(Math.min(raw * 1.15, cap)), Math.floor(original)));

  // Rent: ~7% of the cover price for two weeks, growing more slowly for longer loans.
  const days = Math.min(365, Math.max(3, Math.round(input.rentalDays || 14)));
  const feeRaw = original * 0.07 * Math.sqrt(days / 14) * d.multiplier * (0.85 + 0.15 * (share / 0.65));
  const fee = Math.min(charm(Math.min(feeRaw, Math.max(suggested * 0.5, MIN_FEE)), MIN_FEE), Math.floor(original));
  // Deposit covers replacing the copy at this condition, rounded up to ₹50.
  const deposit = Math.min(Math.ceil(Math.max(suggested, 100) / 50) * 50, Math.ceil(original / 50) * 50);

  return { buy: { low, suggested, high }, rent: { fee, days, deposit }, demand: d.level, reasons, originalPrice: original };
}

export type Verdict = "fair" | "high" | "low" | "over_cover";

/** How an asking price compares with the guide. */
export function priceVerdict(price: number | null | undefined, g: PriceGuide | null): Verdict | null {
  if (!g || !price || price <= 0) return null;
  if (price > g.originalPrice) return "over_cover";
  if (price > g.buy.high * 1.1) return "high";
  if (price < g.buy.low * 0.7) return "low";
  return "fair";
}

export function feeVerdict(fee: number | null | undefined, g: PriceGuide | null): Verdict | null {
  if (!g || !fee || fee <= 0) return null;
  if (fee > g.originalPrice) return "over_cover";
  if (fee > g.rent.fee * 1.6) return "high";
  if (fee < g.rent.fee * 0.5) return "low";
  return "fair";
}

export function depositVerdict(deposit: number | null | undefined, g: PriceGuide | null): Verdict | null {
  if (!g || deposit === null || deposit === undefined || Number.isNaN(deposit)) return null;
  if (deposit > g.originalPrice * 1.25) return "high";
  if (deposit < g.rent.deposit * 0.5) return "low";
  return "fair";
}

/** Percentage saved against the cover price, or null when there's nothing to compare. */
export function savingVsCover(price: number | null | undefined, original: number | null | undefined) {
  if (!price || !original || original <= price) return null;
  const pct = Math.round((1 - price / original) * 100);
  return pct >= 5 ? pct : null;
}

/** Turns price_signals() JSON into PriceSignals, tolerating a missing or partial result. */
export function parseSignals(raw: unknown): PriceSignals {
  if (!raw || typeof raw !== "object") return NO_SIGNALS;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  const ratio = r.category_ratio === null || r.category_ratio === undefined ? null : Number(r.category_ratio);
  return {
    activeCopies: n(r.active_copies),
    inCarts: n(r.in_carts),
    sold90d: n(r.sold_90d),
    categorySold90d: n(r.category_sold_90d),
    categoryActive: n(r.category_active),
    categoryRatio: ratio !== null && Number.isFinite(ratio) && ratio > 0 ? ratio : null,
  };
}

export const DEMAND_LABEL: Record<DemandLevel, string> = {
  high: "High demand",
  rising: "Demand rising",
  steady: "Steady demand",
  low: "Plenty of copies",
};
