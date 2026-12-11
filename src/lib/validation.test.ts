import { describe, expect, it } from "vitest";
import { addressSchema, cartLinesSchema, firstError, listingSchema, placeOrderSchema, reportSchema, reviewSchema } from "./validation";
import { isServiceablePin } from "./site";

const photo = "https://x.supabase.co/storage/v1/object/public/listing-photos/u/1.jpg";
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
  photos: [photo],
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

  it("rejects rentals shorter than 3 days", () => {
    const r = listingSchema.safeParse({ ...base, mode: "rent", price: null, rentalFee: 50, rentalDays: 2, deposit: 100 });
    expect(r.success).toBe(false);
  });

  it("rejects bad ISBNs, conditions outside 1–10, and missing photos", () => {
    expect(listingSchema.safeParse({ ...base, isbn: "abc" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, condition: 11 }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, photos: [] }).success).toBe(false);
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
