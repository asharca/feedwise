import { z } from "zod";
import { safeFetch } from "@/lib/net/safe-fetch";
import type { HistoricalPointSample, QuoteSample } from "./types";

const BinanceTickerSchema = z.object({
  lastPrice: z.string(),
  priceChangePercent: z.string().optional(),
  quoteVolume: z.string().optional(),
  highPrice: z.string().optional(),
  lowPrice: z.string().optional(),
});

const OkxTickerSchema = z.object({
  data: z
    .array(
      z.object({
        last: z.string(),
        open24h: z.string().optional(),
        high24h: z.string().optional(),
        low24h: z.string().optional(),
        volCcy24h: z.string().optional(),
      }),
    )
    .min(1),
});

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  DOGE: "dogecoin",
  ADA: "cardano",
  AVAX: "avalanche-2",
  LINK: "chainlink",
  SUI: "sui",
};

function parsePositive(raw?: string): number | null {
  if (!raw) return null;
  const num = Number.parseFloat(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function parseBinanceQuote(payload: unknown): QuoteSample | null {
  const parsed = BinanceTickerSchema.safeParse(payload);
  if (!parsed.success) return null;
  const price = Number.parseFloat(parsed.data.lastPrice);
  if (!Number.isFinite(price) || price <= 0) return null;
  const change24hPct = parsed.data.priceChangePercent
    ? Number.parseFloat(parsed.data.priceChangePercent)
    : null;
  const rangeHigh = parsePositive(parsed.data.highPrice);
  const rangeLow = parsePositive(parsed.data.lowPrice);
  const meta: Record<string, unknown> = {
    source: "binance",
    quoteVolume: parsed.data.quoteVolume ?? null,
  };
  if (rangeLow != null) meta.rangeLow = rangeLow;
  if (rangeHigh != null) meta.rangeHigh = rangeHigh;
  return {
    price,
    currency: "USD",
    change24hPct:
      change24hPct != null && Number.isFinite(change24hPct)
        ? Number(change24hPct.toFixed(2))
        : null,
    meta,
  };
}

export function parseOkxQuote(payload: unknown): QuoteSample | null {
  const parsed = OkxTickerSchema.safeParse(payload);
  if (!parsed.success) return null;
  const item = parsed.data.data[0];
  const price = Number.parseFloat(item.last);
  if (!Number.isFinite(price) || price <= 0) return null;
  const open = item.open24h ? Number.parseFloat(item.open24h) : Number.NaN;
  const change24hPct =
    Number.isFinite(open) && open > 0 ? Number((((price - open) / open) * 100).toFixed(2)) : null;
  const rangeHigh = parsePositive(item.high24h);
  const rangeLow = parsePositive(item.low24h);
  const meta: Record<string, unknown> = {
    source: "okx",
    volCcy24h: item.volCcy24h ?? null,
  };
  if (rangeLow != null) meta.rangeLow = rangeLow;
  if (rangeHigh != null) meta.rangeHigh = rangeHigh;
  return {
    price,
    currency: "USD",
    change24hPct,
    meta,
  };
}

export function parseCoinGeckoQuote(payload: unknown, coinId: string): QuoteSample | null {
  const schema = z.record(
    z.string(),
    z.object({
      usd: z.number(),
      usd_24h_change: z.number().optional(),
    }),
  );
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return null;
  const entry = parsed.data[coinId];
  if (!entry || !Number.isFinite(entry.usd) || entry.usd <= 0) return null;
  return {
    price: entry.usd,
    currency: "USD",
    change24hPct:
      typeof entry.usd_24h_change === "number" && Number.isFinite(entry.usd_24h_change)
        ? Number(entry.usd_24h_change.toFixed(2))
        : null,
    meta: { source: "coingecko" },
  };
}

export function parseOkxCandles(payload: unknown): HistoricalPointSample[] {
  const data = (payload as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: HistoricalPointSample[] = [];
  for (const row of data) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const tsMs = Number(row[0]);
    const close = Number(row[4]);
    if (!Number.isFinite(tsMs) || !Number.isFinite(close) || close <= 0) continue;
    out.push({
      capturedAt: new Date(tsMs),
      price: close,
      currency: "USD",
      meta: { source: "okx_candle" },
    });
  }
  return out.sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());
}

export function parseBinanceKlines(payload: unknown): HistoricalPointSample[] {
  if (!Array.isArray(payload)) return [];
  const out: HistoricalPointSample[] = [];
  for (const row of payload) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const tsMs = Number(row[0]);
    const close = Number(row[4]);
    if (!Number.isFinite(tsMs) || !Number.isFinite(close) || close <= 0) continue;
    out.push({
      capturedAt: new Date(tsMs),
      price: close,
      currency: "USD",
      meta: { source: "binance_kline" },
    });
  }
  return out.sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());
}

async function fetchCryptoHistory(
  upper: string,
  fetchFn: typeof safeFetch,
): Promise<HistoricalPointSample[]> {
  try {
    const res = await fetchFn(
      `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(`${upper}-USDT`)}&bar=1D&limit=90`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      const candles = parseOkxCandles(await res.json());
      if (candles.length) return candles;
    }
  } catch {
    // Fallback to Binance klines
  }

  try {
    const res = await fetchFn(
      `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(`${upper}USDT`)}&interval=1d&limit=90`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      return parseBinanceKlines(await res.json());
    }
  } catch {
    // Best-effort history
  }
  return [];
}

/**
 * Fetches live USD spot price for a crypto symbol (e.g. BTC, ETH, SOL).
 * Tries OKX → Binance → CoinGecko (or Binance → OKX → CoinGecko) so regional
 * blocks (HTTP 451) fall back cleanly.
 */
export async function fetchCryptoQuote(
  symbol: string,
  fetchFn: typeof safeFetch = safeFetch,
): Promise<QuoteSample> {
  const upper = symbol.trim().toUpperCase();
  const errors: string[] = [];
  let sample: QuoteSample | null = null;

  try {
    const res = await fetchFn(
      `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(`${upper}USDT`)}`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      sample = parseBinanceQuote(await res.json());
    } else {
      errors.push(`binance: HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(`binance: ${err instanceof Error ? err.message : "error"}`);
  }

  if (!sample) {
    try {
      const res = await fetchFn(
        `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(`${upper}-USDT`)}`,
        { headers: { Accept: "application/json" } },
      );
      if (res.ok) {
        sample = parseOkxQuote(await res.json());
      } else {
        errors.push(`okx: HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`okx: ${err instanceof Error ? err.message : "error"}`);
    }
  }

  if (!sample) {
    const coinId = COINGECKO_IDS[upper];
    if (coinId) {
      try {
        const res = await fetchFn(
          `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=usd&include_24hr_change=true`,
          { headers: { Accept: "application/json" } },
        );
        if (res.ok) {
          sample = parseCoinGeckoQuote(await res.json(), coinId);
        } else {
          errors.push(`coingecko: HTTP ${res.status}`);
        }
      } catch (err) {
        errors.push(`coingecko: ${err instanceof Error ? err.message : "error"}`);
      }
    }
  }

  if (!sample) {
    throw new Error(`Crypto quote failed for ${upper}: ${errors.join("; ")}`);
  }

  if (fetchFn === safeFetch) {
    const history = await fetchCryptoHistory(upper, fetchFn);
    if (history.length) sample = { ...sample, history };
  }

  return sample;
}
