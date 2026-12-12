import { describe, expect, it } from "vitest";
import { arrivesBy, computeTotals, dueDate, freeDeliveryGap, inr } from "./pricing";

const settings = { deliveryFee: 40, freeDeliveryOver: 599, platformFeeRate: 0, sellerCommissionRate: 0.3 };

describe("computeTotals", () => {
  it("keeps deposits out of charges and adds them only to the total", () => {
    const t = computeTotals([{ kind: "rent", price: 249, rentalFee: 69, deposit: 150 }], settings);
    expect(t.rentalFees).toBe(69);
    expect(t.deposits).toBe(150);
    expect(t.charges).toBe(69 + 40); // fee + delivery, no deposit
    expect(t.total).toBe(69 + 40 + 150);
  });

  it("uses the purchase price for buys and ignores rental terms", () => {
    const t = computeTotals([{ kind: "buy", price: 249, rentalFee: 69, deposit: 150 }], settings);
    expect(t.purchase).toBe(249);
    expect(t.rentalFees).toBe(0);
    expect(t.deposits).toBe(0);
  });

  it("gives free delivery at the threshold, counting goods but not deposits", () => {
    const atThreshold = computeTotals([{ kind: "buy", price: 599, rentalFee: null, deposit: null }], settings);
    expect(atThreshold.delivery).toBe(0);
    // A big deposit must not unlock free delivery.
    const depositHeavy = computeTotals([{ kind: "rent", price: null, rentalFee: 100, deposit: 900 }], settings);
    expect(depositHeavy.delivery).toBe(40);
  });

  it("charges nothing for an empty bag", () => {
    expect(computeTotals([], settings).total).toBe(0);
  });

  it("applies the platform fee to purchases only", () => {
    const t = computeTotals(
      [
        { kind: "buy", price: 200, rentalFee: null, deposit: null },
        { kind: "rent", price: null, rentalFee: 100, deposit: 100 },
      ],
      { ...settings, platformFeeRate: 0.05 },
    );
    expect(t.platformFee).toBe(10);
  });
});

describe("helpers", () => {
  it("formats rupees in the Indian style", () => {
    expect(inr(125000)).toBe("₹1,25,000");
    expect(inr(null)).toBe("—");
  });
  it("computes due dates across month ends", () => {
    expect(dueDate(new Date("2026-01-25T10:00:00Z"), 14).toISOString().slice(0, 10)).toBe("2026-02-08");
  });
});

describe("buying nudges", () => {
  it("says how much more unlocks free delivery, ignoring deposits", () => {
    expect(freeDeliveryGap([], settings)).toBe(0);
    expect(freeDeliveryGap([{ kind: "buy", price: 449, rentalFee: null, deposit: null }], settings)).toBe(150);
    expect(freeDeliveryGap([{ kind: "rent", price: null, rentalFee: 69, deposit: 500 }], settings)).toBe(530);
    expect(freeDeliveryGap([{ kind: "buy", price: 599, rentalFee: null, deposit: null }], settings)).toBe(0);
  });
  it("promises the later of the 2-3 delivery days, in Vijayawada time", () => {
    // 11 Dec 2026 20:00 UTC is already 12 Dec in India, so 3 days later is Tue 15 Dec.
    expect(arrivesBy(new Date("2026-12-11T20:00:00Z"))).toMatch(/Tue.*15.*Dec/);
  });
});
