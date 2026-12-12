import { describe, expect, it } from "vitest";
import { PHOTO_SLOTS, addressSchema, cartLinesSchema, firstError, houseStockSchema, listingSchema, placeOrderSchema, reportSchema, reviewSchema, ticketReplySchema, ticketSchema } from "./validation";
import { isServiceablePin } from "./site";

const uid = "6f1c2a9e-1b2c-4d5e-8f90-123456789abc";
const pathFor = (i: number) => `${uid}/00000000-0000-4000-8000-${String(i).padStart(12, "0")}.webp`;
const photos = PHOTO_SLOTS.map((s, i) => ({ slot: s.key, path: pathFor(i) }));
const report = {
  pages_complete: true,
  torn_pages: "none",
  writing: "some",
  binding: "tight",
  cover: "worn",
  water_damage: false,
  stains_or_smell: false,
  honesty_confirmed: true,
};
const base = {
  title: "The Hobbit",
  author: "J. R. R. Tolkien",
  isbn: "9780261102217",
  category: "fantasy",
  description: "",
  mode: "buy" as const,
  price: 250,
  rentalFee: null,
  rentalDays: null,
  deposit: null,
  condition: 8,
  conditionNotes: "",
  conditionReport: report,
  photos,
  originalPrice: 499,
};

describe("listingSchema", () => {
  it("accepts a valid buy listing", () => {
    expect(listingSchema.safeParse(base).success).toBe(true);
  });

  it("requires rental fee, days and a deposit when renting", () => {
    const r = listingSchema.safeParse({ ...base, mode: "rent", price: null });
    expect(r.success).toBe(false);
    if (!r.success) expect(firstError(r.error)).toMatch(/rental fee/i);
  });

  it("needs the cover price, and no used copy can cost more than it", () => {
    const missing = listingSchema.safeParse({ ...base, originalPrice: null });
    expect(missing.success).toBe(false);
    if (!missing.success) expect(firstError(missing.error)).toMatch(/cover price/i);
    const over = listingSchema.safeParse({ ...base, price: 600 });
    expect(over.success).toBe(false);
    if (!over.success) expect(firstError(over.error)).toMatch(/more than its cover price/i);
  });

  it("rejects rentals shorter than 3 days", () => {
    const r = listingSchema.safeParse({ ...base, mode: "rent", price: null, rentalFee: 50, rentalDays: 2, deposit: 100 });
    expect(r.success).toBe(false);
  });

  it("rejects bad ISBNs, conditions outside 1–10, and missing photos", () => {
    expect(listingSchema.safeParse({ ...base, isbn: "abc" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, condition: 11 }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, photos: [] }).success).toBe(false);
  });

  it("requires all 10 guided photos, one per spot, in the seller's private folder", () => {
    expect(listingSchema.safeParse({ ...base, photos: photos.slice(0, 9) }).success).toBe(false);
    const dupe = photos.map((p) => ({ ...p, slot: "front" }));
    expect(listingSchema.safeParse({ ...base, photos: dupe }).success).toBe(false);
    const publicUrl = photos.map((p, i) => (i === 0 ? { ...p, path: "https://evil.example/x.jpg" } : p));
    expect(listingSchema.safeParse({ ...base, photos: publicUrl }).success).toBe(false);
    const traversal = photos.map((p, i) => (i === 0 ? { ...p, path: `${uid}/../other/x.jpg` } : p));
    expect(listingSchema.safeParse({ ...base, photos: traversal }).success).toBe(false);
  });

  it("requires a complete, confirmed condition declaration and refuses missing pages", () => {
    expect(listingSchema.safeParse({ ...base, conditionReport: { ...report, honesty_confirmed: false } }).success).toBe(false);
    const r = listingSchema.safeParse({ ...base, conditionReport: { ...report, pages_complete: false } });
    expect(r.success).toBe(false);
    if (!r.success) expect(firstError(r.error)).toMatch(/missing pages/i);
    const { torn_pages: _omit, ...partial } = report;
    void _omit;
    expect(listingSchema.safeParse({ ...base, conditionReport: partial }).success).toBe(false);
  });

  it("lets staff add house stock with 4 to 10 photos and an optional cost", () => {
    const stock = { ...base, photos: photos.slice(0, 4), cost: 120, acquiredFrom: "Book fair", notes: "" };
    expect(houseStockSchema.safeParse(stock).success).toBe(true);
    expect(houseStockSchema.safeParse({ ...stock, photos: photos.slice(0, 3) }).success).toBe(false);
    expect(houseStockSchema.safeParse({ ...stock, cost: -5 }).success).toBe(false);
  });

  it("rejects fractional or absurd prices", () => {
    expect(listingSchema.safeParse({ ...base, price: 99.5 }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, price: 10_000_000 }).success).toBe(false);
  });
});

describe("addressSchema", () => {
  const addr = { recipient: "Sai", phone: "+91 98765 43210", line1: "12 MG Road", pincode: "520010" };
  it("normalises an Indian mobile number", () => {
    const r = addressSchema.parse(addr);
    expect(r.phone).toBe("9876543210");
    expect(r.city).toBe("Vijayawada");
    expect(r.label).toBe("Home");
  });
  it("accepts trunk-dialled and +91 numbers but rejects non-mobile ones and bad PIN codes", () => {
    expect(addressSchema.parse({ ...addr, phone: "098765 43210" }).phone).toBe("9876543210");
    expect(addressSchema.parse({ ...addr, phone: "919876543210" }).phone).toBe("9876543210");
    expect(addressSchema.safeParse({ ...addr, phone: "5876543210" }).success).toBe(false); // mobiles start 6–9
    expect(addressSchema.safeParse({ ...addr, phone: "0866 247000" }).success).toBe(false); // short landline
    expect(addressSchema.safeParse({ ...addr, phone: "12345" }).success).toBe(false);
    expect(addressSchema.safeParse({ ...addr, phone: "1234598765432" }).success).toBe(false); // no silent trimming
    expect(addressSchema.safeParse({ ...addr, pincode: "052001" }).success).toBe(false);
  });

  it("only accepts PIN codes inside the delivery area", () => {
    expect(isServiceablePin("520010")).toBe(true); // Vijayawada
    expect(isServiceablePin("521108")).toBe(true); // Krishna district
    expect(isServiceablePin("500001")).toBe(false); // Hyderabad
    const r = addressSchema.safeParse({ ...addr, pincode: "560001" }); // Bengaluru
    expect(r.success).toBe(false);
    if (!r.success) expect(firstError(r.error)).toMatch(/only deliver/);
  });
});

describe("listing reports", () => {
  const listingId = "b00c0000-0000-4000-8000-000000000001";
  it("needs a known reason and keeps notes short", () => {
    expect(reportSchema.parse({ listingId, reason: "condition", note: "  " }).note).toBeNull();
    expect(reportSchema.safeParse({ listingId, reason: "spam" }).success).toBe(false);
    expect(reportSchema.safeParse({ listingId: "nope", reason: "other" }).success).toBe(false);
    expect(reportSchema.safeParse({ listingId, reason: "other", note: "x".repeat(501) }).success).toBe(false);
  });
});

describe("orders and reviews", () => {
  const line = { listingId: "b00c0000-0000-4000-8000-000000000001", kind: "buy" };
  it("refuses an empty bag and unknown kinds", () => {
    expect(cartLinesSchema.safeParse([]).success).toBe(false);
    expect(cartLinesSchema.safeParse([{ ...line, kind: "steal" }]).success).toBe(false);
  });
  it("refuses the same copy twice in one order", () => {
    expect(cartLinesSchema.safeParse([line, { ...line, kind: "rent" }]).success).toBe(false);
    expect(cartLinesSchema.safeParse([line, { ...line, listingId: "b00c0000-0000-4000-8000-000000000002" }]).success).toBe(true);
  });
  it("requires a real address id and a known payment method", () => {
    expect(placeOrderSchema.safeParse({ lines: [line], addressId: "nope", method: "cod" }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ lines: [line], addressId: line.listingId, method: "bitcoin" }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ lines: [line], addressId: line.listingId, method: "cod" }).success).toBe(true);
  });
  it("keeps ratings on the 1–10 scale", () => {
    const r = { orderItemId: line.listingId, sellerId: line.listingId, body: "" };
    expect(reviewSchema.safeParse({ ...r, rating: 0 }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...r, rating: 10 }).success).toBe(true);
  });
});

describe("support tickets", () => {
  const ok = { category: "not_as_described", subject: "Pages missing", description: "Pages 40 to 60 are missing from the copy." };
  it("accepts a complete request and normalises the phone", () => {
    const r = ticketSchema.safeParse({ ...ok, phone: "+91 98765 43210" });
    expect(r.success && r.data.phone).toBe("9876543210");
  });
  it("allows no phone", () => expect(ticketSchema.safeParse({ ...ok, phone: "" }).success).toBe(true));
  it("rejects an invalid phone", () => expect(ticketSchema.safeParse({ ...ok, phone: "12345" }).success).toBe(false));
  it("rejects unknown categories", () => expect(ticketSchema.safeParse({ ...ok, category: "hack" }).success).toBe(false));
  it("needs a real description", () => expect(ticketSchema.safeParse({ ...ok, description: "bad" }).success).toBe(false));
  it("caps reply length", () => expect(ticketReplySchema.safeParse({ ticketId: "8f1c2a3b-1d2e-4f50-9a6b-7c8d9e0f1a2b", body: "x".repeat(4001) }).success).toBe(false));
});