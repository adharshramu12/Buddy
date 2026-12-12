import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { recordView } from "@/lib/upstash";
import { Cover } from "@/components/Cover";
import { BookCard } from "@/components/BookCard";
import { PurchasePanel } from "@/components/book/PurchasePanel";
import { ReportListing } from "@/components/book/ReportListing";
import { SaveButton } from "@/components/SaveButton";
import { ConditionMeter } from "@/components/ui";
import { ShieldIcon, StarIcon, TruckIcon, ReturnIcon } from "@/components/Icons";
import { getListing, getListings } from "@/lib/data";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/pricing";
import { SITE_URL } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/books/[id]">): Promise<Metadata> {
  const l = await getListing((await params).id);
  if (!l) return { title: "Book" };
  const price = l.mode === "rent" ? `Rent for ₹${l.rentalFee}` : `₹${l.price}`;
  const description = `${l.title} by ${l.author}. Pre-loved, verified ${l.verifiedCondition ?? "—"}/10 by Book Bee. ${price}. Delivered in Vijayawada.`;
  return {
    title: `${l.title} by ${l.author}`,
    description,
    alternates: { canonical: `/books/${l.id}` },
    openGraph: { title: `${l.title} — ${price} on Book Bee`, description, type: "website", images: l.photos[0] ? [l.photos[0]] : undefined },
  };
}

/** schema.org Book + Offer so search engines can show price and availability. */
function BookJsonLd({ l }: { l: NonNullable<Awaited<ReturnType<typeof getListing>>> }) {
  const offers = [
    l.mode !== "rent" && l.price !== null
      ? { "@type": "Offer", price: l.price, priceCurrency: "INR", itemCondition: "https://schema.org/UsedCondition", availability: l.status === "available" ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" }
      : null,
    l.mode !== "buy" && l.rentalFee !== null
      ? { "@type": "Offer", name: `Rent for ${l.rentalDays} days`, price: l.rentalFee, priceCurrency: "INR", businessFunction: "http://purl.org/goodrelations/v1#LeaseOut", itemCondition: "https://schema.org/UsedCondition" }
      : null,
  ].filter(Boolean);
  const data = {
    "@context": "https://schema.org",
    "@type": ["Book", "Product"],
    name: l.title,
    author: { "@type": "Person", name: l.author },
    ...(l.isbn ? { isbn: l.isbn } : {}),
    genre: l.categoryName,
    description: l.description || undefined,
    image: l.photos[0] ? new URL(l.photos[0], SITE_URL).href : undefined, // photos are served from /api/photos/…
    offers,
  };
  // JSON.stringify output is safe in a script tag once "<" is escaped.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export default async function BookPage({ params }: PageProps<"/books/[id]">) {
  const { id } = await params;
  // All three in parallel; the catalogue list is the same cached read the home and explore pages use.
  const [l, { user, supabase }, catalogue] = await Promise.all([getListing(id), getSessionUser(), getListings({}, 500)]);
  if (!l) notFound();
  after(() => recordView(l.id)); // trending signal, recorded after the response is sent

  const others = catalogue.filter((x) => x.id !== l.id);
  const sameShelf = others.filter((x) => x.categorySlug === l.categorySlug);
  const fallbackRelated = (sameShelf.length ? sameShelf : others.filter((x) => x.categoryGroup === l.categoryGroup)).slice(0, 4);

  return (
    <>
      <BookJsonLd l={l} />
      <div className="shell pt-24 md:pt-28">
        <nav className="mb-8 text-sm text-mute">
          <Link href="/explore" className="hover:text-ink">
            Explore
          </Link>{" "}
          /{" "}
          <Link href={`/explore?group=${encodeURIComponent(l.categoryGroup)}`} className="hover:text-ink">
            {l.categoryGroup}
          </Link>{" "}
          / <span className="text-ink-soft">{l.categoryName}</span>
        </nav>

        <div className="grid gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-20">
          {/* ---------------------------------------- stage */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div className="relative grid place-items-center overflow-hidden rounded-[2.25rem] border-[1.6px] border-dashed border-honey/70 bg-cream px-10 py-16 md:py-24">
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-butter/50 to-transparent" />
              <div className="relative w-[58%] max-w-[300px] [perspective:1200px]">
                <div className="transition-transform duration-700 hover:[transform:rotateY(-14deg)_rotateX(4deg)]">
                  <Cover id={l.id} title={l.title} author={l.author} isbn={l.isbn} size="lg" />
                </div>
              </div>
            </div>
            {l.photos.length > 0 && (
              <div className="mt-4">
                <p className="eyebrow mb-3">Photos of this copy</p>
                <div className="grid grid-cols-4 gap-3">
                  {l.photos.map((src, i) => (
                    <a key={src} href={src} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-xl bg-cream">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={`${l.title}, photo ${i + 1}`} className="h-full w-full object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ---------------------------------------- details */}
          <div>
            <p className="eyebrow mb-3">{l.categoryName}</p>
            <h1 className="display text-[clamp(2.6rem,5vw,4.2rem)]">{l.title}</h1>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-lg text-ink-soft">by {l.author}</p>
              <SaveButton id={l.id} title={l.title} />
            </div>

            <div className="mt-8">
              <PurchasePanel l={l} signedIn={!supabase || !!user} />
            </div>

            <section className="mt-10 space-y-5">
              <div className="flex items-center gap-2 text-sm font-medium text-moss">
                <ShieldIcon width={18} height={18} /> Verified by Book Bee
              </div>
              <ConditionMeter value={l.verifiedCondition} />
              <div className="flex items-baseline justify-between text-sm text-mute">
                <span>Seller said</span>
                <span>{l.sellerCondition}/10</span>
              </div>
              {l.conditionNotes && <p className="rounded-2xl bg-cream/70 p-4 text-sm leading-relaxed text-ink-soft">“{l.conditionNotes}”</p>}
            </section>

            {l.description && (
              <section className="mt-10">
                <h2 className="eyebrow mb-3">About this copy</h2>
                <p className="text-[1.02rem] leading-relaxed text-ink-soft">{l.description}</p>
                {l.isbn && <p className="mt-3 text-xs text-mute">ISBN {l.isbn}</p>}
              </section>
            )}

            <Link href={`/sellers/${l.seller.id}`} className="card mt-10 flex items-center gap-4 p-5 transition hover:border-ink/20">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-butter font-serif text-lg">{l.seller.name.charAt(0)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{l.seller.name}</p>
                <p className="truncate text-sm text-mute">
                  {l.seller.city} · on Book Bee since {fmtDate(l.seller.joined)}
                </p>
              </div>
              <div className="text-right">
                <p className="flex items-center gap-1 font-medium">
                  <StarIcon width={14} height={14} className="text-honey" />
                  {l.seller.rating ? l.seller.rating.toFixed(1) : "New"}
                  {l.seller.rating ? <span className="text-sm text-mute">/10</span> : null}
                </p>
                <p className="text-xs text-mute">{l.seller.reviewCount} {l.seller.reviewCount === 1 ? "review" : "reviews"}</p>
              </div>
            </Link>

            <section className="mt-10 grid gap-5 border-t border-line pt-10 sm:grid-cols-3">
              {[
                [TruckIcon, "Delivered by us", "Book Bee collects it from the seller and delivers in 2–3 days. You never deal with the seller, and they never see your details."],
                [ShieldIcon, "Inspected", "Condition, photos and price checked before it went live."],
                [ReturnIcon, "Easy rental returns", "We collect from your door, inspect, and refund your deposit."],
              ].map(([Icon, t, d]) => {
                const I = Icon as typeof TruckIcon;
                return (
                  <div key={t as string}>
                    <I className="text-honey-deep" />
                    <p className="mt-3 text-sm font-medium">{t as string}</p>
                    <p className="mt-1 text-sm leading-relaxed text-mute">{d as string}</p>
                  </div>
                );
              })}
            </section>

            <div className="mt-10 border-t border-line pt-6">
              <ReportListing listingId={l.id} signedIn={!!user} />
            </div>
          </div>
        </div>
      </div>

      {fallbackRelated.length > 0 && (
        <section className="shell mt-32">
          <h2 className="display mb-10 text-4xl">From the same shelf</h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-4">
            {fallbackRelated.map((x) => (
              <BookCard key={x.id} l={x} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
