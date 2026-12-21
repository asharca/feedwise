import { describe, expect, it } from "vitest";
import { convertToUsdAndCny, parseFrankfurterResponse } from "@/lib/market/fx";
import { cnVsGlobalSpreadPct, msrpPremiumPct, pctChange } from "@/lib/market/stats";

describe("market stats & fx", () => {
  it("computes percentage change safely", () => {
    expect(pctChange(110, 100)).toBe(10);
    expect(pctChange(90, 100)).toBe(-10);
    expect(pctChange(100, 0)).toBeNull();
    expect(pctChange(null, 100)).toBeNull();
  });

  it("computes MSRP premium for CN and US regions", () => {
    const specs = { msrpUsd: 999, msrpCny: 8299 };
    expect(msrpPremiumPct(1500, 12450, specs, "cn")).toBe(50.02);
    expect(msrpPremiumPct(1998, 14500, specs, "us")).toBe(100);
  });

  it("computes CN vs Global spread", () => {
    expect(cnVsGlobalSpreadPct(1100, 1000)).toBe(10);
    expect(cnVsGlobalSpreadPct(950, 1000)).toBe(-5);
  });

  it("converts USD and CNY using live FX rates", () => {
    const rates = { USD: 1, CNY: 7.2, EUR: 0.9, JPY: 150, HKD: 7.8 };
    expect(convertToUsdAndCny(100, "USD", rates)).toEqual({ priceUsd: 100, priceCny: 720 });
    expect(convertToUsdAndCny(720, "CNY", rates)).toEqual({ priceUsd: 100, priceCny: 720 });
  });

  it("parses Frankfurter FX payload", () => {
    expect(parseFrankfurterResponse({ rates: { CNY: 7.21, EUR: 0.91, JPY: -1 } })).toEqual({
      CNY: 7.21,
      EUR: 0.91,
    });
    expect(parseFrankfurterResponse(null)).toEqual({});
  });
});
