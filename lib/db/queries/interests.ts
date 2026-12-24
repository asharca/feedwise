import { and, desc, eq, gte, lt, notInArray, or, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  autoRules,
  browseHistory,
  hotEventFollows,
  hotEvents,
  hotItems,
  marketAlerts,
  marketAssets,
  marketTickers,
  rules,
} from "@/lib/db/schema";
import type {
  AutoRuleInterest,
  AutoRuleKind,
  BrowseKind,
  MarketRegion,
} from "@/lib/db/schema-types";
import type { ReadTitle } from "@/lib/interests/keywords";

export type AutoRule = typeof autoRules.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const EVENTS = "hot-events";

/**
 * Titles the user actually read. is_read alone also covers "mark all as read"
 * (rows sharing one timestamp), skimming past, and rules that mark on arrival.
 */
export async function readTitles(userId: string, since: Date): Promise<ReadTitle[]> {
  const [articles, visited, followed] = await Promise.all([
    db.execute<{ title: string; source: string; weight: number }>(sql`
      with states as (
        select article_id, read_at, is_starred, read_progress,
          count(*) over (partition by read_at) as batch,
          lead(read_at) over (order by read_at) - read_at as dwell
        from user_articles
        where user_id = ${userId} and read_at >= ${since}
      )
      select a.title, a.feed_id::text as source,
        case when s.is_starred then 3 when s.read_progress > 0 then 2 else 1 end as weight
      from states s join articles a on a.id = s.article_id
      where a.title <> '' and (
        s.is_starred or s.read_progress > 0 or (
          s.batch = 1
          and (s.dwell is null or s.dwell >= interval '5 seconds')
          and s.read_at > a.created_at + interval '1 minute'
        )
      )`),
    db
      .select({ title: browseHistory.title })
      .from(browseHistory)
      .where(
        and(
          eq(browseHistory.userId, userId),
          eq(browseHistory.kind, "hotEvent"),
          gte(browseHistory.lastVisitedAt, since),
        ),
      ),
    db
      .select({ title: hotEvents.title })
      .from(hotEventFollows)
      .innerJoin(hotEvents, eq(hotEvents.id, hotEventFollows.eventId))
      .where(eq(hotEventFollows.userId, userId)),
  ]);
  return [
    ...articles.rows,
    ...visited.map(({ title }) => ({ title, source: EVENTS, weight: 2 })),
    ...followed.map(({ title }) => ({ title, source: EVENTS, weight: 3 })),
  ];
}

export async function recentHeadlines(limit: number): Promise<string[]> {
  const rows = await db
    .select({ title: hotItems.title })
    .from(hotItems)
    .orderBy(desc(hotItems.lastSeenAt))
    .limit(limit);
  return rows.map((row) => row.title);
}

export async function assetVisits(userId: string, since: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ slug: browseHistory.key, visits: browseHistory.visits })
    .from(browseHistory)
    .where(
      and(
        eq(browseHistory.userId, userId),
        eq(browseHistory.kind, "marketAsset"),
        gte(browseHistory.lastVisitedAt, since),
      ),
    );
  return new Map(rows.map((row) => [row.slug, row.visits]));
}

/** Assets that still have a live quote, with the market their alerts follow. */
export async function alertableAssets() {
  const rows = await db
    .selectDistinctOn([marketAssets.id], {
      id: marketAssets.id,
      slug: marketAssets.slug,
      name: marketAssets.name,
      symbol: marketAssets.symbol,
      region: marketTickers.region,
      tickerId: marketTickers.id,
    })
    .from(marketAssets)
    .innerJoin(marketTickers, eq(marketTickers.assetId, marketAssets.id))
    .where(eq(marketTickers.enabled, true))
    // Second-hand prices in China swing by 20% a day; prefer the steadier market.
    .orderBy(marketAssets.id, sql`${marketTickers.region} = 'cn'`, desc(marketTickers.region));
  return rows;
}

/** One 24h change per day and ticker, over the last 60 days. */
export async function dailyChanges(tickerIds: string[]): Promise<Map<string, number[]>> {
  if (!tickerIds.length) return new Map();
  const { rows } = await db.execute<{ ticker_id: string; changes: number[] }>(sql`
    select ticker_id, array_agg(change_24h_pct) as changes from (
      select distinct on (ticker_id, captured_at::date) ticker_id, change_24h_pct
      from market_points
      where ticker_id in ${tickerIds}
        and captured_at > now() - interval '60 days' and change_24h_pct is not null
      order by ticker_id, captured_at::date, captured_at desc
    ) days group by ticker_id`);
  return new Map(rows.map((row) => [row.ticker_id, row.changes]));
}

export function listAutoRules(userId: string): Promise<AutoRule[]> {
  return db.select().from(autoRules).where(eq(autoRules.userId, userId));
}

export type AutoRulePatch = Partial<
  Pick<AutoRule, "enabled" | "channelIds" | "minHeat" | "excluded">
>;

export async function patchAutoRule(userId: string, kind: AutoRuleKind, patch: AutoRulePatch) {
  await db
    .insert(autoRules)
    .values({ userId, kind, ...patch })
    .onConflictDoUpdate({ target: [autoRules.userId, autoRules.kind], set: patch });
}

/** Recompute one kind and bring the rule or alerts it stands for in line. */
export function saveInterests(
  userId: string,
  kind: AutoRuleKind,
  compute: (excluded: ReadonlySet<string>) => AutoRuleInterest[],
  assets: ReadonlyMap<string, { id: string; region: MarketRegion }>,
) {
  return db.transaction(async (tx) => {
    await tx.insert(autoRules).values({ userId, kind }).onConflictDoNothing();
    const where = and(eq(autoRules.userId, userId), eq(autoRules.kind, kind));
    const [current] = await tx.select().from(autoRules).where(where).for("update");
    const interests = compute(new Set(current.excluded));
    const [row] = await tx
      .update(autoRules)
      .set({ interests, refreshedAt: new Date() })
      .where(where)
      .returning();
    if (kind === "hot") await writeHotRule(tx, row);
    else await writeMarketAlerts(tx, row, assets);
    return row;
  });
}

async function writeHotRule(tx: Tx, row: AutoRule) {
  const values = {
    name: "兴趣推送",
    enabled: row.enabled && row.channelIds.length > 0 && row.interests.length > 0,
    minHeat: row.minHeat,
    conditions: row.interests.map(({ value, board }) =>
      board
        ? { field: "hotSource" as const, op: "equals" as const, value }
        : { field: "title" as const, op: "contains" as const, value },
    ),
    actions: [{ type: "notify" as const, channelIds: row.channelIds }],
    updatedAt: new Date(),
  };
  // Disabled rather than deleted: the rule remembers which events it alerted on.
  await tx
    .insert(rules)
    .values({ userId: row.userId, auto: true, scope: "hot", matchMode: "any", ...values })
    .onConflictDoUpdate({ target: rules.userId, targetWhere: sql`auto`, set: values });
}

async function writeMarketAlerts(
  tx: Tx,
  row: AutoRule,
  assets: ReadonlyMap<string, { id: string; region: MarketRegion }>,
) {
  const active = row.enabled && row.channelIds.length > 0;
  const alerts = (active ? row.interests : []).flatMap(({ value, thresholdPct }) => {
    const asset = assets.get(value);
    if (!asset || thresholdPct === undefined) return [];
    return (["pct_drop_24h", "pct_rise_24h"] as const).map((kind) => ({
      userId: row.userId,
      assetId: asset.id,
      region: asset.region,
      kind,
      threshold: thresholdPct,
      channelIds: row.channelIds,
      cooldownMinutes: 24 * 60,
      auto: true,
    }));
  });
  const mine = and(eq(marketAlerts.userId, row.userId), eq(marketAlerts.auto, true));
  // Turning it off keeps the rows, and with them the cooldown.
  await tx
    .update(marketAlerts)
    .set({ enabled: false })
    .where(
      alerts.length
        ? and(
            mine,
            notInArray(
              marketAlerts.assetId,
              alerts.map((alert) => alert.assetId),
            ),
          )
        : mine,
    );
  if (!alerts.length) return;
  await tx
    .insert(marketAlerts)
    .values(alerts)
    .onConflictDoUpdate({
      target: [marketAlerts.userId, marketAlerts.assetId, marketAlerts.kind],
      targetWhere: sql`auto`,
      set: {
        enabled: true,
        region: sql`excluded.region`,
        threshold: sql`excluded.threshold`,
        channelIds: sql`excluded.channel_ids`,
        updatedAt: new Date(),
      },
    });
}

export async function usersWithStaleAutoRules(before: Date): Promise<string[]> {
  const rows = await db
    .selectDistinct({ userId: autoRules.userId })
    .from(autoRules)
    .where(
      and(
        eq(autoRules.enabled, true),
        or(isNull(autoRules.refreshedAt), lt(autoRules.refreshedAt, before)),
      ),
    );
  return rows.map((row) => row.userId);
}

/** Reopening within half an hour is still the same visit. False if there is no such page. */
export async function recordVisit(userId: string, kind: BrowseKind, key: string) {
  const [page] =
    kind === "hotEvent"
      ? await db.select({ title: hotEvents.title }).from(hotEvents).where(eq(hotEvents.id, key))
      : await db
          .select({ title: marketAssets.name })
          .from(marketAssets)
          .where(eq(marketAssets.slug, key));
  if (!page) return false;
  const now = new Date();
  await db
    .insert(browseHistory)
    .values({ userId, kind, key, title: page.title, lastVisitedAt: now })
    .onConflictDoUpdate({
      target: [browseHistory.userId, browseHistory.kind, browseHistory.key],
      set: {
        title: page.title,
        visits: sql`${browseHistory.visits} + 1`,
        lastVisitedAt: now,
      },
      setWhere: lt(browseHistory.lastVisitedAt, new Date(now.getTime() - 30 * 60_000)),
    });
  return true;
}

export async function pruneBrowseHistory(before: Date) {
  await db.delete(browseHistory).where(lt(browseHistory.lastVisitedAt, before));
}
