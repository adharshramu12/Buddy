import { describe, expect, it } from "vitest";
import { NO_SIGNALS, charm, demandOf, depositVerdict, feeVerdict, parseSignals, priceGuide, priceVerdict, savingVsCover } from "./price-guide";

describe("charm", () => {
  it("rounds to friendly retail prices", () => {
    expect(charm(152)).toBe(149);
    expect(charm(47)).toBe(44);
    expect(charm(10)).toBe(29);
  });
});

describe("priceGuide", () => {
  it("needs a cover price", () => {
    expect(priceGuide({ originalPrice: null, condition: 8 })).toBeNull();
    expect(priceGuide({ originalPrice: 5, condition: 8 })).toBeNull();
  });

  it("scales with condition and stays well under the cover price", () => {
    const good = priceGuide({ originalPrice: 500, condition: 9 })!;
    const worn = priceGuide({ originalPrice: 500, condition: 4 })!;
    expect(good.buy.suggested).toBeGreaterThan(worn.buy.suggested);
    expect(good.buy.suggested).toBe(299); // 500 × 0.60
    expect(good.buy.high).toBeLessThanOrEqual(400);
    expect(good.buy.low).toBeLessThanOrEqual(good.buy.suggested);
    expect(good.buy.high).toBeGreaterThanOrEqual(good.buy.suggested);
    for (const c of [1, 5, 10]) {
      const g = priceGuide({ originalPrice: 500, condition: c, signals: { ...NO_SIGNALS, inCarts: 9, sold90d: 9 } })!;
      expect(g.buy.high).toBeLessThanOrEqual(400);
    }
  });

  it("raises the price when demand is high and lowers it when copies pile up", () => {
    const steady = priceGuide({ originalPrice: 600, condition: 8 })!;
    const hot = priceGuide({ originalPrice: 600, condition: 8, signals: { ...NO_SIGNALS, inCarts: 3, sold90d: 1 } })!;
    const glut = priceGuide({ originalPrice: 600, condition: 8, signals: { ...NO_SIGNALS, activeCopies: 4 } })!;
    expect(hot.demand).toBe("high");
    expect(glut.demand).toBe("low");
    expect(hot.buy.suggested).toBeGreaterThan(steady.buy.suggested);
    expect(glut.buy.suggested).toBeLessThan(steady.buy.suggested);
    expect(hot.reasons.join(" ")).toMatch(/cart/);
  });

  it("leans towards what the category actually sells for", () => {
    const plain = priceGuide({ originalPrice: 400, condition: 7 })!;
    const cheapMarket = priceGuide({ originalPrice: 400, condition: 7, signals: { ...NO_SIGNALS, categoryRatio: 0.3 } })!;
    expect(cheapMarket.buy.suggested).toBeLessThan(plain.buy.suggested);
  });

  it("prices rentals below the sale price and grows the fee with the loan length", () => {
    const two = priceGuide({ originalPrice: 800, condition: 8, rentalDays: 14 })!;
    const term = priceGuide({ originalPrice: 800, condition: 8, rentalDays: 120 })!;
    expect(two.rent.fee).toBeLessThan(two.buy.suggested);
    expect(term.rent.fee).toBeGreaterThan(two.rent.fee);
    expect(two.rent.deposit % 50).toBe(0);
    expect(two.rent.deposit).toBeGreaterThanOrEqual(two.buy.suggested);
  });

  it("keeps cheap books sensible", () => {
    const g = priceGuide({ originalPrice: 60, condition: 3 })!;
    expect(g.buy.suggested).toBeLessThanOrEqual(60);
    expect(g.rent.fee).toBeLessThanOrEqual(60);
    expect(g.rent.deposit).toBeGreaterThanOrEqual(50);
  });
});

describe("verdicts", () => {
  const g = priceGuide({ originalPrice: 500, condition: 8 })!;
  it("flags prices", () => {
    expect(priceVerdict(g.buy.suggested, g)).toBe("fair");
    expect(priceVerdict(480, g)).toBe("high");
    expect(priceVerdict(550, g)).toBe("over_cover");
    expect(priceVerdict(60, g)).toBe("low");
    expect(priceVerdict(null, g)).toBeNull();
  });
  it("flags rental terms", () => {
    expect(feeVerdict(g.rent.fee, g)).toBe("fair");
    expect(feeVerdict(g.rent.fee * 3, g)).toBe("high");
    expect(depositVerdict(g.rent.deposit, g)).toBe("fair");
    expect(depositVerdict(20, g)).toBe("low");
  });
});

describe("helpers", () => {
  it("savingVsCover", () => {
    expect(savingVsCover(199, 499)).toBe(60);
    expect(savingVsCover(499, 499)).toBeNull();
    expect(savingVsCover(199, null)).toBeNull();
  });
  it("parseSignals tolerates junk", () => {
    expect(parseSignals(null)).toEqual(NO_SIGNALS);
    expect(parseSignals({ active_copies: "2", in_carts: -1, category_ratio: "0.45" })).toMatchObject({ activeCopies: 2, inCarts: 0, categoryRatio: 0.45 });
  });
  it("demandOf explains itself", () => {
    expect(demandOf(NO_SIGNALS).reasons).toContain("No other copy is listed right now");
  });
});
