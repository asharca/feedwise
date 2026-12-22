import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { articles, subscriptions, userArticles, users } from "@/lib/db/schema";

/**
 * Archived = read without a read time. Everything that marks an article as read
 * on the user's behalf records one, so archived articles stay out of reading
 * history and statistics, and can be told apart to undo it.
 */
const archived = and(eq(userArticles.isRead, true), isNull(userArticles.readAt));

const unread = sql`${userArticles.isRead} is not true and ${userArticles.isStarred} is not true
  and ${userArticles.isHidden} is not true`;

/** Untouched since `before`: marking something unread again restarts its clock. */
function idleSince(before: Date) {
  return and(
    lt(articles.createdAt, before),
    or(isNull(userArticles.updatedAt), lt(userArticles.updatedAt, before)),
  );
}

export async function archiveUnread(userId: string, before: Date): Promise<void> {
  const now = sql`${new Date().toISOString()}::timestamp`;
  await db
    .insert(userArticles)
    .select(
      db
        .select({
          id: sql`gen_random_uuid()`.as("id"),
          userId: sql`${userId}::text`.as("user_id"),
          articleId: articles.id,
          isRead: sql`true`.as("is_read"),
          isStarred: sql`false`.as("is_starred"),
          readAt: sql`null::timestamp`.as("read_at"),
          readProgress: sql`0`.as("read_progress"),
          isHidden: sql`false`.as("is_hidden"),
          updatedAt: now.as("updated_at"),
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
        .where(and(unread, idleSince(before))),
    )
    .onConflictDoUpdate({
      target: [userArticles.userId, userArticles.articleId],
      set: { isRead: true, readAt: null },
      // The user may have opened or starred it in the meantime.
      setWhere: unread,
    });
}

export async function restoreArchived(userId: string): Promise<void> {
  await db
    .update(userArticles)
    .set({ isRead: false })
    .where(and(eq(userArticles.userId, userId), archived));
}

export function countArchived(userId: string): Promise<number> {
  return db.$count(userArticles, and(eq(userArticles.userId, userId), archived));
}

/** How many articles archiving would affect, for each cutoff. */
export async function countUnreadBefore(userId: string, cutoffs: Date[]): Promise<number[]> {
  const counts = cutoffs.map(
    (before) => sql<number>`(count(*) filter (where ${idleSince(before)}))::int`,
  );
  const [row] = await db
    .select(Object.fromEntries(counts.map((count, i) => [String(i), count])))
    .from(articles)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, articles.feedId), eq(subscriptions.userId, userId)),
    )
    .leftJoin(
      userArticles,
      and(eq(userArticles.articleId, articles.id), eq(userArticles.userId, userId)),
    )
    .where(unread);
  return cutoffs.map((_, i) => row[String(i)]);
}

export function usersWithExpiry() {
  return db
    .select({ userId: users.id, settings: users.settings })
    .from(users)
    .where(gt(sql`(${users.settings}->>'expireUnreadDays')::int`, 0));
}
