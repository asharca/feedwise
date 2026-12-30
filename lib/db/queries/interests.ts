import { and, desc, eq, gte, lt, or, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  autoRules,
  browseHistory,
  hotEventFollows,
  hotEvents,
  hotItems,
  marketAssets,
  marketTickers,
} from "@/lib/db/schema";
import type { AutoRuleInterest, AutoRuleKind, BrowseKind } from "@/lib/db/schema-types";
import type { ReadTitle } from "@/lib/interests/keywords";

export type AutoRule = typeof autoRules.$inferSelect;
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
        where user_id = ${userId} and is_hidden is not true and (
          read_at >= ${since}
          or (is_starred and updated_at >= ${since})
        )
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

/** A representative live ticker per asset for the interest summary. */
export async function alertableAssets() {
  const rows = await db
    .selectDistinctOn([marketAssets.id], {
      id: marketAssets.id,
      slug: marketAssets.slug,
      name: marketAssets.name,
      symbol: marketAssets.symbol,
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

export type AutoRulePatch = Partial<Pick<AutoRule, "enabled" | "channelIds" | "excluded">>;

export async function patchAutoRule(userId: string, kind: AutoRuleKind, patch: AutoRulePatch) {
  await db
    .insert(autoRules)
    .values({ userId, kind, ...patch })
    .onConflictDoUpdate({ target: [autoRules.userId, autoRules.kind], set: patch });
}

/** Recompute against the latest exclusions without overwriting concurrent feedback. */
export function saveInterests(
  userId: string,
  kind: AutoRuleKind,
  compute: (excluded: ReadonlySet<string>) => AutoRuleInterest[],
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
    return row;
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
