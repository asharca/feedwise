import type { MarketAssetSpecs } from "@/lib/db/schema-types";

export function pctChange(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous)) {
    return null;
  }
  if (previous <= 0) return null;
  return Number((((current - previous) / previous) * 100).toFixed(2));
}

export function msrpPremiumPct(
  priceUsd: number | null,
  priceCny: number | null,
  specs: MarketAssetSpecs,
  region: string,
): number | null {
  if (region === "cn" && specs.msrpCny && priceCny != null) {
    return pctChange(priceCny, specs.msrpCny);
  }
  if (specs.msrpUsd && priceUsd != null) {
    return pctChange(priceUsd, specs.msrpUsd);
  }
  return null;
}

/**
 * Positive value means domestic (CN) is more expensive than international (US/Global)
 * after FX conversion to USD.
 */
export function cnVsGlobalSpreadPct(
  cnPriceUsd: number | null,
  globalPriceUsd: number | null,
): number | null {
  return pctChange(cnPriceUsd, globalPriceUsd);
}
