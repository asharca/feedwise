import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  articles,
  feeds,
  hotEventItems,
  hotEvents,
  hotItems,
  hotRanks,
  hotSnapshots,
  notificationChannels,
  ruleHotHits,
  rules,
  subscriptions,
  tags,
  userArticles,
  users,
} from "@/lib/db/schema";
import type { RuleAction } from "@/lib/db/schema-types";
import type { ArticleState, TagAssignment } from "@/lib/rules/plan";
import type { RuleInput } from "@/lib/rules/validation";
import { latestHotSnapshots } from "./hot";

type RuleRow = typeof rules.$inferSelect;
/** The user's own rules; the automatic one is managed through auto_rules. */
const manual = (userId: string) => and(eq(rules.userId, userId), eq(rules.auto, false));
const owned = (userId: string, id: string) => and(manual(userId), eq(rules.id, id));
export function listRules(userId: string) {
  return db.select().from(rules).where(manual(userId)).orderBy(asc(rules.position), asc(rules.id));
}

export async function ownsReferences(userId: string, actions: RuleAction[]) {
  const tagIds = [...new Set(actions.flatMap((a) => (a.type === "addTag" ? [a.tagId] : [])))];
  const channelIds = [
    ...new Set(actions.flatMap((a) => (a.type === "notify" ? a.channelIds : []))),
  ];
  const [t, c] = await Promise.all([
    tagIds.length
      ? db
          .select({ id: tags.id })
          .from(tags)
          .where(and(eq(tags.userId, userId), inArray(tags.id, tagIds)))
      : [],
    channelIds.length
      ? db
          .select({ id: notificationChannels.id })
          .from(notificationChannels)
          .where(
            and(
              eq(notificationChannels.userId, userId),
              inArray(notificationChannels.id, channelIds),
            ),
          )
      : [],
  ]);
  return t.length === tagIds.length && c.length === channelIds.length;
}

export function createRule(userId: string, input: RuleInput) {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const [last] = await tx
      .select({ position: rules.position })
      .from(rules)
      .where(eq(rules.userId, userId))
      .orderBy(desc(rules.position))
      .limit(1);
    const [row] = await tx
      .insert(rules)
      .values({ ...input, userId, position: (last?.position ?? -1) + 1 })
      .returning();
    return row;
  });
}

export function updateRule(
  userId: string,
  id: string,
  build: (current: RuleRow) => Promise<RuleInput>,
) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(rules).where(owned(userId, id)).for("update");
    if (!current) return null;
    const input = await build(current);
    const [row] = await tx
      .update(rules)
      .set({ ...input, updatedAt: new Date() })
      .where(owned(userId, id))
      .returning();
    return row;
  });
}

export async function deleteRule(userId: string, id: string) {
  const [row] = await db.delete(rules).where(owned(userId, id)).returning({ id: rules.id });
  return row;
}

export function reorderRules(userId: string, ids: string[]) {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const current = await tx
      .select({ id: rules.id })
      .from(rules)
      .where(manual(userId))
      .for("update");
    const wanted = new Set(ids);
    if (current.length !== ids.length || !current.every((r) => wanted.has(r.id))) return false;
    await tx.execute(sql`update rules set position = ord - 1, updated_at = now()
      from jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) with ordinality as ordering(id, ord)
      where rules.user_id = ${userId} and rules.id = ordering.id::uuid`);
    return true;
  });
}

const articleFields = {
  id: articles.id,
  feedId: articles.feedId,
  url: articles.url,
  author: articles.author,
  title: sql<string>`coalesce(${articles.title}, '')`,
  content: sql<string>`left(concat_ws(E'\\n', ${articles.contentText}, ${articles.summary}), 5000)`,
};

export function newArticleSubjects(feedId: string, ids: string[]) {
  return db
    .select(articleFields)
    .from(articles)
    .where(and(eq(articles.feedId, feedId), inArray(articles.id, ids)))
    .orderBy(desc(articles.sortAt), desc(articles.id));
}

export function subscriberRules(feedId: string) {
  return db
    .select({ rule: rules, folderId: subscriptions.folderId })
    .from(rules)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.userId, rules.userId), eq(subscriptions.feedId, feedId)),
    )
    .where(and(eq(rules.enabled, true), eq(rules.scope, "article")))
    .orderBy(asc(rules.position), asc(rules.id));
}

export function enabledHotRules() {
  return db
    .select()
    .from(rules)
    .where(and(eq(rules.enabled, true), eq(rules.auto, false), eq(rules.scope, "hot")))
    .orderBy(asc(rules.position), asc(rules.id));
}

/** Current events, hottest first, with what a rule can match on. */
export async function readHotEventSubjects() {
  const rows = await db
    .select({
      eventId: hotEvents.id,
      eventTitle: hotEvents.title,
      score: hotEvents.score,
      lastSeenAt: hotEvents.lastSeenAt,
      title: hotItems.title,
      url: hotItems.url,
      content: hotItems.desc,
      hotSource: hotItems.sourceKey,
    })
    .from(hotEvents)
    .innerJoin(hotEventItems, eq(hotEventItems.eventId, hotEvents.id))
    .innerJoin(hotItems, eq(hotItems.id, hotEventItems.itemId))
    .where(and(gt(hotEvents.score, 0), isNotNull(hotEventItems.rank)))
    .orderBy(desc(hotEvents.score), asc(hotEvents.id), asc(hotEventItems.rank));
  const events = new Map<
    string,
    { id: string; title: string; score: number; lastSeenAt: Date; reports: typeof rows }
  >();
  for (const row of rows) {
    const event = events.get(row.eventId);
    if (event) event.reports.push(row);
    else {
      events.set(row.eventId, {
        id: row.eventId,
        title: row.eventTitle,
        score: row.score,
        lastSeenAt: row.lastSeenAt,
        reports: [row],
      });
    }
  }
  return [...events.values()];
}

/** What these boards list right now that is not part of a current event, best ranked first. */
export async function readStandaloneSubjects(sourceKeys: string[]) {
  if (!sourceKeys.length) return [];
  const snapshots = await latestHotSnapshots(sourceKeys);
  if (!snapshots.length) return [];
  const rows = await db
    .select({
      id: hotItems.id,
      title: hotItems.title,
      url: hotItems.url,
      content: hotItems.desc,
      hotSource: hotItems.sourceKey,
      rank: hotRanks.rank,
      lastSeenAt: hotSnapshots.capturedAt,
    })
    .from(hotRanks)
    .innerJoin(hotSnapshots, eq(hotSnapshots.id, hotRanks.snapshotId))
    .innerJoin(hotItems, eq(hotItems.id, hotRanks.itemId))
    .leftJoin(
      hotEventItems,
      and(eq(hotEventItems.itemId, hotItems.id), isNotNull(hotEventItems.rank)),
    )
    .where(
      and(
        inArray(
          hotRanks.snapshotId,
          snapshots.map((snapshot) => snapshot.id),
        ),
        isNull(hotEventItems.itemId),
      ),
    )
    .orderBy(asc(hotRanks.rank), asc(hotItems.sourceKey));
  return rows.map(({ id, rank, lastSeenAt, ...report }) => ({
    id,
    title: report.title,
    score: 0,
    lastSeenAt,
    reports: [report],
    entry: { rank, url: report.url, desc: report.content },
  }));
}

/** Like claimHotEvents, for entries outside events; shares its record of what was alerted. */
export async function claimHotItems(ruleId: string, itemIds: string[]) {
  const claimed = await db
    .insert(ruleHotHits)
    .values(itemIds.map((itemId) => ({ ruleId, itemId })))
    .onConflictDoNothing()
    .returning({ itemId: ruleHotHits.itemId });
  return claimed.map((row) => row.itemId);
}

/** Record the events this rule has not alerted on yet and return their IDs. */
export function claimHotEvents(ruleId: string, eventIds: string[]) {
  return db.transaction(async (tx) => {
    const seen = await tx
      .selectDistinct({ eventId: hotEventItems.eventId })
      .from(ruleHotHits)
      .innerJoin(hotEventItems, eq(hotEventItems.itemId, ruleHotHits.itemId))
      .where(and(eq(ruleHotHits.ruleId, ruleId), inArray(hotEventItems.eventId, eventIds)));
    const known = new Set(seen.map((row) => row.eventId));
    const items = await tx
      .select({ itemId: hotEventItems.itemId })
      .from(hotEventItems)
      .where(inArray(hotEventItems.eventId, eventIds));
    // Known events are topped up too, so coverage that later splits off stays quiet.
    if (items.length) {
      await tx
        .insert(ruleHotHits)
        .values(items.map(({ itemId }) => ({ ruleId, itemId })))
        .onConflictDoNothing();
    }
    return eventIds.filter((id) => !known.has(id));
  });
}

/** JSON recordsets keep the parameter count independent of subscriber and item counts. */
export async function writeArticleActions(states: ArticleState[], assignments: TagAssignment[]) {
  if (!states.length && !assignments.length) return;
  await db.transaction(async (tx) => {
    if (states.length)
      await tx.execute(sql`
      insert into user_articles (user_id, article_id, is_read, read_at, is_starred, is_hidden)
      select "userId", "articleId", read, case when read then now() end, star, hide
      from jsonb_to_recordset(${JSON.stringify(states)}::jsonb)
        as s("userId" text, "articleId" uuid, read boolean, star boolean, hide boolean)
      order by "userId", "articleId"
      on conflict (user_id, article_id) do update set
        is_read = user_articles.is_read or excluded.is_read,
        read_at = coalesce(user_articles.read_at, excluded.read_at),
        is_starred = user_articles.is_starred or excluded.is_starred,
        is_hidden = user_articles.is_hidden or excluded.is_hidden`);
    if (assignments.length)
      await tx.execute(sql`
      insert into article_tags (article_id, tag_id, source)
      select a."articleId", t.id, 'user'
      from jsonb_to_recordset(${JSON.stringify(assignments)}::jsonb) as a("userId" text, "articleId" uuid, "tagId" uuid)
      join tags t on t.id = a."tagId" and t.user_id = a."userId"
      order by a."articleId", t.id on conflict do nothing`);
  });
}

export function previewArticles(userId: string, since: Date, offset: number, limit: number) {
  return db
    .select({
      ...articleFields,
      folderId: subscriptions.folderId,
      at: articles.sortAt,
      source: sql<string>`coalesce(${subscriptions.customTitle}, ${feeds.title}, ${feeds.url})`,
    })
    .from(subscriptions)
    .innerJoin(articles, eq(articles.feedId, subscriptions.feedId))
    .innerJoin(feeds, eq(feeds.id, articles.feedId))
    .leftJoin(
      userArticles,
      and(eq(userArticles.articleId, articles.id), eq(userArticles.userId, userId)),
    )
    .where(
      and(
        eq(subscriptions.userId, userId),
        gte(articles.sortAt, since),
        sql`${userArticles.isHidden} is not true`,
      ),
    )
    .orderBy(desc(articles.sortAt), desc(articles.id))
    .offset(offset)
    .limit(limit);
}
