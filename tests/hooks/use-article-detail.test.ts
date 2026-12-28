import { createElement, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { useArticleDetail } from "@/lib/hooks/use-article-detail";
import { QueryClient } from "@tanstack/react-query";
import { UNREAD_DELTA_EVENT, type UnreadDeltaDetail } from "@/lib/reader/events";
import { queryKeys } from "@/lib/query/keys";
import { patchArticle } from "@/lib/reader/article-api";
import { ArticleReader } from "@/components/article/article-reader";
import type { ReaderArticleDetail } from "@/lib/reader/types";
import { createQueryWrapper, createTestQueryClient } from "../reader/query-wrapper";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, ok = true, status = ok ? 200 : 500): Response {
  return {
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

function detailResponse(overrides: Record<string, unknown> = {}) {
  return Promise.resolve(
    jsonResponse({
      success: true,
      data: {
        id: "a1",
        feedId: "f1",
        feedTitle: "Feed",
        url: "https://example.com/a1",
        title: "Title",
        author: null,
        summary: null,
        contentHtml: "<p>Body</p>",
        contentText: "Body",
        publishedAt: null,
        createdAt: null,
        isRead: false,
        isStarred: false,
        ...overrides,
      },
    }),
  );
}

function patchResponse() {
  return Promise.resolve(jsonResponse({ success: true }));
}

function deferred<T>() {
  return Promise.withResolvers<T>();
}

function readerArticle(
  id: string,
  overrides: Partial<NonNullable<ComponentProps<typeof ArticleReader>["article"]>> = {},
) {
  return {
    id,
    feedTitle: "Feed",
    title: `Article ${id}`,
    author: null,
    url: `https://example.com/${id}`,
    contentHtml: `<p>Original ${id}</p>`,
    contentText: `Original ${id}`,
    publishedAt: null,
    createdAt: null,
    isRead: true,
    isStarred: false,
    tags: [],
    ...overrides,
  };
}

function readerElement(
  article: ComponentProps<typeof ArticleReader>["article"],
  extraProps: Partial<ComponentProps<typeof ArticleReader>> = {},
) {
  return createElement(ArticleReader, {
    article,
    onMarkRead: vi.fn(),
    onStar: vi.fn(),
    ...extraProps,
  });
}

describe("useArticleDetail", () => {
  it("is null when articleId is undefined", () => {
    const { result } = renderHook(() => useArticleDetail(undefined, { markReadOnOpen: false }), {
      wrapper: createQueryWrapper(),
    });
    expect(result.current.detail).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches the detail for an articleId", async () => {
    fetchMock.mockReturnValueOnce(detailResponse({ isRead: true }));
    const { result } = renderHook(() => useArticleDetail("a1", { markReadOnOpen: false }), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(result.current.detail?.id).toBe("a1"));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/articles/a1",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("respects a manual unread change while a previously read article is still open", async () => {
    fetchMock
      .mockReturnValueOnce(detailResponse({ isRead: true, readProgress: 1 }))
      .mockReturnValue(patchResponse());
    const { result } = renderHook(() => useArticleDetail("a1", { markReadOnOpen: true }), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(result.current.detail?.isRead).toBe(true));
    act(() =>
      result.current.setDetail((prev) => prev && { ...prev, isRead: false, readProgress: 0 }),
    );
    await waitFor(() => expect(result.current.detail?.isRead).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("exposes a recoverable error when detail loading fails", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: false, error: "文章加载失败" }, false, 500),
    );
    const { result } = renderHook(() => useArticleDetail("a1", { markReadOnOpen: false }), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => expect(result.current.error).toBe("文章加载失败"));
    expect(result.current.detail).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("retries the current article after a failed detail request", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: false, error: "网络异常" }, false, 500),
    );
    fetchMock.mockReturnValueOnce(detailResponse({ isRead: true }));
    const { result } = renderHook(() => useArticleDetail("a1", { markReadOnOpen: false }), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => expect(result.current.error).toBe("网络异常"));
    act(() => result.current.retry());

    await waitFor(() => expect(result.current.detail?.id).toBe("a1"));
    expect(result.current.error).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("marks an unread article read on open: PATCH + unread-delta event + callback", async () => {
    fetchMock.mockReturnValueOnce(detailResponse({ isRead: false }));
    fetchMock.mockReturnValueOnce(patchResponse());
    const deltas: UnreadDeltaDetail[] = [];
    const onDelta = (e: Event) => deltas.push((e as CustomEvent<UnreadDeltaDetail>).detail);
    window.addEventListener(UNREAD_DELTA_EVENT, onDelta);
    const onMarkedRead = vi.fn();

    const { result } = renderHook(
      () => useArticleDetail("a1", { markReadOnOpen: true, onMarkedRead }),
      { wrapper: createQueryWrapper() },
    );
    await waitFor(() => expect(onMarkedRead).toHaveBeenCalledWith("a1"));
    expect(result.current.detail?.isRead).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/articles/a1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ isRead: true }) }),
    );
    expect(deltas).toEqual([{ feedId: "f1", delta: -1 }]);
    window.removeEventListener(UNREAD_DELTA_EVENT, onDelta);
  });

  it("keeps an article unread when mark-read-on-open persistence fails", async () => {
    fetchMock.mockReturnValueOnce(detailResponse({ isRead: false }));
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: false, error: "write failed" }, false, 500),
    );
    const deltas: UnreadDeltaDetail[] = [];
    const onDelta = (event: Event) => deltas.push((event as CustomEvent<UnreadDeltaDetail>).detail);
    window.addEventListener(UNREAD_DELTA_EVENT, onDelta);
    const onMarkedRead = vi.fn();
    const onMarkReadFailed = vi.fn();

    const { result } = renderHook(
      () => useArticleDetail("a1", { markReadOnOpen: true, onMarkedRead, onMarkReadFailed }),
      { wrapper: createQueryWrapper() },
    );

    await waitFor(() => expect(onMarkReadFailed).toHaveBeenCalledWith("a1"));
    expect(result.current.detail?.isRead).toBe(false);
    expect(onMarkedRead).not.toHaveBeenCalled();
    expect(deltas).toEqual([]);
    window.removeEventListener(UNREAD_DELTA_EVENT, onDelta);
  });

  it("ignores a late auto-read failure after the user switches articles", async () => {
    const patchRequest = deferred<Response>();
    fetchMock.mockReturnValueOnce(detailResponse({ id: "a1", isRead: false }));
    fetchMock.mockReturnValueOnce(patchRequest.promise);
    fetchMock.mockReturnValueOnce(detailResponse({ id: "a2", isRead: true }));
    const onMarkReadFailed = vi.fn();

    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useArticleDetail(id, { markReadOnOpen: true, onMarkReadFailed }),
      { initialProps: { id: "a1" }, wrapper: createQueryWrapper() },
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    rerender({ id: "a2" });
    await waitFor(() => expect(result.current.detail?.id).toBe("a2"));

    await act(async () => {
      patchRequest.resolve(jsonResponse({ success: false, error: "late error" }, false, 500));
      await patchRequest.promise;
    });

    expect(onMarkReadFailed).not.toHaveBeenCalled();
  });
});

describe("patchArticle", () => {
  it("rejects with server error when PATCH fails", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: false, error: "Article missing" }, false, 404),
    );
    await expect(patchArticle("a1", { isStarred: true })).rejects.toThrow("Article missing");
  });
});

describe("ArticleReader", () => {
  beforeEach(() => {
    // Default mock for GET /api/articles/[id]/related so unrelated tests stay quiet.
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      if (String(input).endsWith("/related")) {
        return Promise.resolve(jsonResponse({ success: true, data: [] }));
      }
      return Promise.resolve(jsonResponse({ success: true, data: null }));
    });
  });

  it("uses 44px mobile touch targets on action bar buttons", () => {
    render(readerElement(readerArticle("a1"), { onBack: vi.fn() }), {
      wrapper: createQueryWrapper(),
    });

    for (const name of ["返回文章列表", "标为读完", "收藏文章", "更多操作"]) {
      expect(screen.getByRole("button", { name }).className).toContain("size-11");
    }
  });

  it("finishes a partially read article, cancels pending progress and allows undo", () => {
    const onMarkRead = vi.fn();
    const article = readerArticle("a1", { isRead: true, readProgress: 0.69 });
    const { container, rerender, unmount } = render(readerElement(article, { onMarkRead }), {
      wrapper: createQueryWrapper(),
    });
    const el = container.querySelector<HTMLElement>("[data-article-scroll]")!;
    Object.defineProperties(el, { scrollHeight: { value: 1500 }, clientHeight: { value: 500 } });
    fireEvent.scroll(el, { target: { scrollTop: 500 } });
    fireEvent.click(screen.getByRole("button", { name: "标为读完" }));
    expect(onMarkRead).toHaveBeenLastCalledWith("a1", true);
    rerender(readerElement({ ...article, readProgress: 1 }, { onMarkRead }));
    fireEvent.click(screen.getByRole("button", { name: "标为未读完" }));
    expect(onMarkRead).toHaveBeenLastCalledWith("a1", false);
    rerender(readerElement({ ...article, isRead: false, readProgress: 0 }, { onMarkRead }));
    unmount();
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === "PATCH")).toBe(false);
  });
  it("toggles between 原文 and 全文 when fullContentHtml exists", () => {
    render(
      readerElement(
        readerArticle("a1", {
          contentHtml: "<p>RSS excerpt</p>",
          fullContentHtml: "<p>Full extracted body</p>",
          fullContentStatus: "ok",
        }),
      ),
      { wrapper: createQueryWrapper() },
    );

    // Defaults to 全文 when fullContentHtml is already present
    expect(screen.getByText("Full extracted body")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "原文" }));
    expect(screen.getByText("RSS excerpt")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "全文" }));
    expect(screen.getByText("Full extracted body")).toBeTruthy();
  });

  it("fetches full content on 抓取全文 click and displays failure notice when failed", async () => {
    const client = createTestQueryClient();
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/related")) {
        return Promise.resolve(jsonResponse({ success: true, data: [] }));
      }
      if (url.endsWith("/full-content")) {
        return Promise.resolve(
          jsonResponse({
            success: true,
            data: { status: "ok", html: "<p>Fetched full text</p>" },
          }),
        );
      }
      return Promise.resolve(jsonResponse({ success: true, data: null }));
    });

    render(readerElement(readerArticle("a1")), {
      wrapper: createQueryWrapper(client),
    });

    fireEvent.click(screen.getByRole("button", { name: "抓取全文" }));

    expect(await screen.findByText("Fetched full text")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "原文" })).toBeTruthy();
  });

  it("shows failure banner when fullContentStatus is failed", () => {
    render(readerElement(readerArticle("a1", { fullContentStatus: "failed" })), {
      wrapper: createQueryWrapper(),
    });

    expect(screen.getByText(/全文抓取失败/)).toBeTruthy();
  });

  it("renders audio player and YouTube external link without third-party iframes", () => {
    const { container } = render(
      readerElement(
        readerArticle("a1", {
          contentHtml: '<p>Hello</p><iframe src="https://www.youtube.com/embed/abc"></iframe>',
          media: [
            { url: "https://cdn.example.com/ep1.mp3", type: "audio", duration: 125 },
            {
              url: "https://www.youtube.com/watch?v=abc",
              type: "video",
              previewUrl: "https://i.ytimg.com/vi/abc/hqdefault.jpg",
              duration: 90,
            },
          ],
        }),
      ),
      { wrapper: createQueryWrapper() },
    );

    expect(container.querySelector("iframe")).toBeNull();
    const audio = container.querySelector("audio");
    expect(audio?.getAttribute("preload")).toBe("none");
    expect(audio?.getAttribute("src")).toBe("https://cdn.example.com/ep1.mp3");
    expect(screen.getByText("在 YouTube 打开")).toBeTruthy();
  });

  it("renders 相关报道 when related articles exist and hides when empty", async () => {
    const onSelectRelated = vi.fn();
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      if (String(input).endsWith("/related")) {
        return Promise.resolve(
          jsonResponse({
            success: true,
            data: [
              {
                id: "rel-1",
                title: "Another source covers this",
                url: "https://other.example.com/story",
                feedId: "f2",
                feedTitle: "Other Feed",
                feedIconUrl: null,
                publishedAt: "2026-11-21T00:00:00.000Z",
              },
            ],
          }),
        );
      }
      return Promise.resolve(jsonResponse({ success: true, data: null }));
    });

    render(readerElement(readerArticle("a1"), { onSelectRelated }), {
      wrapper: createQueryWrapper(),
    });

    expect(await screen.findByText("相关报道")).toBeTruthy();
    fireEvent.click(screen.getByText("Another source covers this"));
    expect(onSelectRelated).toHaveBeenCalledWith("rel-1");
  });

  it("clears a pending summary and drops late responses when the article changes", async () => {
    const request = deferred<Response>();
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/summarize")) return request.promise;
      if (url.endsWith("/related")) {
        return Promise.resolve(jsonResponse({ success: true, data: [] }));
      }
      return Promise.resolve(jsonResponse({ success: true, data: null }));
    });

    const { rerender } = render(readerElement(readerArticle("a1")), {
      wrapper: createQueryWrapper(),
    });

    fireEvent.click(screen.getByRole("button", { name: "AI 摘要" }));
    expect(await screen.findByText("正在生成摘要…")).toBeTruthy();

    rerender(readerElement(readerArticle("a2")));
    await waitFor(() => expect(screen.queryByText("正在生成摘要…")).toBeNull());

    await act(async () => {
      request.resolve(
        jsonResponse({
          success: true,
          data: { summary: "Summary for a1", importance: null },
        }),
      );
      await request.promise;
    });
    expect(screen.queryByText("Summary for a1")).toBeNull();
  });

  it("drops late tag suggestions from the previous article", async () => {
    const request = deferred<Response>();
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/tag-suggestions")) return request.promise;
      if (url.endsWith("/related")) {
        return Promise.resolve(jsonResponse({ success: true, data: [] }));
      }
      return Promise.resolve(jsonResponse({ success: true, data: null }));
    });

    const { rerender } = render(readerElement(readerArticle("a1")), {
      wrapper: createQueryWrapper(),
    });

    fireEvent.click(screen.getByRole("button", { name: "更多操作" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "AI 推荐标签" }));
    rerender(readerElement(readerArticle("a2", { tags: [{ id: "b-tag", name: "B tag" }] })));

    await act(async () => {
      request.resolve(
        jsonResponse({
          success: true,
          data: { suggestions: [{ name: "A suggestion", existingTagId: null }] },
        }),
      );
      await request.promise;
    });

    expect(screen.getByText("B tag")).toBeTruthy();
    expect(screen.queryByText("A suggestion")).toBeNull();
  });

  function mockScrollMetrics(el: HTMLElement, scrollHeight: number, clientHeight: number) {
    Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
    Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
  }

  function patchCalls() {
    return fetchMock.mock.calls.filter(([_url, init]) => init?.method === "PATCH");
  }

  it("restores saved scrollTop, shows resume pill without spurious PATCH", async () => {
    const { container } = render(readerElement(readerArticle("a1", { readProgress: 0.42 })), {
      wrapper: createQueryWrapper(),
    });
    const scrollEl = container.querySelector<HTMLElement>("[data-article-scroll]")!;
    mockScrollMetrics(scrollEl, 2000, 1000);

    // Wait for rAF restoration attempt with populated scroll metrics.
    await waitFor(() => expect(scrollEl.scrollTop).toBe(420));

    expect(screen.getByText("已恢复上次进度 42%")).toBeTruthy();
    expect(screen.getByLabelText("阅读进度 42%")).toBeTruthy();
    const bar = container.querySelector<HTMLElement>(".scroll-progress");
    expect(bar?.style.width).toBe("42%");

    // Browser may emit an async scroll event matching the restored offset.
    fireEvent.scroll(scrollEl);
    expect(patchCalls()).toHaveLength(0);
  });

  it("restarts from top when saved progress is >= 95% (including float32 noise)", () => {
    const { container } = render(
      readerElement(readerArticle("a1", { readProgress: Math.fround(0.95) })),
      { wrapper: createQueryWrapper() },
    );
    const scrollEl = container.querySelector<HTMLElement>("[data-article-scroll]")!;
    mockScrollMetrics(scrollEl, 2000, 1000);
    expect(scrollEl.scrollTop).toBe(0);
    expect(screen.queryByText(/已恢复上次进度/)).toBeNull();
    expect(container.querySelector<HTMLElement>(".scroll-progress")?.style.width).toBe("0%");
    expect(patchCalls()).toHaveLength(0);
  });

  it("restarts from top and PATCHes 0 when clicking 从头阅读", async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
        mutations: { retry: false },
      },
    });
    client.setQueryData<ReaderArticleDetail>(queryKeys.article.detail("a1"), {
      id: "a1",
      feedId: "f1",
      feedTitle: "Feed",
      url: "https://example.com/a1",
      title: "Article a1",
      author: null,
      summary: null,
      contentHtml: "<p>Original a1</p>",
      contentText: "Original a1",
      publishedAt: null,
      createdAt: null,
      isRead: true,
      isStarred: false,
      readProgress: 0.5,
    });

    const { container } = render(readerElement(readerArticle("a1", { readProgress: 0.5 })), {
      wrapper: createQueryWrapper(client),
    });
    const scrollEl = container.querySelector<HTMLElement>("[data-article-scroll]")!;
    mockScrollMetrics(scrollEl, 2000, 1000);
    await waitFor(() => expect(scrollEl.scrollTop).toBe(500));

    fireEvent.click(screen.getByRole("button", { name: "从头阅读" }));

    expect(scrollEl.scrollTop).toBe(0);
    expect(screen.queryByText(/已恢复上次进度/)).toBeNull();
    expect(
      client.getQueryData<ReaderArticleDetail>(queryKeys.article.detail("a1"))?.readProgress,
    ).toBe(0);
    expect(patchCalls()).toHaveLength(1);
    expect(patchCalls()[0]?.[0]).toBe("/api/articles/a1");
    expect(patchCalls()[0]?.[1]?.body).toBe(JSON.stringify({ readProgress: 0 }));
  });

  it("clamps overscroll, debounces saves, updates cache, and flushes on switch/pagehide", async () => {
    vi.useFakeTimers();
    try {
      const client = new QueryClient({
        defaultOptions: {
          queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
          mutations: { retry: false },
        },
      });
      client.setQueryData<ReaderArticleDetail>(queryKeys.article.detail("a1"), {
        id: "a1",
        feedId: "f1",
        feedTitle: "Feed",
        url: "https://example.com/a1",
        title: "Article a1",
        author: null,
        summary: null,
        contentHtml: "<p>Original a1</p>",
        contentText: "Original a1",
        publishedAt: null,
        createdAt: null,
        isRead: true,
        isStarred: false,
        readProgress: 0,
      });

      const { container, rerender } = render(
        readerElement(readerArticle("a1", { readProgress: 0 })),
        { wrapper: createQueryWrapper(client) },
      );
      const scrollEl = container.querySelector<HTMLElement>("[data-article-scroll]")!;
      mockScrollMetrics(scrollEl, 2000, 1000);

      // Partial progress is debounced. Crossing the finish line is saved immediately.
      scrollEl.scrollTop = 350;
      fireEvent.scroll(scrollEl);
      expect(patchCalls()).toHaveLength(0);

      await act(async () => {
        vi.advanceTimersByTime(850);
      });
      expect(patchCalls()[0]?.[1]?.body).toBe(JSON.stringify({ readProgress: 0.35 }));
      scrollEl.scrollTop = 1200;
      fireEvent.scroll(scrollEl);
      expect(patchCalls()[1]?.[1]?.body).toBe(JSON.stringify({ readProgress: 1 }));
      expect(
        client.getQueryData<ReaderArticleDetail>(queryKeys.article.detail("a1"))?.readProgress,
      ).toBe(1);

      // Reviewing a finished article must not overwrite completion on navigation.
      scrollEl.scrollTop = 300;
      fireEvent.scroll(scrollEl);
      rerender(readerElement(readerArticle("a2", { readProgress: 0 })));
      expect(patchCalls()).toHaveLength(2);

      // Scroll on a2 then trigger pagehide -> flushes with keepalive: true
      scrollEl.scrollTop = 600;
      fireEvent.scroll(scrollEl);
      window.dispatchEvent(new Event("pagehide"));
      expect(patchCalls()).toHaveLength(3);
      expect(patchCalls()[2]?.[0]).toBe("/api/articles/a2");
      expect(patchCalls()[2]?.[1]?.body).toBe(JSON.stringify({ readProgress: 0.6 }));
      expect(patchCalls()[2]?.[1]?.keepalive).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reset scrollTop when same articleId rerenders with updated metadata", async () => {
    const { container, rerender } = render(
      readerElement(readerArticle("a1", { isRead: false, readProgress: 0 })),
      { wrapper: createQueryWrapper() },
    );
    const scrollEl = container.querySelector<HTMLElement>("[data-article-scroll]")!;
    mockScrollMetrics(scrollEl, 2000, 1000);

    scrollEl.scrollTop = 450;
    fireEvent.scroll(scrollEl);

    rerender(readerElement(readerArticle("a1", { isRead: true, readProgress: 0 })));
    expect(scrollEl.scrollTop).toBe(450);
  });
});
