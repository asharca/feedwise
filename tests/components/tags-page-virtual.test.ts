// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach } from "vitest";

const { mockTags } = vi.hoisted(() => ({
  mockTags: Array.from({ length: 2000 }, (_, i) => ({
    id: `tag-${i}`,
    name: i === 1500 ? "特殊目标标签" : `标签-${String(i).padStart(4, "0")}`,
    color: null,
    articleCount: i === 0 ? 0 : 2000 - i,
  })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/reader/use-articles", () => ({
  useTagsQuery: () => ({ data: mockTags, isPending: false }),
  useArticlesInfinite: () => ({
    data: undefined,
    isPending: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  }),
  useArticleToggleMutation: () => ({ mutate: vi.fn() }),
}));

vi.mock("@/lib/hooks/use-article-detail", () => ({
  useArticleDetail: () => ({ detail: null, loading: false, error: null, retry: vi.fn() }),
}));

vi.mock("@/lib/hooks/use-auto-summarize", () => ({
  useAutoSummarize: () => false,
}));

vi.mock("@/components/layout/sidebar-toggle", () => ({
  SidebarToggle: () => null,
}));

vi.mock("@/components/article/article-list-controls", () => ({
  useReaderShortcuts: () => {},
}));

vi.mock("@/components/article/article-reader", () => ({
  ArticleReader: () => null,
}));

vi.mock("@/components/article/dated-article-list-pane", () => ({
  DatedArticleListPane: () => null,
}));

vi.mock("@/components/article/reader-skeleton", () => ({
  ReaderSkeleton: () => null,
}));

import TagsPage from "@/app/(reader)/reader/tags/page";

afterEach(cleanup);

describe("TagsPage virtualization", () => {
  it("renders only a virtualized slice of 2,000 tags and filters by search", () => {
    const qc = new QueryClient();
    const { container } = render(
      createElement(QueryClientProvider, { client: qc }, createElement(TagsPage)),
    );

    const renderedItems = container.querySelectorAll("aside ul li");
    expect(renderedItems.length).toBeGreaterThan(0);
    expect(renderedItems.length).toBeLessThan(80);
    expect(screen.queryByText("标签-0000")).toBeNull(); // 0-count tag hidden by default

    const searchInput = screen.getByLabelText("搜索标签");
    fireEvent.change(searchInput, { target: { value: "特殊目标" } });
    expect(screen.getByText("特殊目标标签")).toBeTruthy();
    expect(container.querySelectorAll("aside ul li").length).toBe(1);

    fireEvent.change(searchInput, { target: { value: "标签-0000" } });
    expect(screen.getByText("标签-0000")).toBeTruthy();
  });
});
