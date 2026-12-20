import { describe, expect, it, vi } from "vitest";
import { runAiChat } from "@/lib/ai/chat";
import { createChatTools, type ChatToolDeps } from "@/lib/ai/chat-tools";
import type { LlmConfig } from "@/lib/digest/llm-config";
import type { callChatWithTools } from "@/lib/digest/llm-chat";

const llmConfig: LlmConfig = {
  enabled: true,
  baseUrl: "https://api.example.com/v1",
  apiKey: "sk-test",
  model: "gpt-4o-mini",
  format: "openai",
  autoSummarize: true,
  autoTag: false,
};

function makeDeps(overrides: Partial<ChatToolDeps> = {}): ChatToolDeps {
  return {
    getRsshubCatalog: vi.fn(async () => ({
      baseUrl: "https://rsshub.example.com",
      routes: {
        "/github/trending/:since/:language": {
          path: "/github/trending/:since/:language",
          name: "Trending",
          namespace: "GitHub",
          example: "/github/trending/daily/any",
          description: "GitHub trending repositories",
        },
      },
    })),
    findFeedByUrl: vi.fn(async () => null),
    preflightFeed: vi.fn(async () => undefined),
    getOrCreateFolder: vi.fn(async (_userId: string, name: string) => ({
      id: "folder-uuid-1",
      name,
      userId: "user-1",
      seq: 1,
      parentId: null,
      position: 0,
      createdAt: new Date(),
    })),
    subscribeFeed: vi.fn(async () => ({
      feedId: "feed-uuid-1",
      subscriptionId: "sub-uuid-1",
    })),
    enqueueFeedFetch: vi.fn(async () => undefined),
    listFeeds: vi.fn(async () => []),
    searchArticles: vi.fn(async () => []),
    listArticles: vi.fn(async () => []),
    getArticle: vi.fn(async () => null),
    markArticles: vi.fn(async () => ({ updated: 0 })),
    getHotTrending: vi.fn(async () => ({ rising: [], crossPlatform: [] })),
    ...overrides,
  };
}

describe("AI chat RSSHub subscribe workflow", () => {
  it("searches RSSHub routes, subscribes to the resolved feed URL, and reports mutated domains", async () => {
    const deps = makeDeps();
    const tools = createChatTools("user-1", deps);

    const chatMock = vi
      .fn<typeof callChatWithTools>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [
          {
            id: "c1",
            name: "search_rsshub_routes",
            arguments: { query: "github trending" },
          },
        ],
      })
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [
          {
            id: "c2",
            name: "subscribe_feed",
            arguments: {
              url: "https://rsshub.example.com/github/trending/daily/any",
              folder: "开源",
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        content: "已帮你从 RSSHub 订阅 GitHub 每日热门，并放入「开源」文件夹。",
        toolCalls: [],
      });

    const result = await runAiChat(
      "user-1",
      [{ role: "user", content: "帮我从 rsshub 订阅 github 每日热门，放到开源文件夹" }],
      llmConfig,
      { chat: chatMock, tools, rsshubBaseUrl: "https://rsshub.example.com" },
    );

    expect(deps.preflightFeed).toHaveBeenCalledWith(
      "https://rsshub.example.com/github/trending/daily/any",
      expect.any(Number),
    );
    expect(deps.getOrCreateFolder).toHaveBeenCalledWith("user-1", "开源");
    expect(deps.subscribeFeed).toHaveBeenCalledWith(
      "user-1",
      "https://rsshub.example.com/github/trending/daily/any",
      "folder-uuid-1",
    );
    expect(deps.enqueueFeedFetch).toHaveBeenCalledWith(
      "feed-uuid-1",
      "https://rsshub.example.com/github/trending/daily/any",
    );
    expect(result.reply).toContain("已帮你从 RSSHub 订阅");
    expect(result.mutatedDomains).toEqual(expect.arrayContaining(["feeds", "folders"]));
    expect(result.activities).toHaveLength(2);
    expect(result.activities[1]?.status).toBe("ok");
  });

  it("collects cited articles returned by search_articles", async () => {
    const deps = makeDeps({
      searchArticles: vi.fn(async () => [
        {
          id: "art-1",
          title: "Next.js 16 发布",
          feedTitle: "Vercel Blog",
          url: "https://vercel.com/blog/next-16",
          summary: "重大更新总结",
        },
      ]),
    });
    const tools = createChatTools("user-1", deps);

    const chatMock = vi
      .fn<typeof callChatWithTools>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [{ id: "c1", name: "search_articles", arguments: { query: "Next.js" } }],
      })
      .mockResolvedValueOnce({
        content: "最近有一篇关于 Next.js 16 发布的文章。",
        toolCalls: [],
      });

    const result = await runAiChat(
      "user-1",
      [{ role: "user", content: "最近有 Next.js 的新闻吗" }],
      llmConfig,
      { chat: chatMock, tools, rsshubBaseUrl: "https://rsshub.example.com" },
    );

    expect(result.articles).toEqual([
      {
        id: "art-1",
        title: "Next.js 16 发布",
        feedTitle: "Vercel Blog",
        url: "https://vercel.com/blog/next-16",
        summary: "重大更新总结",
      },
    ]);
  });

  it("surfaces preflight failure cleanly without saving the subscription", async () => {
    const deps = makeDeps({
      preflightFeed: vi.fn(async () => {
        throw new Error("HTTP 404");
      }),
    });
    const tools = createChatTools("user-1", deps);

    const chatMock = vi
      .fn<typeof callChatWithTools>()
      .mockResolvedValueOnce({
        content: "",
        toolCalls: [
          {
            id: "c1",
            name: "subscribe_feed",
            arguments: { url: "https://rsshub.example.com/nonexistent/route" },
          },
        ],
      })
      .mockResolvedValueOnce({
        content: "这个路由抓取失败了，请检查参数。",
        toolCalls: [],
      });

    const result = await runAiChat(
      "user-1",
      [{ role: "user", content: "订阅 /nonexistent/route" }],
      llmConfig,
      { chat: chatMock, tools, rsshubBaseUrl: "https://rsshub.example.com" },
    );

    expect(deps.subscribeFeed).not.toHaveBeenCalled();
    expect(result.mutatedDomains).toEqual([]);
    expect(result.activities[0]?.status).toBe("error");
  });
});
