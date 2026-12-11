"use client";

import clsx from "clsx";
import type { ListingMode } from "@/lib/types";
import { inr } from "@/lib/pricing";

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
}

export function PricingFields({ v, set, commission, rentalCommission = commission }: { v: PricingValue; set: (patch: Partial<PricingValue>) => void; commission: number; rentalCommission?: number }) {
  const showBuy = v.mode !== "rent";
  const showRent = v.mode !== "buy";
  const price = Number(v.price) || 0;
  return (
    <div className="space-y-8">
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
          <Money label="Selling price" value={v.price} onChange={(price) => set({ price })} />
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
            <Money label="Rental fee" value={v.rentalFee} onChange={(rentalFee) => set({ rentalFee })} hint="Charged for the period" />
            <label>
              <span className="label">Duration (days)</span>
              <input className="field" inputMode="numeric" value={v.rentalDays} onChange={(e) => set({ rentalDays: e.target.value.replace(/\D/g, "") })} placeholder="14" />
              <span className="mt-1 block text-xs text-mute">Textbooks often suit 90–120</span>
            </label>
            <Money label="Refundable deposit" value={v.deposit} onChange={(deposit) => set({ deposit })} hint="Held, returned after inspection" />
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

function Money({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <label>
      <span className="label">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute">₹</span>
        <input className="field pl-8" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))} placeholder="0" />
      </div>
      {hint && <span className="mt-1 block text-xs text-mute">{hint}</span>}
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
  };
}
