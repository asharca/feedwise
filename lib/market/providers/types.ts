import type { MarketCurrency } from "@/lib/db/schema-types";

export interface HistoricalPointSample {
  capturedAt: Date;
  price: number;
  currency: MarketCurrency;
  meta?: Record<string, unknown> | null;
}

export interface QuoteSample {
  price: number;
  currency: MarketCurrency;
  change24hPct?: number | null;
  inStock?: boolean | null;
  meta?: Record<string, unknown> | null;
  history?: HistoricalPointSample[];
}
