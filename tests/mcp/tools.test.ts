// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mergeTraces, type ChatTrace } from "@/lib/ai/chat-trace";
import { createToolServer, type ToolQueries } from "@/lib/mcp/tools";

const id = "186b54ed-491f-4294-82cb-2ff7dcddc92c";
const queries = {
  listArticles: vi.fn().mockResolvedValue([]),
  searchArticles: vi.fn().mockResolvedValue([]),
  getArticle: vi.fn(),
  markArticles: vi.fn().mockResolvedValue({ updated: 1 }),
  listFeeds: vi.fn().mockResolvedValue([]),
  subscribeFeed: vi
    .fn()
    .mockResolvedValue({ subscribed: true, url: "https://example.org/rss", feedId: id }),
  rsshubRoutes: vi.fn().mockResolvedValue({ routes: [] }),
  relatedCoverage: vi.fn().mockResolvedValue([]),
  hotBoards: vi.fn().mockResolvedValue([]),
  hotTrending: vi.fn().mockResolvedValue({ rising: [], crossPlatform: [] }),
} satisfies ToolQueries;
const onTrace = vi.fn(async (_trace: ChatTrace) => undefined);
let client: Client;
beforeEach(async () => {
  vi.clearAllMocks();
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "1" });
  await createToolServer("owner", queries, onTrace).connect(b);
  await client.connect(a);
});
afterEach(async () => {
  await client.close();
});

it("registers all tools and binds private calls to the transport user, never an input user", async () => {
  const names = (await client.listTools()).tools.map((t) => t.name);
  expect(names.sort()).toEqual([
    "get_article",
    "hot_boards",
    "hot_trending",
    "list_articles",
    "list_feeds",
    "mark_articles",
    "related_coverage",
    "search_articles",
    "search_rsshub_routes",
    "subscribe_feed",
  ]);
  for (const [name, args] of Object.entries({
    search_articles: { query: "  热搜  ", userId: "other" },
    list_articles: { view: "audio", feed_id: id, starred_only: true },
    mark_articles: { ids: [id], read: false },
    list_feeds: {},
    subscribe_feed: { url: "https://example.org/rss", folder: "新闻" },
    search_rsshub_routes: { query: "github" },
    related_coverage: { article_id: id },
    hot_boards: { category: "tech" },
    hot_trending: {},
  })) {
    expect((await client.callTool({ name, arguments: args })).isError).not.toBe(true);
  }
  expect(queries.searchArticles).toHaveBeenCalledWith("owner", "热搜", 20);
  expect(queries.listArticles).toHaveBeenCalledWith("owner", {
    limit: 20,
    view: "audio",
    feed_id: id,
    starred_only: true,
  });
  expect(queries.markArticles).toHaveBeenCalledWith("owner", [id], false, undefined);
  expect(queries.listFeeds).toHaveBeenCalledWith("owner");
  expect(queries.subscribeFeed).toHaveBeenCalledWith("owner", "https://example.org/rss", "新闻");
  expect(queries.relatedCoverage).toHaveBeenCalledWith("owner", id);
  expect(queries.hotBoards).toHaveBeenCalledWith("tech");
  expect(queries.hotTrending).toHaveBeenCalledOnce();
});

it("prefers plain text from full HTML and never returns stored HTML", async () => {
  queries.getArticle.mockResolvedValueOnce({
    id,
    fullContentHtml: "<p>Full &amp; readable</p>",
    contentText: "short",
  });
  const response = await client.callTool({ name: "get_article", arguments: { id } });
  expect(queries.getArticle).toHaveBeenCalledWith("owner", id);
  expect(response.content).toEqual([
    { type: "text", text: JSON.stringify({ id, content: "Full & readable" }) },
  ]);
  queries.getArticle.mockResolvedValueOnce(null);
  expect((await client.callTool({ name: "get_article", arguments: { id } })).isError).toBe(true);
});

it("rejects oversized queries and empty mutations before touching the DB", async () => {
  for (const [name, args] of Object.entries({
    list_articles: { limit: 101 },
    mark_articles: { ids: [id] },
  })) {
    expect((await client.callTool({ name, arguments: args })).isError).toBe(true);
  }
  expect(queries.listArticles).not.toHaveBeenCalled();
  expect(queries.markArticles).not.toHaveBeenCalled();
});

it("records what each call did, including a feed that could not be read", async () => {
  queries.searchArticles.mockResolvedValueOnce([{ id: "a1", title: "标题", url: null }]);
  await client.callTool({ name: "search_articles", arguments: { query: "热搜" } });
  queries.subscribeFeed.mockResolvedValueOnce({
    subscribed: false,
    url: "https://example.org/gone",
    error: "源不存在",
    errorCode: "http",
  });
  const refused = await client.callTool({
    name: "subscribe_feed",
    arguments: { url: "https://example.org/gone" },
  });
  expect(refused.isError).toBe(true);
  queries.markArticles.mockRejectedValueOnce(new Error("select secret from users"));
  const failed = await client.callTool({
    name: "mark_articles",
    arguments: { ids: [id], read: true },
  });
  expect(JSON.stringify(failed)).not.toContain("secret");

  const trace = mergeTraces(onTrace.mock.calls.map(([entry]) => entry));
  expect(trace.articles.map((article) => article.id)).toEqual(["a1"]);
  expect(trace.activities.map(({ name, status }) => [name, status])).toEqual([
    ["search_articles", "ok"],
    ["subscribe_feed", "error"],
    ["mark_articles", "error"],
  ]);
  expect(trace.mutatedDomains).toEqual([]);
  expect(JSON.stringify(trace)).not.toContain("secret");
});
