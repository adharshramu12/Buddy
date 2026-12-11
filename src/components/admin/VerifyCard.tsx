"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { verifyListing } from "@/app/admin/actions";
import type { Listing } from "@/lib/types";
import { fmtDate, inr } from "@/lib/pricing";
import { Cover } from "../Cover";
import { Button } from "../ui";

export function VerifyCard({ l, commission }: { l: Listing; commission: number }) {
  const [condition, setCondition] = useState<number>(l.sellerCondition);
  const [photosMatch, setPhotosMatch] = useState(true);
  const [priceFair, setPriceFair] = useState(true);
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
    <article className="grid gap-6 rounded-2xl border border-line bg-[#fffef9] p-5 md:grid-cols-[minmax(0,220px)_1fr]">
      <div>
        <div className="grid grid-cols-3 gap-2">
          {l.photos.length ? (
            l.photos.map((src, i) => (
              <a key={src} href={src} target="_blank" rel="noreferrer" className={clsx("block overflow-hidden rounded-lg bg-cream", i === 0 ? "col-span-3 aspect-[4/3]" : "aspect-square")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`${l.title} photo ${i + 1}`} className="h-full w-full object-cover" />
              </a>
            ))
          ) : (
            <div className="col-span-3 mx-auto w-24">
              <Cover id={l.id} title={l.title} author={l.author} isbn={l.isbn} size="sm" />
            </div>
          )}
        </div>
        <p className="mt-2 text-center text-xs text-mute">{l.photos.length} photo{l.photos.length === 1 ? "" : "s"} · tap to enlarge</p>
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
            Photos match the book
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
          <Button className="h-10" disabled={pending} onClick={() => decide("approved")}>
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
