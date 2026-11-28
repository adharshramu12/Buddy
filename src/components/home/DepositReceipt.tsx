"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Illustrates the two separate rental amounts with a receipt that prints, then returns the deposit. */
export function DepositReceipt({ fee, deposit, days, title }: { fee: number; deposit: number; days: number; title: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const counters = gsap.utils.toArray<HTMLElement>("[data-count]");
      if (reduced) return;
      const tl = gsap.timeline({ scrollTrigger: { trigger: ref.current, start: "top 70%", once: true } });
      tl.from("[data-receipt]", { yPercent: -18, clipPath: "inset(0 0 100% 0)", duration: 1.4, ease: "expo.out" });
      counters.forEach((el) => {
        const to = Number(el.dataset.count);
        const o = { v: 0 };
        tl.to(o, { v: to, duration: 1.1, ease: "power3.out", onUpdate: () => (el.textContent = "₹" + Math.round(o.v)) }, "<0.15");
      });
      tl.from("[data-return]", { x: -40, opacity: 0, duration: 1, ease: "expo.out" }, "+=0.2");
    },
    { scope: ref },
  );

  return (
    <div ref={ref} className="relative mx-auto w-full max-w-sm">
      <div data-receipt className="relative rounded-t-2xl bg-white px-7 pb-10 pt-7 shadow-[var(--shadow-lift)]" style={{ clipPath: "inset(0 0 0 0)" }}>
        <div className="flex items-center justify-between text-xs text-mute">
          <span className="font-medium tracking-[0.18em] uppercase">Rental</span>
          <span>{days} days</span>
        </div>
        <p className="display mt-4 text-2xl">{title}</p>
        <div className="my-6 border-t border-dashed border-line" />
        <dl className="space-y-4 text-[0.95rem]">
          <div className="flex justify-between">
            <dt>
              Rental fee
              <span className="block text-xs text-mute">for {days} days of reading</span>
            </dt>
            <dd data-count={fee} className="font-medium tabular-nums">₹{fee}</dd>
          </div>
          <div className="flex justify-between">
            <dt>
              Refundable deposit
              <span className="block text-xs text-mute">held, not charged</span>
            </dt>
            <dd data-count={deposit} className="font-medium tabular-nums">₹{deposit}</dd>
          </div>
        </dl>
        <div className="my-6 border-t border-dashed border-line" />
        <div className="flex justify-between text-[0.95rem] font-semibold">
          <span>Paid today</span>
          <span className="tabular-nums">₹{fee + deposit}</span>
        </div>
        {/* serrated edge */}
        <div
          className="absolute inset-x-0 -bottom-3 h-3"
          style={{ background: "radial-gradient(circle at 8px 0, #fff 7px, transparent 7.5px) 0 0/16px 12px repeat-x" }}
        />
      </div>

      <div data-return className="mt-10 flex items-center gap-4 rounded-2xl border-[1.6px] border-dashed border-sage bg-white px-5 py-4 text-ink">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-mint text-lg text-moss">↩</span>
        <p className="text-sm leading-snug">
          Book returns in the same shape → <span className="font-semibold">₹{deposit} comes back to you.</span>
        </p>
      </div>
    </div>
  );
}
