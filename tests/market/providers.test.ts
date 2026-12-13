import { describe, expect, it } from "vitest";
import { parseBinanceQuote, parseCoinGeckoQuote, parseOkxQuote } from "@/lib/market/providers/crypto";
import { parseTrendForceHtml } from "@/lib/market/providers/trendforce";
import { parseVramGlassHtml, resolveVramGlassTarget } from "@/lib/market/providers/vramglass";

describe("market providers parsers", () => {
  it("parses Binance, OKX, and CoinGecko quotes", () => {
    expect(
      parseBinanceQuote({ lastPrice: "98500.50", priceChangePercent: "3.42", quoteVolume: "1000" }),
    ).toMatchObject({ price: 98500.5, currency: "USD", change24hPct: 3.42 });

    expect(
      parseOkxQuote({ data: [{ last: "3200", open24h: "3000" }] }),
    ).toMatchObject({ price: 3200, currency: "USD", change24hPct: 6.67 });

    expect(
      parseCoinGeckoQuote({ solana: { usd: 215.5, usd_24h_change: -2.15 } }, "solana"),
    ).toMatchObject({ price: 215.5, currency: "USD", change24hPct: -2.15 });
  });

  it("parses TrendForce / DRAMeXchange spot price tables", () => {
    const html = `
      <table>
        <thead>
          <tr><th>Item</th><th>Daily High</th><th>Daily Low</th><th>Session Average</th><th>Session Change</th></tr>
        </thead>
        <tbody>
          <tr><td>DDR5 16Gb (2Gx8) 4800/5600</td><td>68.00</td><td>38.00</td><td>54.833</td><td>▼ -1.79 %</td></tr>
          <tr><td>DDR5 UDIMM 16GB 4800/5600</td><td>280.00</td><td>227.00</td><td>244.00</td><td>▼ -0.14 %</td></tr>
        </tbody>
      </table>
    `;
    const rows = parseTrendForceHtml(html);
    expect(rows.get("DDR5 16Gb (2Gx8) 4800/5600")).toEqual({
      item: "DDR5 16Gb (2Gx8) 4800/5600",
      sessionAverage: 54.833,
      sessionChangePct: -1.79,
    });
    expect(rows.get("DDR5 UDIMM 16GB 4800/5600")?.sessionAverage).toBe(244);
  });

  it("parses VRAMGlass CN and US pages", () => {
    const cnHtml = `
      <html>
        <head><meta name="description" content="RTX 5080 在售报价中位数 ¥12,450（12 月 13 日），价格区间为 ¥11,399–¥16,500。"></head>
        <body><div>24 小时涨跌幅: -7.78%</div></body>
      </html>
    `;
    expect(parseVramGlassHtml(cnHtml, "CNY")).toMatchObject({
      price: 12450,
      currency: "CNY",
      change24hPct: -7.78,
    });

    const usHtml = `
      <html>
        <head><meta name="description" content="DDR5 RAM prices: DDR5-6000 32GB median asking price $500 (Dec 13), server DDR5-5600 32GB $1,200."></head>
        <body></body>
      </html>
    `;
    expect(parseVramGlassHtml(usHtml, "USD", "DDR5-6000 32GB")).toMatchObject({
      price: 500,
      currency: "USD",
    });

    expect(resolveVramGlassTarget("gpu:rtx-5080:cn")).toEqual({
      url: "https://vramglass.com/zh/gpu/rtx-5080",
      currency: "CNY",
    });
    expect(resolveVramGlassTarget("ram:ddr5-6000-32gb:us")).toEqual({
      url: "https://vramglass.com/ddr5",
      currency: "USD",
      hint: "DDR5-6000 32GB",
    });
  });
});
