"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import clsx from "clsx";
import { useCart } from "@/lib/cart";

const noop = () => () => {};

const I = {
  home: (
    <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />
  ),
  explore: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  sell: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="5" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  ),
  library: (
    <>
      <path d="M12 6.5C9.6 4.8 6.6 4.5 4 5.2v13c2.6-.7 5.6-.4 8 1.3 2.4-1.7 5.4-2 8-1.3v-13c-2.6-.7-5.6-.4-8 1.3Z" />
      <path d="M12 6.5v13" />
    </>
  ),
  bag: (
    <>
      <path d="M5 8h14l-1 12H6z" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </>
  ),
};

const TABS = [
  { href: "/", label: "Home", icon: I.home, match: (p: string) => p === "/" },
  { href: "/explore", label: "Explore", icon: I.explore, match: (p: string) => p.startsWith("/explore") || p.startsWith("/books") },
  { href: "/sell", label: "Sell", icon: I.sell, match: (p: string) => p.startsWith("/sell") },
  { href: "/library", label: "Library", icon: I.library, match: (p: string) => p.startsWith("/library") || p.startsWith("/orders") },
  { href: "/cart", label: "Bag", icon: I.bag, match: (p: string) => p.startsWith("/cart") || p.startsWith("/checkout") },
];

/** App-style bottom navigation for phones, sitting above the iOS home indicator. */
export function TabBar() {
  const path = usePathname();
  const count = useCart((s) => s.lines.length);
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  if (path.startsWith("/login")) return null;

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line/80 bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-[8px] md:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5 watch:h-12">
        {TABS.map((t) => {
          const active = t.match(path);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className="relative flex h-full flex-col items-center justify-center gap-1 text-[0.65rem] font-medium"
              >
                <span
                  className={clsx(
                    "grid h-8 w-12 place-items-center rounded-full transition-colors duration-300 watch:w-9",
                    active ? "bg-honey text-ink" : "text-ink-soft",
                  )}
                >
                  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    {t.icon}
                  </svg>
                </span>
                <span className={clsx(active ? "text-ink" : "text-mute", "watch:sr-only")}>{t.label}</span>
                {t.href === "/cart" && hydrated && count > 0 && (
                  <span className="absolute right-[18%] top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-[0.58rem] font-semibold text-paper">
                    {count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
