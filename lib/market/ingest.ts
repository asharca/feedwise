import { dailyChanges } from "@/lib/db/queries/interests";
import {
  backfillMarketPoints,
  getMarketAssetById,
  getMarketPointBefore,
  getMarketPointDaysSince,
  getMarketTickerById,
  insertMarketPoint,
  marketRecipients,
  recordMarketTickerFailure,
} from "@/lib/db/queries/market";
import { unusualMovePct } from "@/lib/interests/assets";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { formatMarketMessage, marketMove } from "./alerts";
import { convertToUsdAndCny, getFxRateMap } from "./fx";
import { fetchTickerSample } from "./providers";
import type { HistoricalPointSample, QuoteSample } from "./providers/types";
import { pctChange } from "./stats";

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

  const prev24h =
    sample.change24hPct == null
      ? await getMarketPointBefore(ticker.id, new Date(now.getTime() - 24 * 60 * 60_000))
      : null;
  const change24hPct = sample.change24hPct ?? pctChange(priceUsd, prev24h?.priceUsd ?? null);
  const { point, previous } = await insertMarketPoint(
    {
      tickerId: ticker.id,
      capturedAt: now,
      price: sample.price,
      currency: sample.currency,
      priceUsd,
      priceCny,
      change24hPct,
      inStock: sample.inStock ?? null,
      meta: sample.meta ?? null,
    },
    ticker.pollIntervalMinutes,
  );

  // An individual reader's manual input must not send alerts to other readers.
  if (!ticker.enabled || sample.meta?.source === "manual") return point;
  if (previous?.price === point.price && previous.currency === point.currency) return point;
  try {
    const recipients = await marketRecipients(asset.id, asset.slug);
    if (!recipients.length) return point;
    const changes = await dailyChanges([ticker.id]);
    const move = marketMove(point, previous, unusualMovePct(changes.get(ticker.id) ?? []));
    if (!move) return point;
    const message = formatMarketMessage(asset, ticker.label, point, move);
    await Promise.all(
      recipients.map(({ userId, channelId }) =>
        enqueueNotification({ userId, channelId, message }),
      ),
    );
  } catch (err) {
    console.error(`[market] instant notification failed for ${asset.slug}:`, err);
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
