import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps paths on this site", () => {
    expect(safeNext("/sell/new")).toBe("/sell/new");
    expect(safeNext("/explore?q=hobbit#top")).toBe("/explore?q=hobbit#top");
  });
  it("refuses anything that leaves the site", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "evil.example", "javascript:alert(1)", "", null, undefined, 42]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
  it("uses the fallback given", () => {
    expect(safeNext("//evil.example", "/explore")).toBe("/explore");
  });
});
