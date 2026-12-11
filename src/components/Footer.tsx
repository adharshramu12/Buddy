import Link from "next/link";
import { BeeIllustration, Logo } from "./Logo";

/** The studio that built the site. Set NEXT_PUBLIC_BUILT_BY_URL to link it. */
const BUILT_BY_URL = process.env.NEXT_PUBLIC_BUILT_BY_URL || null;

const COLS = [
  { title: "Read", links: [["Explore", "/explore"], ["Rent a book", "/explore?mode=rent"], ["Textbooks", "/explore?group=Education"], ["New arrivals", "/explore?sort=new"]] },
  { title: "Sell", links: [["Sell a book", "/sell"], ["My listings", "/sell/listings"], ["Earnings", "/sell/earnings"], ["How verification works", "/how-it-works#verify"]] },
  { title: "Account", links: [["Dashboard", "/dashboard"], ["Library", "/library"], ["Orders", "/profile#orders"], ["Profile", "/profile"]] },
  { title: "Help", links: [["Help & requests", "/support"], ["How it works", "/how-it-works"], ["Refunds & rentals", "/legal/refunds"], ["Contact us", "/contact"], ["Privacy", "/legal/privacy"], ["Terms", "/legal/terms"]] },
] as const;

export function Footer() {
  return (
    <footer className="relative mt-32 overflow-hidden bg-butter/60">
      <div className="gingham h-5 border-y border-honey/30" aria-hidden />
      <BeeIllustration className="pointer-events-none absolute -right-6 bottom-6 hidden w-52 rotate-[14deg] text-ink/70 lg:block" />
      <div className="shell grid gap-12 py-16 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-1 pl-12 text-[0.7rem] tracking-[0.18em] text-mute uppercase">Buy · Sell · Rent Books</p>
          <p className="mt-5 text-sm leading-relaxed text-ink-soft">Pre-loved books, checked by hand and delivered by us. Starting in Vijayawada.</p>
        </div>
        {COLS.map((c) => (
          <div key={c.title}>
            <p className="eyebrow mb-4">{c.title}</p>
            <ul className="space-y-2.5 text-sm text-ink-soft">
              {c.links.map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="hover:text-ink">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="shell flex flex-col justify-between gap-2 border-t border-dashed border-honey/60 py-6 text-xs text-mute sm:flex-row">
        <span>© {new Date().getFullYear()} Book Bee. Every book deserves another reader.</span>
        <span>
          Made in Vijayawada · Site by{" "}
          {BUILT_BY_URL ? (
            <a href={BUILT_BY_URL} target="_blank" rel="noopener" className="underline decoration-honey/70 underline-offset-2 hover:text-ink">
              Arva Talks
            </a>
          ) : (
            "Arva Talks"
          )}
        </span>
      </div>
    </footer>
  );
}
