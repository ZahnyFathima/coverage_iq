import { describe, expect, it } from "vitest";
import * as m from "@/lib/money";

const bands = [{ min_fils: 1_000_000, bonus_bp: 500 }, { min_fils: 2_500_000, bonus_bp: 1000 }, { min_fils: 5_000_000, bonus_bp: 1500 }];

describe("formatting and parsing", () => {
  it("formats English and Arabic", () => {
    expect(m.formatAED(2_750_000)).toBe("AED 27,500.00");
    expect(m.formatAED(2_750_000, { locale: "ar", digits: "arabic" })).toBe("٢٧٬٥٠٠٫٠٠ د.إ");
    expect(m.formatAED(2_750_000, { locale: "ar" })).toBe("27,500.00 د.إ");
    expect(m.formatAED(290_000, { short: true })).toBe("AED 2,900");
    expect(m.formatAED(290_050, { short: true })).toBe("AED 2,900.50");
    expect(m.formatAED(-5)).toBe("AED -0.05");
    expect(m.formatNumber(123_456_789_01)).toBe("123,456,789.01");
  });
  it("refuses fractional fils", () => expect(() => m.formatAED(10.5)).toThrow());
  it("parses what people type", () => {
    expect(m.parseAED("12,500")).toBe(1_250_000);
    expect(m.parseAED(" 0.1 ")).toBe(10);
    expect(m.parseAED("٢٬٠٠٠٫٥٠")).toBe(200_050);
    for (const bad of ["", "abc", "-5", "1.234", "1e5", "NaN"]) expect(m.parseAED(bad)).toBeNull();
  });
  it("formats rates", () => { expect(m.formatPct(500)).toBe("5%"); expect(m.formatPct(2174)).toBe("21.74%"); expect(m.formatPct(250)).toBe("2.5%"); });
});

describe("bonus and VAT", () => {
  it.each([[999_999, 0], [1_000_000, 500], [2_499_999, 500], [2_500_000, 1000], [5_000_000, 1500]])("band for %i fils", (a, bp) => expect(m.bonusRate(a, bands)).toBe(bp));
  it("rounds VAT half-up and bonus down", () => {
    expect(m.vatFor(2_500_000)).toBe(125_000);
    expect(m.vatFor(200_010)).toBe(10_001); // 10000.5
    expect(m.vatFor(200_009)).toBe(10_000);
    expect(m.bonusFor(1_000_019, 500)).toBe(50_000);
  });
});

describe("discounts", () => {
  it("prices Lovin Dubai with the volume discount", () => expect(m.priceWithDiscounts(180_000, [500], 1000)).toMatchObject({ charged: 171_000, discount: 9_000, capped: false }));
  it("adds then caps, never compounds", () => {
    expect(m.priceWithDiscounts(600_000, [300, 500, 500], 1000)).toEqual({ raw: 1300, applied: 1000, capped: true, charged: 540_000, discount: 60_000 });
    expect(m.priceWithDiscounts(600_000, [300, 500], 1000).charged).toBe(552_000);
  });
  it("floors the charge in the client's favour", () => expect(m.priceWithDiscounts(333, [500], 1000).charged).toBe(316)); // 316.35
});

describe("margin guardrail", () => {
  it("matches the rulebook", () => { expect(m.effectiveDiscountBp(1000, 1500)).toBe(2174); expect(m.withinCeiling(1000, 1500, 2500)).toBe(true); });
  it("allows exactly 25% and refuses anything over", () => { expect(m.withinCeiling(1000, 2000, 2500)).toBe(true); expect(m.withinCeiling(1000, 2001, 2500)).toBe(false); expect(m.withinCeiling(1500, 1500, 2500)).toBe(false); });
});

describe("nudges and suggestions", () => {
  it("rounds shortfalls up to AED 500 with a 2,000 minimum", () => {
    expect(m.suggestTopup(260_000)).toBe(300_000); expect(m.suggestTopup(140_000)).toBe(200_000); expect(m.suggestTopup(300_000)).toBe(300_000); expect(m.suggestTopup(300_001)).toBe(350_000);
  });
  it("works out tier gaps", () => {
    expect(m.tierGap(1_500_000, 1_210_000)).toBe(290_000); expect(m.nearTier(1_500_000, 1_210_000)).toBe(true); expect(m.nearTier(1_500_000, 1_199_999)).toBe(false);
    expect(m.nearTier(4_000_000, 3_400_000)).toBe(true); expect(m.nearTier(1_500_000, 1_500_000)).toBe(false);
  });
  it("shows what AED 15,290 buys", () => expect(m.whatBalanceBuys(1_529_000, { tier1: 480_000, business: 320_000, digital: 160_000 })[0]).toMatchObject({ tier1: 2, digital: 3 }));
  it("never exceeds the balance", () => {
    for (let a = 0; a < 3_000_000; a += 77_777) for (const x of m.whatBalanceBuys(a, { tier1: 480_000, business: 320_000, digital: 160_000 })) expect(x.cost).toBeLessThanOrEqual(a);
    expect(m.whatBalanceBuys(120_000, { tier1: 480_000, business: 320_000, digital: 160_000 })).toEqual([]);
  });
});
