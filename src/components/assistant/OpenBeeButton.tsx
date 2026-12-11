"use client";

import { BeeGlyph } from "./BeeGlyph";

/** Opens the floating Bee assistant from anywhere on the page. */
export function OpenBeeButton({ label = "Chat with Bee" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("bee:open"))}
      className="inline-flex h-11 items-center gap-2 rounded-full border border-dashed border-honey-deep/70 bg-butter px-5 text-sm font-medium hover:bg-honey/60"
    >
      <BeeGlyph className="h-6 w-6" /> {label}
    </button>
  );
}
