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

export function Hero({ books, stats }: { books: HeroBook[]; stats: { listings: number; cheapest: number } }) {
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

      ScrollTrigger.create({
        trigger: wrap.current,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
        onUpdate: (self) => (progress.current = self.progress),
      });

      if (reduced || window.matchMedia(COMPACT_QUERY).matches) return;
      gsap
        .timeline({ scrollTrigger: { trigger: wrap.current, start: "top top", end: "bottom bottom", scrub: 0.6 } })
        .to("[data-copy-a]", { opacity: 0, y: -60, duration: 0.25 }, 0.06)
        .to("[data-hint]", { opacity: 0, duration: 0.08 }, 0)
        .fromTo("[data-copy-b]", { opacity: 0, y: 50 }, { opacity: 1, y: 0, duration: 0.22 }, 0.48)
        .to({}, { duration: 0.3 });
    },
    { scope: wrap, dependencies: [compact], revertOnUpdate: true },
  );

  return (
    <section ref={wrap} className="relative h-[280vh] watch:h-auto short:h-auto" aria-label="Book Bee">
      <div className="sticky top-0 h-dvh overflow-hidden watch:static watch:h-auto short:static short:h-auto">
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

        <div data-copy-a className="pointer-events-none relative z-10 flex h-full items-end pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-[7vh] lg:items-center lg:pb-0 lg:pt-16 watch:h-auto watch:pb-24 watch:pt-20 short:h-auto short:items-start short:pb-12 short:pt-20">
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
                Verified second-hand books at fair prices, delivered to your door. Own one from {`₹${stats.cheapest}`}, rent one with a refundable
                deposit, or let us pick up the ones on your shelf.
              </p>
              <div data-fade className="pointer-events-auto mt-7 flex flex-wrap gap-2.5 sm:mt-9 sm:gap-3 lg:mt-[min(2.25rem,4vh)]">
                <Link
                  href="/explore"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-honey px-5 text-[0.88rem] sm:h-12 sm:px-6 sm:text-[0.92rem] font-medium text-ink shadow-[0_1px_0_rgba(255,255,255,.6)_inset,0_10px_24px_-10px_rgba(200,154,31,.8)] transition hover:bg-[#f5d264]"
                >
                  Browse {stats.listings} books <ArrowIcon width={16} height={16} />
                </Link>
                <Link href="/sell" className="inline-flex h-11 items-center rounded-full border border-honey/70 bg-white/85 px-5 text-[0.88rem] sm:h-12 sm:px-6 sm:text-[0.92rem] font-medium transition hover:border-honey-deep">
                  Sell your books
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div data-copy-b className="pointer-events-none absolute inset-x-0 bottom-[9vh] z-10 text-center opacity-0 watch:hidden short:hidden lg:bottom-auto lg:top-[14vh]">
          <p className="eyebrow mb-4">The Book Bee shelf</p>
          <h2 className="display mx-auto max-w-3xl px-6 text-[clamp(2.4rem,6vw,5rem)]">
            Every spine here was <span className="italic text-moss">checked by hand.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-md px-6 text-ink-soft">Tap any book to open it.</p>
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
