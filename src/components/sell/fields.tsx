"use client";

import clsx from "clsx";
import type { ReactNode } from "react";
import type { ListingMode } from "@/lib/types";
import { inr } from "@/lib/pricing";
import { DEMAND_LABEL, depositVerdict, feeVerdict, priceGuide, priceVerdict, type PriceGuide, type PriceSignals, type Verdict } from "@/lib/price-guide";

const HINTS: Record<number, string> = {
  10: "Untouched. Could pass as new.",
  9: "Read once, carefully.",
  8: "Light wear on corners or spine.",
  7: "Visible reading wear, clean pages.",
  6: "Some markings or highlights.",
  5: "Well read. Creases, notes in places.",
  4: "Heavy notes or loose cover.",
  3: "Damaged but complete.",
  2: "Missing or torn pages.",
  1: "Barely holding together.",
};

export function ConditionPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="grid grid-cols-10 gap-1.5">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            type="button"
            key={n}
            onClick={() => onChange(n)}
            aria-pressed={value === n}
            className={clsx(
              "h-12 rounded-xl border text-sm font-medium transition",
              n <= value ? (value >= 7 ? "border-moss bg-moss text-paper" : value >= 5 ? "border-honey bg-honey" : "border-rust bg-rust text-paper") : "border-line bg-white text-ink-soft hover:border-ink/30",
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-soft">
        <span className="font-medium text-ink">{value}/10</span> — {HINTS[value]}
      </p>
    </div>
  );
}

export interface PricingValue {
  mode: ListingMode;
  price: string;
  rentalFee: string;
  rentalDays: string;
  deposit: string;
  /** Cover price (MRP), as typed. */
  originalPrice: string;
}

export function PricingFields({
  v,
  set,
  commission,
  rentalCommission = commission,
  condition,
  signals,
  coverRequired = true,
}: {
  v: PricingValue;
  set: (patch: Partial<PricingValue>) => void;
  commission: number;
  rentalCommission?: number;
  /** Condition the guide prices for (seller's own rating, or the verified one). */
  condition: number;
  /** Live demand; null while loading or unavailable. */
  signals: PriceSignals | null;
  coverRequired?: boolean;
}) {
  const showBuy = v.mode !== "rent";
  const showRent = v.mode !== "buy";
  const price = Number(v.price) || 0;
  const guide = priceGuide({ originalPrice: Number(v.originalPrice) || null, condition, rentalDays: Number(v.rentalDays) || 14, signals });
  const applyGuide = (g: PriceGuide) =>
    set({
      ...(showBuy ? { price: String(g.buy.suggested) } : {}),
      ...(showRent ? { rentalFee: String(g.rent.fee), deposit: String(g.rent.deposit) } : {}),
    });
  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,15rem)_1fr] sm:items-start">
        <Money
          label={coverRequired ? "Cover price (MRP)" : "Cover price (MRP, optional)"}
          value={v.originalPrice}
          onChange={(originalPrice) => set({ originalPrice })}
          hint="Printed on the back cover. No printed price? Use what it costs new online."
        />
        {guide ? (
          <GuideCard g={guide} mode={v.mode} onUse={() => applyGuide(guide)} loading={signals === null} />
        ) : (
          <p className="rounded-2xl border border-dashed border-honey/70 bg-butter/30 px-4 py-3 text-sm text-ink-soft sm:mt-7">
            Enter the cover price and Book Bee suggests a fair price, rental fee and deposit, based on the book&rsquo;s condition and how much readers want it
            right now.
          </p>
        )}
      </div>
      <div>
        <span className="label">How can readers get it?</span>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["buy", "Buy only", "They keep it"],
              ["rent", "Rent only", "It comes back"],
              ["both", "Buy or rent", "Reader chooses"],
            ] as const
          ).map(([m, t, d]) => (
            <button
              type="button"
              key={m}
              onClick={() => set({ mode: m })}
              className={clsx("rounded-2xl border bg-white p-4 text-left transition", v.mode === m ? "border-ink ring-4 ring-honey/20" : "border-line hover:border-ink/30")}
            >
              <span className="block text-sm font-medium">{t}</span>
              <span className="mt-0.5 block text-xs text-mute">{d}</span>
            </button>
          ))}
        </div>
      </div>

      {showBuy && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Money label="Selling price" value={v.price} onChange={(price) => set({ price })} note={<VerdictNote v={priceVerdict(price, guide)} g={guide} kind="price" />} />
          <div className="self-end rounded-2xl bg-cream/70 px-4 py-3 text-sm">
            <span className="text-ink-soft">You receive about </span>
            <span className="font-medium">{inr(price * (1 - commission))}</span>
            <span className="block text-xs text-mute">after Book Bee&rsquo;s {Math.round(commission * 100)}% service share</span>
          </div>
        </div>
      )}

      {showRent && (
        <div className="space-y-4 rounded-3xl border border-line bg-white p-5">
          <p className="text-sm font-medium">Rental terms</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Money
              label="Rental fee"
              value={v.rentalFee}
              onChange={(rentalFee) => set({ rentalFee })}
              hint="Charged for the period"
              note={<VerdictNote v={feeVerdict(Number(v.rentalFee), guide)} g={guide} kind="fee" />}
            />
            <label>
              <span className="label">Duration (days)</span>
              <input className="field" inputMode="numeric" value={v.rentalDays} onChange={(e) => set({ rentalDays: e.target.value.replace(/\D/g, "") })} placeholder="14" />
              <span className="mt-1 block text-xs text-mute">Textbooks often suit 90–120</span>
            </label>
            <Money
              label="Refundable deposit"
              value={v.deposit}
              onChange={(deposit) => set({ deposit })}
              hint="Held, returned after inspection"
              note={<VerdictNote v={v.deposit === "" ? null : depositVerdict(Number(v.deposit), guide)} g={guide} kind="deposit" />}
            />
          </div>
          {Number(v.rentalFee) > 0 && (
            <p className="rounded-2xl bg-cream/70 px-4 py-3 text-sm">
              <span className="text-ink-soft">Each rental earns you about </span>
              <span className="font-medium">{inr(Number(v.rentalFee) * (1 - rentalCommission))}</span>
              <span className="block text-xs text-mute">after Book Bee&rsquo;s {Math.round(rentalCommission * 100)}% share. The deposit is never income: it goes back to the reader.</span>
            </p>
          )}
          <p className="text-xs leading-relaxed text-mute">
            The fee and the deposit are always shown to readers separately. The deposit protects your copy and is only reduced if Book Bee finds damage on
            return.
          </p>
        </div>
      )}
    </div>
  );
}

function GuideCard({ g, mode, onUse, loading }: { g: PriceGuide; mode: ListingMode; onUse: () => void; loading: boolean }) {
  return (
    <div className="rounded-2xl border border-dashed border-honey bg-butter/40 p-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Book Bee price guide</p>
        <span
          className={clsx(
            "rounded-full px-2.5 py-0.5 text-xs font-medium",
            g.demand === "high" && "bg-moss text-paper",
            g.demand === "rising" && "bg-mint text-moss",
            g.demand === "steady" && "bg-white text-ink-soft",
            g.demand === "low" && "bg-cream text-ink-soft",
          )}
        >
          {loading ? "Checking demand…" : DEMAND_LABEL[g.demand]}
        </span>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {mode !== "rent" && (
          <div>
            <dt className="text-xs text-mute">Sell for</dt>
            <dd>
              <span className="font-serif text-xl font-medium">{inr(g.buy.suggested)}</span>
              <span className="text-xs text-mute"> · fair range {inr(g.buy.low)}–{inr(g.buy.high)}</span>
            </dd>
          </div>
        )}
        {mode !== "buy" && (
          <div>
            <dt className="text-xs text-mute">Rent for {g.rent.days} days</dt>
            <dd>
              <span className="font-serif text-xl font-medium">{inr(g.rent.fee)}</span>
              <span className="text-xs text-mute"> · deposit {inr(g.rent.deposit)}</span>
            </dd>
          </div>
        )}
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={onUse} className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-xs font-medium text-paper transition hover:bg-ink/85">
          Use these prices
        </button>
        <details className="text-xs text-ink-soft">
          <summary className="cursor-pointer underline underline-offset-4">Why these numbers?</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {g.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
            <li>A used copy stays at or below 80% of the cover price</li>
          </ul>
        </details>
      </div>
    </div>
  );
}

function VerdictNote({ v, g, kind }: { v: Verdict | null; g: PriceGuide | null; kind: "price" | "fee" | "deposit" }) {
  if (!v || !g) return null;
  const text: Record<Verdict, string> =
    kind === "price"
      ? {
          fair: "Fair for this condition",
          high: `Above the guide (up to ${inr(g.buy.high)}). Verification may ask you to lower it, and it may sell slowly.`,
          low: `Below the guide. You could ask up to ${inr(g.buy.high)}.`,
          over_cover: "More than the cover price. A used copy can't cost more than new.",
        }
      : kind === "fee"
        ? {
            fair: "Fair for this loan",
            high: `High for a ${g.rent.days}-day loan (guide ${inr(g.rent.fee)}). Readers may skip it.`,
            low: `Low. Around ${inr(g.rent.fee)} is usual.`,
            over_cover: "More than the cover price. Not allowed.",
          }
        : {
            fair: "Covers your copy if it's lost",
            high: "Much more than the book is worth. Readers may skip it.",
            low: `May not cover a lost copy. Around ${inr(g.rent.deposit)} protects you.`,
            over_cover: "",
          };
  return (
    <span role="status" className={clsx("mt-1 block text-xs", v === "fair" ? "text-moss" : v === "over_cover" ? "text-rust" : "text-[#8a6500]")}>
      {v === "fair" ? "✓ " : ""}
      {text[v]}
    </span>
  );
}

function Money({ label, value, onChange, hint, note }: { label: string; value: string; onChange: (v: string) => void; hint?: string; note?: ReactNode }) {
  return (
    <label>
      <span className="label">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute">₹</span>
        <input className="field pl-8" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))} placeholder="0" />
      </div>
      {hint && <span className="mt-1 block text-xs text-mute">{hint}</span>}
      {note}
    </label>
  );
}

export function pricingToNumbers(v: PricingValue) {
  const n = (s: string) => (s === "" ? null : Number(s));
  return {
    mode: v.mode,
    price: v.mode === "rent" ? null : n(v.price),
    rentalFee: v.mode === "buy" ? null : n(v.rentalFee),
    rentalDays: v.mode === "buy" ? null : n(v.rentalDays),
    deposit: v.mode === "buy" ? null : n(v.deposit),
    originalPrice: n(v.originalPrice),
  };
}
