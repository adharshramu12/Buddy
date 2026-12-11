import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BookCard } from "@/components/BookCard";
import { Filters } from "@/components/explore/Filters";
import { PageHeader } from "@/components/ui";
import { getCategories, getListings } from "@/lib/data";
import type { ListingFilters } from "@/lib/types";

export const metadata: Metadata = { title: "Explore" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PAGE = 24;

export default async function Explore({ searchParams }: PageProps<"/explore">) {
  const sp = await searchParams;
  const mode = first(sp.mode);
  const sort = first(sp.sort);
  const filters: ListingFilters = {
    q: first(sp.q)?.slice(0, 80),
    group: first(sp.group),
    category: first(sp.category),
    seller: first(sp.seller),
    mode: mode === "buy" || mode === "rent" ? mode : undefined,
    minCondition: Number(first(sp.condition)) || undefined,
    maxPrice: Number(first(sp.max)) || undefined,
    sort: sort === "price-asc" || sort === "price-desc" || sort === "condition" ? sort : "new",
  };
  const page = Math.min(20, Math.max(1, Number(first(sp.page)) || 1));
  // Ask for one extra row to know whether a "Load more" is needed.
  const [categories, rows] = await Promise.all([getCategories(), getListings(filters, PAGE * page + 1)]);
  const hasMore = rows.length > PAGE * page;
  const listings = rows.slice(0, PAGE * page);
  const moreHref = `/explore?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, first(v) ?? ""])), page: String(page + 1) }).toString()}`;

  const heading = filters.mode === "rent" ? "Rent a book." : filters.mode === "buy" ? "Buy a book." : filters.group ? `${filters.group}.` : "Every book on the shelf.";

  return (
    <>
      <PageHeader eyebrow="Explore" title={heading}>
        Every listing below has been verified by the Book Bee team. Condition scores are ours, out of 10.
      </PageHeader>

      <div className="shell">
        <Suspense>
          <Filters categories={categories} />
        </Suspense>

        <p className="mb-8 mt-10 text-sm text-mute">
          {hasMore ? `Showing ${listings.length}+` : listings.length} {listings.length === 1 ? "book" : "books"}
          {filters.q ? ` for “${filters.q}”` : ""}
        </p>

        {listings.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-5 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
            {listings.map((l) => (
              <BookCard key={l.id} l={l} />
            ))}
          </div>
        ) : null}
        {hasMore && (
          <div className="mt-16 text-center">
            <Link href={moreHref} scroll={false} className="inline-flex h-12 items-center rounded-full border border-honey/70 bg-white px-8 text-sm font-medium hover:border-honey-deep">
              Load more books
            </Link>
          </div>
        )}
        {listings.length === 0 && (
          <div className="dashed rounded-3xl py-24 text-center">
            <p className="display text-3xl">Nothing on this shelf yet.</p>
            <p className="mt-3 text-ink-soft">Try a wider filter, or check back soon. New books are verified every day.</p>
          </div>
        )}
      </div>
    </>
  );
}
