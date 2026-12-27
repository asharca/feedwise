import { and, asc, desc, eq, gt, gte, inArray, isNotNull, lt, notInArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  articles,
  autoRules,
  radar,
  feeds,
  hotEventFollows,
  hotEventItems,
  hotEventPoints,
  hotEvents,
  hotItems,
  hotTrends,
  subscriptions,
  userArticles,
} from "@/lib/db/schema";

const POINT_INTERVAL_MS = 10 * 60_000;

export interface EventUpdate {
  /** Null starts a new event. */
  id: string | null;
  title: string;
  score: number;
  firstSeenAt: Date;
  items: Array<{ id: string; rank: number }>;
}

/** Which event each of these entries currently belongs to. */
export async function readEventMemberships(itemIds: string[]) {
  if (itemIds.length === 0) return [];
  return db
    .select({ itemId: hotEventItems.itemId, eventId: hotEvents.id, title: hotEvents.title })
    .from(hotEventItems)
    .innerJoin(hotEvents, eq(hotEvents.id, hotEventItems.eventId))
    .where(inArray(hotEventItems.itemId, itemIds));
}

/**
 * Apply one clustering run. Events without a cluster cool down to 0 but keep
 * their history. An event whose every entry moved elsewhere was a duplicate:
 * its followers move along and it is removed.
 */
export async function saveHotEvents(updates: EventUpdate[], fingerprint: string, now: Date) {
  const slot = new Date(Math.floor(now.getTime() / POINT_INTERVAL_MS) * POINT_INTERVAL_MS);
  await db.transaction(async (tx) => {
    const continued = updates.flatMap((update) => update.id ?? []);
    const cooled = await tx
      .update(hotEvents)
      .set({ score: 0 })
      .where(and(gt(hotEvents.score, 0), notInArray(hotEvents.id, continued)))
      .returning({ id: hotEvents.id });
    const points = cooled.map(({ id }) => ({ eventId: id, score: 0, sources: 0 }));

    const members: Array<{ itemId: string; eventId: string; rank: number }> = [];
    for (const { id, title, score, firstSeenAt, items } of updates) {
      let eventId = id;
      if (eventId) {
        await tx
          .update(hotEvents)
          .set({
            title,
            score,
            peakScore: sql`greatest(${hotEvents.peakScore}, ${score}::real)`,
            firstSeenAt: sql`least(${hotEvents.firstSeenAt}, ${firstSeenAt.toISOString()}::timestamp)`,
            lastSeenAt: now,
          })
          .where(eq(hotEvents.id, eventId));
      } else {
        const [created] = await tx
          .insert(hotEvents)
          .values({ title, score, peakScore: score, firstSeenAt, lastSeenAt: now })
          .returning({ id: hotEvents.id });
        eventId = created.id;
      }
      points.push({ eventId, score, sources: items.length });
      for (const item of items) members.push({ itemId: item.id, eventId, rank: item.rank });
    }

    const memberIds = members.map((member) => member.itemId);
    const before = new Map(
      memberIds.length
        ? (
            await tx
              .select({ itemId: hotEventItems.itemId, eventId: hotEventItems.eventId })
              .from(hotEventItems)
              .where(inArray(hotEventItems.itemId, memberIds))
          ).map((row) => [row.itemId, row.eventId])
        : [],
    );
    await tx
      .update(hotEventItems)
      .set({ rank: null })
      .where(and(isNotNull(hotEventItems.rank), notInArray(hotEventItems.itemId, memberIds)));
    if (members.length) {
      await tx
        .insert(hotEventItems)
        .values(members.map((member) => ({ ...member, joinedAt: now })))
        .onConflictDoUpdate({
          target: hotEventItems.itemId,
          set: {
            eventId: sql`excluded.event_id`,
            rank: sql`excluded.rank`,
            joinedAt: sql`case when ${hotEventItems.eventId} = excluded.event_id then ${hotEventItems.joinedAt} else excluded.joined_at end`,
          },
        });
    }

    const emptied = await tx
      .select({ id: hotEvents.id })
      .from(hotEvents)
      .where(
        sql`not exists (select 1 from ${hotEventItems} where ${hotEventItems.eventId} = ${hotEvents.id})`,
      );
    for (const { id } of emptied) {
      const successor = members.find((member) => before.get(member.itemId) === id)?.eventId;
      if (successor) {
        await tx.execute(sql`
          insert into hot_event_follows (user_id, event_id, channel_ids, notified_at, created_at)
          select user_id, ${successor}, channel_ids, notified_at, created_at
          from hot_event_follows where event_id = ${id}
          on conflict (user_id, event_id) do nothing`);
      }
    }
    if (emptied.length) {
      await tx.delete(hotEvents).where(
        inArray(
          hotEvents.id,
          emptied.map(({ id }) => id),
        ),
      );
    }

    const removed = new Set(emptied.map(({ id }) => id));
    const kept = points.filter((point) => !removed.has(point.eventId));
    if (kept.length) {
      await tx
        .insert(hotEventPoints)
        .values(kept.map((point) => ({ ...point, capturedAt: slot })))
        .onConflictDoUpdate({
          target: [hotEventPoints.eventId, hotEventPoints.capturedAt],
          set: { score: sql`excluded.score`, sources: sql`excluded.sources` },
        });
    }
    // Same transaction, so a failed run is retried instead of being taken as done.
    const run = { fingerprint, computedAt: now };
    await tx
      .insert(hotTrends)
      .values({ id: 1, ...run })
      .onConflictDoUpdate({ target: hotTrends.id, set: run });
  });
}

const report = {
  id: hotItems.id,
  eventId: hotEventItems.eventId,
  sourceKey: hotItems.sourceKey,
  title: hotItems.title,
  url: hotItems.url,
  rank: hotEventItems.rank,
};

/** Events that are hot right now with their current coverage, hottest first. */
export async function readCurrentEvents(limit: number) {
  const events = await db
    .select()
    .from(hotEvents)
    .where(gt(hotEvents.score, 0))
    .orderBy(desc(hotEvents.score), desc(hotEvents.firstSeenAt), asc(hotEvents.id))
    .limit(limit);
  const ids = events.map((event) => event.id);
  const reports = ids.length
    ? await db
        .select(report)
        .from(hotEventItems)
        .innerJoin(hotItems, eq(hotItems.id, hotEventItems.itemId))
        .where(and(inArray(hotEventItems.eventId, ids), isNotNull(hotEventItems.rank)))
        .orderBy(asc(hotEventItems.rank), asc(hotItems.sourceKey))
    : [];
  return { events, reports };
}

export async function readEventPoints(eventIds: string[], since: Date) {
  if (eventIds.length === 0) return [];
  return db
    .select()
    .from(hotEventPoints)
    .where(and(inArray(hotEventPoints.eventId, eventIds), gte(hotEventPoints.capturedAt, since)))
    .orderBy(asc(hotEventPoints.capturedAt));
}

export async function readEvent(id: string) {
  const rows = await db.select().from(hotEvents).where(eq(hotEvents.id, id));
  const event = rows.at(0);
  if (!event) return null;
  const reports = await db
    .select({ ...report, peakRank: hotItems.peakRank, firstSeenAt: hotItems.firstSeenAt })
    .from(hotEventItems)
    .innerJoin(hotItems, eq(hotItems.id, hotEventItems.itemId))
    .where(eq(hotEventItems.eventId, id))
    .orderBy(desc(hotItems.firstSeenAt), asc(hotEventItems.rank));
  return { event, reports };
}

/** Recent visible articles from the user's subscriptions, for matching against an event. */
export async function readArticlesSince(userId: string, since: Date, limit: number) {
  return db
    .select({
      id: articles.id,
      title: articles.title,
      url: articles.url,
      feedTitle: sql<string | null>`coalesce(${subscriptions.customTitle}, ${feeds.title})`,
      publishedAt: articles.sortAt,
    })
    .from(articles)
    .innerJoin(feeds, eq(feeds.id, articles.feedId))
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
        isNotNull(articles.title),
        gte(articles.sortAt, since),
        sql`${userArticles.isHidden} is not true`,
      ),
    )
    .orderBy(desc(articles.sortAt))
    .limit(limit);
}

export async function readFollows(userId: string) {
  return db
    .select({ eventId: hotEventFollows.eventId, channelIds: hotEventFollows.channelIds })
    .from(hotEventFollows)
    .where(eq(hotEventFollows.userId, userId));
}

/** False when the event no longer exists. */
export async function followEvent(
  userId: string,
  eventId: string,
  channelIds: string[],
  now = new Date(),
) {
  const at = now.toISOString();
  const result = await db.execute(sql`
    insert into hot_event_follows (user_id, event_id, channel_ids, notified_at, created_at)
    select ${userId}, id, ${JSON.stringify(channelIds)}::jsonb, ${at}::timestamp, ${at}::timestamp
    from hot_events where id = ${eventId}
    on conflict (user_id, event_id) do update set channel_ids = excluded.channel_ids`);
  return (result.rowCount ?? 0) > 0;
}

export async function unfollowEvent(userId: string, eventId: string) {
  await db
    .delete(hotEventFollows)
    .where(and(eq(hotEventFollows.userId, userId), eq(hotEventFollows.eventId, eventId)));
}

/** Follows with somewhere to push to whose last push is old enough. */
export async function readDueFollows(notifiedBefore: Date) {
  return db
    .select({
      userId: hotEventFollows.userId,
      eventId: hotEventFollows.eventId,
      channelIds: autoRules.channelIds,
      notifiedAt: hotEventFollows.notifiedAt,
      title: hotEvents.title,
    })
    .from(hotEventFollows)
    .innerJoin(hotEvents, eq(hotEvents.id, hotEventFollows.eventId))
    .innerJoin(
      autoRules,
      and(
        eq(autoRules.userId, hotEventFollows.userId),
        eq(autoRules.kind, "hot"),
        eq(autoRules.enabled, true),
      ),
    )
    .leftJoin(radar, eq(radar.userId, hotEventFollows.userId))
    .where(
      and(
        gt(hotEvents.score, 0),
        sql`jsonb_array_length(${autoRules.channelIds}) > 0`,
        sql`not exists (select 1 from jsonb_array_elements(${radar.state}->'dismissed') d where d->>'key' = 'event:' || ${hotEvents.id}::text)`,
        lt(hotEventFollows.notifiedAt, notifiedBefore),
      ),
    );
}

export async function readCurrentReports(eventIds: string[]) {
  if (eventIds.length === 0) return [];
  return db
    .select({ ...report, joinedAt: hotEventItems.joinedAt })
    .from(hotEventItems)
    .innerJoin(hotItems, eq(hotItems.id, hotEventItems.itemId))
    .where(and(inArray(hotEventItems.eventId, eventIds), isNotNull(hotEventItems.rank)))
    .orderBy(desc(hotEventItems.joinedAt), asc(hotEventItems.rank));
}

export async function markFollowNotified(userId: string, eventId: string, at: Date) {
  await db
    .update(hotEventFollows)
    .set({ notifiedAt: at })
    .where(and(eq(hotEventFollows.userId, userId), eq(hotEventFollows.eventId, eventId)));
}
