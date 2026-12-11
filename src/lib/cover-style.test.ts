import { describe, expect, it } from "vitest";
import { COVER_PALETTES, coverStyle, hash } from "./cover-style";

describe("coverStyle", () => {
  it("is deterministic, so a book always gets the same cover", () => {
    expect(coverStyle("abc")).toEqual(coverStyle("abc"));
    expect(hash("abc")).toBe(hash("abc"));
  });
  it("always picks a palette from the brand set", () => {
    for (const id of ["a", "b", "c", "b00c0000-0000-4000-8000-000000000001"]) {
      expect(COVER_PALETTES).toContain(coverStyle(id).palette);
    }
  });
});
