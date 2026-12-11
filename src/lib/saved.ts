"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/** "Save for later": listing ids only, kept on this device. Works for guests too. Prices are always read fresh. */
interface SavedState {
  ids: string[];
  toggle: (id: string) => boolean;
  remove: (id: string) => void;
}

export const MAX_SAVED = 60;

export const useSaved = create<SavedState>()(
  persist(
    (set, get) => ({
      ids: [],
      toggle: (id) => {
        const has = get().ids.includes(id);
        set({ ids: has ? get().ids.filter((x) => x !== id) : [id, ...get().ids].slice(0, MAX_SAVED) });
        return !has;
      },
      remove: (id) => set((s) => ({ ids: s.ids.filter((x) => x !== id) })),
    }),
    { name: "bookbee-saved" },
  ),
);