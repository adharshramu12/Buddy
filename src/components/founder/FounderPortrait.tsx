import Image from "next/image";
import clsx from "clsx";
import { BeeIllustration } from "../Logo";
import { FOUNDER } from "@/lib/founder";

/**
 * Arched portrait framed by the mood board's dashed honey line, on a soft butter glow.
 * The photo is shown in its true colours (no blend or tint) so the face stays clear and natural.
 */
export function FounderPortrait({ className, priority = false, sizes = "(min-width: 1024px) 28rem, 80vw" }: { className?: string; priority?: boolean; sizes?: string }) {
  return (
    <figure className={clsx("relative isolate mx-auto w-full max-w-[min(28rem,60svh)]", className)}>
      {/* butter glow behind the frame */}
      <div aria-hidden className="absolute -inset-8 -z-20 rounded-full bg-[radial-gradient(closest-side,#fde68a_0%,rgba(253,241,180,0.55)_55%,transparent_100%)] blur-2xl" />
      {/* offset dashed arch */}
      <div aria-hidden className="absolute inset-0 -z-10 translate-x-3 translate-y-3 rounded-b-[2.25rem] rounded-t-[999px] border-[1.6px] border-dashed border-honey-deep/60 sm:translate-x-5 sm:translate-y-5" />
      <div className="relative aspect-[4/5] overflow-hidden rounded-b-[2.25rem] rounded-t-[999px] bg-white shadow-[0_30px_60px_-30px_rgba(120,90,10,0.45)] ring-[6px] ring-[#fffef9]">
        <Image
          src={FOUNDER.portrait}
          alt={FOUNDER.portraitAlt}
          fill
          sizes={sizes}
          priority={priority}
          placeholder="blur"
          className="object-cover object-[50%_28%]"
        />
      </div>
      <BeeIllustration className="pointer-events-none absolute -right-5 -top-3 w-20 rotate-[18deg] text-ink/75 sm:-right-10 sm:w-24" />
      <figcaption className="absolute -left-2 bottom-8 rounded-full border-[1.6px] border-dashed border-honey-deep/70 bg-paper/95 px-4 py-2 text-[0.8rem] shadow-sm sm:-left-6">
        <span className="font-semibold">{FOUNDER.name}</span>
        <span className="text-ink-soft"> · Founder</span>
      </figcaption>
    </figure>
  );
}
