import {
  getLatestMarketPoints,
  getMarketAssetById,
  getMarketPointBefore,
  getMarketTickerById,
  insertMarketPoint,
  listEnabledAlertsForAsset,
  listMarketTickers,
  markAlertTriggered,
  recordMarketTickerFailure,
  recordMarketTickerSuccess,
} from "@/lib/db/queries/market";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { formatAlertMessage, matchesAlertCondition } from "./alerts";
import { convertToUsdAndCny, getFxRateMap } from "./fx";
import { fetchTickerSample } from "./providers";
import type { QuoteSample } from "./providers/types";
import { cnVsGlobalSpreadPct, msrpPremiumPct, pctChange } from "./stats";

function appBaseUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
}

export async function recordMarketQuote(
  tickerId: string,
  sample: QuoteSample,
  now = new Date(),
) {
  const ticker = await getMarketTickerById(tickerId);
  if (!ticker) throw new Error(`Unknown market ticker: ${tickerId}`);
  const asset = await getMarketAssetById(ticker.assetId);
  if (!asset) throw new Error(`Unknown market asset: ${ticker.assetId}`);

  const rates = await getFxRateMap();
  const { priceUsd, priceCny } = convertToUsdAndCny(sample.price, sample.currency, rates);

  const [prev24h, prev7d] = await Promise.all([
    getMarketPointBefore(ticker.id, new Date(now.getTime() - 24 * 60 * 60_000)),
    getMarketPointBefore(ticker.id, new Date(now.getTime() - 7 * 24 * 60 * 60_000)),
  ]);

  const change24hPct = sample.change24hPct ?? pctChange(priceUsd, prev24h?.priceUsd ?? null);
  const change7dPct = pctChange(priceUsd, prev7d?.priceUsd ?? null);

  const point = await insertMarketPoint({
    tickerId: ticker.id,
    capturedAt: now,
    price: sample.price,
    currency: sample.currency,
    priceUsd,
    priceCny,
    change24hPct,
    inStock: sample.inStock ?? null,
    meta: sample.meta ?? null,
  });

  await recordMarketTickerSuccess(ticker.id, ticker.pollIntervalMinutes, now);

  // Evaluate user alerts (best-effort; never fail quote ingest)
  try {
    const alerts = await listEnabledAlertsForAsset(asset.id);
    if (alerts.length) {
      const siblingTickers = await listMarketTickers([asset.id]);
      const latestPoints = await getLatestMarketPoints(siblingTickers.map((t) => t.id));
      const latestByTicker = new Map(latestPoints.map((p) => [p.tickerId, p]));

      const cnTicker = siblingTickers.find((t) => t.region === "cn");
      const globalTicker = siblingTickers.find((t) => t.region === "us" || t.region === "global");
      const cnUsd = cnTicker ? (latestByTicker.get(cnTicker.id)?.priceUsd ?? null) : null;
      const globalUsd = globalTicker ? (latestByTicker.get(globalTicker.id)?.priceUsd ?? null) : null;

      const ctx = {
        assetName: asset.name,
        assetSlug: asset.slug,
        region: ticker.region,
        label: ticker.label,
        priceUsd,
        priceCny,
        change24hPct,
        change7dPct,
        msrpPremiumPct: msrpPremiumPct(priceUsd, priceCny, asset.specs, ticker.region),
        cnUsSpreadPct: cnVsGlobalSpreadPct(cnUsd, globalUsd),
        now,
        appUrl: appBaseUrl(),
      };

      for (const alert of alerts) {
        if (!alert.channelIds.length) continue;
        if (!matchesAlertCondition(alert, ctx)) continue;
        const message = formatAlertMessage(alert, ctx);
        await Promise.all(
          alert.channelIds.map((channelId) =>
            enqueueNotification({ userId: alert.userId, channelId, message }),
          ),
        );
        await markAlertTriggered(alert.id, now);
      }
    }
  } catch (err) {
    console.error(`[market] alert evaluation failed for ${asset.slug}:`, err);
  }

  return point;
}

export async function ingestMarketTicker(tickerId: string, now = new Date()) {
  const ticker = await getMarketTickerById(tickerId);
  if (!ticker) throw new Error(`Unknown market ticker: ${tickerId}`);
  try {
    const sample = await fetchTickerSample(ticker.provider, ticker.externalId);
    return await recordMarketQuote(ticker.id, sample, now);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Market fetch failed";
    await recordMarketTickerFailure(
      ticker.id,
      message,
      ticker.pollIntervalMinutes,
      ticker.consecutiveFailures,
      now,
    );
    throw err;
  }
}
