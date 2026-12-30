// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HotBoard, HotEventSummary, HotTrending } from "@/lib/hooks/use-hot";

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
  crossPlatform: [],
  rising: [{ ...sampleBoard.items[0], source: sampleSource }],
};

function sampleEvent(overrides: Partial<HotEventSummary> = {}): HotEventSummary {
  return {
    id: "event-1",
    title: "测试事件",
    sources: [{ source: sampleSource, title: "来源标题", url: "https://example.com/a", rank: 1 }],
    score: 30,
    delta: 5,
    firstSeenAt: "2026-12-21T11:00:00.000Z",
    lastSeenAt: "2026-12-21T12:00:00.000Z",
    trend: [10, 30],
    followed: false,
    ...overrides,
  };
}

const query = (data: unknown) => ({ data, error: null, isFetching: false, refetch: vi.fn() });
const mutation = { mutate: vi.fn(), isPending: false, error: null };
vi.mock("@/lib/hooks/use-hot", () => ({
  useHotBoards: () => query({ boards: [sampleBoard] }),
  useHotTrending: () => query(sampleTrending),
  useHotEvents: () => query({ events: [sampleEvent()] }),
  useFollowHotEvent: () => mutation,
  useRefreshHotSource: () => mutation,
}));

const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.value),
}));

vi.mock("@/components/layout/sidebar-toggle", () => ({
  SidebarToggle: () => null,
}));

import { HotBoardCard } from "@/components/hot/hot-board-card";
import {
  HotEventCard,
  HotEventLeadCard,
  HotEventSecondaryCard,
} from "@/components/hot/hot-event-card";
import {
  extractVulnIds,
  isSecurityEvent,
  selectEvents,
  stripVulnIdPrefix,
} from "@/components/hot/hot-filters";
import { HotRising } from "@/components/hot/hot-rising";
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
  it("contains sr-only spans inside relative anchors and scroll containers on event, rising and board links", () => {
    const qc = new QueryClient();
    const { container } = render(
      createElement(
        QueryClientProvider,
        { client: qc },
        createElement(
          TooltipProvider,
          null,
          createElement(HotEventLeadCard, { event: sampleEvent() }),
          createElement(HotEventSecondaryCard, { event: sampleEvent(), position: 2 }),
          createElement(HotEventCard, { event: sampleEvent(), position: 4 }),
          createElement(HotRising),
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

    const boardScroll = container.querySelector('[aria-label$="排行，可滚动"]');
    expect(boardScroll?.classList.contains("relative")).toBe(true);
    expect(boardScroll?.classList.contains("overflow-x-hidden")).toBe(true);
  });

  it.each([
    ["", "测试事件"],
    ["tab=security", "漏洞披露与官方通告"],
    ["tab=boards", "测试热榜条目"],
  ])("prevents horizontal overflow on HotPage (%s)", (params, text) => {
    search.value = params;
    const { container } = render(
      createElement(QueryClientProvider, { client: new QueryClient() }, createElement(HotPage)),
    );
    const main = container.querySelector("main");
    expect(main?.textContent).toContain(text);
    for (const name of ["relative", "min-w-0", "overflow-x-hidden", "overflow-y-auto"]) {
      expect(main?.classList.contains(name)).toBe(true);
    }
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

describe("event filters", () => {
  const from = (region: HotEventSummary["sources"][0]["source"]["region"]) => ({
    ...sampleEvent().sources[0],
    source: { ...sampleSource, key: region, region },
  });
  const events = [
    sampleEvent({ id: "cn", sources: [from("cn")], score: 50, delta: 0 }),
    sampleEvent({ id: "both", sources: [from("cn"), from("us")], score: 40, delta: 9 }),
    sampleEvent({
      id: "us",
      sources: [from("us")],
      score: 10,
      delta: 2,
      followed: true,
      firstSeenAt: "2026-12-21T11:30:00.000Z",
    }),
  ];
  const ids = (options: Partial<Parameters<typeof selectEvents>[1]>) =>
    selectEvents(events, { scope: "all", category: "all", sort: "score", ...options }).map(
      (event) => event.id,
    );

  it("narrows by where an event is covered", () => {
    expect(ids({ scope: "global" })).toEqual(["both"]);
    expect(ids({ scope: "cn" })).toEqual(["cn", "both"]);
    expect(ids({ scope: "overseas" })).toEqual(["both", "us"]);
    expect(ids({ scope: "followed" })).toEqual(["us"]);
    expect(ids({ category: "tech" })).toEqual([]);
  });

  it("sorts by heat, change or age", () => {
    expect(ids({})).toEqual(["cn", "both", "us"]);
    expect(ids({ sort: "delta" })).toEqual(["both", "us", "cn"]);
    expect(ids({ sort: "newest" })).toEqual(["us", "cn", "both"]);
  });

  it("extracts vulnerability identifiers and detects security events across boards", () => {
    expect(extractVulnIds("CVE-2026-157840 / ghsa-aaaa-bbbb-cccc flaw")).toEqual([
      "CVE-2026-157840",
      "GHSA-AAAA-BBBB-CCCC",
    ]);
    expect(stripVulnIdPrefix("CVE-2026-157840 Linux kernel flaw")).toBe("Linux kernel flaw");
    expect(
      isSecurityEvent(
        sampleEvent({
          title: "ConfusedTCP",
          sources: [
            {
              source: { ...sampleSource, key: "lobsters", category: "tech" },
              title: "CVE-2026-157840 ConfusedTCP",
              url: "https://example.com",
              rank: 1,
            },
          ],
        }),
      ),
    ).toBe(true);
    expect(isSecurityEvent(sampleEvent())).toBe(false);
  });
});
