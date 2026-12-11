"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { verifyListing } from "@/app/admin/actions";
import type { Listing } from "@/lib/types";
import { fmtDate, inr } from "@/lib/pricing";
import { Cover } from "../Cover";
import { Button } from "../ui";
import { PHOTO_SLOTS } from "@/lib/validation";
import { DEMAND_LABEL, depositVerdict, feeVerdict, priceGuide, priceVerdict, type PriceSignals, type Verdict } from "@/lib/price-guide";

const VERDICT: Record<Verdict, { text: string; cls: string }> = {
  fair: { text: "Fair", cls: "bg-moss/10 text-moss" },
  low: { text: "Low", cls: "bg-cream text-ink-soft" },
  high: { text: "Too high", cls: "bg-rust/10 text-rust" },
  over_cover: { text: "Above cover price", cls: "bg-rust/15 text-rust" },
};

export interface Evidence {
  photos: { slot: string | null; src: string }[];
  report: Partial<Record<string, string | boolean>>;
}

const slotLabel = (slot: string | null, i: number) => PHOTO_SLOTS.find((s) => s.key === slot)?.label ?? `Photo ${i + 1}`;

/** Plain-language version of the seller's checklist; problems are flagged in red. */
function declaration(r: Evidence["report"]): { label: string; bad: boolean }[] {
  if (!r || r.honesty_confirmed === undefined) return [];
  const torn = { none: "No torn pages", few: "1–3 small tears", many: "Many torn pages" } as Record<string, string>;
  const writing = { none: "No writing", some: "Some writing/highlighting", heavy: "Heavy writing" } as Record<string, string>;
  const binding = { tight: "Binding tight", loose: "Binding a bit loose", broken: "Binding broken" } as Record<string, string>;
  const cover = { clean: "Cover clean", worn: "Cover edges worn", damaged: "Cover torn/creased" } as Record<string, string>;
  return [
    { label: r.pages_complete ? "All pages present" : "Pages missing", bad: !r.pages_complete },
    { label: torn[String(r.torn_pages)] ?? "Tears: ?", bad: r.torn_pages !== "none" },
    { label: writing[String(r.writing)] ?? "Writing: ?", bad: r.writing !== "none" },
    { label: binding[String(r.binding)] ?? "Binding: ?", bad: r.binding !== "tight" },
    { label: cover[String(r.cover)] ?? "Cover: ?", bad: r.cover !== "clean" },
    { label: r.water_damage ? "Water damage" : "No water damage", bad: !!r.water_damage },
    { label: r.stains_or_smell ? "Stains or smell" : "No stains or smell", bad: !!r.stains_or_smell },
  ];
}

export function VerifyCard({ l, evidence, commission, signals }: { l: Listing; evidence: Evidence; commission: number; signals: PriceSignals }) {
  const [condition, setCondition] = useState<number>(l.sellerCondition);
  // The guide follows the condition the verifier sets, not the seller's own rating.
  const guide = priceGuide({ originalPrice: l.originalPrice, condition, rentalDays: l.rentalDays, signals });
  const checks = [
    l.price !== null && { label: "Price", v: priceVerdict(l.price, guide), guide: guide && `${inr(guide.buy.low)}–${inr(guide.buy.high)}` },
    l.rentalFee !== null && { label: "Rental fee", v: feeVerdict(l.rentalFee, guide), guide: guide && `about ${inr(guide.rent.fee)}` },
    l.deposit !== null && { label: "Deposit", v: depositVerdict(l.deposit, guide), guide: guide && `about ${inr(guide.rent.deposit)}` },
  ].filter(Boolean) as { label: string; v: Verdict | null; guide: string | null }[];
  const tooHigh = checks.some((c) => c.v === "high" || c.v === "over_cover");
  const [photosMatch, setPhotosMatch] = useState(false);
  const [inspected, setInspected] = useState(false);
  const [priceFair, setPriceFair] = useState(!tooHigh);
  const [notes, setNotes] = useState("");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<null | "approved" | "rejected">(null);

  const decide = (decision: "approved" | "rejected") =>
    start(async () => {
      const r = await verifyListing({ listingId: l.id, decision, condition: decision === "approved" ? condition : null, photosMatch, priceFair, notes });
      if (!r.ok) return void toast.error(r.error);
      setDone(decision);
      toast(decision === "approved" ? `${l.title} is live` : `Sent back to ${l.seller.name}`);
    });

  if (done)
    return (
      <div className="rounded-2xl border border-dashed border-line bg-[#fffef9] p-5 text-sm text-ink-soft">
        <span className="font-medium text-ink">{l.title}</span> {done === "approved" ? "approved and live." : "sent back to the seller."}
      </div>
    );

  return (
    <article className="grid gap-6 rounded-2xl border border-line bg-[#fffef9] p-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div>
        {evidence.photos.length ? (
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {evidence.photos.map((p, i) => (
              <li key={p.src}>
                <a href={p.src} target="_blank" rel="noreferrer" className="block aspect-[3/4] overflow-hidden rounded-lg bg-cream">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.src} alt={`${l.title}: ${slotLabel(p.slot, i)}`} className="h-full w-full object-cover" loading="lazy" />
                </a>
                <span className="mt-1 block truncate text-[0.7rem] text-ink-soft">{slotLabel(p.slot, i)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="mx-auto w-24">
            <Cover id={l.id} title={l.title} author={l.author} isbn={l.isbn} size="sm" />
          </div>
        )}
        <p className={clsx("mt-2 text-xs", evidence.photos.length < PHOTO_SLOTS.length ? "text-rust" : "text-mute")}>
          {evidence.photos.length} of {PHOTO_SLOTS.length} photos · tap to open full size
        </p>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold leading-tight">{l.title}</h3>
            <p className="text-sm text-ink-soft">
              {l.author} · {l.categoryName}
              {l.isbn ? ` · ISBN ${l.isbn}` : ""}
            </p>
          </div>
          <p className="text-xs text-mute">Submitted {fmtDate(l.createdAt)}</p>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-cream/60 p-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-mute">Seller</dt>
            <dd className="font-medium">{l.seller.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-mute">Seller says</dt>
            <dd className="font-medium">{l.sellerCondition}/10</dd>
          </div>
          {l.price !== null && (
            <div>
              <dt className="text-xs text-mute">Price</dt>
              <dd className="font-medium">
                {inr(l.price)} <span className="font-normal text-mute">→ seller {inr(l.price * (1 - commission))}</span>
              </dd>
            </div>
          )}
          {l.rentalFee !== null && (
            <div>
              <dt className="text-xs text-mute">Rent</dt>
              <dd className="font-medium">
                {inr(l.rentalFee)}/{l.rentalDays}d · dep {inr(l.deposit)}
              </dd>
            </div>
          )}
        </dl>
        <div className="mt-3 rounded-xl border border-dashed border-honey/70 bg-butter/30 p-3 text-sm">
          {guide ? (
            <>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">Price check at {condition}/10</span>
                <span className="text-xs text-mute">cover price {inr(guide.originalPrice)} · {DEMAND_LABEL[guide.demand].toLowerCase()}</span>
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {checks.map((c) => (
                  <li key={c.label} className={clsx("rounded-full px-2.5 py-1", c.v ? VERDICT[c.v].cls : "bg-cream text-ink-soft")}>
                    {c.label}: {c.v ? VERDICT[c.v].text : "n/a"}
                    {c.guide && <span className="opacity-70"> · guide {c.guide}</span>}
                  </li>
                ))}
              </ul>
              {tooHigh && (
                <button
                  type="button"
                  className="mt-2 text-xs underline underline-offset-4"
                  onClick={() => {
                    const parts = [
                      l.price !== null && `selling price to about ${inr(guide.buy.suggested)}`,
                      l.rentalFee !== null && `rental fee to about ${inr(guide.rent.fee)}`,
                    ].filter(Boolean);
                    setNotes((n) => (n ? n + " " : "") + `The price is above Book Bee's guide for a ${condition}/10 copy. Please lower the ${parts.join(" and ")}.`);
                  }}
                >
                  Add the guide price to the note for the seller
                </button>
              )}
            </>
          ) : (
            <p className="text-xs text-mute">No cover price on this listing, so there&rsquo;s no automatic price check. Compare it with the book&rsquo;s MRP yourself.</p>
          )}
        </div>
        {declaration(evidence.report).length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5 text-xs">
            {declaration(evidence.report).map((d) => (
              <li key={d.label} className={clsx("rounded-full px-2.5 py-1", d.bad ? "bg-rust/10 text-rust" : "bg-moss/10 text-moss")}>
                {d.label}
              </li>
            ))}
          </ul>
        )}
        {(l.conditionNotes || l.description) && (
          <p className="mt-3 text-sm text-ink-soft">
            {l.conditionNotes && <span>“{l.conditionNotes}” </span>}
            {l.description && <span className="text-mute">{l.description}</span>}
          </p>
        )}

        <div className="mt-5">
          <p className="mb-2 text-xs font-medium text-ink-soft">Book Bee condition score (after checking the physical copy)</p>
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCondition(n)}
                className={clsx(
                  "h-9 rounded-lg border text-sm font-medium",
                  n <= condition ? (condition >= 7 ? "border-moss bg-moss text-paper" : condition >= 5 ? "border-honey bg-honey" : "border-rust bg-rust text-paper") : "border-line bg-white text-ink-soft",
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={photosMatch} onChange={(e) => setPhotosMatch(e.target.checked)} className="h-4 w-4 accent-[#4e7b47]" />
            All photos match the declaration
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={inspected} onChange={(e) => setInspected(e.target.checked)} className="h-4 w-4 accent-[#4e7b47]" />
            Physical copy checked page by page
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={priceFair} onChange={(e) => setPriceFair(e.target.checked)} className="h-4 w-4 accent-[#4e7b47]" />
            Price is fair
          </label>
        </div>

        <textarea
          className="field mt-4 min-h-20 text-sm"
          placeholder="Notes. Required if you send it back: tell the seller exactly what to change."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={500}
        />

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            className="h-10"
            disabled={pending || !photosMatch || !inspected}
            title={!photosMatch || !inspected ? "Tick both checks before approving" : undefined}
            onClick={() => decide("approved")}
          >
            Approve at {condition}/10
          </Button>
          <Button variant="secondary" className="h-10" disabled={pending} onClick={() => decide("rejected")}>
            Send back to seller
          </Button>
        </div>
      </div>
    </article>
  );
}
