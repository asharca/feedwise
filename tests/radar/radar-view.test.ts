import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RadarView } from "@/components/hot/radar-view";
import { SUBSCRIPTIONS_CHANGED_EVENT } from "@/lib/reader/events";
import type { RadarCard, RadarFeed } from "@/lib/radar/types";

const story: RadarCard = {
  key: "event:battery",
  title: "新电池开始量产",
  topic: "电池",
  reason: "你关注了电池产业",
  updatedAt: "2026-01-01T00:00:00Z",
  kind: "event",
  opened: false,
  reduced: false,
  heat: 50,
  rising: false,
  reports: [
    { title: "产能预测", source: "行业周报", url: "https://first.example/news" },
    { title: "工厂投产", source: "城市日报", url: "https://second.example/news" },
  ],
  insight: {
    summary: "新工厂开业",
    background: "试产半年",
    change: "开始量产",
    impact: "增加供应",
    uncertainty: "良率未知",
    citations: [2],
    related: ["电解质"],
    urgent: false,
    importance: 80,
    material: true,
  },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function showFeed(card: RadarCard, batch?: string) {
  const feed: RadarFeed = { cards: [{ ...card }], recommendations: [] };
  const actions: { key: string; action: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== (batch && init.method !== "POST" ? `/api/radar?batch=${batch}` : "/api/radar"))
      throw new Error(url);
    if (init.method === "POST") {
      const payload = JSON.parse(String(init.body));
      actions.push(payload);
      if (payload.action === "dismiss") feed.cards = [];
      if (payload.action === "open") feed.cards[0].opened = true;
      if (payload.action === "reduce" || payload.action === "restore") {
        feed.cards[0].reduced = payload.action === "reduce";
      }
      return Response.json({ success: true, data: true });
    }
    return Response.json({ success: true, data: feed });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(RadarView, { batch })));
  return actions;
}

it("opens a single notification directly in its archived analysis", async () => {
  const actions = showFeed(story, "edition");
  await screen.findByText("已读");
  expect(screen.getByText("增加供应")).toBeTruthy();
  expect(actions).toEqual([{ key: story.key, action: "open" }]);
});

it("renders community discussion, profile badge, and links subscribed article cards to the built-in reader", async () => {
  showFeed(
    {
      ...story,
      key: "article:art-42",
      kind: "article",
      insight: {
        ...story.insight!,
        profile: "deep-dive",
        discussion: "社区实测显示冷启动缩短一半。",
      },
    },
    "edition",
  );
  await screen.findByText("技术深度");
  expect(screen.getByText("社区讨论")).toBeTruthy();
  expect(screen.getByText("社区实测显示冷启动缩短一半。")).toBeTruthy();
  const titleLink = screen.getByRole("link", { name: story.title });
  expect(titleLink.getAttribute("href")).toBe("/reader?articleId=art-42");
});

it("marks an expanded insight as opened and attributes the second citation to its original report", async () => {
  const actions = showFeed(story);
  const expand = await screen.findByRole("button", { name: /展开解读/ });
  expect(actions).toEqual([]);
  fireEvent.click(expand);
  await screen.findByText("已读");
  const citation = screen.getByText("引用").closest("li");
  expect(citation?.textContent).toContain("[2] 城市日报");
  expect(citation?.querySelector("a")?.href).toBe("https://second.example/news");
  expect(screen.getByText(/电解质/)).toBeTruthy();
  fireEvent.click(expand);
  fireEvent.click(expand);
  expect(actions).toEqual([{ key: story.key, action: "open" }]);
});

it("tracks direct reads without AI and allows undoing a topic reduction before dismissing a story", async () => {
  const actions = showFeed({ ...story, insight: null });
  const link = await screen.findByRole("link", { name: story.title });
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
  await screen.findByText("已读");
  for (const name of ["减少此类", "撤回减少", "不感兴趣"]) {
    const button = await screen.findByRole("button", { name });
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    fireEvent.click(button);
  }
  await screen.findByText("暂时没有匹配的热点");
  expect(actions.map(({ action }) => action)).toEqual(["open", "reduce", "restore", "dismiss"]);
});

it("keeps a failed recommendation retryable and updates the reader only after a successful subscription", async () => {
  const source = { title: "行业周报", reason: "刊登原文", url: "https://first.example/feed" };
  const subscriptions: string[] = [];
  const changed = vi.fn();
  window.addEventListener(SUBSCRIPTIONS_CHANGED_EVENT, changed, { once: true });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/radar") {
      return Response.json({ success: true, data: { cards: [], recommendations: [source] } });
    }
    if (url !== "/api/feeds" || init.method !== "POST") throw new Error(url);
    subscriptions.push(JSON.parse(String(init.body)).url);
    if (subscriptions.length === 1) {
      return Response.json({ success: false, error: "无法抓取订阅源" }, { status: 400 });
    }
    return Response.json({ success: true, data: { results: [{ feedId: "weekly" }] } });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(RadarView)));
  const add = await screen.findByRole("button", { name: "订阅" });
  fireEvent.click(add);
  await screen.findByText("无法抓取订阅源");
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(add);
  await screen.findByText("已订阅");
  expect(changed.mock.calls[0][0].detail.feedId).toBe("weekly");
  expect(subscriptions).toEqual([source.url, source.url]);
});

it("separates high-priority events from routine updates and filters by unread/focus", async () => {
  const routine: RadarCard = {
    ...story,
    key: "board:minor",
    title: "单榜常规动态",
    kind: "board",
    heat: 4,
    rising: false,
    opened: true,
    insight: null,
  };
  vi.stubGlobal("fetch", async () =>
    Response.json({ success: true, data: { cards: [story, routine], recommendations: [] } }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(RadarView)));
  await screen.findByText("重点关注");
  expect(screen.getByText("其他相关动态")).toBeTruthy();
  expect(screen.getByText("1 条重点 · 1 条未读")).toBeTruthy();

  fireEvent.click(screen.getByRole("tab", { name: "未读" }));
  expect(screen.getByText(story.title)).toBeTruthy();
  expect(screen.queryByText("单榜常规动态")).toBeNull();
});
