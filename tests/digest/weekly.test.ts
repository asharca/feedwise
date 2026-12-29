// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildWeeklyDigest } from "@/lib/digest/weekly";
import type { DigestArticle } from "@/lib/digest/types";

function makeArticle(index: number, over: Partial<DigestArticle> = {}): DigestArticle {
  return {
    id: over.id ?? `art-${String(index).padStart(2, "0")}`,
    title: over.title ?? `Unique Headline Number ${index} about Topic ${index}`,
    url: over.url ?? `https://example.com/p/${index}`,
    summary: over.summary ?? null,
    aiSummary: over.aiSummary ?? null,
    importance: over.importance ?? "high",
    feedTitle: over.feedTitle ?? `Feed ${over.feedId ?? "a"}`,
    feedId: over.feedId ?? "feed-a",
    publishedAt: over.publishedAt ?? new Date(Date.UTC(2026, 11, 28, 12, 0, 0) - index * 60_000),
  };
}

describe("buildWeeklyDigest", () => {
  it("caps articles per feed so one noisy source cannot crowd out other feeds", () => {
    const articles: DigestArticle[] = [
      ...Array.from({ length: 10 }, (_, i) =>
        makeArticle(i, { feedId: "noisy", importance: "high" }),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        makeArticle(20 + i, { feedId: "feed-b", importance: "med" }),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        makeArticle(30 + i, { feedId: "feed-c", importance: "med" }),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        makeArticle(40 + i, { feedId: "feed-d", importance: "med" }),
      ),
    ];

    const digest = buildWeeklyDigest(articles, new Date("2026-12-28T00:00:00Z"));
    expect(digest.articleIds).toHaveLength(12);

    const byFeed = new Map<string, number>();
    for (const group of digest.groups) {
      for (const a of group.articles) byFeed.set(a.feedId, (byFeed.get(a.feedId) ?? 0) + 1);
    }
    expect(byFeed.get("noisy")).toBe(3);
    expect(byFeed.get("feed-b")).toBe(3);
    expect(byFeed.get("feed-c")).toBe(3);
    expect(byFeed.get("feed-d")).toBe(3);
    // Groups stay ordered by importance (high before med).
    expect(digest.groups.map((g) => g.label)).toEqual(["本周要闻", "值得关注"]);
  });

  it("backfills from overflow when fewer unique feeds exist than needed to fill the digest", () => {
    const articles = Array.from({ length: 10 }, (_, i) => makeArticle(i, { feedId: "only-feed" }));
    const digest = buildWeeklyDigest(articles, new Date("2026-12-28T00:00:00Z"));
    expect(digest.articleIds).toHaveLength(10);
  });
});
