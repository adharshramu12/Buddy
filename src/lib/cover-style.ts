/** Typographic "house edition" covers in the mood board's pastels, derived deterministically from a listing id. */
export const COVER_PALETTES = [
  { bg: "#fcefa8", fg: "#2f2e2b", accent: "#c89a1f" }, // butter
  { bg: "#e2f0da", fg: "#2f2e2b", accent: "#4e7b47" }, // mint
  { bg: "#f6dfca", fg: "#3a2e26", accent: "#c2603f" }, // peach
  { bg: "#fffdf5", fg: "#2f2e2b", accent: "#f2c94c" }, // paper
  { bg: "#8dc07e", fg: "#fffdf5", accent: "#fcefa8" }, // sage
  { bg: "#f4d7cf", fg: "#3a2e26", accent: "#c89a1f" }, // blush
  { bg: "#f2c94c", fg: "#2f2e2b", accent: "#fffdf5" }, // honey
  { bg: "#3b3a35", fg: "#fcefa8", accent: "#f2c94c" }, // charcoal, used sparingly
] as const;

export type CoverLayout = "classic" | "band" | "ink";
const LAYOUTS: CoverLayout[] = ["classic", "band", "ink"];

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function coverStyle(seed: string) {
  const h = hash(seed);
  return { palette: COVER_PALETTES[h % COVER_PALETTES.length], layout: LAYOUTS[(h >>> 4) % LAYOUTS.length] };
}
