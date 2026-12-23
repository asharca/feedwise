import { and, asc, eq, gt, gte, lt, max, notExists, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  articles,
  dailyPicks,
  feeds,
  hotEventItems,
  hotEvents,
  hotItems,
  subscriptions,
  userArticles,
  users,
} from "@/lib/db/schema";
import { listColumns, visibleState } from "./articles";

export async function listPicks(userId: string, day: string) {
  return db
    .select({ ...listColumns, reasons: dailyPicks.reasons })
    .from(dailyPicks)
    .innerJoin(articles, eq(articles.id, dailyPicks.articleId))
    .innerJoin(feeds, eq(feeds.id, articles.feedId))
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, feeds.id), eq(subscriptions.userId, userId)),
    )
    .leftJoin(
      userArticles,
      and(eq(userArticles.articleId, articles.id), eq(userArticles.userId, userId)),
    )
    .where(and(eq(dailyPicks.userId, userId), eq(dailyPicks.day, day), visibleState))
    .orderBy(asc(dailyPicks.position));
}

/** Includes picks whose feed was unsubscribed since: they are not replaced. */
export function countPicks(userId: string, day: string): Promise<number> {
  return db.$count(dailyPicks, and(eq(dailyPicks.userId, userId), eq(dailyPicks.day, day)));
}

export async function lastEditionBefore(userId: string, day: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: max(dailyPicks.createdAt) })
    .from(dailyPicks)
    .where(and(eq(dailyPicks.userId, userId), lt(dailyPicks.day, day)));
  return row.at;
}

/** Unread arrivals that were not picked before. Old posts of a newly added feed don't count. */
export function pickCandidates(userId: string, arrivedAfter: Date, publishedAfter: Date) {
  return db
    .select({
      id: articles.id,
      feedId: articles.feedId,
      title: sql<string>`${articles.title}`,
      url: articles.url,
      importance: articles.importance,
      sortAt: articles.sortAt,
    })
    .from(articles)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, articles.feedId), eq(subscriptions.userId, userId)),
    )
    .leftJoin(
      userArticles,
      and(eq(userArticles.articleId, articles.id), eq(userArticles.userId, userId)),
    )
    .where(
      and(
        gte(articles.createdAt, arrivedAfter),
        gte(articles.sortAt, publishedAfter),
        sql`${articles.title} <> ''`,
        visibleState,
        sql`${userArticles.isRead} is not true`,
        notExists(
          db
            .select({ one: sql`1` })
            .from(dailyPicks)
            .where(and(eq(dailyPicks.userId, userId), eq(dailyPicks.articleId, articles.id))),
        ),
      ),
    );
}

export async function arrivalsByFeed(userId: string, since: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ feedId: articles.feedId, seen: sql<number>`count(*)::int` })
    .from(articles)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, articles.feedId), eq(subscriptions.userId, userId)),
    )
    .where(gte(articles.createdAt, since))
    .groupBy(articles.feedId);
  return new Map(rows.map((row) => [row.feedId, row.seen]));
}

/** What the current hot events link to and are called on each board. */
export function currentEventReports() {
  return db
    .select({
      id: hotEvents.id,
      score: hotEvents.score,
      sources: sql<number>`(count(*) over (partition by ${hotEvents.id}))::int`,
      title: hotItems.title,
      url: hotItems.url,
    })
    .from(hotEvents)
    .innerJoin(hotEventItems, eq(hotEventItems.eventId, hotEvents.id))
    .innerJoin(hotItems, eq(hotItems.id, hotEventItems.itemId))
    .where(and(gt(hotEvents.score, 0), sql`${hotEventItems.rank} is not null`));
}

type NewPick = Pick<typeof dailyPicks.$inferInsert, "reasons"> & { id: string };

interface TakenPick {
  id: string;
  feedId: string;
  title: string;
  url: string | null;
}

/** Two tabs opened at once must not fill the same edition twice, hence the lock. */
export function savePicks(
  userId: string,
  day: string,
  choose: (taken: TakenPick[]) => NewPick[],
): Promise<void> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const taken = await tx
      .select({
        id: articles.id,
        feedId: articles.feedId,
        title: sql<string>`${articles.title}`,
        url: articles.url,
      })
      .from(dailyPicks)
      .innerJoin(articles, eq(articles.id, dailyPicks.articleId))
      .where(and(eq(dailyPicks.userId, userId), eq(dailyPicks.day, day)));
    const picks = choose(taken);
    if (picks.length)
      await tx.insert(dailyPicks).values(
        picks.map(({ id, reasons }, i) => ({
          userId,
          day,
          articleId: id,
          position: taken.length + i,
          reasons,
        })),
      );
  });
}
