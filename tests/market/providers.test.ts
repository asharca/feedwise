import { describe, expect, it } from "vitest";
import {
  parseBinanceKlines,
  parseBinanceQuote,
  parseCoinGeckoQuote,
  parseOkxCandles,
  parseOkxQuote,
} from "@/lib/market/providers/crypto";
import {
  parseTencentQuoteLine,
  parseYahooChartPayload,
  yahooToTencentSymbol,
} from "@/lib/market/providers/finance";
import { parseTrendForceHtml, parseTrendForceRichHtml } from "@/lib/market/providers/trendforce";
import { parseVramGlassHtml, resolveVramGlassTarget } from "@/lib/market/providers/vramglass";

describe("market providers parsers", () => {
  it("parses Binance, OKX, and CoinGecko quotes", () => {
    expect(
      parseBinanceQuote({ lastPrice: "98500.50", priceChangePercent: "3.42", quoteVolume: "1000" }),
    ).toMatchObject({ price: 98500.5, currency: "USD", change24hPct: 3.42 });

    expect(parseOkxQuote({ data: [{ last: "3200", open24h: "3000" }] })).toMatchObject({
      price: 3200,
      currency: "USD",
      change24hPct: 6.67,
    });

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
    expect(resolveVramGlassTarget("gpu:rtx-5090:jp")).toEqual({
      url: "https://vramglass.com/ja/gpu/rtx-5090",
      currency: "JPY",
    });
    expect(resolveVramGlassTarget("ram:ddr5-5600-32gb-rdimm:cn")).toEqual({
      url: "https://vramglass.com/zh/ddr5",
      currency: "CNY",
      hint: "DDR5-5600 32GB",
      panel: "server",
    });
    expect(resolveVramGlassTarget("ram:ddr4-3200-32gb:us")).toEqual({
      url: "https://vramglass.com/ddr4",
      currency: "USD",
      hint: "DDR4-3200 32GB",
      panel: "desktop",
    });
  });

  it("extracts VRAMGlass JP price range, listing count, and scaled kline history", () => {
    const jpHtml = `
      <html>
        <head>
          <meta name="description" content="RTX 5090 の出品価格の中央値は ¥1,500,000（12月21日）、価格帯は ¥1,285,000〜¥1,630,918。">
        </head>
        <body>
          <div>213 件</div>
          <script type="application/json" data-kline-points>{"u":"price","p":[[1765000000,7000,10],[1765086400,7500,8]]}</script>
        </body>
      </html>
    `;
    const sample = parseVramGlassHtml(jpHtml, "JPY");
    expect(sample).not.toBeNull();
    expect(sample?.price).toBe(1500000);
    expect(sample?.currency).toBe("JPY");
    expect(sample?.meta).toMatchObject({
      rangeLow: 1285000,
      rangeHigh: 1630918,
      listingCount: 213,
    });
    expect(sample?.history).toHaveLength(2);
    expect(sample?.history?.[0].price).toBe(1400000);
    expect(sample?.history?.[1].price).toBe(1500000);
    expect(sample?.change24hPct).toBeCloseTo(7.14, 1);
  });

  it("parses TrendForce rich rows including Flash weekly ranges", () => {
    const html = `
      <table>
        <thead>
          <tr><th>Item</th><th>Weekly High</th><th>Weekly Low</th><th>Session High</th><th>Session Low</th><th>Session Average</th><th>Session Change</th></tr>
        </thead>
        <tbody>
          <tr><td>512Gb TLC</td><td>14.00</td><td>7.50</td><td>14.00</td><td>7.50</td><td>9.375</td><td>▼ -6.89 %</td></tr>
        </tbody>
      </table>
    `;
    const rows = parseTrendForceRichHtml(html);
    expect(rows.get("512Gb TLC")).toEqual({
      item: "512Gb TLC",
      sessionAverage: 9.375,
      sessionChangePct: -6.89,
      dailyHigh: 14,
      dailyLow: 7.5,
    });
  });

  it("parses OKX and Binance daily candles", () => {
    const okx = parseOkxCandles({
      data: [
        ["1765086400000", "90000", "95000", "89000", "94000"],
        ["1765000000000", "88000", "91000", "87000", "90000"],
      ],
    });
    expect(okx).toHaveLength(2);
    expect(okx[0].price).toBe(90000);
    expect(okx[1].price).toBe(94000);

    const binance = parseBinanceKlines([
      [1765000000000, "100", "110", "95", "105"],
      [1765086400000, "105", "112", "101", "110"],
    ]);
    expect(binance).toHaveLength(2);
    expect(binance[1].price).toBe(110);
  });

  it("parses Yahoo Finance chart and computes 1d change from last two closes", () => {
    const payload = {
      chart: {
        result: [
          {
            meta: {
              symbol: "NVDA",
              currency: "USD",
              regularMarketPrice: 140,
              regularMarketDayHigh: 142,
              regularMarketDayLow: 136,
              chartPreviousClose: 100, // 3-month-old price must NOT be used for 24h change
            },
            timestamp: [1764913600, 1765000000, 1765086400],
            indicators: { quote: [{ close: [130, 136, 140] }] },
          },
        ],
      },
    };
    const sample = parseYahooChartPayload(payload, "NVDA");
    expect(sample?.price).toBe(140);
    expect(sample?.currency).toBe("USD");
    expect(sample?.change24hPct).toBeCloseTo(2.94, 2);
    expect(sample?.history).toHaveLength(3);
    expect(sample?.meta).toMatchObject({ rangeLow: 136, rangeHigh: 142 });
  });

  it("maps Yahoo symbols to Tencent Finance and parses GBK quote line", () => {
    expect(yahooToTencentSymbol("NVDA")).toBe("usNVDA");
    expect(yahooToTencentSymbol("000001.SS")).toBe("sh000001");
    expect(yahooToTencentSymbol("^HSI")).toBe("hkHSI");
    expect(yahooToTencentSymbol("^IXIC")).toBe("usIXIC");

    const fields = new Array(40).fill("0");
    fields[1] = "英伟达";
    fields[3] = "138.25";
    fields[4] = "135.40";
    fields[32] = "2.10";
    fields[33] = "139.00";
    fields[34] = "134.80";
    const sample = parseTencentQuoteLine(`v_usNVDA="${fields.join("~")}";`, "NVDA");
    expect(sample).toMatchObject({
      price: 138.25,
      currency: "USD",
      change24hPct: 2.1,
    });
    expect(sample?.meta).toMatchObject({ source: "tencent", rangeLow: 134.8, rangeHigh: 139 });
  });
});
