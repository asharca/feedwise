import {
  backfillMarketPoints,
  getLatestMarketPoints,
  getMarketAssetById,
  getMarketPointBefore,
  getMarketPointDaysSince,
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
import type { HistoricalPointSample, QuoteSample } from "./providers/types";
import { cnVsGlobalSpreadPct, msrpPremiumPct, pctChange } from "./stats";

function appBaseUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
}

export async function backfillTickerHistory(
  tickerId: string,
  history: HistoricalPointSample[],
  now = new Date(),
): Promise<number> {
  if (!history.length) return 0;
  const todayUtc = now.toISOString().slice(0, 10);
  const oldest = history.reduce(
    (min, pt) => (pt.capturedAt < min ? pt.capturedAt : min),
    history[0].capturedAt,
  );
  const since = new Date(oldest.getTime() - 24 * 60 * 60_000);
  const [existingDays, rates] = await Promise.all([
    getMarketPointDaysSince(tickerId, since),
    getFxRateMap(),
  ]);

  const toInsert = [];
  const seenDays = new Set<string>();
  const sorted = [...history].sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());

  for (let i = 0; i < sorted.length; i++) {
    const pt = sorted[i];
    if (!Number.isFinite(pt.price) || pt.price <= 0) continue;
    const day = pt.capturedAt.toISOString().slice(0, 10);
    // Leave today's live point to recordMarketQuote; only backfill historical dates once per UTC day
    if (day >= todayUtc || existingDays.has(day) || seenDays.has(day)) continue;
    seenDays.add(day);
    const { priceUsd, priceCny } = convertToUsdAndCny(pt.price, pt.currency, rates);
    const prev = i > 0 ? sorted[i - 1] : null;
    const change24hPct = prev ? pctChange(pt.price, prev.price) : null;
    toInsert.push({
      tickerId,
      capturedAt: pt.capturedAt,
      price: pt.price,
      currency: pt.currency,
      priceUsd,
      priceCny,
      change24hPct,
      meta: pt.meta ?? null,
    });
  }

  return backfillMarketPoints(toInsert);
}

export async function recordMarketQuote(tickerId: string, sample: QuoteSample, now = new Date()) {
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
      const globalUsd = globalTicker
        ? (latestByTicker.get(globalTicker.id)?.priceUsd ?? null)
        : null;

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
    if (sample.history?.length) {
      await backfillTickerHistory(ticker.id, sample.history, now);
    }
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
