import { eq, and, sql } from "drizzle-orm";
import { articleIsVisibleTo } from "@/lib/db/queries/articles";
import { db } from "@/lib/db";
import {
  emailSentArticles,
  emailDigestLogs,
  emailDigestLogArticles,
  articles,
  feeds,
} from "@/lib/db/schema";
import type { DigestArticle } from "@/lib/digest/types";

export async function getDigestHistory(userId: string, limit: number = 30) {
  return db
    .select({
      id: emailDigestLogs.id,
      sentAt: emailDigestLogs.sentAt,
      articleCount: emailDigestLogs.articleCount,
      status: emailDigestLogs.status,
      errorMessage: emailDigestLogs.errorMessage,
    })
    .from(emailDigestLogs)
    .where(eq(emailDigestLogs.userId, userId))
    .orderBy(sql`${emailDigestLogs.sentAt} desc`)
    .limit(limit);
}

export async function getDigestLogById(logId: string, userId: string) {
  const [row] = await db
    .select({
      id: emailDigestLogs.id,
      sentAt: emailDigestLogs.sentAt,
      articleCount: emailDigestLogs.articleCount,
      status: emailDigestLogs.status,
      errorMessage: emailDigestLogs.errorMessage,
    })
    .from(emailDigestLogs)
    .where(and(eq(emailDigestLogs.id, logId), eq(emailDigestLogs.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function logDigestSendWithArticles(
  userId: string,
  articleIds: string[],
  articleCount: number,
  status: "success" | "failed",
  errorMessage?: string,
): Promise<string> {
  return db.transaction(async (tx) => {
    const [log] = await tx
      .insert(emailDigestLogs)
      .values({
        userId,
        articleCount,
        status,
        errorMessage: errorMessage ?? null,
        sentAt: new Date(),
      })
      .returning({ id: emailDigestLogs.id });

    if (articleIds.length > 0) {
      await tx
        .insert(emailDigestLogArticles)
        .values(
          articleIds.map((articleId) => ({
            logId: log.id,
            articleId,
          })),
        )
        .onConflictDoNothing();
    }

    return log.id;
  });
}

/**
 * Atomically record a successful digest send: mark articles as sent, write
 * the digest log, and link articles to the log — all in one transaction so a
 * crash can't leave articles marked sent without a corresponding log.
 *
 * The worker has already claimed this weekly issue before contacting SMTP.
 */
export async function recordDigestSent(
  userId: string,
  articleIds: string[],
  articleCount: number,
): Promise<string> {
  return db.transaction(async (tx) => {
    if (articleIds.length > 0) {
      await tx
        .insert(emailSentArticles)
        .values(articleIds.map((articleId) => ({ userId, articleId, sentAt: new Date() })))
        .onConflictDoNothing();
    }
    const [log] = await tx
      .insert(emailDigestLogs)
      .values({ userId, articleCount, status: "success", errorMessage: null, sentAt: new Date() })
      .returning({ id: emailDigestLogs.id });
    if (articleIds.length > 0) {
      await tx
        .insert(emailDigestLogArticles)
        .values(articleIds.map((articleId) => ({ logId: log.id, articleId })))
        .onConflictDoNothing();
    }
    return log.id;
  });
}

export async function getArticlesForLog(logId: string, userId: string): Promise<DigestArticle[]> {
  // Defensive ownership check: the join returns no rows if the log is owned
  // by a different user, even if the caller passes a guessed logId.
  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      url: articles.url,
      summary: articles.summary,
      aiSummary: articles.aiSummary,
      importance: articles.importance,
      feedTitle: feeds.title,
      feedId: feeds.id,
      publishedAt: articles.publishedAt,
    })
    .from(emailDigestLogArticles)
    .innerJoin(articles, eq(emailDigestLogArticles.articleId, articles.id))
    .innerJoin(feeds, eq(articles.feedId, feeds.id))
    .innerJoin(
      emailDigestLogs,
      and(eq(emailDigestLogs.id, emailDigestLogArticles.logId), eq(emailDigestLogs.userId, userId)),
    )
    .where(and(eq(emailDigestLogArticles.logId, logId), articleIsVisibleTo(userId)));

  return rows.map((row) => ({ ...row, title: row.title ?? "", url: row.url ?? "" }));
}
