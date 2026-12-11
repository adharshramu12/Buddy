import { describe, expect, it } from "vitest";
import { openLibraryCover } from "./Cover";

describe("openLibraryCover", () => {
  it("builds a cover URL for valid 10/13-digit ISBNs, ignoring dashes", () => {
    expect(openLibraryCover("978-0-261-10221-7")).toBe("https://covers.openlibrary.org/b/isbn/9780261102217-L.jpg?default=false");
    expect(openLibraryCover("0261102214", "M")).toBe("https://covers.openlibrary.org/b/isbn/0261102214-M.jpg?default=false");
    expect(openLibraryCover("026110221X")).toContain("026110221X");
  });
  it("returns null for missing or malformed ISBNs", () => {
    expect(openLibraryCover(null)).toBeNull();
    expect(openLibraryCover("12345")).toBeNull();
    expect(openLibraryCover("")).toBeNull();
  });
});
