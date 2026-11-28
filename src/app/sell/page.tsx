import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/Reveal";
import { ButtonLink } from "@/components/ui";
import { ArrowIcon, CameraIcon, ShieldIcon, TruckIcon } from "@/components/Icons";
import { getSettings } from "@/lib/data";
import { inr } from "@/lib/pricing";

export const metadata: Metadata = { title: "Sell your books" };

export default async function SellLanding() {
  const s = await getSettings();
  const keep = Math.round((1 - s.sellerCommissionRate) * 100);
  const example = 300;

  return (
    <>
      <section className="shell grid items-end gap-12 pb-20 pt-36 md:grid-cols-[1.2fr_1fr] md:pt-44">
        <div>
          <p className="eyebrow mb-5">Sell on Book Bee</p>
          <h1 className="display text-[clamp(3rem,8vw,7rem)]">
            Clear the shelf.
            <br />
            <span className="italic text-honey-deep">Keep the story going.</span>
          </h1>
        </div>
        <div className="max-w-md pb-3">
          <p className="text-[1.08rem] leading-relaxed text-ink-soft">
            List it in a few minutes. We collect it from you, verify it, photograph-check it and deliver it to its next reader. You never have to meet a
            stranger or argue about a price in DMs.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/sell/new">
              Start a listing <ArrowIcon width={16} height={16} />
            </ButtonLink>
            <ButtonLink href="/sell/listings" variant="secondary">
              My listings
            </ButtonLink>
          </div>
        </div>
      </section>

      <Reveal className="shell grid gap-5 md:grid-cols-3">
        {[
          [CameraIcon, "Photograph & price", "A few honest photos, the condition out of 10, and what you'd like for it. Choose buy, rent or both."],
          [TruckIcon, "We pick it up", "After you submit, Book Bee schedules a pickup so the team can inspect the physical copy."],
          [ShieldIcon, "Verified, then live", "We score the condition and check the price is fair. If something's off, we tell you exactly what to change."],
        ].map(([Icon, t, d]) => {
          const I = Icon as typeof CameraIcon;
          return (
            <div key={t as string} data-reveal className="card p-8">
              <I width={28} height={28} className="text-honey-deep" />
              <h2 className="mt-6 text-xl font-medium">{t as string}</h2>
              <p className="mt-2 leading-relaxed text-ink-soft">{d as string}</p>
            </div>
          );
        })}
      </Reveal>

      <section className="shell mt-28 grid items-center gap-12 rounded-[2.5rem] bg-mint px-8 py-16 text-ink md:grid-cols-2 md:px-16">
        <div>
          <p className="eyebrow mb-4 !text-moss">What you earn</p>
          <h2 className="display text-[clamp(2.2rem,4.6vw,3.8rem)]">You keep about {keep}% of every sale.</h2>
          <p className="mt-5 max-w-md leading-relaxed text-ink-soft">
            Book Bee&rsquo;s share covers verification, pickup, packaging, delivery and handling returns. The rate is shown before you submit, and you see
            your payout on every listing.
          </p>
        </div>
        <div className="panel bg-white/80 p-8">
          <dl className="space-y-4 text-[0.95rem]">
            <div className="flex justify-between">
              <dt className="text-ink-soft">You list a book at</dt>
              <dd>{inr(example)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-soft">Book Bee service ({Math.round(s.sellerCommissionRate * 100)}%)</dt>
              <dd>− {inr(example * s.sellerCommissionRate)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-4 text-lg font-medium">
              <dt>You receive</dt>
              <dd>{inr(example * (1 - s.sellerCommissionRate))}</dd>
            </div>
          </dl>
          <p className="mt-6 text-xs text-mute">Commission rates are still being finalised and may change before launch.</p>
        </div>
      </section>

      <p className="shell mt-16 text-center text-sm text-mute">
        Questions about pickups or payouts? <Link href="/how-it-works" className="underline underline-offset-4">Read how it works</Link>.
      </p>
    </>
  );
}
