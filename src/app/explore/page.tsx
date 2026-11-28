import type { Metadata } from "next";
import { Suspense } from "react";
import { BookCard } from "@/components/BookCard";
import { Filters } from "@/components/explore/Filters";
import { PageHeader } from "@/components/ui";
import { getCategories, getListings } from "@/lib/data";
import type { ListingFilters } from "@/lib/types";

export const metadata: Metadata = { title: "Explore" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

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
  const [categories, listings] = await Promise.all([getCategories(), getListings(filters)]);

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
          {listings.length} {listings.length === 1 ? "book" : "books"}
          {filters.q ? ` for “${filters.q}”` : ""}
        </p>

        {listings.length ? (
          <div className="grid grid-cols-2 gap-x-5 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
            {listings.map((l) => (
              <BookCard key={l.id} l={l} />
            ))}
          </div>
        ) : (
          <div className="dashed rounded-3xl py-24 text-center">
            <p className="display text-3xl">Nothing on this shelf yet.</p>
            <p className="mt-3 text-ink-soft">Try a wider filter, or check back soon. New books are verified every day.</p>
          </div>
        )}
      </div>
    </>
  );
}
