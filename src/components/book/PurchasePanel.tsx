"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import type { CartKind, Listing } from "@/lib/types";
import { useCart } from "@/lib/cart";
import { arrivesBy, dueDate, fmtDate, inr } from "@/lib/pricing";
import { savingVsCover } from "@/lib/price-guide";
import { Button } from "../ui";
import { CheckIcon } from "../Icons";

const noop = () => () => {};

/** Short haptic tick on devices that support it (Android Chrome); silently ignored elsewhere. */
const tick = () => {
  try {
    navigator.vibrate?.(12);
  } catch {}
};

export function PurchasePanel({ l, signedIn = true }: { l: Listing; signedIn?: boolean }) {
  const router = useRouter();
  const canBuy = l.mode !== "rent";
  const canRent = l.mode !== "buy";
  const [kind, setKind] = useState<CartKind>(canBuy ? "buy" : "rent");
  const add = useCart((s) => s.add);
  const inCart = useCart((s) => s.lines.find((x) => x.listingId === l.id));
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const available = l.status === "available";
  const panel = useRef<HTMLDivElement>(null);
  const [panelVisible, setPanelVisible] = useState(true);

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setPanelVisible(e.isIntersecting), { rootMargin: "0px 0px -80px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const addToBag = (go: boolean) => {
    add({
      listingId: l.id,
      kind,
      mode: l.mode,
      title: l.title,
      author: l.author,
      price: l.price,
      rentalFee: l.rentalFee,
      rentalDays: l.rentalDays,
      deposit: l.deposit,
      condition: l.verifiedCondition,
      photo: l.photos[0] ?? null,
      isbn: l.isbn,
    });
    tick();
    // Guests keep the book in their bag and sign in with Book Bee before paying.
    if (go) return router.push(signedIn ? "/cart" : "/login?next=%2Fcheckout&reason=checkout");
    toast(kind === "buy" ? "Added to your bag" : "Rental added to your bag", {
      description: kind === "buy" ? `${l.title} · ${inr(l.price)}` : `${l.title} · ${inr(l.rentalFee)} + ${inr(l.deposit)} deposit`,
      action: { label: "View bag", onClick: () => router.push("/cart") },
    });
  };

  const inBagSameKind = hydrated && inCart?.kind === kind;
  const headline = kind === "buy" ? inr(l.price) : inr(l.rentalFee);

  return (
    <>
      <div ref={panel} className="card p-6">
        {canBuy && canRent && (
          <div className="mb-6 grid grid-cols-2 rounded-full bg-cream p-1" role="tablist" aria-label="Buy or rent">
            {(["buy", "rent"] as const).map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={kind === k}
                onClick={() => setKind(k)}
                className={clsx("h-11 rounded-full text-sm font-medium transition", kind === k ? "bg-white shadow-[var(--shadow-soft)]" : "text-ink-soft")}
              >
                {k === "buy" ? "Buy it" : "Rent it"}
              </button>
            ))}
          </div>
        )}

        {kind === "buy" ? (
          <div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="display text-5xl">{inr(l.price)}</p>
              {savingVsCover(l.price, l.originalPrice) && (
                <p className="text-sm">
                  <span className="text-mute line-through">{inr(l.originalPrice)}</span>{" "}
                  <span className="rounded-full bg-mint px-2 py-0.5 text-xs font-semibold text-moss">Save {savingVsCover(l.price, l.originalPrice)}%</span>
                </p>
              )}
            </div>
            <p className="mt-2 text-sm text-ink-soft">
              Yours to keep. Delivered by Book Bee.
              {l.originalPrice ? " Price checked against the cover price and verified condition." : ""}
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-baseline gap-2">
              <p className="display text-5xl">{inr(l.rentalFee)}</p>
              <p className="text-ink-soft">for {l.rentalDays} days</p>
            </div>
            <dl className="mt-5 space-y-3 rounded-2xl bg-cream/70 p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-soft">Rental fee</dt>
                <dd className="font-medium">{inr(l.rentalFee)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">
                  Refundable deposit
                  <span className="block text-xs text-mute">Returned after inspection</span>
                </dt>
                <dd className="font-medium">{inr(l.deposit)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-3">
                <dt>Paid at checkout</dt>
                <dd className="font-semibold">{inr((l.rentalFee ?? 0) + (l.deposit ?? 0))}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-mute">
              If it arrived today, it would be due {fmtDate(dueDate(new Date(), l.rentalDays ?? 0))}. The clock starts on delivery.
            </p>
          </div>
        )}

        <div className="mt-6 grid gap-2">
          {!available ? (
            <Button disabled className="w-full">
              {l.status === "rented" ? "Out on rent right now" : "Not available"}
            </Button>
          ) : inBagSameKind ? (
            <Button variant="secondary" className="w-full" onClick={() => router.push("/cart")}>
              <CheckIcon width={16} height={16} /> In your bag. Review it
            </Button>
          ) : (
            <>
              <Button className="w-full" onClick={() => addToBag(true)}>
                {kind === "buy" ? "Buy now" : "Rent now"}
              </Button>
              <Button variant="secondary" className="w-full" onClick={() => addToBag(false)}>
                Add to bag{hydrated && inCart ? ` (switch to ${kind})` : ""}
              </Button>
              {!signedIn && <p className="pt-1 text-center text-xs text-mute">Browse freely. You&rsquo;ll sign in to Book Bee when you check out.</p>}
            </>
          )}
        </div>

        {available && (
          // The questions people ask just before paying: when, how to pay, is it really this copy.
          <ul className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm">
            <li className="flex gap-2.5">
              <Tick />
              <span>
                Arrives by <strong className="font-semibold" suppressHydrationWarning>{arrivesBy(new Date())}</strong> in Vijayawada
              </span>
            </li>
            <li className="flex gap-2.5">
              <Tick />
              <span>Cash on delivery, UPI or card</span>
            </li>
            <li className="flex gap-2.5">
              <Tick />
              <span>
                <strong className="font-semibold">Only 1 copy.</strong> You get this exact book, checked by us
              </span>
            </li>
          </ul>
        )}
      </div>

      {/* Phones: sticky action bar above the tab bar once the main panel scrolls away */}
      {available && (
        <div
          aria-hidden={panelVisible}
          className={clsx(
            "fixed inset-x-3 z-40 flex items-center gap-3 rounded-full border border-dashed border-honey/80 bg-[#fffef9]/95 py-2 pl-5 pr-2 shadow-[var(--shadow-lift)] backdrop-blur transition-all duration-500 ease-[var(--ease-out-expo)] md:hidden",
            "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]",
            panelVisible ? "pointer-events-none translate-y-6 opacity-0" : "translate-y-0 opacity-100",
          )}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-mute">{l.title}</p>
            <p className="text-sm font-semibold">
              {headline}
              {kind === "rent" && <span className="font-normal text-mute"> + {inr(l.deposit)} deposit</span>}
            </p>
          </div>
          {inBagSameKind ? (
            <Button variant="secondary" className="h-11 shrink-0 px-4" tabIndex={panelVisible ? -1 : 0} onClick={() => router.push("/cart")}>
              View bag
            </Button>
          ) : (
            <Button className="h-11 shrink-0 px-5" tabIndex={panelVisible ? -1 : 0} onClick={() => addToBag(false)}>
              {kind === "buy" ? "Add to bag" : "Rent it"}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function Tick() {
  return (
    <span aria-hidden className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-mint text-[0.6rem] text-moss">
      ✓
    </span>
  );
}
