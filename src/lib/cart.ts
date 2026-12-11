"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartKind, ListingMode } from "./types";

export interface CartLine {
  listingId: string;
  kind: CartKind;
  mode: ListingMode;
  title: string;
  author: string;
  price: number | null;
  rentalFee: number | null;
  rentalDays: number | null;
  deposit: number | null;
  condition: number | null;
  photo: string | null;
  isbn?: string | null;
}

interface CartState {
  lines: CartLine[];
  /** Each listing is one physical copy, so it can sit in the cart once — as a buy or a rent. */
  add: (line: CartLine) => void;
  setKind: (listingId: string, kind: CartKind) => void;
  remove: (listingId: string) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (line) => set((s) => ({ lines: [...s.lines.filter((l) => l.listingId !== line.listingId), line] })),
      setKind: (id, kind) => set((s) => ({ lines: s.lines.map((l) => (l.listingId === id ? { ...l, kind } : l)) })),
      remove: (id) => set((s) => ({ lines: s.lines.filter((l) => l.listingId !== id) })),
      clear: () => set({ lines: [] }),
    }),
    { name: "bookbee-cart" },
  ),
);
