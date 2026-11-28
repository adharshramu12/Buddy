import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookCard } from "@/components/BookCard";
import { StarIcon } from "@/components/Icons";
import { getListings, getSeller, getSellerReviews } from "@/lib/data";
import { fmtDate } from "@/lib/pricing";

export async function generateMetadata({ params }: PageProps<"/sellers/[id]">): Promise<Metadata> {
  const s = await getSeller((await params).id);
  return { title: s?.name ?? "Seller" };
}

export default async function SellerPage({ params }: PageProps<"/sellers/[id]">) {
  const { id } = await params;
  const seller = await getSeller(id);
  if (!seller) notFound();
  const [listings, reviews] = await Promise.all([getListings({ seller: id }), getSellerReviews(id)]);

  return (
    <>
      <section className="shell grid gap-10 pb-16 pt-36 md:grid-cols-[1fr_auto] md:items-end">
        <div className="flex items-center gap-6">
          <span className="grid h-24 w-24 shrink-0 place-items-center rounded-full bg-butter font-serif text-4xl">{seller.name.charAt(0)}</span>
          <div>
            <p className="eyebrow mb-2">Seller</p>
            <h1 className="display text-[clamp(2.4rem,5vw,4rem)]">{seller.name}</h1>
            <p className="mt-1 text-ink-soft">
              {seller.city} · since {fmtDate(seller.joined)}
            </p>
          </div>
        </div>
        <div className="flex gap-10">
          <Stat value={seller.rating ? seller.rating.toFixed(1) : "New"} label={seller.rating ? "out of 10" : "no ratings yet"} />
          <Stat value={String(seller.reviewCount)} label="reviews" />
          <Stat value={String(listings.length)} label="on the shelf" />
        </div>
      </section>

      <div className="shell">
        <p className="mb-12 max-w-xl rounded-2xl bg-cream/70 p-4 text-sm text-ink-soft">
          Seller ratings reflect how past readers felt about this seller. Every book is still verified by Book Bee before it goes live.
        </p>

        {listings.length > 0 && (
          <section>
            <h2 className="display mb-10 text-4xl">On the shelf</h2>
            <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-4">
              {listings.map((l) => (
                <BookCard key={l.id} l={l} />
              ))}
            </div>
          </section>
        )}

        <section className="mt-28">
          <h2 className="display mb-8 text-4xl">What readers say</h2>
          {reviews.length ? (
            <ul className="grid gap-4 md:grid-cols-2">
              {reviews.map((r) => (
                <li key={r.id} className="card p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 font-medium">
                      <StarIcon width={14} height={14} className="text-honey" /> {r.rating}/10
                    </span>
                    <span className="text-xs text-mute">{fmtDate(r.createdAt)}</span>
                  </div>
                  {r.body && <p className="mt-3 leading-relaxed text-ink-soft">“{r.body}”</p>}
                  <p className="mt-3 text-sm text-mute">— {r.reviewer}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-soft">No reviews yet.</p>
          )}
        </section>
      </div>
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="display text-4xl">{value}</p>
      <p className="text-xs text-mute">{label}</p>
    </div>
  );
}
