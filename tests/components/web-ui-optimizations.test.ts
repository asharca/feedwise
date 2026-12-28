import { createElement } from "react";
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
import { ArticleBody } from "@/components/article/article-body";
import { useReaderShortcuts } from "@/components/article/article-list-controls";
import { ArticleReader } from "@/components/article/article-reader";
import { ArticleRow } from "@/components/article/article-row";
import { GlobalCommandPalette } from "@/components/layout/global-command-palette";
import { SidebarNav } from "@/components/layout/sidebar/sidebar-nav";
import { AnimatedSidebar, AnimatedSidebarProvider } from "@/components/motion/animated-sidebar";
import { READER_TYPOGRAPHY_KEY } from "@/lib/reader/typography";
import { createQueryWrapper } from "../reader/query-wrapper";

const routerPush = vi.fn();
const routerReplace = vi.fn();
const setThemeMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, replace: routerReplace }),
  usePathname: () => "/reader",
  useSearchParams: () => new URLSearchParams("view=all"),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme: setThemeMock }),
}));

vi.mock("@/lib/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

const fetchMock = vi.fn();
const storageMap = new Map<string, string>();
const memoryStorage = {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storageMap.set(key, value);
  },
  removeItem: (key: string) => {
    storageMap.delete(key);
  },
  clear: () => {
    storageMap.clear();
  },
  key: (index: number) => Array.from(storageMap.keys())[index] ?? null,
  get length() {
    return storageMap.size;
  },
};

beforeEach(() => {
  storageMap.clear();
  vi.stubGlobal("localStorage", memoryStorage);
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class MockIntersectionObserver {
      readonly root = null;
      readonly rootMargin = "";
      readonly thresholds = [];
      observe = vi.fn();
      disconnect = vi.fn();
      unobserve = vi.fn();
      takeRecords = () => [];
    },
  );
  routerPush.mockReset();
  routerReplace.mockReset();
  setThemeMock.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    const data = url.startsWith("/api/highlights?") ? { items: [], nextCursor: null } : [];
    return Response.json({ success: true, data });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SidebarNav Chinese localization", () => {
  it("keeps the main views visible and unfolds the rest on demand", async () => {
    render(
      createElement(
        AnimatedSidebarProvider,
        null,
        createElement(
          AnimatedSidebar,
          { ariaLabel: "导航" },
          createElement(SidebarNav, { totalUnread: 5 }),
        ),
      ),
    );

    for (const label of ["首页", "未读", "收藏", "热点", "行情"])
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "阅读历史" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    fireEvent.click(await screen.findByRole("button", { name: "阅读历史" }));
    expect(routerPush).toHaveBeenCalledWith("/reader/history");
  });
});

describe("ArticleRow styling fixes", () => {
  it("uses valid hover class and amber star styling", () => {
    const { container } = render(
      createElement(ArticleRow, {
        article: {
          id: "r1",
          feedTitle: "Feed",
          feedIconUrl: null,
          title: "Starred post",
          isRead: false,
          isStarred: true,
        },
        onSelect: vi.fn(),
        onStar: vi.fn(),
      }),
    );

    const articleEl = container.querySelector("article");
    expect(articleEl?.className).toContain("hover:bg-muted/60");
    expect(articleEl?.className).not.toContain("hover:bg-muted/60/60");
    const starIcon = container.querySelector("button[aria-label='取消收藏'] svg");
    expect(starIcon?.getAttribute("class")).toContain("fill-amber-400");
    expect(starIcon?.getAttribute("class")).toContain("text-amber-400");
  });
});

describe("ArticleBody code copy and image lightbox", () => {
  it("injects code copy buttons and copies only the code text", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(createElement(ArticleBody, { html: "<pre><code>const x = 42;</code></pre>" }));

    const copyBtn = await screen.findByRole("button", { name: "复制代码" });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("const x = 42;");
      expect(copyBtn.textContent).toBe("已复制");
    });
  });

  it("opens image lightbox on click and closes on Escape without bubbling to reader close", async () => {
    const onReaderClose = vi.fn();
    renderHook(() =>
      useReaderShortcuts({
        article: { id: "a1", isRead: true, isStarred: false },
        onStar: vi.fn(),
        onMarkRead: vi.fn(),
        onClose: onReaderClose,
      }),
    );

    const { container } = render(
      createElement(ArticleBody, {
        html: '<p><img src="https://example.com/photo.jpg" alt="Diagram" /></p>',
      }),
    );

    const img = container.querySelector("img")!;
    fireEvent.click(img);

    const dialog = await screen.findByRole("dialog", { name: "图片预览" });
    expect(dialog).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "图片预览" })).toBeNull();
    });
    expect(onReaderClose).not.toHaveBeenCalled();
  });
});

describe("ArticleReader typography, deduplicated full-text button, and prev/next navigation", () => {
  it("hides bordered 抓取全文 button when full content exists and wires prev/next buttons", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(
      createElement(ArticleReader, {
        article: {
          id: "a1",
          feedTitle: "Feed",
          title: "Full text post",
          author: null,
          url: "https://example.com/a1",
          contentHtml: "<p>Excerpt</p>",
          fullContentHtml:
            "<h2>One</h2><p>Body</p><h2>Two</h2><p>Body</p><h2>Three</h2><p>Body</p>",
          fullContentStatus: "ok",
          publishedAt: null,
          createdAt: null,
          isRead: true,
          isStarred: false,
        },
        onMarkRead: vi.fn(),
        onStar: vi.fn(),
        onPrev,
        onNext,
        showPrevNext: true,
      }),
      { wrapper: createQueryWrapper() },
    );

    expect(screen.queryByRole("button", { name: "抓取全文" })).toBeNull();
    expect(screen.getByRole("button", { name: "文章目录" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "上一篇文章" }));
    fireEvent.click(screen.getByRole("button", { name: "下一篇文章" }));
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0.949, 950, 1],
    [0.43, 1000, 1],
    [0.43, 800, 0.18],
    [1, 690, null],
  ])("keeps completion after scrolling from %s through %s and back", (saved, peak, expected) => {
    const { container, unmount } = render(
      createElement(ArticleReader, {
        article: {
          id: "review",
          feedTitle: "Feed",
          title: "Review",
          author: null,
          url: null,
          contentHtml: "<p>Read</p>",
          publishedAt: null,
          createdAt: null,
          isRead: true,
          isStarred: false,
          readProgress: saved,
        },
        onMarkRead: vi.fn(),
        onStar: vi.fn(),
      }),
      { wrapper: createQueryWrapper() },
    );
    const el = container.querySelector<HTMLElement>("[data-article-scroll]")!;
    Object.defineProperties(el, { scrollHeight: { value: 1500 }, clientHeight: { value: 500 } });
    fireEvent.scroll(el, { target: { scrollTop: peak } });
    fireEvent.scroll(el, { target: { scrollTop: 180 } });
    unmount();
    const writes = fetchMock.mock.calls.filter(
      ([url, init]) => url === "/api/articles/review" && init?.method === "PATCH",
    );
    expect(writes.map(([, init]) => JSON.parse(init.body).readProgress)).toEqual(
      expected === null ? [] : [expected],
    );
  });

  it("persists typography choices from ReaderTypographyPopover and updates CSS vars", async () => {
    const { container } = render(
      createElement(ArticleReader, {
        article: {
          id: "a2",
          feedTitle: "Feed",
          title: "Typography post",
          author: null,
          url: "https://example.com/a2",
          contentHtml: "<p>Body</p>",
          publishedAt: null,
          createdAt: null,
          isRead: true,
          isStarred: false,
        },
        onMarkRead: vi.fn(),
        onStar: vi.fn(),
      }),
      { wrapper: createQueryWrapper() },
    );

    fireEvent.click(screen.getByRole("button", { name: "阅读排版" }));
    const largeTab = await screen.findByRole("tab", { name: "大" });
    fireEvent.click(largeTab);
    fireEvent.click(screen.getByRole("tab", { name: "衬线" }));

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(READER_TYPOGRAPHY_KEY) ?? "{}");
      expect(saved.fontSize).toBe("lg");
      expect(saved.fontFamily).toBe("serif");
    });

    const contentBox = container.querySelector<HTMLElement>("[data-article-scroll] > div");
    expect(contentBox?.style.getPropertyValue("--reader-font-size")).toBe("18px");
  });

  it("switches to next/previous article on j/k shortcuts while reading", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    renderHook(() =>
      useReaderShortcuts({
        article: { id: "a1", isRead: true, isStarred: false },
        onStar: vi.fn(),
        onMarkRead: vi.fn(),
        onClose: vi.fn(),
        onPrev,
        onNext,
      }),
    );

    act(() => {
      fireEvent.keyDown(window, { key: "j" });
      fireEvent.keyDown(window, { key: "k" });
    });

    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });
});

describe("GlobalCommandPalette", () => {
  it("renders Chinese command groups and navigates to a selected feed", async () => {
    const onOpenChange = vi.fn();
    render(
      createElement(
        AnimatedSidebarProvider,
        null,
        createElement(GlobalCommandPalette, {
          open: true,
          onOpenChange,
          totalUnread: 12,
          subs: [
            {
              id: "sub-1",
              feedId: "feed-1",
              url: "https://example.com/rss.xml",
              title: "Tech Weekly",
              feedTitle: "Tech Weekly",
              siteUrl: "https://example.com",
              iconUrl: null,
              folderId: "folder-1",
              position: 0,
              view: "article",
              fetchFullText: false,
              fetchIntervalMinutes: 30,
              lastFetchedAt: null,
              nextFetchAt: null,
              lastFetchError: null,
              errorCode: null,
              consecutiveFailures: 0,
              unreadCount: 3,
            },
          ],
          folderGroups: [
            {
              folder: { id: "folder-1", name: "技术", position: 0 },
              subs: [],
              unreadCount: 3,
            },
          ],
          onOpenAiChat: vi.fn(),
          onOpenAddFeed: vi.fn(),
          onOpenCreateFolder: vi.fn(),
        }),
      ),
    );

    expect(await screen.findByText("导航")).toBeTruthy();
    expect(screen.getByText("快捷操作")).toBeTruthy();
    expect(screen.getByText("分类文件夹")).toBeTruthy();
    expect(screen.getByText("订阅源")).toBeTruthy();

    fireEvent.click(screen.getByRole("option", { name: /Tech Weekly/ }));
    expect(routerPush).toHaveBeenCalledWith("/reader?feedId=feed-1&view=all");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // Anything typed can also be searched for in the articles.
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "芯片 出口" } });
    fireEvent.click(screen.getByRole("option", { name: "搜索文章「芯片 出口」" }));
    expect(routerPush).toHaveBeenCalledWith(`/reader?search=${encodeURIComponent("芯片 出口")}`);
  });
});
