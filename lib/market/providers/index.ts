import type { MarketProvider } from "@/lib/db/schema-types";
import { fetchCryptoQuote } from "./crypto";
import { fetchFinanceQuote } from "./finance";
import { fetchTrendForceQuote } from "./trendforce";
import { fetchVramGlassQuote } from "./vramglass";
import type { QuoteSample } from "./types";

export async function fetchTickerSample(
  provider: MarketProvider,
  externalId: string,
): Promise<QuoteSample> {
  switch (provider) {
    case "crypto":
      return fetchCryptoQuote(externalId);
    case "trendforce":
      return fetchTrendForceQuote(externalId);
    case "vramglass":
      return fetchVramGlassQuote(externalId);
    case "finance":
      return fetchFinanceQuote(externalId);
    case "webhook":
      throw new Error("Webhook tickers are push-only");
    default:
      throw new Error(`Unsupported market provider: ${provider}`);
  }
}
