import Link from "next/link";
import clsx from "clsx";
import type { Listing } from "@/lib/types";
import { inr } from "@/lib/pricing";
import { savingVsCover } from "@/lib/price-guide";
import { hash } from "@/lib/cover-style";
import { Cover } from "./Cover";
import { SaveButton } from "./SaveButton";

const STAGES = ["bg-butter/70", "bg-mint", "bg-cream", "bg-blush/70"];

/** Mood board tags: green "Available" with a check, plain "Used" / "Like new". */
export function Tag({ tone = "plain", children }: { tone?: "green" | "honey" | "plain"; children: React.ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[0.68rem] font-medium",
        tone === "green" && "bg-mint text-moss",
        tone === "honey" && "bg-butter text-ink",
        tone === "plain" && "border border-line bg-white text-ink-soft",
      )}
    >
      {children}
    </span>
  );
}

export function BookCard({ l }: { l: Listing }) {
  const canBuy = l.mode !== "rent";
  const canRent = l.mode !== "buy";
  const stage = STAGES[hash(l.id) % STAGES.length];
  const saving = canBuy ? savingVsCover(l.price, l.originalPrice) : null;
  return (
    <div data-reveal className="relative">
    <Link
      href={`/books/${l.id}`}
      className="group block rounded-[1.6rem] border border-line/80 bg-[#fffef9] p-2.5 shadow-[var(--shadow-soft)] transition-[box-shadow,transform] duration-500 ease-[var(--ease-out-expo)] hover:-translate-y-1 hover:shadow-[var(--shadow-lift)]"
    >
      <div className={clsx("relative rounded-[1.2rem] px-[16%] pb-[13%] pt-[15%]", stage)}>
        <div className="transition-transform duration-700 ease-[var(--ease-out-expo)] group-hover:-translate-y-1 group-hover:rotate-[-1.5deg]">
          <Cover id={l.id} title={l.title} author={l.author} photo={l.photos[0]} isbn={l.isbn} />
        </div>
        {l.verifiedCondition && (
          <span className="absolute right-2.5 top-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[0.65rem] font-medium">{l.verifiedCondition}/10</span>
        )}
      </div>
      <div className="px-2 pb-2 pt-3.5">
        <p className="truncate font-medium leading-snug">{l.title}</p>
        <p className="truncate text-[0.8rem] text-mute">{l.author}</p>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-[0.92rem]">
          {canBuy ? <span className="font-semibold">{inr(l.price)}</span> : <span className="font-semibold">{inr(l.rentalFee)}</span>}
          {saving && (
            <>
              <span className="text-[0.78rem] text-mute line-through" aria-label={`Cover price ${inr(l.originalPrice)}`}>
                {inr(l.originalPrice)}
              </span>
              <span className="text-[0.78rem] font-semibold text-moss">{saving}% off</span>
            </>
          )}
          {!canBuy && <span className="text-mute">/ {l.rentalDays} days</span>}
        </p>
        <p className="text-[0.78rem] text-mute">
          {canBuy && canRent ? `or rent for ${inr(l.rentalFee)}` : !canBuy && l.originalPrice ? `${inr(l.originalPrice)} to buy new` : "\u00a0"}
        </p>
        <div className="mt-2 flex flex-wrap gap-1">
          {/* True for every listing: each one is a single physical copy. */}
          <Tag tone="green">✓ Only 1 copy</Tag>
          {canRent && <Tag tone="honey">Rent</Tag>}
          <Tag>{(l.verifiedCondition ?? 0) >= 9 ? "Like new" : "Used"}</Tag>
        </div>
      </div>
    </Link>
    <SaveButton id={l.id} title={l.title} variant="icon" className="absolute left-5 top-5 z-10" />
    </div>
  );
}
