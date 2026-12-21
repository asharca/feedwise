import { describe, expect, it } from "vitest";
import type { InfiniteData } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/keys";
import {
  READ_PROGRESS_COMPLETE_THRESHOLD,
  READ_PROGRESS_MIN_THRESHOLD,
  calculateScrollProgress,
  getInProgressPercent,
  getResumeProgress,
  normalizeReadProgress,
} from "@/lib/reader/read-progress";
import { syncReadProgressInCache } from "@/lib/reader/use-articles";
import type { ArticleListItem, CursorPage, ReaderArticleDetail } from "@/lib/reader/types";
import { createTestQueryClient } from "./query-wrapper";

describe("read-progress helpers", () => {
  it("normalizes invalid, out-of-range, and float32 values", () => {
    expect(READ_PROGRESS_COMPLETE_THRESHOLD).toBe(0.95);
    expect(READ_PROGRESS_MIN_THRESHOLD).toBe(0.01);
    expect(normalizeReadProgress(undefined)).toBe(0);
    expect(normalizeReadProgress(null)).toBe(0);
    expect(normalizeReadProgress(Number.NaN)).toBe(0);
    expect(normalizeReadProgress(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizeReadProgress(-0.25)).toBe(0);
    expect(normalizeReadProgress(1.4)).toBe(1);
    expect(normalizeReadProgress(Math.fround(0.95))).toBe(0.95);
    expect(normalizeReadProgress(Math.fround(0.01))).toBe(0.01);
    expect(normalizeReadProgress(0.3456)).toBe(0.346);
  });

  it("restarts from top when progress is < 1% or >= 95%", () => {
    expect(getResumeProgress(0)).toBe(0);
    expect(getResumeProgress(0.009)).toBe(0);
    expect(getResumeProgress(Math.fround(0.01))).toBe(0.01);
    expect(getResumeProgress(0.42)).toBe(0.42);
    expect(getResumeProgress(0.949)).toBe(0.949);
    expect(getResumeProgress(0.95)).toBe(0);
    expect(getResumeProgress(Math.fround(0.95))).toBe(0);
    expect(getResumeProgress(1)).toBe(0);
  });

  it("computes in-progress badge percent only for 1%..94%", () => {
    expect(getInProgressPercent(0)).toBeNull();
    expect(getInProgressPercent(0.005)).toBeNull();
    expect(getInProgressPercent(0.01)).toBe(1);
    expect(getInProgressPercent(0.423)).toBe(42);
    expect(getInProgressPercent(0.949)).toBe(94);
    expect(getInProgressPercent(0.95)).toBeNull();
    expect(getInProgressPercent(Math.fround(0.95))).toBeNull();
    expect(getInProgressPercent(1)).toBeNull();
  });

  it("calculates scroll progress safely for short articles and overscroll", () => {
    expect(calculateScrollProgress(0, 500, 800)).toBe(0);
    expect(calculateScrollProgress(100, 800, 800)).toBe(0);
    expect(calculateScrollProgress(-40, 2000, 1000)).toBe(0);
    expect(calculateScrollProgress(500, 2000, 1000)).toBe(0.5);
    expect(calculateScrollProgress(1200, 2000, 1000)).toBe(1);
  });
});

describe("syncReadProgressInCache", () => {
  it("updates detail, infinite list, and grouped dashboard caches", () => {
    const queryClient = createTestQueryClient();
    const detail: ReaderArticleDetail = {
      id: "a1",
      feedId: "f1",
      feedTitle: "Feed",
      url: "https://example.com/a1",
      title: "Article 1",
      author: null,
      summary: null,
      contentHtml: "<p>Body</p>",
      contentText: "Body",
      publishedAt: null,
      createdAt: null,
      isRead: true,
      isStarred: false,
      readProgress: 0.1,
    };
    const listItem: ArticleListItem = {
      id: "a1",
      feedId: "f1",
      feedTitle: "Feed",
      feedIconUrl: null,
      url: "https://example.com/a1",
      title: "Article 1",
      author: null,
      summary: null,
      imageUrl: null,
      media: null,
      view: "article",
      publishedAt: null,
      createdAt: null,
      isRead: true,
      isStarred: false,
      readProgress: 0.1,
    };
    const listData: InfiniteData<CursorPage<ArticleListItem>> = {
      pageParams: [undefined],
      pages: [{ items: [listItem], nextCursor: null }],
    };

    queryClient.setQueryData(queryKeys.article.detail("a1"), detail);
    queryClient.setQueryData(queryKeys.articles.list({}), listData);
    queryClient.setQueryData(queryKeys.articles.grouped(), [
      { folderId: "folder1", folderName: "Tech", articles: [listItem] },
    ]);

    syncReadProgressInCache(queryClient, "a1", 0.65);

    expect(
      queryClient.getQueryData<ReaderArticleDetail>(queryKeys.article.detail("a1"))?.readProgress,
    ).toBe(0.65);
    expect(
      queryClient.getQueryData<InfiniteData<CursorPage<ArticleListItem>>>(
        queryKeys.articles.list({}),
      )?.pages[0]?.items[0]?.readProgress,
    ).toBe(0.65);
    expect(
      queryClient.getQueryData<Array<{ articles: ArticleListItem[] }>>(
        queryKeys.articles.grouped(),
      )?.[0]?.articles[0]?.readProgress,
    ).toBe(0.65);
  });
});
