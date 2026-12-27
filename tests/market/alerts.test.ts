import { afterEach, describe, expect, it, vi } from "vitest";
import { formatMarketMessage, marketMove } from "@/lib/market/alerts";

const previous = {
  price: 106,
  currency: "USD" as const,
  change24hPct: 6,
  capturedAt: new Date("2026-12-13T10:00:00Z"),
};
const next = { ...previous, capturedAt: new Date("2026-12-13T10:01:00Z") };

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("instant market moves", () => {
  it("ignores repeated prices, minor drift, and late quotes", () => {
    expect(marketMove({ ...next, change24hPct: 10 }, previous, 5)).toBeNull();
    expect(marketMove({ ...next, price: 106.1, change24hPct: 6.1 }, previous, 5)).toBeNull();
    expect(marketMove({ ...previous, price: 90, change24hPct: -10 }, next, 5)).toBeNull();
  });

  it("reports a further advance and reversal within minutes on the same day", () => {
    const advance = { ...next, price: 108, change24hPct: 8 };
    expect(marketMove(advance, previous, 5)).toEqual({ period: "24 小时", pct: 8 });
    const reversal = { ...advance, price: 94, change24hPct: -6 };
    expect(marketMove(reversal, advance, 5)).toEqual({ period: "24 小时", pct: -6 });
  });

  it("uses the native price move for a new ticker with no daily history", () => {
    const point = { ...next, price: 95.4, change24hPct: null };
    expect(marketMove(point, previous, 5)).toEqual({ period: "较上次报价", pct: -10 });
    expect(marketMove({ ...point, currency: "CNY" }, previous, 5)).toBeNull();
  });

  it("takes the ticker's own volatility into account", () => {
    const quote = { ...next, change24hPct: -3 };
    expect(marketMove(quote, undefined, 2)).toEqual({ period: "24 小时", pct: -3 });
    expect(marketMove(quote, undefined, 5)).toBeNull();
  });

  it("opens the specific asset on web and mobile and respects instant device preferences", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://feedwise.example/");
    const message = formatMarketMessage({ name: "黄金", slug: "gold" }, "全球", next, {
      period: "24 小时",
      pct: 6,
    });
    expect(message).toMatchObject({
      title: "黄金 · 24 小时 +6%",
      body: "最新报价 106 USD · 全球",
      url: "https://feedwise.example/market?asset=gold",
      deepLink: "feedwise://market?asset=gold",
      radarSlot: "instant",
    });
  });
});
