import { z } from "zod";
import { safeFetch } from "@/lib/net/safe-fetch";
import type { MarketCurrency } from "@/lib/db/schema-types";
import type { HistoricalPointSample, QuoteSample } from "./types";

const YahooChartSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({
            symbol: z.string().optional(),
            currency: z.string().optional(),
            regularMarketPrice: z.number().optional(),
            regularMarketDayHigh: z.number().optional(),
            regularMarketDayLow: z.number().optional(),
            regularMarketVolume: z.number().optional(),
            fiftyTwoWeekHigh: z.number().optional(),
            fiftyTwoWeekLow: z.number().optional(),
            exchangeName: z.string().optional(),
            shortName: z.string().optional(),
          }),
          timestamp: z.array(z.number()).optional(),
          indicators: z
            .object({
              quote: z
                .array(
                  z.object({
                    close: z.array(z.number().nullable()).optional(),
                  }),
                )
                .optional(),
            })
            .optional(),
        }),
      )
      .nullable()
      .optional(),
  }),
});

function normalizeCurrency(raw?: string | null, fallback: MarketCurrency = "USD"): MarketCurrency {
  const upper = (raw ?? "").trim().toUpperCase();
  if (upper === "CNY" || upper === "CNH") return "CNY";
  if (upper === "EUR") return "EUR";
  if (upper === "JPY") return "JPY";
  if (upper === "HKD") return "HKD";
  if (upper === "USD") return "USD";
  return fallback;
}

export function inferFinanceCurrency(symbol: string): MarketCurrency {
  const upper = symbol.trim().toUpperCase();
  if (upper.endsWith(".SS") || upper.endsWith(".SZ") || upper === "CNY=X") return "CNY";
  if (upper.endsWith(".HK") || upper === "^HSI" || upper === "HKD=X") return "HKD";
  if (upper.endsWith(".T") || upper === "JPY=X") return "JPY";
  if (upper.endsWith(".DE") || upper.endsWith(".PA") || upper === "EUR=X") return "EUR";
  return "USD";
}

/**
 * Maps a Yahoo Finance symbol to Tencent Finance's `qt.gtimg.cn` symbol format
 * for GBK fallback when Yahoo is unreachable or rate-limited.
 */
export function yahooToTencentSymbol(symbol: string): string | null {
  const upper = symbol.trim().toUpperCase();
  if (upper === "000001.SS") return "sh000001";
  if (upper === "399001.SZ") return "sz399001";
  if (upper === "399006.SZ") return "sz399006";
  if (upper.endsWith(".SS")) return `sh${upper.slice(0, -3)}`;
  if (upper.endsWith(".SZ")) return `sz${upper.slice(0, -3)}`;
  if (upper === "^HSI") return "hkHSI";
  if (upper.endsWith(".HK")) return `hk${upper.slice(0, -3).padStart(5, "0")}`;
  if (upper === "^IXIC") return "usIXIC";
  if (upper === "^GSPC") return "usINX";
  if (upper === "^DJI") return "usDJI";
  if (/^[A-Z]{1,6}(?:\.[A-Z])?$/.test(upper)) return `us${upper}`;
  return null;
}

/**
 * Parses Yahoo Finance v8 chart response (`range=3mo&interval=1d`).
 * NOTE: On `range=3mo`, `meta.chartPreviousClose` is 3 months old and
 * `meta.previousClose` is null, so 1-day change MUST be computed from the last
 * two valid daily closes.
 */
export function parseYahooChartPayload(
  payload: unknown,
  requestedSymbol: string,
  fallbackCurrency?: MarketCurrency,
): QuoteSample | null {
  const parsed = YahooChartSchema.safeParse(payload);
  if (!parsed.success) return null;
  const result = parsed.data.chart.result?.[0];
  if (!result) return null;

  const timestamps = result.timestamp ?? [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const currency = normalizeCurrency(
    result.meta.currency,
    fallbackCurrency ?? inferFinanceCurrency(requestedSymbol),
  );

  const history: HistoricalPointSample[] = [];
  for (let i = 0; i < Math.min(timestamps.length, closes.length); i++) {
    const ts = timestamps[i];
    const close = closes[i];
    if (typeof close !== "number" || !Number.isFinite(close) || close <= 0) continue;
    history.push({
      capturedAt: new Date(ts * 1000),
      price: Number(close.toFixed(4)),
      currency,
      meta: { source: "yahoo" },
    });
  }

  const price =
    typeof result.meta.regularMarketPrice === "number" &&
    Number.isFinite(result.meta.regularMarketPrice) &&
    result.meta.regularMarketPrice > 0
      ? Number(result.meta.regularMarketPrice.toFixed(4))
      : (history[history.length - 1]?.price ?? null);
  if (price == null) return null;

  // Compute 1-day change from the last two valid daily closes
  let change24hPct: number | null = null;
  if (history.length >= 2) {
    const prevClose = history[history.length - 2].price;
    if (prevClose > 0) {
      change24hPct = Number((((price - prevClose) / prevClose) * 100).toFixed(2));
    }
  }

  const meta: Record<string, unknown> = {
    source: "yahoo",
    symbol: result.meta.symbol ?? requestedSymbol,
  };
  if (result.meta.shortName) meta.shortName = result.meta.shortName;
  if (result.meta.exchangeName) meta.exchange = result.meta.exchangeName;
  if (typeof result.meta.regularMarketDayLow === "number" && result.meta.regularMarketDayLow > 0) {
    meta.rangeLow = Number(result.meta.regularMarketDayLow.toFixed(4));
  }
  if (
    typeof result.meta.regularMarketDayHigh === "number" &&
    result.meta.regularMarketDayHigh > 0
  ) {
    meta.rangeHigh = Number(result.meta.regularMarketDayHigh.toFixed(4));
  }
  if (typeof result.meta.fiftyTwoWeekLow === "number" && result.meta.fiftyTwoWeekLow > 0) {
    meta.week52Low = Number(result.meta.fiftyTwoWeekLow.toFixed(4));
  }
  if (typeof result.meta.fiftyTwoWeekHigh === "number" && result.meta.fiftyTwoWeekHigh > 0) {
    meta.week52High = Number(result.meta.fiftyTwoWeekHigh.toFixed(4));
  }
  if (typeof result.meta.regularMarketVolume === "number" && result.meta.regularMarketVolume > 0) {
    meta.volume = result.meta.regularMarketVolume;
  }

  return {
    price,
    currency,
    change24hPct,
    meta,
    history: history.length ? history : undefined,
  };
}

/**
 * Parses a single Tencent Finance `qt.gtimg.cn` response line, e.g.:
 *   v_usNVDA="200~英伟达~NVDA.OQ~138.25~135.40~...~2.10~...~139.00~134.80~...";
 */
export function parseTencentQuoteLine(
  text: string,
  symbol: string,
  fallbackCurrency?: MarketCurrency,
): QuoteSample | null {
  const match = text.match(/="([^"]+)"/);
  if (!match?.[1]) return null;
  const parts = match[1].split("~");
  if (parts.length < 35) return null;

  const price = Number.parseFloat(parts[3]);
  const prevClose = Number.parseFloat(parts[4]);
  if (!Number.isFinite(price) || price <= 0) return null;

  let change24hPct: number | null = Number.parseFloat(parts[32]);
  if (!Number.isFinite(change24hPct) && Number.isFinite(prevClose) && prevClose > 0) {
    change24hPct = Number((((price - prevClose) / prevClose) * 100).toFixed(2));
  } else if (Number.isFinite(change24hPct)) {
    change24hPct = Number(change24hPct.toFixed(2));
  } else {
    change24hPct = null;
  }

  const high = Number.parseFloat(parts[33]);
  const low = Number.parseFloat(parts[34]);
  const currency = fallbackCurrency ?? inferFinanceCurrency(symbol);

  const meta: Record<string, unknown> = {
    source: "tencent",
    symbol,
  };
  if (parts[1]) meta.shortName = parts[1];
  if (Number.isFinite(low) && low > 0) meta.rangeLow = Number(low.toFixed(4));
  if (Number.isFinite(high) && high > 0) meta.rangeHigh = Number(high.toFixed(4));

  return {
    price: Number(price.toFixed(4)),
    currency,
    change24hPct,
    meta,
  };
}

export async function fetchFinanceQuote(
  externalId: string,
  fetchFn: typeof safeFetch = safeFetch,
): Promise<QuoteSample> {
  const symbol = externalId.trim();
  const fallbackCurrency = inferFinanceCurrency(symbol);
  const errors: string[] = [];

  try {
    const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
    const res = await fetchFn(yahooUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; Feedwise/1.0)",
      },
    });
    if (res.ok) {
      const sample = parseYahooChartPayload(await res.json(), symbol, fallbackCurrency);
      if (sample) {
        return {
          ...sample,
          meta: {
            ...sample.meta,
            url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`,
          },
        };
      }
      errors.push("yahoo: empty chart payload");
    } else {
      errors.push(`yahoo: HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(`yahoo: ${err instanceof Error ? err.message : "error"}`);
  }

  const tencentSymbol = yahooToTencentSymbol(symbol);
  if (tencentSymbol) {
    try {
      const res = await fetchFn(`https://qt.gtimg.cn/q=${encodeURIComponent(tencentSymbol)}`, {
        headers: {
          Accept: "text/plain",
          "User-Agent": "Mozilla/5.0 (compatible; Feedwise/1.0)",
        },
      });
      if (res.ok) {
        const buffer = await res.arrayBuffer();
        const text = new TextDecoder("gbk").decode(buffer);
        const sample = parseTencentQuoteLine(text, symbol, fallbackCurrency);
        if (sample) return sample;
        errors.push("tencent: unparseable response");
      } else {
        errors.push(`tencent: HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`tencent: ${err instanceof Error ? err.message : "error"}`);
    }
  }

  throw new Error(`Finance quote failed for ${symbol}: ${errors.join("; ")}`);
}
