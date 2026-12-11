"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getSavedListings } from "@/app/actions";
import { useSaved } from "@/lib/saved";
import type { Listing } from "@/lib/types";
import { BookCard } from "./BookCard";
import { ButtonLink } from "./ui";
import { CardSkeleton } from "./Skeleton";

const noop = () => () => {};

export function SavedList() {
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const ids = useSaved((s) => s.ids);
  const remove = useSaved((s) => s.remove);
  const [result, setResult] = useState<{ key: string; listings: Listing[]; goneCount: number } | null>(null);
  const key = ids.join(",");

  useEffect(() => {
    if (!hydrated || !key) return;
    let live = true;
    getSavedListings(key.split(",")).then((r) => {
      if (!live) return;
      setResult({ key, listings: r.listings, goneCount: r.gone.length });
      // Sold or rented out: drop it so the list stays honest.
      r.gone.forEach(remove);
    });
    return () => {
      live = false;
    };
  }, [hydrated, key, remove]);

  if (hydrated && !ids.length && !result?.goneCount)
    return (
      <div className="dashed rounded-[2rem] px-6 py-16 text-center">
        <p className="display text-3xl">Nothing saved yet.</p>
        <p className="mx-auto mt-3 max-w-sm text-ink-soft">Tap the heart on any book to keep it here. Saved books stay on this device, no account needed.</p>
        <ButtonLink href="/explore" className="mt-8">
          Explore books
        </ButtonLink>
      </div>
    );

  if (!hydrated || !result || (result.key !== key && ids.length))
    return (
      <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-4">
        {Array.from({ length: Math.min(Math.max(ids.length, 1), 8) }, (_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );

  return (
    <>
      {result.goneCount > 0 && (
        <p role="status" className="mb-8 rounded-2xl bg-cream/80 px-5 py-3 text-sm text-ink-soft">
          {result.goneCount === 1 ? "One saved book has" : `${result.goneCount} saved books have`} since been sold or rented out, so we removed{" "}
          {result.goneCount === 1 ? "it" : "them"}.
        </p>
      )}
      <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-4">
        {result.listings.map((l) => (
          <BookCard key={l.id} l={l} />
        ))}
      </div>
    </>
  );
}