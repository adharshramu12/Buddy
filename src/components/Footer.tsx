import Link from "next/link";
import { BeeIllustration, Logo } from "./Logo";

/** The studio that designed and built the site. NEXT_PUBLIC_BUILT_BY_URL can override its website. */
const BUILT_BY_URL = process.env.NEXT_PUBLIC_BUILT_BY_URL || "https://arvatalksacademy.com";

function BuiltBy() {
  const inner = (
    <>
      <span className="text-ink-soft">Designed &amp; built by</span>
      <span className="font-semibold text-ink">Arva Talks Academy</span>
      {BUILT_BY_URL && (
        <svg viewBox="0 0 16 16" className="h-3 w-3 text-ink" aria-hidden="true">
          <path d="M6 3h7v7M13 3L4 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </>
  );
  const cls = "inline-flex items-center gap-1.5 rounded-full border border-dashed border-honey-deep/70 bg-butter px-3.5 py-1.5 text-[0.78rem]";
  return BUILT_BY_URL ? (
    <a
      href={BUILT_BY_URL}
      target="_blank"
      rel="noopener"
      aria-label="Designed and built by Arva Talks Academy (opens their website in a new tab)"
      className={`${cls} transition hover:bg-honey hover:shadow-[var(--shadow-soft)]`}
    >
      {inner}
    </a>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

const COLS = [
  { title: "Read", links: [["Explore", "/explore"], ["Rent a book", "/explore?mode=rent"], ["Textbooks", "/explore?group=Education"], ["New arrivals", "/explore?sort=new"]] },
  { title: "Sell", links: [["Sell a book", "/sell"], ["My listings", "/sell/listings"], ["Earnings", "/sell/earnings"], ["How verification works", "/how-it-works#verify"]] },
  { title: "Account", links: [["Dashboard", "/dashboard"], ["Library", "/library"], ["Orders", "/profile#orders"], ["Profile", "/profile"]] },
  { title: "Help", links: [["Our story", "/about"], ["Help & requests", "/support"], ["How it works", "/how-it-works"], ["Refunds & rentals", "/legal/refunds"], ["Contact us", "/contact"], ["Privacy", "/legal/privacy"], ["Terms", "/legal/terms"]] },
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
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span>Made in Vijayawada</span>
          <BuiltBy />
        </span>
      </div>
    </footer>
  );
}
