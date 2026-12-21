import { describe, expect, it } from "vitest";
import {
  formatPct,
  formatRawAmount,
  formatTickerPrice,
  regionBadgeLabel,
  sourceBadgeLabel,
} from "@/components/market/market-format";
import type { TickerOverviewDto } from "@/lib/market/overview";

describe("market UI helpers", () => {
  it("formats prices across native, CNY, and USD modes", () => {
    const jpyTicker: TickerOverviewDto = {
      id: "t1",
      region: "jp",
      currency: "JPY",
      provider: "vramglass",
      label: "日本",
      sourceUrl: "https://vramglass.com/ja/gpu/rtx-5090",
      lastFetchedAt: null,
      lastError: null,
      latest: {
        price: 1500000,
        currency: "JPY",
        priceUsd: 9288,
        priceCny: 62264,
        change24hPct: 2.5,
        change7dPct: 5.1,
        change30dPct: 12.3,
        msrpPremiumPct: null,
        rangeLow: 1285000,
        rangeHigh: 1630918,
        listingCount: 213,
        sourceName: "vramglass",
        capturedAt: new Date().toISOString(),
      },
      sparkline: [],
    };

    expect(formatTickerPrice(jpyTicker, "native", "gpu").primary).toBe("JP¥1,500,000");
    expect(formatTickerPrice(jpyTicker, "CNY", "gpu").primary).toBe("¥62,264");
    expect(formatTickerPrice(jpyTicker, "USD", "gpu").primary).toBe("$9,288");
  });

  it("formats percentages, FX amounts, region labels, and source badges", () => {
    expect(formatPct(3.456)).toBe("+3.46%");
    expect(formatPct(-1.2)).toBe("-1.20%");
    expect(formatPct(null)).toBe("—");
    expect(formatRawAmount(6.7038, "CNY", true)).toBe("6.7038");
    expect(regionBadgeLabel("jp")).toBe("日本");
    expect(regionBadgeLabel("hk")).toBe("港股");
    expect(sourceBadgeLabel("trendforce_flash", "trendforce")).toBe("TrendForce Flash");
    expect(sourceBadgeLabel("tencent", "finance")).toBe("腾讯财经");
  });
});
