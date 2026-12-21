import {
  getLatestMarketPoints,
  getMarketAssetBySlug,
  getRecentMarketPoints,
  listMarketAssets,
  listMarketTickers,
} from "@/lib/db/queries/market";
import type { MarketAssetSpecs, MarketCategory, MarketRegion } from "@/lib/db/schema-types";
import { ensureDefaultMarketCatalog } from "./catalog";
import { getFxRateMap } from "./fx";
import { cnVsGlobalSpreadPct, msrpPremiumPct, pctChange } from "./stats";

export interface TickerOverviewDto {
  id: string;
  region: MarketRegion;
  currency: string;
  provider: string;
  label: string;
  sourceUrl: string | null;
  lastFetchedAt: string | null;
  lastError: string | null;
  latest: {
    price: number;
    currency: string;
    priceUsd: number;
    priceCny: number;
    change24hPct: number | null;
    change7dPct: number | null;
    change30dPct: number | null;
    msrpPremiumPct: number | null;
    rangeLow: number | null;
    rangeHigh: number | null;
    listingCount: number | null;
    sourceName: string | null;
    capturedAt: string;
  } | null;
  sparkline: Array<{ t: string; price: number; priceUsd: number; priceCny: number }>;
}

export interface AssetOverviewDto {
  id: string;
  slug: string;
  category: MarketCategory;
  name: string;
  symbol: string | null;
  specs: Record<string, unknown>;
  isCustom: boolean;
  cnUsSpreadPct: number | null;
  tickers: TickerOverviewDto[];
}

function readMetaNumber(meta: Record<string, unknown> | null, key: string): number | null {
  const val = meta?.[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function readMetaString(meta: Record<string, unknown> | null, key: string): string | null {
  const val = meta?.[key];
  return typeof val === "string" && val.trim() ? val : null;
}

export async function getMarketOverview(
  options: {
    category?: MarketCategory | "all";
    region?: "all" | "cn" | "intl";
  } = {},
) {
  await ensureDefaultMarketCatalog();

  const category = options.category && options.category !== "all" ? options.category : undefined;
  const [assets, fxRates] = await Promise.all([listMarketAssets(category), getFxRateMap()]);
  const assetIds = assets.map((a) => a.id);
  const allTickers = await listMarketTickers(assetIds);

  const filteredTickers = allTickers.filter((t) => {
    if (!options.region || options.region === "all") return true;
    if (options.region === "cn") return t.region === "cn" || t.region === "hk";
    return t.region !== "cn" && t.region !== "hk";
  });

  const tickerIds = allTickers.map((t) => t.id);
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60_000);
  const since7dMs = Date.now() - 7 * 24 * 60 * 60_000;
  const [latestPoints, recentPoints] = await Promise.all([
    getLatestMarketPoints(tickerIds),
    getRecentMarketPoints(tickerIds, since30d),
  ]);

  const latestByTicker = new Map(latestPoints.map((p) => [p.tickerId, p]));
  const pointsByTicker = new Map<string, typeof recentPoints>();
  for (const pt of recentPoints) {
    const list = pointsByTicker.get(pt.tickerId) ?? [];
    list.push(pt);
    pointsByTicker.set(pt.tickerId, list);
  }

  const items: AssetOverviewDto[] = [];

  for (const asset of assets) {
    const assetAllTickers = allTickers.filter((t) => t.assetId === asset.id);
    const assetVisibleTickers = filteredTickers.filter((t) => t.assetId === asset.id);
    if (!assetVisibleTickers.length) continue;

    const cnTicker = assetAllTickers.find((t) => t.region === "cn");
    const intlTicker = assetAllTickers.find((t) => t.region === "us" || t.region === "global");
    const cnUsd = cnTicker ? (latestByTicker.get(cnTicker.id)?.priceUsd ?? null) : null;
    const intlUsd = intlTicker ? (latestByTicker.get(intlTicker.id)?.priceUsd ?? null) : null;

    const tickers: TickerOverviewDto[] = assetVisibleTickers.map((ticker) => {
      const latest = latestByTicker.get(ticker.id) ?? null;
      const history = pointsByTicker.get(ticker.id) ?? [];
      const first30d = history[0] ?? null;
      const first7d =
        history.find((pt) => pt.capturedAt.getTime() >= since7dMs) ?? history[0] ?? null;
      const meta = (latest?.meta as Record<string, unknown> | null) ?? null;

      // Downsample sparkline to at most 36 points
      const step = Math.max(1, Math.floor(history.length / 36));
      const sparkline = history
        .filter((_, idx) => idx % step === 0 || idx === history.length - 1)
        .map((pt) => ({
          t: pt.capturedAt.toISOString(),
          price: pt.price,
          priceUsd: pt.priceUsd,
          priceCny: pt.priceCny,
        }));

      const useNativeChange =
        asset.category === "macro" ||
        asset.category === "equity" ||
        ticker.currency === "HKD" ||
        ticker.currency === "JPY";

      return {
        id: ticker.id,
        region: ticker.region,
        currency: ticker.currency,
        provider: ticker.provider,
        label: ticker.label,
        sourceUrl: ticker.sourceUrl,
        lastFetchedAt: ticker.lastFetchedAt?.toISOString() ?? null,
        lastError: ticker.lastError,
        latest: latest
          ? {
              price: latest.price,
              currency: latest.currency,
              priceUsd: latest.priceUsd,
              priceCny: latest.priceCny,
              change24hPct: latest.change24hPct,
              change7dPct: useNativeChange
                ? pctChange(latest.price, first7d?.price ?? null)
                : pctChange(latest.priceUsd, first7d?.priceUsd ?? null),
              change30dPct: useNativeChange
                ? pctChange(latest.price, first30d?.price ?? null)
                : pctChange(latest.priceUsd, first30d?.priceUsd ?? null),
              msrpPremiumPct: msrpPremiumPct(
                latest.priceUsd,
                latest.priceCny,
                asset.specs,
                ticker.region,
              ),
              rangeLow: readMetaNumber(meta, "rangeLow"),
              rangeHigh: readMetaNumber(meta, "rangeHigh"),
              listingCount: readMetaNumber(meta, "listingCount"),
              sourceName: readMetaString(meta, "source"),
              capturedAt: latest.capturedAt.toISOString(),
            }
          : null,
        sparkline,
      };
    });

    items.push({
      id: asset.id,
      slug: asset.slug,
      category: asset.category,
      name: asset.name,
      symbol: asset.symbol,
      specs: asset.specs as Record<string, unknown>,
      isCustom: Boolean((asset.specs as MarketAssetSpecs | null)?.custom),
      cnUsSpreadPct: cnVsGlobalSpreadPct(cnUsd, intlUsd),
      tickers,
    });
  }

  return { fxRates, assets: items };
}

export async function getAssetHistory(slug: string, range: "24h" | "7d" | "30d" | "90d" = "30d") {
  await ensureDefaultMarketCatalog();
  const asset = await getMarketAssetBySlug(slug);
  if (!asset) return null;

  const tickers = await listMarketTickers([asset.id]);
  const hoursMap = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30, "90d": 24 * 90 };
  const since = new Date(Date.now() - hoursMap[range] * 60 * 60_000);
  const points = await getRecentMarketPoints(
    tickers.map((t) => t.id),
    since,
  );

  const byTicker = new Map<string, typeof points>();
  for (const pt of points) {
    const arr = byTicker.get(pt.tickerId) ?? [];
    arr.push(pt);
    byTicker.set(pt.tickerId, arr);
  }

  return {
    asset: {
      id: asset.id,
      slug: asset.slug,
      category: asset.category,
      name: asset.name,
      symbol: asset.symbol,
      specs: asset.specs,
    },
    series: tickers.map((t) => ({
      tickerId: t.id,
      region: t.region,
      currency: t.currency,
      provider: t.provider,
      label: t.label,
      sourceUrl: t.sourceUrl,
      points: (byTicker.get(t.id) ?? []).map((p) => ({
        t: p.capturedAt.toISOString(),
        price: p.price,
        priceUsd: p.priceUsd,
        priceCny: p.priceCny,
      })),
    })),
  };
}
