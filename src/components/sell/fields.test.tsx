// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NO_SIGNALS, type PriceSignals } from "@/lib/price-guide";
import { PricingFields, type PricingValue } from "./fields";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Harness({ start, signals = NO_SIGNALS, condition = 8 }: { start: Partial<PricingValue>; signals?: PriceSignals | null; condition?: number }) {
  const [v, setV] = useState<PricingValue>({ mode: "both", price: "", rentalFee: "", rentalDays: "14", deposit: "", originalPrice: "", ...start });
  return <PricingFields v={v} set={(p) => setV((cur) => ({ ...cur, ...p }))} commission={0.3} condition={condition} signals={signals} />;
}

const input = (label: string) => [...host.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label))!.querySelector("input")!;

describe("PricingFields price guide", () => {
  it("asks for the cover price before suggesting anything", () => {
    act(() => root.render(<Harness start={{}} />));
    expect(host.textContent).toContain("Enter the cover price and Book Bee suggests");
    expect(host.textContent).not.toContain("Use these prices");
  });

  it("suggests prices from the cover price and fills them in", () => {
    act(() => root.render(<Harness start={{ originalPrice: "500" }} />));
    expect(host.textContent).toContain("Book Bee price guide");
    expect(host.textContent).toContain("₹279"); // 500 × 0.55 for 8/10 = 275, shown as a friendly ₹279
    const use = [...host.querySelectorAll("button")].find((b) => b.textContent === "Use these prices")!;
    act(() => use.click());
    expect(input("Selling price").value).toBe("279");
    expect(Number(input("Rental fee").value)).toBeGreaterThan(0);
    expect(Number(input("Refundable deposit").value) % 50).toBe(0);
    expect(host.textContent).toContain("✓ Fair for this condition");
  });

  it("warns when the price is above the guide or the cover price", () => {
    act(() => root.render(<Harness start={{ originalPrice: "500", price: "470", mode: "buy" }} />));
    expect(host.textContent).toContain("Above the guide");
    act(() => root.render(<Harness key="2" start={{ originalPrice: "500", price: "650", mode: "buy" }} />));
    expect(host.textContent).toContain("More than the cover price");
  });

  it("shows live demand", () => {
    act(() => root.render(<Harness start={{ originalPrice: "500" }} signals={{ ...NO_SIGNALS, inCarts: 4 }} />));
    expect(host.textContent).toContain("High demand");
    act(() => root.render(<Harness key="loading" start={{ originalPrice: "500" }} signals={null} />));
    expect(host.textContent).toContain("Checking demand…");
  });
});
