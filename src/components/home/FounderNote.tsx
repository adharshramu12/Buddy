import Link from "next/link";
import { ArrowIcon } from "../Icons";
import { Reveal } from "../Reveal";
import { FounderPortrait } from "../founder/FounderPortrait";
import { FOUNDER } from "@/lib/founder";

/** "From the founder": portrait, the one-line promise, a short note and a signature. */
export function FounderNote() {
  return (
    <section aria-labelledby="founder-title" className="relative overflow-hidden py-28 md:py-40">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_25%_50%,#fff3c4_0%,transparent_70%)]" />
      <Reveal className="shell relative grid items-center gap-16 md:grid-cols-[0.85fr_1.15fr] md:gap-20">
        <div data-reveal className="px-4 sm:px-8 md:px-0">
          <FounderPortrait />
        </div>
        <div data-reveal>
          <p className="eyebrow mb-6">From the founder</p>
          <blockquote>
            <p id="founder-title" className="display text-[clamp(2.1rem,4.2vw,3.6rem)] leading-[1.05]">
              <span aria-hidden className="mr-1 text-honey-deep">&ldquo;</span>
              {FOUNDER.quote}
              <span aria-hidden className="text-honey-deep">&rdquo;</span>
            </p>
          </blockquote>
          <p className="mt-8 max-w-xl text-[1.05rem] leading-relaxed text-ink-soft">{FOUNDER.note}</p>
          <div className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t border-dashed border-honey/70 pt-6">
            <div>
              <p className="font-serif text-[2.4rem] italic leading-none text-honey-deep">{FOUNDER.name}</p>
              <p className="mt-2 text-sm text-ink-soft">
                {FOUNDER.role} · {FOUNDER.city}
              </p>
            </div>
            <Link href="/about" className="inline-flex h-11 items-center gap-2 rounded-full border border-honey/70 bg-white/85 px-5 text-[0.9rem] font-medium transition hover:border-honey-deep hover:bg-white">
              Read our story <ArrowIcon width={16} height={16} />
            </Link>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
