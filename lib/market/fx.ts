import { z } from "zod";
import { safeFetch } from "@/lib/net/safe-fetch";
import { getAllFxRates, upsertFxRate } from "@/lib/db/queries/market";
import type { MarketCurrency } from "@/lib/db/schema-types";

/** Fallback rates used only before the first live FX sync succeeds. */
export const FALLBACK_USD_RATES: Record<MarketCurrency, number> = {
  USD: 1,
  CNY: 7.25,
  EUR: 0.92,
  JPY: 152,
  HKD: 7.78,
};

export interface FxRateMap {
  USD: number;
  CNY: number;
  EUR: number;
  JPY: number;
  HKD: number;
}

const FrankfurterSchema = z.object({
  rates: z.record(z.string(), z.unknown()).optional(),
});

export function parseFrankfurterResponse(payload: unknown): Partial<FxRateMap> {
  const parsed = FrankfurterSchema.safeParse(payload);
  if (!parsed.success || !parsed.data.rates) return {};
  const rates = parsed.data.rates;
  const out: Partial<FxRateMap> = {};
  for (const code of ["CNY", "EUR", "JPY", "HKD"] as const) {
    const value = rates[code];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      out[code] = value;
    }
  }
  return out;
}
export async function refreshFxRates(fetchFn: typeof safeFetch = safeFetch): Promise<FxRateMap> {
  const res = await fetchFn(
    "https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,EUR,JPY,HKD",
    {
      headers: { Accept: "application/json" },
    },
  );
  if (!res.ok) throw new Error(`FX sync failed (HTTP ${res.status})`);
  const parsed = parseFrankfurterResponse(await res.json());
  const now = new Date();
  for (const [currency, rate] of Object.entries(parsed)) {
    if (typeof rate === "number") {
      await upsertFxRate(`USD/${currency}`, rate, now);
    }
  }
  return getFxRateMap();
}

export async function getFxRateMap(): Promise<FxRateMap> {
  const rows = await getAllFxRates();
  const map: FxRateMap = { ...FALLBACK_USD_RATES };
  for (const row of rows) {
    if (row.pair === "USD/CNY" && row.rate > 0) map.CNY = row.rate;
    if (row.pair === "USD/EUR" && row.rate > 0) map.EUR = row.rate;
    if (row.pair === "USD/JPY" && row.rate > 0) map.JPY = row.rate;
    if (row.pair === "USD/HKD" && row.rate > 0) map.HKD = row.rate;
  }
  return map;
}

export function convertToUsdAndCny(
  price: number,
  currency: MarketCurrency,
  rates: FxRateMap,
): { priceUsd: number; priceCny: number } {
  const rateFromUsd = rates[currency] || FALLBACK_USD_RATES[currency];
  const priceUsd = currency === "USD" ? price : price / rateFromUsd;
  const priceCny = currency === "CNY" ? price : priceUsd * rates.CNY;
  return {
    priceUsd: Number(priceUsd.toFixed(4)),
    priceCny: Number(priceCny.toFixed(2)),
  };
}
