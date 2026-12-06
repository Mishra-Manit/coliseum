import { describe, expect, it } from "vitest";
import { toCount, toUnits, unitsToCents } from "@/lib/helpers/kalshi/price-units";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("price units", () => {
  it("parses Kalshi fixed-point dollars into $0.0001 units without float drift", () => {
    expect(toUnits("0.9500")).toBe(9500);
    expect(toUnits("0.0123")).toBe(123);
    expect(toUnits("14.1880")).toBe(141_880);
    expect(toUnits(undefined)).toBe(0);
    expect(toUnits("")).toBe(0);
  });

  it("rounds units to cents half-up", () => {
    expect(unitsToCents(9050)).toBe(91);
    expect(unitsToCents(9049)).toBe(90);
    expect(unitsToCents(9500)).toBe(95);
  });

  it("truncates fixed-point counts to whole contracts", () => {
    expect(toCount("3.00")).toBe(3);
    expect(toCount(null)).toBe(0);
  });
});
