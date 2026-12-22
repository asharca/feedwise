// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HotBoard, HotTrending } from "@/lib/hooks/use-hot";

const sampleSource = {
  key: "zhihu",
  name: "知乎",
  category: "community" as const,
  region: "cn" as const,
  lang: "zh" as const,
  homeUrl: "https://www.zhihu.com",
};

const sampleBoard: HotBoard = {
  source: sampleSource,
  status: "ok",
  error: null,
  fetchedAt: "2026-12-21T12:00:00.000Z",
  items: [
    {
      id: "item-1",
      title: "测试热榜条目",
      url: "https://example.com/1",
      rank: 1,
      heat: 12345,
      rankDelta: 3,
      isNew: false,
      firstSeenAt: "2026-12-21T11:00:00.000Z",
      cover: null,
      desc: null,
    },
  ],
};

const sampleTrending: HotTrending = {
  crossPlatform: [
    {
      title: "跨平台测试热点",
      sources: [
        {
          source: sampleSource,
          title: "跨平台来源标题",
          url: "https://example.com/cross-1",
          rank: 1,
        },
      ],
    },
  ],
  rising: [
    {
      ...sampleBoard.items[0],
      source: sampleSource,
    },
  ],
};

vi.mock("@/lib/hooks/use-hot", () => ({
  useHot: () => ({
    boards: { data: { boards: [sampleBoard] }, loading: false, error: null, reload: vi.fn() },
    trending: { data: sampleTrending, loading: false, error: null, reload: vi.fn() },
    reload: vi.fn(),
  }),
  useRefreshHotSource: () => ({
    mutate: vi.fn(),
    isPending: false,
    error: null,
  }),
}));

vi.mock("@/components/layout/sidebar-toggle", () => ({
  SidebarToggle: () => null,
}));

import { HotBoardCard } from "@/components/hot/hot-board-card";
import { HotTrends } from "@/components/hot/hot-trends";
import { TooltipProvider } from "@/components/motion/tooltip";
import { WorkspaceSidebarShell } from "@/components/workspace/workspace-sidebar-shell";
import HotPage from "@/app/(reader)/hot/page";

function stubBrowserApis() {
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
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
}

beforeEach(() => {
  stubBrowserApis();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/hot layout containment", () => {
  it("contains sr-only spans inside relative anchors and scroll containers in HotTrends and HotBoardCard", () => {
    const qc = new QueryClient();
    const { container } = render(
      createElement(
        QueryClientProvider,
        { client: qc },
        createElement(
          TooltipProvider,
          null,
          createElement(HotTrends, {
            data: sampleTrending,
            loading: false,
            error: null,
            onRetry: vi.fn(),
          }),
          createElement(HotBoardCard, { board: sampleBoard, onRefresh: vi.fn() }),
        ),
      ),
    );

    const srOnlySpans = Array.from(container.querySelectorAll(".sr-only"));
    expect(srOnlySpans.length).toBeGreaterThanOrEqual(3);

    for (const span of srOnlySpans) {
      const anchor = span.closest("a");
      expect(anchor).not.toBeNull();
      expect(anchor?.classList.contains("relative")).toBe(true);
    }

    const crossScroll = container.querySelector('[aria-label="跨平台热点，可横向滚动"]');
    expect(crossScroll?.classList.contains("relative")).toBe(true);

    const risingScroll = container.querySelector('[aria-label="飙升排行，可滚动"]');
    expect(risingScroll?.classList.contains("relative")).toBe(true);
    expect(risingScroll?.classList.contains("overflow-x-hidden")).toBe(true);

    const boardScroll = container.querySelector(
      '[aria-label$="排行，可滚动"]:not([aria-label="飙升排行，可滚动"])',
    );
    expect(boardScroll?.classList.contains("relative")).toBe(true);
    expect(boardScroll?.classList.contains("overflow-x-hidden")).toBe(true);

    const grid = container.querySelector('[aria-label="热点趋势"] > div');
    expect(grid?.classList.contains("grid-cols-1")).toBe(true);
    expect(grid?.classList.contains("lg:grid-cols-3")).toBe(true);
  });

  it("prevents horizontal overflow on HotPage main container", () => {
    const qc = new QueryClient();
    const { container } = render(
      createElement(QueryClientProvider, { client: qc }, createElement(HotPage)),
    );

    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    expect(main?.classList.contains("relative")).toBe(true);
    expect(main?.classList.contains("min-w-0")).toBe(true);
    expect(main?.classList.contains("overflow-x-hidden")).toBe(true);
    expect(main?.classList.contains("overflow-y-auto")).toBe(true);
  });

  it("anchors WorkspaceSidebarShell wrapper and content with relative positioning and overflow containment", () => {
    const { container } = render(
      createElement(
        WorkspaceSidebarShell,
        { scroll: "none" },
        createElement("div", null, "content"),
      ),
    );

    const wrapper = container.querySelector('[data-slot="sidebar-wrapper"]');
    const content = container.querySelector('[data-slot="workspace-content"]');

    expect(wrapper?.classList.contains("relative")).toBe(true);
    expect(wrapper?.classList.contains("overflow-hidden")).toBe(true);
    expect(content?.classList.contains("relative")).toBe(true);
    expect(content?.classList.contains("overflow-hidden")).toBe(true);
  });
});
