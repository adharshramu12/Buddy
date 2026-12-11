import Link from "next/link";
import { Hero } from "@/components/hero/Hero";
import { Modes } from "@/components/home/Modes";
import { DepositReceipt } from "@/components/home/DepositReceipt";
import { FounderNote } from "@/components/home/FounderNote";
import { BookCard } from "@/components/BookCard";
import { Reveal } from "@/components/Reveal";
import { ArrowIcon } from "@/components/Icons";
import { BeeIllustration } from "@/components/Logo";
import { getListings, getReaderPrefs, getTrending } from "@/lib/data";

const VERIFY = [
  ["You submit", "Photos, title, the condition you think it's in, and your price."],
  ["We collect", "Book Bee picks the book up from you. No meetups, no chasing buyers."],
  ["We inspect", "Pages, spine, markings. We score it out of 10 and check your photos are honest."],
  ["We price-check", "If the price is unfair to the reader we tell you why. Then it goes live."],
];

const GROUPS = ["Fiction", "Non-Fiction", "Romance", "Horror", "Education"];

export default async function Home() {
  // One catalogue query (cached) feeds every section; personal bits load alongside it.
  const [all, me, trending] = await Promise.all([getListings({}, 500), getReaderPrefs(), getTrending(4)]);
  const featuredAll = all.filter((l) => l.featured);
  const featured = (featuredAll.length ? featuredAll : all).slice(0, 8);
  const counts = new Map<string, number>();
  for (const l of all) counts.set(l.categoryGroup, (counts.get(l.categoryGroup) ?? 0) + 1);
  const heroBooks = [...featured, ...all.filter((l) => !featured.includes(l))].slice(0, 9);
  const rentExample = all.find((l) => l.mode !== "buy" && l.rentalFee && l.deposit) ?? null;
  const cheapest = all.length ? Math.min(...all.map((l) => l.price ?? Infinity).filter(Number.isFinite)) : 0;
  const picks = me?.interests.length ? all.filter((l) => me.interests.includes(l.categorySlug)).slice(0, 8) : [];

  return (
    <>
      <Hero
        books={heroBooks.map((l) => ({ id: l.id, title: l.title, author: l.author }))}
        stats={{ listings: all.length, cheapest: Number.isFinite(cheapest) ? cheapest : 0 }}
      />

      {picks.length > 0 && (
        <section className="shell pb-8 pt-20">
          <div className="mb-10 flex items-end justify-between gap-6">
            <div>
              <p className="eyebrow mb-4">Picked for you</p>
              <h2 className="display text-[clamp(2.2rem,4.4vw,3.6rem)]">Hello{me?.name ? `, ${me.name}` : ""}. These are your shelves.</h2>
            </div>
            <Link href="/profile#details" className="hidden text-sm font-medium hover:text-honey-deep sm:inline">
              Change interests
            </Link>
          </div>
          <Reveal className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-4">
            {picks.map((l) => (
              <BookCard key={l.id} l={l} />
            ))}
          </Reveal>
        </section>
      )}

      <Modes />

      {/* --------------------------------------------------- rent: fee vs deposit */}
      {rentExample && (
        <section id="deposits" className="gingham-mint py-28 md:py-40">
          <div className="shell grid items-center gap-20 md:grid-cols-2">
            <Reveal>
              <p data-reveal className="eyebrow mb-4">
                How renting works
              </p>
              <h2 data-reveal className="display text-[clamp(2.4rem,5vw,4.2rem)]">
                The fee is the rent.
                <br />
                <span className="italic text-moss">The deposit comes home.</span>
              </h2>
              <p data-reveal className="mt-6 max-w-md text-[1.05rem] leading-relaxed text-ink-soft">
                Two numbers, always shown separately. The rental fee pays for your reading days. The deposit is held while the book is with you, and after
                we inspect the returned copy it goes back to you. If there is damage, we take off only what the damage costs and show you why.
              </p>
              <ul data-reveal className="mt-8 space-y-3 text-sm">
                {["Due date set the day it's delivered", "We collect the return from your door", "Inspection against the condition it left with"].map((t) => (
                  <li key={t} className="flex items-center gap-3">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-sage text-[0.6rem] text-white">?</span>
                    {t}
                  </li>
                ))}
              </ul>
            </Reveal>
            <DepositReceipt fee={rentExample.rentalFee!} deposit={rentExample.deposit!} days={rentExample.rentalDays!} title={rentExample.title} />
          </div>
        </section>
      )}

      {/* --------------------------------------------------- verification */}
      <section id="verify" className="shell py-28 md:py-40">
        <div className="grid gap-16 md:grid-cols-[0.9fr_1.1fr]">
          <div className="md:sticky md:top-28 md:self-start">
            <p className="eyebrow mb-4">Verified by Book Bee</p>
            <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">Nothing goes live until we&rsquo;ve held it.</h2>
            <p className="mt-6 max-w-sm text-[1.05rem] leading-relaxed text-ink-soft">
              Seller ratings tell you about the person. Our verification tells you about the book. You get both on every listing.
            </p>
          </div>
          <Reveal className="divide-y divide-line border-y border-line">
            {VERIFY.map(([t, d], i) => (
              <div key={t} data-reveal className="grid grid-cols-[4rem_1fr] gap-4 py-10">
                <span className="display text-4xl text-honey-deep">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3 className="text-xl font-medium">{t}</h3>
                  <p className="mt-2 max-w-md leading-relaxed text-ink-soft">{d}</p>
                </div>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      {/* --------------------------------------------------- trending (Upstash view counts) */}
      {trending.length >= 3 && (
        <section className="shell pb-20">
          <p className="eyebrow mb-4">Trending in Vijayawada</p>
          <h2 className="display mb-10 text-[clamp(2.2rem,4.4vw,3.6rem)]">What readers are opening this week.</h2>
          <Reveal className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-4">
            {trending.map((l) => (
              <BookCard key={l.id} l={l} />
            ))}
          </Reveal>
        </section>
      )}

      {/* --------------------------------------------------- featured */}
      <section className="shell">
        <div className="mb-12 flex items-end justify-between gap-6">
          <div>
            <p className="eyebrow mb-4">On the shelf this week</p>
            <h2 className="display text-[clamp(2.2rem,4.4vw,3.6rem)]">Freshly verified.</h2>
          </div>
          <Link href="/explore" className="hidden items-center gap-2 text-sm font-medium hover:text-honey-deep sm:inline-flex">
            See all {all.length} <ArrowIcon width={16} height={16} />
          </Link>
        </div>
        <Reveal className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-4">
          {featured.map((l) => (
            <BookCard key={l.id} l={l} />
          ))}
        </Reveal>
      </section>

      {/* --------------------------------------------------- categories */}
      <section className="shell py-28 md:py-40">
        <p className="eyebrow mb-8">Browse by shelf</p>
        <Reveal>
          <ul className="border-t border-line">
            {GROUPS.map((g) => (
              <li key={g} data-reveal className="border-b border-line">
                <Link href={`/explore?group=${encodeURIComponent(g)}`} className="group flex items-baseline justify-between gap-6 py-6 md:py-8">
                  <span className="display text-[clamp(2.2rem,6vw,5rem)] transition-[color,transform] duration-500 group-hover:translate-x-3 group-hover:text-honey-deep">
                    {g}
                  </span>
                  <span className="text-sm text-mute">
                    {counts.get(g) ?? 0} {counts.get(g) === 1 ? "book" : "books"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Reveal>
      </section>

      {/* --------------------------------------------------- founder */}
      <FounderNote />

      {/* --------------------------------------------------- sell CTA */}
      <section className="shell">
        <div className="relative overflow-hidden rounded-[2.5rem] bg-honey p-2"><div className="relative overflow-hidden rounded-[2.2rem] border-[1.6px] border-dashed border-ink/25 px-8 py-20 md:px-16 md:py-24">
          <svg className="pointer-events-none absolute -right-20 -top-20 h-[28rem] w-[28rem] opacity-[0.12]" viewBox="0 0 100 100" aria-hidden>
            {[0, 1, 2].map((r) =>
              [0, 1, 2].map((c) => (
                <path
                  key={`${r}${c}`}
                  transform={`translate(${c * 30 + (r % 2) * 15} ${r * 26})`}
                  d="M15 0 28 7.5v15L15 30 2 22.5v-15z"
                  fill="none"
                  stroke="#1c1c1a"
                  strokeWidth="1.2"
                />
              )),
            )}
          </svg>
          <div className="relative max-w-xl">
            <h2 className="display text-[clamp(2.6rem,6vw,5rem)]">Your shelf is worth something.</h2>
            <p className="mt-6 max-w-md text-[1.05rem] leading-relaxed text-ink/75">
              The thriller you finished in a night. The picture books your child has outgrown. Last year&rsquo;s textbooks. List them in a few minutes. We handle collection, checks and delivery.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/sell" className="inline-flex h-12 items-center gap-2 rounded-full bg-[#fffef9] px-6 text-[0.92rem] font-medium text-ink hover:bg-white">
                List a book <ArrowIcon width={16} height={16} />
              </Link>
              <Link href="/how-it-works" className="inline-flex h-12 items-center rounded-full px-6 text-[0.92rem] font-medium hover:bg-ink/5">
                How payouts work
              </Link>
            </div>
          </div>
          <BeeIllustration className="pointer-events-none absolute -bottom-6 right-10 hidden w-60 -rotate-12 text-ink/80 md:block" />
        </div>
        </div>
      </section>
    </>
  );
}
