import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  articles,
  browseHistory,
  feeds,
  hotEventItems,
  hotEventPoints,
  hotEvents,
  hotItems,
  hotRanks,
  ruleHotHits,
  rules,
  subscriptions,
  userArticles,
} from "@/lib/db/schema";
import { latestHotSnapshots } from "./hot";

export async function radarBoards(keys: string[], since: Date, baseline: Date) {
  const snapshots = await latestHotSnapshots(keys);
  if (!snapshots.length) return [];
  return db
    .select({
      id: hotItems.id,
      source: hotItems.sourceKey,
      title: hotItems.title,
      url: hotItems.url,
      description: sql<string | null>`left(${hotItems.desc}, 500)`,
      vector: hotItems.embedding,
      createdAt: hotItems.firstSeenAt,
      rank: hotRanks.rank,
      eventId: hotEvents.id,
      eventTitle: hotEvents.title,
      heat: hotEvents.score,
      previous: sql<
        number | null
      >`(select p.score from ${hotEventPoints} p where p.event_id = ${hotEvents.id} and p.captured_at <= ${baseline} order by p.captured_at desc limit 1)`,
    })
    .from(hotRanks)
    .innerJoin(hotItems, eq(hotItems.id, hotRanks.itemId))
    .leftJoin(
      hotEventItems,
      and(eq(hotEventItems.itemId, hotItems.id), sql`${hotEventItems.rank} is not null`),
    )
    .leftJoin(hotEvents, eq(hotEvents.id, hotEventItems.eventId))
    .where(
      and(
        inArray(
          hotRanks.snapshotId,
          snapshots.map((s) => s.id),
        ),
        lte(hotRanks.rank, 30),
        gte(hotItems.lastSeenAt, since),
      ),
    )
    .orderBy(asc(hotRanks.rank), asc(hotItems.id));
}

export function radarArticles(userId: string, since: Date, now: Date) {
  return db
    .select({
      id: articles.id,
      title: articles.title,
      url: articles.url,
      source: feeds.title,
      importance: articles.importance,
      description: sql<
        string | null
      >`left(coalesce(${articles.summary},${articles.contentText}), 600)`,
      createdAt: articles.sortAt,
    })
    .from(articles)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, articles.feedId), eq(subscriptions.userId, userId)),
    )
    .innerJoin(feeds, eq(feeds.id, articles.feedId))
    .leftJoin(
      userArticles,
      and(eq(userArticles.articleId, articles.id), eq(userArticles.userId, userId)),
    )
    .where(
      and(
        gte(articles.sortAt, since),
        lte(articles.sortAt, now),
        sql`${userArticles.isRead} is not true`,
        sql`${userArticles.isHidden} is not true`,
      ),
    )
    .orderBy(desc(articles.sortAt), desc(articles.id))
    .limit(100);
}

export function subscribedFeeds(userId: string) {
  return db
    .select({ url: feeds.url })
    .from(subscriptions)
    .innerJoin(feeds, eq(feeds.id, subscriptions.feedId))
    .where(eq(subscriptions.userId, userId));
}

/** Avoid repeating the user's earlier automatic alerts or articles already read elsewhere. */
export async function knownReports(userId: string, since: Date) {
  const [hits, visited, read] = await Promise.all([
    db
      .select({ url: hotItems.url })
      .from(ruleHotHits)
      .innerJoin(rules, eq(rules.id, ruleHotHits.ruleId))
      .innerJoin(hotItems, eq(hotItems.id, ruleHotHits.itemId))
      .where(and(eq(rules.userId, userId), gte(hotItems.lastSeenAt, since))),
    db
      .select({ key: browseHistory.key })
      .from(browseHistory)
      .where(
        and(
          eq(browseHistory.userId, userId),
          eq(browseHistory.kind, "hotEvent"),
          gte(browseHistory.lastVisitedAt, since),
        ),
      ),
    db
      .select({ url: articles.url })
      .from(userArticles)
      .innerJoin(articles, eq(articles.id, userArticles.articleId))
      .where(and(eq(userArticles.userId, userId), gte(userArticles.readAt, since)))
      .limit(1000),
  ]);
  return { urls: [...hits, ...read].map(({ url }) => url), events: visited.map(({ key }) => key) };
}
