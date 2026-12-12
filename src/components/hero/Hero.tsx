"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import type { HeroBook } from "./HeroScene";
import { ArrowIcon } from "../Icons";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const HeroScene = dynamic(() => import("./HeroScene"), { ssr: false });

const HEADLINE = ["Books,", "passed", "on."];

/** Watches and landscape phones get a simple, non-pinned hero without WebGL. Matches the `watch` / `short` CSS variants. */
const COMPACT_QUERY = "(max-width: 299px), (max-height: 520px) and (orientation: landscape)";
function useCompact() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(COMPACT_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(COMPACT_QUERY).matches,
    () => false,
  );
}

export interface HeroStats {
  listings: number;
  cheapest: number;
  cheapestRent: number;
  maxSaving: number;
}

/** A small count reads as "small shop", so the number only shows once the shelf is big. */
export const browseLabel = (n: number) => (n >= 100 ? `Browse ${n} books` : "Browse the shelf");

export function Hero({ books, stats }: { books: HeroBook[]; stats: HeroStats }) {
  const wrap = useRef<HTMLElement>(null);
  const [progress] = useState(() => ({ current: 0 })); // mutable box shared with the WebGL loop
  const compact = useCompact();
  // The 3D scene (three.js, ~540 KB) waits until the page is interactive and the browser is idle,
  // so it never competes with the first taps and scrolls.
  const [show3D, setShow3D] = useState(false);
  useEffect(() => {
    if (compact) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setShow3D(true), { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => setShow3D(true), 400);
    return () => window.clearTimeout(id);
  }, [compact]);

  useGSAP(
    () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (!reduced) {
        gsap
          .timeline({ defaults: { ease: "expo.out" } })
          .from("[data-word]", { yPercent: 115, duration: 1.4, stagger: 0.09, delay: 0.2 })
          .from("[data-fade]", { y: 18, opacity: 0, duration: 1.1, stagger: 0.08 }, "-=1.0");
      }

      // No pinning: the books are right below, so scrolling goes straight to them.
      // The 3D books still settle onto their shelf as the hero scrolls away.
      ScrollTrigger.create({
        trigger: wrap.current,
        start: "top top",
        end: "bottom top",
        scrub: true,
        onUpdate: (self) => (progress.current = self.progress),
      });

      if (reduced || window.matchMedia(COMPACT_QUERY).matches) return;
      gsap
        .timeline({ scrollTrigger: { trigger: wrap.current, start: "top top", end: "bottom top", scrub: 0.6 } })
        .to("[data-hint]", { opacity: 0, duration: 0.1 }, 0);
    },
    { scope: wrap, dependencies: [compact], revertOnUpdate: true },
  );

  return (
    // Shorter than the screen (82svh on phones, clear of the tab bar) so the first row of books peeks in from below: it shows there's more,
    // and the first thing a visitor scrolls to is something to buy.
    <section ref={wrap} className="relative h-[82svh] min-h-[560px] md:h-[86svh] lg:h-[90svh] watch:h-auto watch:min-h-0 short:h-auto short:min-h-0" aria-label="Book Bee">
      <div className="relative h-full overflow-hidden watch:h-auto short:h-auto">
        {/* butter wash + warm light pool + a whisper of honeycomb, as on the mood board */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-butter/70 via-paper to-paper" />
        <div className="honeycomb pointer-events-none absolute -left-10 top-0 h-[55vh] w-[40vw] [mask-image:radial-gradient(closest-side,black,transparent)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_60%_at_72%_45%,#fff3c4_0%,rgba(255,243,196,0.55)_40%,transparent_75%)] max-lg:bg-[radial-gradient(ellipse_90%_45%_at_50%_20%,#fff3c4_0%,transparent_75%)]" />

        {/* below lg the scene gets its own box above the copy so they never collide */}
        {!compact && (
          <div className="absolute inset-x-0 top-14 h-[28%] max-h-[300px] watch:hidden short:hidden lg:inset-0 lg:max-h-none lg:top-0 lg:h-auto">
            {show3D && <HeroScene books={books} progress={progress} />}
          </div>
        )}

        <div data-copy-a className="pointer-events-none relative z-10 flex h-full items-end pb-6 md:pb-[7vh] lg:items-center lg:pb-0 lg:pt-16 watch:h-auto watch:pb-24 watch:pt-20 short:h-auto short:items-start short:pb-12 short:pt-20">
          <div className="shell">
            <div className="max-w-[34rem]">
              <p data-fade className="eyebrow mb-4 lg:mb-[min(1.5rem,2.5vh)]">
                Buy · Rent · Sell — Vijayawada
              </p>
              <h1 className="display text-[clamp(2.9rem,min(8.4vw,12.5vh),8.5rem)]">
                {HEADLINE.map((w, i) => (
                  <span key={w} className="mr-[0.22em] inline-block overflow-hidden pb-[0.08em] align-top last:mr-0">
                    <span data-word className={`inline-block ${i === 2 ? "italic text-honey-deep" : ""}`}>
                      {w}
                    </span>
                  </span>
                ))}
              </h1>
              <p data-fade className="mt-4 max-w-[27rem] text-[1rem] leading-relaxed text-ink-soft sm:mt-6 sm:text-[1.1rem] lg:mt-[min(1.5rem,2.5vh)]">
                Pre-loved books checked by hand, {stats.maxSaving >= 20 ? `up to ${stats.maxSaving}% below the cover price, ` : "at fair prices, "}
                delivered to your door. Buy from {`₹${stats.cheapest}`}
                {stats.cheapestRent ? `, rent from ₹${stats.cheapestRent}` : ""}.
              </p>
              <div data-fade className="pointer-events-auto mt-7 flex flex-wrap gap-2.5 sm:mt-9 sm:gap-3 lg:mt-[min(2.25rem,4vh)]">
                <Link
                  href="/explore"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-honey px-5 text-[0.88rem] sm:h-12 sm:px-6 sm:text-[0.92rem] font-medium text-ink shadow-[0_1px_0_rgba(255,255,255,.6)_inset,0_10px_24px_-10px_rgba(200,154,31,.8)] transition hover:bg-[#f5d264]"
                >
                  {browseLabel(stats.listings)} <ArrowIcon width={16} height={16} />
                </Link>
                <Link href="/sell" className="inline-flex h-11 items-center rounded-full border border-honey/70 bg-white/85 px-5 text-[0.88rem] sm:h-12 sm:px-6 sm:text-[0.92rem] font-medium transition hover:border-honey-deep">
                  Sell your books
                </Link>
              </div>
              {/* The three worries of a first second-hand purchase, answered before they're asked. */}
              <ul data-fade className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[0.8rem] text-ink-soft sm:mt-6">
                {["Checked by hand", "Cash on delivery", "At your door in 2–3 days"].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <span aria-hidden className="grid h-4 w-4 place-items-center rounded-full bg-mint text-[0.6rem] text-moss">✓</span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div data-hint className="pointer-events-none absolute bottom-7 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 text-xs text-mute md:flex short:hidden">
          Scroll
          <span className="block h-9 w-px overflow-hidden bg-line">
            <span className="block h-1/2 w-px animate-[scrollhint_1.8s_ease-in-out_infinite] bg-ink/50" />
          </span>
        </div>
      </div>
      <style>{`@keyframes scrollhint{0%{transform:translateY(-100%)}100%{transform:translateY(200%)}}`}</style>
    </section>
  );
}
