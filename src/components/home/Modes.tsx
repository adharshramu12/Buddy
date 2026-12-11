"use client";

import Link from "next/link";
import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { ArrowIcon } from "../Icons";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const MODES = [
  {
    k: "01",
    verb: "Buy",
    line: "Keep it forever.",
    body: "Pre-loved copies at a fraction of the shelf price. The condition score you see is ours, not the seller's guess.",
    href: "/explore?mode=buy",
    cta: "Shop books",
    bg: "bg-[#fffef9]",
    fg: "text-ink",
    accent: "text-honey-deep",
  },
  {
    k: "02",
    verb: "Rent",
    line: "Read it, then return it.",
    body: "Pay a small rental fee for a set number of days. A refundable deposit rides along and comes back after we inspect the book.",
    href: "/explore?mode=rent",
    cta: "Rent a book",
    bg: "bg-mint",
    fg: "text-ink",
    accent: "text-moss",
  },
  {
    k: "03",
    verb: "Sell",
    line: "Let your shelf earn.",
    body: "Photograph it, price it, submit it. We collect it, verify it and list it. When it sells, you get paid. No haggling in DMs.",
    href: "/sell",
    cta: "Start selling",
    bg: "bg-honey",
    fg: "text-ink",
    accent: "text-ink",
  },
];

export function Modes() {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const cards = gsap.utils.toArray<HTMLElement>("[data-mode]");
      cards.forEach((card, i) => {
        if (i === cards.length - 1) return;
        gsap.to(card, {
          scale: 0.92,
          opacity: 0.55,
          ease: "none",
          scrollTrigger: { trigger: cards[i + 1], start: "top bottom", end: "top 18%", scrub: true },
        });
      });
    },
    { scope: ref },
  );

  return (
    <section className="shell py-28 md:py-40" ref={ref}>
      <div className="mb-14 max-w-2xl md:mb-20">
        <p className="eyebrow mb-4">One shelf, three ways in</p>
        <h2 className="display text-[clamp(2.4rem,5.4vw,4.4rem)]">Buying, renting and selling, all in one place.</h2>
      </div>

      <div className="space-y-6">
        {MODES.map((m, i) => (
          <article
            key={m.verb}
            data-mode
            style={{ top: `calc(5.5rem + ${i * 1.25}rem)` }}
            className={`sticky origin-top overflow-hidden rounded-[2.25rem] p-2 [transform:translateZ(0)] will-change-transform ${m.bg} ${m.fg} shadow-[var(--shadow-lift)]`}
          >
            <div className={`grid min-h-[60vh] gap-10 rounded-[1.9rem] border-[1.6px] border-dashed p-8 md:grid-cols-[1.1fr_1fr] md:p-12 ${m.verb === "Sell" ? "border-ink/25" : "border-honey/70"}`}>
              <div className="flex flex-col justify-between">
                <span className="text-sm opacity-60">{m.k}</span>
                <div>
                  <h3 className="display text-[clamp(4.5rem,13vw,11rem)] leading-[0.85]">{m.verb}</h3>
                  <p className={`display mt-3 text-[clamp(1.5rem,2.6vw,2.2rem)] italic ${m.accent}`}>{m.line}</p>
                </div>
              </div>
              <div className="flex flex-col justify-end gap-8">
                <p className="max-w-sm text-[1.08rem] leading-relaxed opacity-80">{m.body}</p>
                <Link href={m.href} className="group inline-flex items-center gap-3 text-[0.95rem] font-medium">
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-current/25 transition-transform duration-500 group-hover:translate-x-1">
                    <ArrowIcon width={16} height={16} />
                  </span>
                  {m.cta}
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
