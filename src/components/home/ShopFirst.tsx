import Link from "next/link";
import type { Listing } from "@/lib/types";
import { BookCard } from "../BookCard";
import { ArrowIcon } from "../Icons";

/**
 * The first thing under the hero: real books, with prices, one swipe away.
 *
 * Why it's built this way:
 * - People judge a shop by what's on its shelf, not by its explanations. Books come first;
 *   how renting and checking work comes later, for those who want to know.
 * - On phones the row scrolls sideways and the next card is cut off at the edge, which says
 *   "there's more" without a word.
 * - A few quick shelves (budget, renting, condition, subject) beat a long filter list:
 *   fewer, clearer choices make it easier to start.
 * - Cards here don't fade in on scroll; they're visible the moment the page is.
 */

export interface QuickShelf {
  label: string;
  href: string;
}

export function quickShelves(all: Listing[]): QuickShelf[] {
  const lead = (l: Listing) => (l.mode === "rent" ? l.rentalFee ?? Infinity : l.price ?? Infinity);
  const rents = all.filter((l) => l.mode !== "buy" && l.rentalFee).map((l) => l.rentalFee!);
  const has = (f: (l: Listing) => boolean) => all.some(f);
  const out: (QuickShelf | false)[] = [
    has((l) => lead(l) <= 199) && { label: "Under ₹199", href: "/explore?max=199&sort=price-asc" },
    rents.length > 0 && { label: `Rent from ₹${Math.min(...rents)}`, href: "/explore?mode=rent&sort=price-asc" },
    has((l) => (l.verifiedCondition ?? 0) >= 9) && { label: "Like new", href: "/explore?condition=9" },
    has((l) => l.categoryGroup === "Education") && { label: "Exams & study", href: "/explore?group=Education" },
    has((l) => l.categoryGroup === "Fiction") && { label: "Fiction", href: "/explore?group=Fiction" },
    has((l) => l.categoryGroup === "Non-Fiction") && { label: "Non-fiction", href: "/explore?group=Non-Fiction" },
  ];
  return out.filter((s): s is QuickShelf => !!s);
}

export function ShelfRail({ eyebrow, title, books, shelves, seeAll = "/explore" }: { eyebrow: string; title: string; books: Listing[]; shelves?: QuickShelf[]; seeAll?: string }) {
  if (!books.length) return null;
  return (
    <section className="pb-10 pt-8 md:pt-12 lg:pt-4" aria-label={title}>
      <div className="shell">
        <div className="mb-5 flex items-end justify-between gap-6">
          <div>
            <p className="eyebrow mb-2">{eyebrow}</p>
            <h2 className="display text-[clamp(1.9rem,3.6vw,3rem)]">{title}</h2>
          </div>
          <Link href={seeAll} className="inline-flex shrink-0 items-center gap-1.5 pb-1 text-sm font-medium hover:text-honey-deep">
            See all <ArrowIcon width={15} height={15} />
          </Link>
        </div>
        {shelves && shelves.length > 0 && (
          <nav aria-label="Quick shelves" className="mb-6 overflow-x-auto [scrollbar-width:none]">
            <ul className="flex w-max gap-2">
              {shelves.map((s) => (
                <li key={s.href}>
                  <Link
                    href={s.href}
                    className="inline-flex h-10 items-center rounded-full border border-dashed border-honey/80 bg-[#fffef9] px-4 text-[0.85rem] font-medium transition hover:border-honey-deep hover:bg-butter/60"
                  >
                    {s.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
      <div className="shell max-md:!pr-0">
        <ul className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] md:grid md:grid-cols-4 md:gap-x-5 md:gap-y-10 md:overflow-visible md:pb-0">
          {books.map((l) => (
            <li key={l.id} className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-auto">
              <BookCard l={l} />
            </li>
          ))}
          <li aria-hidden className="w-1 shrink-0 md:hidden" />
        </ul>
      </div>
    </section>
  );
}

const PROMISES = [
  ["Checked by hand", "Every copy is scored out of 10 by us, not by the seller."],
  ["At your door in 2–3 days", "Across Vijayawada. You never have to meet the seller."],
  ["Cash on delivery", "Or pay by UPI or card. No surprise charges at checkout."],
  ["Rent, then return", "A small fee to read it. Your deposit comes back after we check it."],
] as const;

/** The four worries of buying second-hand, answered in one glance. */
export function TrustStrip() {
  return (
    <section className="shell pb-16 pt-4" aria-label="Why Book Bee">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {PROMISES.map(([t, d]) => (
          <li key={t} className="rounded-2xl border border-line/80 bg-[#fffef9] p-4 md:p-5">
            <p className="flex items-center gap-2 text-[0.92rem] font-medium">
              <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-mint text-[0.65rem] text-moss">
                ✓
              </span>
              {t}
            </p>
            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-ink-soft">{d}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
