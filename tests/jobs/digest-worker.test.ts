import { describe, it, expect } from "vitest";
import { buildWeeklyDigest } from "@/lib/digest/weekly";
import type { DigestArticle } from "@/lib/digest/types";

const cutoff = new Date("2026-12-28T00:00:00Z");

function art(n: number, opts: Partial<DigestArticle> = {}): DigestArticle {
  return {
    id: `article-${n}`,
    title: `T-${n}`,
    url: `https://e.com/${n}`,
    summary: null,
    aiSummary: null,
    importance: null,
    feedTitle: "f",
    feedId: "feed-1",
    publishedAt: new Date(cutoff.getTime() - n * 60_000),
    ...opts,
  };
}

describe("buildWeeklyDigest", () => {
  it("groups by importance and keeps unscored stories ahead of low priority ones", () => {
    const articles = [
      art(1, { importance: "low" }),
      art(2),
      art(3, { importance: "high" }),
      art(4, { importance: "med" }),
      art(5, { importance: "high" }),
    ];
    const digest = buildWeeklyDigest(articles, cutoff);
    expect(digest.groups.map((group) => group.articles.map((a) => a.id))).toEqual([
      ["article-3", "article-5"],
      ["article-4"],
      ["article-2"],
      ["article-1"],
    ]);
  });

  it("merges URL and title duplicates, preserving the most important source for clicks and history", () => {
    const articles = [
      art(1, { importance: "high", title: "本周大事" }),
      art(2, { importance: "low", url: "https://e.com/1?utm_source=feed" }),
      art(3, { importance: "med", title: "本周大事！" }),
    ];
    const digest = buildWeeklyDigest(articles, cutoff);
    expect(digest.articleIds).toEqual(["article-1"]);
    expect(digest.groups[0].articles).toEqual([articles[0]]);
  });

  it("selects a concise set only after ranking and deduplication", () => {
    const articles = Array.from({ length: 30 }, (_, i) => art(i, { importance: "low" }));
    articles.push(art(31, { importance: "high" }), art(32, { importance: "high", title: "T-31" }));
    const digest = buildWeeklyDigest(articles, cutoff);
    expect(digest.articleIds[0]).toBe("article-32");
    expect(digest.articleIds).toHaveLength(12);
    expect(digest.articleIds).not.toContain("article-29");
    expect(digest.articleIds).toEqual(digest.groups.flatMap((g) => g.articles.map((a) => a.id)));
  });
});
