"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { useCart, type CartLine } from "@/lib/cart";
import { computeTotals, freeDeliveryGap, inr } from "@/lib/pricing";
import type { PlatformSettings } from "@/lib/types";
import { Cover } from "../Cover";
import { ButtonLink } from "../ui";
import { Summary } from "./Summary";

const noop = () => () => {};

export function CartView({ settings, signedIn = true, suggestions = [] }: { settings: PlatformSettings; signedIn?: boolean; suggestions?: CartLine[] }) {
  const { lines, remove, setKind, add } = useCart();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  if (!hydrated) return <div className="h-64" />;

  if (!lines.length) {
    return (
      <div className="dashed rounded-3xl py-24 text-center">
        <p className="display text-3xl">Your bag is empty.</p>
        <p className="mt-3 text-ink-soft">Find something worth reading.</p>
        <ButtonLink href="/explore" className="mt-8">
          Explore books
        </ButtonLink>
      </div>
    );
  }

  const t = computeTotals(lines, settings);
  const buys = lines.filter((l) => l.kind === "buy");
  const rents = lines.filter((l) => l.kind === "rent");

  const gap = freeDeliveryGap(lines, settings);

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_380px]">
      <div className="space-y-12">
        {[
          ["Buying", buys],
          ["Renting", rents],
        ].map(([label, group]) =>
          (group as typeof lines).length ? (
            <section key={label as string}>
              <p className="eyebrow mb-4">{label as string}</p>
              <ul className="divide-y divide-line border-y border-line">
                {(group as typeof lines).map((l) => (
                  <li key={l.listingId} className="flex gap-5 py-6">
                    <Link href={`/books/${l.listingId}`} className="w-20 shrink-0 sm:w-24">
                      <Cover id={l.listingId} title={l.title} author={l.author} photo={l.photo} isbn={l.isbn} size="sm" />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex justify-between gap-4">
                        <div className="min-w-0">
                          <Link href={`/books/${l.listingId}`} className="font-medium hover:underline">
                            {l.title}
                          </Link>
                          <p className="text-sm text-mute">{l.author}</p>
                          {l.condition && <p className="mt-1 text-xs text-ink-soft">Verified {l.condition}/10</p>}
                        </div>
                        <div className="text-right text-sm">
                          {l.kind === "buy" ? (
                            <p className="font-medium">{inr(l.price)}</p>
                          ) : (
                            <>
                              <p className="font-medium">
                                {inr(l.rentalFee)} <span className="font-normal text-mute">/ {l.rentalDays} days</span>
                              </p>
                              <p className="text-xs text-moss">+ {inr(l.deposit)} refundable deposit</p>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="mt-auto flex items-center gap-4 pt-4 text-sm">
                        {l.mode === "both" && (
                          <div className="flex rounded-full bg-cream p-0.5 text-xs">
                            {(["buy", "rent"] as const).map((k) => (
                              <button
                                key={k}
                                onClick={() => setKind(l.listingId, k)}
                                className={clsx("h-7 rounded-full px-3 font-medium", l.kind === k ? "bg-white shadow-[var(--shadow-soft)]" : "text-ink-soft")}
                              >
                                {k === "buy" ? "Buy" : "Rent"}
                              </button>
                            ))}
                          </div>
                        )}
                        <button
                          onClick={() => {
                            remove(l.listingId);
                            toast("Removed from your bag", { description: l.title, action: { label: "Undo", onClick: () => add(l) } });
                          }}
                          className="h-11 text-ink-soft hover:text-rust"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
        <FreeDelivery
          gap={gap}
          goal={settings.freeDeliveryOver}
          inBag={new Set(lines.map((l) => l.listingId))}
          suggestions={suggestions}
          onAdd={(s) => {
            add(s);
            toast("Added to your bag", { description: `${s.title} · ${inr(s.kind === "buy" ? s.price : s.rentalFee)}` });
          }}
        />
        <p className="text-sm text-mute">Each listing is a single physical copy. Prices and availability are confirmed again when you place the order.</p>
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <Summary t={t} freeOver={settings.freeDeliveryOver}>
          <ButtonLink href={signedIn ? "/checkout" : "/login?next=%2Fcheckout&reason=checkout"} className="mt-6 w-full">
            {signedIn ? "Continue to checkout" : "Sign in to check out"}
          </ButtonLink>
          {!signedIn && <p className="mt-3 text-center text-xs text-mute">Your bag is saved on this device while you sign in.</p>}
        </Summary>
      </div>
    </div>
  );
}

const linePrice = (s: CartLine) => (s.kind === "buy" ? s.price : s.rentalFee) ?? 0;

/**
 * "Add ₹80 more for free delivery", with a bar showing how close the bag is and three
 * books that would close the gap: the cheapest that clear it first, then the nearest below.
 */
function FreeDelivery({ gap, goal, inBag, suggestions, onAdd }: { gap: number; goal: number; inBag: Set<string>; suggestions: CartLine[]; onAdd: (s: CartLine) => void }) {
  if (gap <= 0) {
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-mint/70 px-4 py-3 text-sm text-moss">
        <span aria-hidden>✓</span> Your bag gets free delivery.
      </p>
    );
  }
  const pool = suggestions.filter((s) => !inBag.has(s.listingId) && linePrice(s) > 0);
  const above = pool.filter((s) => linePrice(s) >= gap).sort((a, b) => linePrice(a) - linePrice(b));
  const below = pool.filter((s) => linePrice(s) < gap).sort((a, b) => linePrice(b) - linePrice(a));
  const picks = [...above, ...below].slice(0, 3);
  const pct = Math.min(100, Math.max(4, Math.round(((goal - gap) / goal) * 100)));

  return (
    <section aria-label="Free delivery" className="rounded-3xl border border-dashed border-honey/80 bg-butter/40 p-5">
      <p className="text-[0.95rem]">
        Add <strong className="font-semibold">{inr(gap)}</strong> more and delivery is <strong className="font-semibold">free</strong>.
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={goal - gap} aria-label="Progress to free delivery">
        <div className="h-full rounded-full bg-honey transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      {picks.length > 0 && (
        <>
          <p className="mt-4 text-xs text-mute">These would do it:</p>
          <ul className="mt-2 grid gap-3 sm:grid-cols-3">
            {picks.map((s) => (
              <li key={s.listingId} className="flex items-center gap-3 rounded-2xl bg-[#fffef9] p-2.5">
                <Link href={`/books/${s.listingId}`} className="w-11 shrink-0">
                  <Cover id={s.listingId} title={s.title} author={s.author} photo={s.photo} isbn={s.isbn} size="sm" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link href={`/books/${s.listingId}`} className="block truncate text-sm font-medium hover:underline">
                    {s.title}
                  </Link>
                  <p className="text-xs text-ink-soft">
                    {inr(linePrice(s))}
                    {s.kind === "rent" && <span className="text-mute"> rent</span>}
                  </p>
                </div>
                <button
                  onClick={() => onAdd(s)}
                  className="h-9 shrink-0 rounded-full border border-honey/80 bg-white px-3 text-xs font-medium hover:bg-butter"
                  aria-label={`Add ${s.title} to your bag`}
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
