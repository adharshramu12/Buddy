"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { Logo } from "./Logo";
import { BagIcon, CloseIcon, HeartIcon, MenuIcon, SearchIcon, UserIcon } from "./Icons";
import { useCart } from "@/lib/cart";

const LINKS = [
  { href: "/explore", label: "Explore" },
  { href: "/explore?mode=rent", label: "Rent" },
  { href: "/sell", label: "Sell" },
  { href: "/library", label: "Library" },
  { href: "/how-it-works", label: "How it works" },
];

const subscribe = () => () => {};

export function Nav({ userName, unread = 0, isStaff = false }: { userName: string | null; unread?: number; isStaff?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const count = useCart((s) => s.lines.length);
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  // "Rent" is a shortcut into Explore (?mode=rent), so only links without a query string highlight.
  const isActive = (href: string) => !href.includes("?") && path === href;
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // Close menus when the route changes (adjust-state-during-render pattern).
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setOpen(false);
    setSearching(false);
  }

  return (
    <header
      className={clsx(
        "fixed inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top)] transition-[background,border-color] duration-500",
        scrolled || open ? "border-b border-line/70 bg-paper/90 backdrop-blur-[8px]" : "border-b border-transparent",
      )}
    >
      <nav className="shell flex h-14 items-center justify-between gap-6 text-[0.84rem] watch:gap-1">
        <Link href="/" aria-label="Book Bee home" className="shrink-0">
          <Logo />
        </Link>

        <ul className="hidden items-center gap-7 md:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={clsx("transition-colors hover:text-ink", isActive(l.href) ? "text-ink" : "text-ink-soft")}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1">
          <button
            aria-label="Search"
            onClick={() => setSearching((s) => !s)}
            className="flex h-9 items-center gap-2 rounded-full text-ink-soft hover:text-ink lg:mr-2 lg:w-44 lg:border lg:border-line lg:bg-white/70 lg:px-3 max-lg:w-11 max-lg:h-11 max-lg:justify-center max-lg:hover:bg-ink/5"
          >
            <SearchIcon width={17} height={17} />
            <span className="hidden text-[0.8rem] text-mute lg:inline">Search books</span>
          </button>
          {isStaff && (
            <Link href="/admin" className="hidden h-8 items-center rounded-full bg-ink px-3 text-[0.75rem] font-medium text-paper hover:bg-ink/85 md:flex">
              Admin
            </Link>
          )}
          {userName && (
            <Link
              href="/profile#updates"
              aria-label={unread ? `${unread} new updates` : "Updates"}
              className="relative grid h-11 w-11 place-items-center rounded-full text-ink-soft hover:bg-ink/5 hover:text-ink md:h-9 md:w-9"
            >
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
                <path d="M10 20.5a2 2 0 0 0 4 0" />
              </svg>
              {unread > 0 && (
                <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rust px-1 text-[0.6rem] font-semibold text-paper md:right-0 md:top-0">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </Link>
          )}
          <Link href="/saved" aria-label="Saved books" className="hidden h-9 w-9 place-items-center rounded-full text-ink-soft hover:bg-ink/5 hover:text-ink md:grid">
            <HeartIcon />
          </Link>
          <Link href="/cart" aria-label={`Bag, ${count} items`} className="relative hidden h-9 w-9 place-items-center rounded-full text-ink-soft hover:bg-ink/5 hover:text-ink md:grid">
            <BagIcon />
            {hydrated && count > 0 && (
              <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-honey px-1 text-[0.6rem] font-semibold text-ink">{count}</span>
            )}
          </Link>
          <Link
            href={userName ? "/dashboard" : "/login"}
            aria-label={userName ? "Your account" : "Sign in"}
            className="hidden h-9 items-center gap-2 rounded-full pl-2 pr-3 text-ink-soft hover:bg-ink/5 hover:text-ink sm:flex"
          >
            <UserIcon />
            <span className="max-w-24 truncate">{userName ?? "Sign in"}</span>
          </Link>
          <button aria-label="Menu" onClick={() => setOpen((o) => !o)} className="grid h-11 w-11 place-items-center rounded-full md:hidden">
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </nav>

      {searching && (
        <form
          className="shell pb-4"
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get("q")?.toString().trim();
            router.push(q ? `/explore?q=${encodeURIComponent(q)}` : "/explore");
          }}
        >
          <div className="flex items-center gap-3 rounded-full border border-honey/60 bg-white px-5 py-3 shadow-[var(--shadow-soft)]">
            <SearchIcon className="text-mute" />
            <input autoFocus name="q" placeholder="Title, author, ISBN, subject or seller" className="w-full bg-transparent text-[0.95rem] outline-none placeholder:text-mute" />
          </div>
        </form>
      )}

      {open && (
        <ul className="shell flex flex-col pb-6 md:hidden">
          {[...LINKS, ...(userName ? [{ href: "/dashboard", label: "Dashboard" }, { href: "/support", label: "Help" }] : []), { href: userName ? "/profile" : "/login", label: userName ? "Account" : "Sign in" }, ...(isStaff ? [{ href: "/admin", label: "Admin dashboard" }] : [])].map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="display block border-b border-line py-4 text-2xl">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}
