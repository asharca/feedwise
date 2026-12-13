import { z } from "zod";
import { safeFetch } from "@/lib/net/safe-fetch";
import type { QuoteSample } from "./types";

const BinanceTickerSchema = z.object({
  lastPrice: z.string(),
  priceChangePercent: z.string().optional(),
  quoteVolume: z.string().optional(),
});

const OkxTickerSchema = z.object({
  data: z
    .array(
      z.object({
        last: z.string(),
        open24h: z.string().optional(),
        volCcy24h: z.string().optional(),
      }),
    )
    .min(1),
});

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
};

export function parseBinanceQuote(payload: unknown): QuoteSample | null {
  const parsed = BinanceTickerSchema.safeParse(payload);
  if (!parsed.success) return null;
  const price = Number.parseFloat(parsed.data.lastPrice);
  if (!Number.isFinite(price) || price <= 0) return null;
  const change24hPct = parsed.data.priceChangePercent
    ? Number.parseFloat(parsed.data.priceChangePercent)
    : null;
  return {
    price,
    currency: "USD",
    change24hPct: change24hPct != null && Number.isFinite(change24hPct) ? Number(change24hPct.toFixed(2)) : null,
    meta: { source: "binance", quoteVolume: parsed.data.quoteVolume ?? null },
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
  return {
    price,
    currency: "USD",
    change24hPct,
    meta: { source: "okx", volCcy24h: item.volCcy24h ?? null },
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

/**
 * Fetches live USD spot price for a crypto symbol (e.g. BTC, ETH, SOL).
 * Tries Binance → OKX → CoinGecko so regional blocks (HTTP 451) fall back cleanly.
 */
export async function fetchCryptoQuote(
  symbol: string,
  fetchFn: typeof safeFetch = safeFetch,
): Promise<QuoteSample> {
  const upper = symbol.trim().toUpperCase();
  const errors: string[] = [];

  try {
    const res = await fetchFn(
      `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(`${upper}USDT`)}`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      const sample = parseBinanceQuote(await res.json());
      if (sample) return sample;
    }
    errors.push(`binance: HTTP ${res.status}`);
  } catch (err) {
    errors.push(`binance: ${err instanceof Error ? err.message : "error"}`);
  }

  try {
    const res = await fetchFn(
      `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(`${upper}-USDT`)}`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      const sample = parseOkxQuote(await res.json());
      if (sample) return sample;
    }
    errors.push(`okx: HTTP ${res.status}`);
  } catch (err) {
    errors.push(`okx: ${err instanceof Error ? err.message : "error"}`);
  }

  const coinId = COINGECKO_IDS[upper];
  if (coinId) {
    try {
      const res = await fetchFn(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=usd&include_24hr_change=true`,
        { headers: { Accept: "application/json" } },
      );
      if (res.ok) {
        const sample = parseCoinGeckoQuote(await res.json(), coinId);
        if (sample) return sample;
      }
      errors.push(`coingecko: HTTP ${res.status}`);
    } catch (err) {
      errors.push(`coingecko: ${err instanceof Error ? err.message : "error"}`);
    }
  }

  throw new Error(`Crypto quote failed for ${upper}: ${errors.join("; ")}`);
}
