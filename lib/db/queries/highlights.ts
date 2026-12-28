import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { articleHighlights as clips, articles, subscriptions } from "@/lib/db/schema";
import { articleIsVisibleTo } from "./articles";
import { articlePage, type ArticleCursor } from "@/lib/search/article-cursor";
import type { HighlightInput } from "@/lib/reader/highlights";

const fields = {
  id: clips.id,
  articleId: clips.articleId,
  start: clips.start,
  text: clips.text,
  prefix: clips.prefix,
  suffix: clips.suffix,
  createdAt: clips.createdAt,
};
const title = sql<string>`coalesce(${articles.title}, '无标题')`;

export async function saveHighlight(userId: string, input: HighlightInput) {
  const [source] = await db
    .select({ title })
    .from(articles)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, articles.feedId), eq(subscriptions.userId, userId)),
    )
    .where(and(eq(articles.id, input.articleId), articleIsVisibleTo(userId)));
  if (!source) return null;
  const [inserted] = await db
    .insert(clips)
    .values({ ...input, userId })
    .onConflictDoNothing()
    .returning(fields);
  if (inserted) return { ...inserted, ...source };
  const [existing] = await db
    .select(fields)
    .from(clips)
    .where(
      and(
        eq(clips.userId, userId),
        eq(clips.articleId, input.articleId),
        eq(clips.start, input.start),
        eq(clips.text, input.text),
      ),
    );
  return existing ? { ...existing, ...source } : null;
}

export async function listHighlights(
  userId: string,
  articleId: string | undefined,
  limit: number,
  cursor?: ArticleCursor,
) {
  const query = db
    .select({
      ...fields,
      title,
      cursorAt: sql<string>`to_char(${clips.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    })
    .from(clips)
    .innerJoin(articles, eq(articles.id, clips.articleId))
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, articles.feedId), eq(subscriptions.userId, userId)),
    )
    .where(
      and(
        eq(clips.userId, userId),
        articleIsVisibleTo(userId),
        articleId ? eq(clips.articleId, articleId) : undefined,
        !articleId && cursor
          ? sql`(${clips.createdAt},${clips.id}) < (${cursor.at}::timestamp,${cursor.id}::uuid)`
          : undefined,
      ),
    );
  if (articleId) {
    const rows = await query.orderBy(clips.start);
    return articlePage(rows, rows.length);
  }
  return articlePage(
    await query.orderBy(desc(clips.createdAt), desc(clips.id)).limit(limit + 1),
    limit,
  );
}

export async function removeHighlight(userId: string, id: string) {
  const rows = await db
    .delete(clips)
    .where(and(eq(clips.id, id), eq(clips.userId, userId)))
    .returning({ id: clips.id });
  return rows.length > 0;
}
