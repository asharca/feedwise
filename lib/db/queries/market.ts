import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  autoRules,
  fxRates,
  marketAssets,
  marketFollows,
  marketPoints,
  marketTickers,
  notificationChannels,
} from "@/lib/db/schema";
import type {
  MarketAssetSpecs,
  MarketCategory,
  MarketCurrency,
  MarketProvider,
  MarketRegion,
} from "@/lib/db/schema-types";

export interface UpsertAssetInput {
  slug: string;
  category: MarketCategory;
  name: string;
  symbol?: string | null;
  specs: MarketAssetSpecs;
  position: number;
}

export interface UpsertTickerInput {
  assetId: string;
  region: MarketRegion;
  currency: MarketCurrency;
  provider: MarketProvider;
  externalId: string;
  label: string;
  sourceUrl?: string | null;
  pollIntervalMinutes: number;
}

export async function upsertMarketAsset(input: UpsertAssetInput) {
  const [row] = await db
    .insert(marketAssets)
    .values({
      slug: input.slug,
      category: input.category,
      name: input.name,
      symbol: input.symbol ?? null,
      specs: input.specs,
      position: input.position,
    })
    .onConflictDoUpdate({
      target: marketAssets.slug,
      set: {
        name: input.name,
        symbol: input.symbol ?? null,
        specs: input.specs,
        position: input.position,
      },
    })
    .returning();
  return row;
}

export async function upsertMarketTicker(input: UpsertTickerInput) {
  const [row] = await db
    .insert(marketTickers)
    .values({
      assetId: input.assetId,
      region: input.region,
      currency: input.currency,
      provider: input.provider,
      externalId: input.externalId,
      label: input.label,
      sourceUrl: input.sourceUrl ?? null,
      pollIntervalMinutes: input.pollIntervalMinutes,
    })
    .onConflictDoUpdate({
      target: [
        marketTickers.assetId,
        marketTickers.region,
        marketTickers.provider,
        marketTickers.externalId,
      ],
      set: {
        label: input.label,
        sourceUrl: input.sourceUrl ?? null,
        pollIntervalMinutes: input.pollIntervalMinutes,
      },
    })
    .returning();
  return row;
}

export async function countMarketAssets(): Promise<number> {
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(marketAssets);
  return row?.count ?? 0;
}

export async function listMarketAssets(category?: MarketCategory) {
  return db
    .select()
    .from(marketAssets)
    .where(category ? eq(marketAssets.category, category) : undefined)
    .orderBy(asc(marketAssets.position), asc(marketAssets.name));
}

export async function getMarketAssetBySlug(slug: string) {
  const [row] = await db.select().from(marketAssets).where(eq(marketAssets.slug, slug)).limit(1);
  return row ?? null;
}

export async function getMarketAssetById(id: string) {
  const [row] = await db.select().from(marketAssets).where(eq(marketAssets.id, id)).limit(1);
  return row ?? null;
}

export async function listMarketTickers(assetIds?: string[]) {
  return db
    .select()
    .from(marketTickers)
    .where(
      assetIds?.length
        ? and(eq(marketTickers.enabled, true), inArray(marketTickers.assetId, assetIds))
        : eq(marketTickers.enabled, true),
    )
    .orderBy(asc(marketTickers.region), asc(marketTickers.provider));
}

export async function getMarketTickerById(id: string) {
  const [row] = await db.select().from(marketTickers).where(eq(marketTickers.id, id)).limit(1);
  return row ?? null;
}

export async function findOrCreateWebhookTicker(params: {
  assetId: string;
  region: MarketRegion;
  currency: MarketCurrency;
  label: string;
  externalId: string;
  sourceUrl?: string | null;
}) {
  return upsertMarketTicker({
    assetId: params.assetId,
    region: params.region,
    currency: params.currency,
    provider: "webhook",
    externalId: params.externalId,
    label: params.label,
    sourceUrl: params.sourceUrl ?? null,
    pollIntervalMinutes: 1440,
  });
}

export async function claimDueMarketTickers(limit = 50) {
  const { rows } = await db.execute<{ id: string }>(sql`
    with due as materialized (
      select id from market_tickers
      where enabled = true
        and provider <> 'webhook'
        and (next_fetch_at is null or next_fetch_at <= now())
      order by next_fetch_at nulls first, id
      limit ${limit} for update skip locked
    )
    update market_tickers
    set next_fetch_at = now() + interval '10 minutes'
    where id in (select id from due)
    returning id
  `);
  return rows;
}

export async function recordMarketTickerFailure(
  tickerId: string,
  errorMessage: string,
  pollIntervalMinutes: number,
  consecutiveFailures: number,
  now = new Date(),
) {
  const failures = consecutiveFailures + 1;
  const backoffMinutes = Math.min(pollIntervalMinutes * Math.pow(2, Math.min(failures, 4)), 1440);
  const nextFetchAt = new Date(now.getTime() + backoffMinutes * 60_000);
  await db
    .update(marketTickers)
    .set({
      lastFetchedAt: now,
      nextFetchAt,
      lastError: errorMessage.slice(0, 500),
      consecutiveFailures: failures,
    })
    .where(eq(marketTickers.id, tickerId));
}

export async function insertMarketPoint(
  input: typeof marketPoints.$inferInsert & { capturedAt: Date },
  pollIntervalMinutes: number,
) {
  return db.transaction(async (tx) => {
    // The ticker update serializes concurrent refreshes before either reads the last quote.
    await tx
      .update(marketTickers)
      .set({
        lastFetchedAt: input.capturedAt,
        nextFetchAt: new Date(+input.capturedAt + pollIntervalMinutes * 60_000),
        lastError: null,
        consecutiveFailures: 0,
      })
      .where(eq(marketTickers.id, input.tickerId));
    const [previous] = await tx
      .select({
        price: marketPoints.price,
        currency: marketPoints.currency,
        change24hPct: marketPoints.change24hPct,
        capturedAt: marketPoints.capturedAt,
      })
      .from(marketPoints)
      .where(eq(marketPoints.tickerId, input.tickerId))
      .orderBy(desc(marketPoints.capturedAt), desc(marketPoints.id))
      .limit(1);
    const [point] = await tx.insert(marketPoints).values(input).returning();
    return { point, previous };
  });
}

export async function getRecentMarketPoints(tickerIds: string[], since: Date) {
  if (!tickerIds.length) return [];
  return db
    .select()
    .from(marketPoints)
    .where(and(inArray(marketPoints.tickerId, tickerIds), gte(marketPoints.capturedAt, since)))
    .orderBy(asc(marketPoints.capturedAt));
}

export async function getLatestMarketPoints(tickerIds: string[]) {
  if (!tickerIds.length) return [];
  const { rows } = await db.execute<{
    id: number;
    ticker_id: string;
    captured_at: Date;
    price: number;
    currency: MarketCurrency;
    price_usd: number;
    price_cny: number;
    change_24h_pct: number | null;
    in_stock: boolean | null;
    meta: Record<string, unknown> | null;
  }>(sql`
    select distinct on (ticker_id)
      id, ticker_id, captured_at, price, currency, price_usd, price_cny, change_24h_pct, in_stock, meta
    from market_points
    where ticker_id = any(${sql.raw(`ARRAY[${tickerIds.map((id) => `'${id}'::uuid`).join(",")}]`)})
    order by ticker_id, captured_at desc
  `);
  return rows.map((r) => ({
    id: r.id,
    tickerId: r.ticker_id,
    capturedAt: new Date(r.captured_at),
    price: r.price,
    currency: r.currency,
    priceUsd: r.price_usd,
    priceCny: r.price_cny,
    change24hPct: r.change_24h_pct,
    inStock: r.in_stock,
    meta: r.meta,
  }));
}

export async function getMarketPointBefore(tickerId: string, before: Date) {
  const [row] = await db
    .select()
    .from(marketPoints)
    .where(and(eq(marketPoints.tickerId, tickerId), lte(marketPoints.capturedAt, before)))
    .orderBy(desc(marketPoints.capturedAt))
    .limit(1);
  return row ?? null;
}

export async function getMarketPointDaysSince(tickerId: string, since: Date): Promise<Set<string>> {
  const { rows } = await db.execute<{ day: string }>(sql`
    select distinct to_char(captured_at at time zone 'UTC', 'YYYY-MM-DD') as day
    from market_points
    where ticker_id = ${tickerId}::uuid
      and captured_at >= ${since}
  `);
  return new Set(rows.map((r) => r.day));
}

export async function backfillMarketPoints(
  rows: Array<{
    tickerId: string;
    capturedAt: Date;
    price: number;
    currency: MarketCurrency;
    priceUsd: number;
    priceCny: number;
    change24hPct?: number | null;
    meta?: Record<string, unknown> | null;
  }>,
) {
  if (!rows.length) return 0;
  await db.insert(marketPoints).values(
    rows.map((r) => ({
      tickerId: r.tickerId,
      capturedAt: r.capturedAt,
      price: r.price,
      currency: r.currency,
      priceUsd: r.priceUsd,
      priceCny: r.priceCny,
      change24hPct: r.change24hPct ?? null,
      inStock: null,
      meta: r.meta ?? null,
    })),
  );
  return rows.length;
}

export async function listAllMarketTickerKeys(): Promise<Set<string>> {
  const rows = await db
    .select({
      assetId: marketTickers.assetId,
      region: marketTickers.region,
      provider: marketTickers.provider,
      externalId: marketTickers.externalId,
    })
    .from(marketTickers);
  return new Set(rows.map((r) => `${r.assetId}|${r.region}|${r.provider}|${r.externalId}`));
}

export async function disableMarketAssetOrDeleteCustom(
  slug: string,
): Promise<"deleted" | "disabled" | "not_found"> {
  const asset = await getMarketAssetBySlug(slug);
  if (!asset) return "not_found";
  const isCustom = Boolean((asset.specs as MarketAssetSpecs | null)?.custom);
  if (isCustom) {
    await db.delete(marketAssets).where(eq(marketAssets.id, asset.id));
    return "deleted";
  }
  await db.update(marketTickers).set({ enabled: false }).where(eq(marketTickers.assetId, asset.id));
  return "disabled";
}

export async function pruneOldCryptoPoints(cutoff: Date) {
  await db.execute(sql`
    delete from market_points mp
    using market_tickers mt
    where mp.ticker_id = mt.id
      and mt.provider = 'crypto'
      and mp.captured_at < ${cutoff}
      and extract(minute from mp.captured_at) <> 0
  `);
}

// ─── FX Rates ─────────────────────────────────────────────────

export async function getAllFxRates() {
  return db.select().from(fxRates);
}

export async function upsertFxRate(pair: string, rate: number, now = new Date()) {
  await db
    .insert(fxRates)
    .values({ pair, rate, updatedAt: now })
    .onConflictDoUpdate({
      target: fxRates.pair,
      set: { rate, updatedAt: now },
    });
}

// ─── Market interests ─────────────────────────────────────────

export async function marketRecipients(assetId: string, slug: string) {
  return db
    .select({ userId: autoRules.userId, channelId: notificationChannels.id })
    .from(autoRules)
    .innerJoin(
      notificationChannels,
      and(
        eq(notificationChannels.userId, autoRules.userId),
        eq(notificationChannels.enabled, true),
        sql`${autoRules.channelIds} ? ${notificationChannels.id}::text`,
      ),
    )
    .leftJoin(
      marketFollows,
      and(eq(marketFollows.userId, autoRules.userId), eq(marketFollows.assetId, assetId)),
    )
    .where(
      and(
        eq(autoRules.kind, "market"),
        eq(autoRules.enabled, true),
        sql`not (${autoRules.excluded} ? ${slug})`,
        or(
          sql`${marketFollows.assetId} is not null`,
          sql`${autoRules.interests} @> ${JSON.stringify([{ value: slug }])}::jsonb`,
        ),
      ),
    );
}

export async function getMarketInterest(userId: string, slug: string) {
  const [interest] = await db
    .select({
      followed: sql<boolean>`${marketFollows.assetId} is not null`,
      excluded: sql<boolean>`coalesce(${autoRules.excluded} ? ${slug}, false)`,
    })
    .from(marketAssets)
    .leftJoin(
      marketFollows,
      and(eq(marketFollows.assetId, marketAssets.id), eq(marketFollows.userId, userId)),
    )
    .leftJoin(autoRules, and(eq(autoRules.userId, userId), eq(autoRules.kind, "market")))
    .where(eq(marketAssets.slug, slug));
  return interest ?? null;
}

export async function changeMarketInterest(
  userId: string,
  slug: string,
  action: "follow" | "unfollow" | "dismiss" | "restore",
) {
  return db.transaction(async (tx) => {
    const [asset] = await tx
      .select({ id: marketAssets.id })
      .from(marketAssets)
      .where(eq(marketAssets.slug, slug));
    if (!asset) return null;
    await tx.insert(autoRules).values({ userId, kind: "market" }).onConflictDoNothing();
    const mine = and(eq(autoRules.userId, userId), eq(autoRules.kind, "market"));
    const [rule] = await tx
      .select({ excluded: autoRules.excluded })
      .from(autoRules)
      .where(mine)
      .for("update");
    const follow = and(eq(marketFollows.userId, userId), eq(marketFollows.assetId, asset.id));
    if (action === "follow") {
      await tx.insert(marketFollows).values({ userId, assetId: asset.id }).onConflictDoNothing();
    } else if (action === "unfollow" || action === "dismiss") {
      await tx.delete(marketFollows).where(follow);
    }
    const wasExcluded = rule.excluded.includes(slug);
    const excluded = action === "dismiss" || (action === "unfollow" && wasExcluded);
    if (excluded !== wasExcluded) {
      await tx
        .update(autoRules)
        .set({
          excluded: excluded
            ? [...rule.excluded, slug]
            : rule.excluded.filter((key) => key !== slug),
          refreshedAt: null,
        })
        .where(mine);
    }
    if (action !== "restore") return { followed: action === "follow", excluded };
    const [row] = await tx.select({ id: marketFollows.assetId }).from(marketFollows).where(follow);
    return { followed: Boolean(row), excluded };
  });
}

export async function ownsNotificationChannels(userId: string, channelIds: string[]) {
  if (!channelIds.length) return true;
  const rows = await db
    .select({ id: notificationChannels.id })
    .from(notificationChannels)
    .where(
      and(eq(notificationChannels.userId, userId), inArray(notificationChannels.id, channelIds)),
    );
  return rows.length === new Set(channelIds).size;
}
