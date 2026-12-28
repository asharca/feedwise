import { and, asc, desc, eq, gt, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { getUserTagsWithCounts, savedProgressUpdate } from "@/lib/db/queries/articles";
import { getFolders, getSubscriptions } from "@/lib/db/queries/feeds";
import { articles, feeds, subscriptions, userArticles } from "@/lib/db/schema";
import type { ContentView } from "@/lib/db/schema-types";
import { buildSignedImageProxyPath } from "@/lib/images/sign";

export const MobileMutationSchema = z
  .object({
    articleId: z.string().uuid(),
    isRead: z.boolean().optional(),
    isStarred: z.boolean().optional(),
    readProgress: z.number().min(0).max(1).optional(),
    clientUpdatedAt: z.string().datetime().optional(),
  })
  .refine(
    (m) => m.isRead !== undefined || m.isStarred !== undefined || m.readProgress !== undefined,
    { message: "At least one state field is required" },
  );

export const MobileMutationsBatchSchema = z.object({
  mutations: z.array(MobileMutationSchema).min(1).max(200),
});

export type MobileMutation = z.infer<typeof MobileMutationSchema>;

export interface MobileSyncOptions {
  cursor?: Date;
  afterSeq?: number;
  limit?: number;
}

const DEFAULT_SYNC_LIMIT = 100;
const MAX_SYNC_LIMIT = 200;

function absolutize(path: string | null, origin?: string): string | null {
  if (!path) return null;
  if (!origin || !path.startsWith("/")) return path;
  return `${origin.replace(/\/+$/, "")}${path}`;
}

export async function getMobileSync(userId: string, opts: MobileSyncOptions = {}, origin?: string) {
  // Capture watermark before reading so concurrent updates are picked up next cycle.
  const serverTime = new Date().toISOString();
  const limit = Math.max(1, Math.min(MAX_SYNC_LIMIT, opts.limit ?? DEFAULT_SYNC_LIMIT));
  const viewExpr = sql<ContentView>`coalesce(${subscriptions.view}, ${feeds.defaultView}, 'article')`;
  const visibleState = sql`${userArticles.isHidden} is not true`;

  const [folderRows, subscriptionRows, tagRows] = await Promise.all([
    getFolders(userId),
    getSubscriptions(userId),
    getUserTagsWithCounts(userId),
  ]);

  const articleSelect = {
    seq: articles.seq,
    id: articles.id,
    feedId: articles.feedId,
    feedTitle: feeds.title,
    url: articles.url,
    title: articles.title,
    author: articles.author,
    summary: articles.summary,
    aiSummary: articles.aiSummary,
    importance: articles.importance,
    imageUrl: articles.imageUrl,
    media: articles.media,
    view: viewExpr,
    publishedAt: articles.publishedAt,
    createdAt: articles.createdAt,
    fullContentStatus: articles.fullContentStatus,
    isRead: sql<boolean>`coalesce(${userArticles.isRead}, false)`,
    isStarred: sql<boolean>`coalesce(${userArticles.isStarred}, false)`,
    readProgress: sql<number>`coalesce(${userArticles.readProgress}, 0)`,
  };

  const isIncremental = opts.afterSeq !== undefined;
  const articleRows = await db
    .select(articleSelect)
    .from(articles)
    .innerJoin(feeds, eq(articles.feedId, feeds.id))
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, feeds.id), eq(subscriptions.userId, userId)),
    )
    .leftJoin(
      userArticles,
      and(eq(userArticles.articleId, articles.id), eq(userArticles.userId, userId)),
    )
    .where(and(visibleState, isIncremental ? gt(articles.seq, opts.afterSeq!) : undefined))
    .orderBy(
      isIncremental ? asc(articles.seq) : desc(articles.sortAt),
      isIncremental ? asc(articles.id) : desc(articles.id),
    )
    .limit(limit + 1);

  const hasMore = articleRows.length > limit;
  const page = hasMore ? articleRows.slice(0, limit) : articleRows;
  const nextSeq = page.length > 0 ? Math.max(...page.map((row) => row.seq)) : (opts.afterSeq ?? 0);

  const stateChanges = opts.cursor
    ? await db
        .select({
          articleId: userArticles.articleId,
          isRead: sql<boolean>`coalesce(${userArticles.isRead}, false)`,
          isStarred: sql<boolean>`coalesce(${userArticles.isStarred}, false)`,
          readProgress: sql<number>`coalesce(${userArticles.readProgress}, 0)`,
          isHidden: userArticles.isHidden,
          readAt: userArticles.readAt,
          updatedAt: userArticles.updatedAt,
        })
        .from(userArticles)
        .where(and(eq(userArticles.userId, userId), gte(userArticles.updatedAt, opts.cursor)))
        .orderBy(asc(userArticles.updatedAt))
    : [];

  return {
    serverTime,
    hasMore,
    nextSeq,
    folders: folderRows.map((f) => ({
      id: f.id,
      name: f.name,
      parentId: f.parentId,
      position: f.position,
    })),
    feeds: subscriptionRows.map((s) => ({
      id: s.id,
      feedId: s.feedId,
      url: s.url,
      title: s.title ?? s.feedTitle ?? s.url,
      feedTitle: s.feedTitle,
      siteUrl: s.siteUrl,
      iconUrl: s.iconUrl,
      signedIconUrl: absolutize(buildSignedImageProxyPath(s.iconUrl, 96), origin),
      folderId: s.folderId,
      position: s.position,
      view: s.view,
      fetchFullText: s.fetchFullText,
      unreadCount: s.unreadCount,
      lastFetchedAt: s.lastFetchedAt?.toISOString() ?? null,
      lastFetchError: s.lastFetchError,
      errorCode: s.errorCode,
      consecutiveFailures: s.consecutiveFailures,
    })),
    tags: tagRows.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      articleCount: Number(t.articleCount ?? 0),
    })),
    articles: page.map((a) => ({
      seq: a.seq,
      id: a.id,
      feedId: a.feedId,
      feedTitle: a.feedTitle,
      url: a.url,
      title: a.title,
      author: a.author,
      summary: a.summary,
      aiSummary: a.aiSummary,
      importance: a.importance,
      imageUrl: a.imageUrl,
      signedImageUrl: absolutize(buildSignedImageProxyPath(a.imageUrl, 640), origin),
      media: a.media,
      view: a.view,
      publishedAt: a.publishedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
      fullContentStatus: a.fullContentStatus,
      isRead: a.isRead,
      isStarred: a.isStarred,
      readProgress: a.readProgress,
    })),
    stateChanges: stateChanges.map((sc) => ({
      articleId: sc.articleId,
      isRead: sc.isRead,
      isStarred: sc.isStarred,
      readProgress: sc.readProgress,
      isHidden: sc.isHidden,
      readAt: sc.readAt?.toISOString() ?? null,
      updatedAt: sc.updatedAt.toISOString(),
    })),
  };
}

export async function applyMobileMutations(
  userId: string,
  mutations: MobileMutation[],
): Promise<{ applied: number; skipped: number; serverTime: string }> {
  const serverTime = new Date().toISOString();
  let applied = 0;
  let skipped = 0;

  for (const m of mutations) {
    const clientAt = m.clientUpdatedAt ? new Date(m.clientUpdatedAt) : null;

    // Ensure the target article belongs to one of the user's subscribed feeds.
    const [eligible] = await db
      .select({ id: articles.id })
      .from(articles)
      .innerJoin(
        subscriptions,
        and(eq(subscriptions.feedId, articles.feedId), eq(subscriptions.userId, userId)),
      )
      .where(eq(articles.id, m.articleId));

    if (!eligible) {
      skipped++;
      continue;
    }

    const updates: Partial<typeof userArticles.$inferInsert> = {
      updatedAt: new Date(),
    };
    const insertValues: typeof userArticles.$inferInsert = {
      userId,
      articleId: m.articleId,
      updatedAt: new Date(),
    };

    if (m.isRead !== undefined) {
      updates.isRead = m.isRead;
      insertValues.isRead = m.isRead;
      if (m.isRead) {
        const now = new Date();
        updates.readAt = now;
        insertValues.readAt = now;
      }
    }
    if (m.isStarred !== undefined) {
      updates.isStarred = m.isStarred;
      insertValues.isStarred = m.isStarred;
    }
    if (m.readProgress !== undefined) {
      insertValues.readProgress = m.readProgress;
    }

    const whereCond = clientAt
      ? sql`${userArticles.isHidden} is not true and ${userArticles.updatedAt} <= ${clientAt.toISOString()}::timestamp`
      : sql`${userArticles.isHidden} is not true`;

    const result = await db
      .insert(userArticles)
      .values(insertValues)
      .onConflictDoUpdate({
        target: [userArticles.userId, userArticles.articleId],
        set: {
          ...updates,
          readProgress:
            m.isRead === false || m.readProgress === undefined
              ? m.readProgress
              : savedProgressUpdate,
        },
        setWhere: whereCond,
      })
      .returning({ articleId: userArticles.articleId });

    if (result.length > 0) applied++;
    else skipped++;
  }

  return { applied, skipped, serverTime };
}
