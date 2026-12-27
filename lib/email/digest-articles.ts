import { eq, and, gt, lte, sql, or, inArray, exists, notExists } from "drizzle-orm";
import { db } from "@/lib/db";
import { articleIsVisibleTo } from "@/lib/db/queries/articles";
import {
  emailSentArticles,
  articles,
  feeds,
  subscriptions,
  articleTags,
  tags,
} from "@/lib/db/schema";
import type { DigestArticle } from "@/lib/digest/types";
import { WEEK_MS } from "@/lib/digest/weekly";
import { getSubscriptionSettings } from "./subscription-settings";

export async function getArticlesForEmail(userId: string, cutoff: Date): Promise<DigestArticle[]> {
  const settings = await getSubscriptionSettings(userId);
  if (!settings) return [];
  const { selectedFeeds, selectedTags } = settings;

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
    .from(articles)
    .innerJoin(feeds, eq(articles.feedId, feeds.id))
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.feedId, feeds.id), eq(subscriptions.userId, userId)),
    )
    .where(
      and(
        articleIsVisibleTo(userId),
        // Use arrival time, even for an old article that just appeared in RSS.
        gt(articles.createdAt, new Date(cutoff.getTime() - WEEK_MS)),
        lte(articles.createdAt, cutoff),
        or(
          selectedFeeds.length ? inArray(feeds.id, selectedFeeds) : undefined,
          selectedTags.length
            ? exists(
                db
                  .select({ one: sql`1` })
                  .from(articleTags)
                  .innerJoin(tags, eq(tags.id, articleTags.tagId))
                  .where(
                    and(
                      eq(articleTags.articleId, articles.id),
                      eq(tags.userId, userId),
                      inArray(tags.id, selectedTags),
                    ),
                  ),
              )
            : undefined,
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(emailSentArticles)
            .where(
              and(
                eq(emailSentArticles.userId, userId),
                eq(emailSentArticles.articleId, articles.id),
              ),
            ),
        ),
      ),
    );

  return rows.map((row) => ({ ...row, title: row.title ?? "", url: row.url ?? "" }));
}
