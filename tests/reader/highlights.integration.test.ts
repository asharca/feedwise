// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, describe } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { users, feeds, articles, subscriptions, userArticles } from "@/lib/db/schema";
import { listHighlights, removeHighlight, saveHighlight } from "@/lib/db/queries/highlights";
import { decodeCursor } from "@/lib/search/article-cursor";

describe.skipIf(process.env.FEEDWISE_TEST_POSTGRES !== "1")("private article excerpts", () => {
  const a = randomUUID(),
    b = randomUUID(),
    feedId = randomUUID(),
    articleId = randomUUID();
  const clip = { articleId, start: 0, text: "文字", prefix: "", suffix: "" };
  beforeAll(async () => {
    await db.insert(users).values([a, b].map((id) => ({ id, email: `${id}@example.test` })));
    await db.insert(feeds).values({ id: feedId, url: `https://example.test/${feedId}` });
    await db.insert(subscriptions).values({ userId: a, feedId });
    await db
      .insert(articles)
      .values({
        feedId,
        id: articleId,
        title: "原文",
        guid: articleId,
        contentHtml: "<p>文字文字</p>",
      });
  });
  afterAll(async () => {
    await db.delete(feeds).where(eq(feeds.id, feedId));
    await db.delete(users).where(inArray(users.id, [a, b]));
  });
  it("keeps concurrent saves idempotent, paginates repeated quotes and guards the owner", async () => {
    expect(await saveHighlight(b, clip)).toBeNull();
    const [first, retry] = await Promise.all([saveHighlight(a, clip), saveHighlight(a, clip)]);
    expect(first?.id).toBeTruthy();
    expect(first?.id).toBe(retry?.id);
    await db.insert(subscriptions).values({ userId: b, feedId });
    expect(await removeHighlight(b, first!.id)).toBe(false);
    expect((await listHighlights(b, articleId, 50)).items).toEqual([]);
    const second = await saveHighlight(a, { ...clip, start: 2 });
    const page = await listHighlights(a, undefined, 1);
    const next = await listHighlights(a, undefined, 1, decodeCursor(page.nextCursor!)!);
    expect(new Set([page.items[0].id, next.items[0].id])).toEqual(new Set([first!.id, second!.id]));
    expect(next.nextCursor).toBeNull();
    expect(await removeHighlight(a, first!.id)).toBe(true);
    expect((await listHighlights(a, articleId, 50)).items.map((row) => row.start)).toEqual([2]);
    await db.insert(userArticles).values({ userId: a, articleId, isHidden: true });
    expect((await listHighlights(a, undefined, 50)).items).toEqual([]);
    expect(await saveHighlight(a, clip)).toBeNull();
  });
});
