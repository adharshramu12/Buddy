"use client";

import { useEffect, useState } from "react";
import { getPriceSignals } from "@/app/price-actions";
import type { PriceSignals } from "@/lib/price-guide";

/**
 * Live demand for the book being priced. Null while loading; the guide still shows
 * condition-based numbers meanwhile, and "no signals" if the lookup fails.
 */
export function usePriceSignals(book: { isbn?: string | null; title?: string; author?: string; category?: string; exclude?: string | null }, enabled = true) {
  const [signals, setSignals] = useState<PriceSignals | null>(null);
  const key = JSON.stringify([book.isbn ?? "", book.title ?? "", book.author ?? "", book.category ?? "", book.exclude ?? null, enabled]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const [isbn, title, author, category, exclude] = JSON.parse(key) as [string, string, string, string, string | null];
    const t = setTimeout(() => {
      getPriceSignals({ isbn, title, author, category, exclude })
        .then((s) => live && setSignals(s))
        .catch(() => live && setSignals({ activeCopies: 0, inCarts: 0, sold90d: 0, categorySold90d: 0, categoryActive: 0, categoryRatio: null }));
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, enabled]);

  return signals;
}
