import * as mcpQueries from "@/lib/db/queries/mcp";
import { mergeTraces, traceToolCall, type ChatTrace } from "@/lib/ai/chat-trace";
import { getRsshubCatalog, searchRsshubRoutes } from "@/lib/feeds/rsshub";
import {
  defaultSubscribeDeps,
  subscribeReachableFeed,
  type SubscribeDeps,
} from "@/lib/feeds/subscribe";
import type { HotTrending } from "@/lib/hot/types";
import { getHotTrending } from "@/lib/hot/boards";
import { htmlToText } from "@/lib/utils";
import type { LlmToolDefinition } from "@/lib/digest/llm-chat";

export interface ChatToolRuntime {
  definitions: LlmToolDefinition[];
  execute: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{ content: string; isError?: boolean }>;
  getTrace: () => ChatTrace;
}

export const CHAT_TOOL_DEFINITIONS: LlmToolDefinition[] = [
  {
    name: "search_rsshub_routes",
    description:
      "Search available RSSHub routes by keyword (site name, platform, topic, or namespace, e.g. 'github', 'bilibili', 'zhihu', 'weibo', 'twitter', 'v2ex'). Always use this before subscribing to an RSSHub route to verify the exact path and parameters.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search keywords (English or Chinese, space-separated).",
        },
        limit: {
          type: "number",
          description: "Max routes to return (1-20, default 10).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "subscribe_feed",
    description:
      "Subscribe the user to an RSS/Atom feed URL or an RSSHub route path (e.g. '/github/trending/daily/any'). Validates feed reachability, optionally places it into a folder (creating the folder if needed), and queues an immediate fetch.",
    parameters: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description:
            "Full http(s) feed URL OR an RSSHub path starting with '/' (automatically prefixed with the configured RSSHub instance URL).",
        },
        folder: {
          type: "string",
          description: "Optional folder name to put this subscription into.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "list_feeds",
    description: "List all feeds the user currently subscribes to, along with their folder names.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "search_articles",
    description:
      "Full-text search across the user's subscribed articles by keyword. Returns matching article IDs, titles, feed names, URLs, and summaries.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search keywords.",
        },
        limit: {
          type: "number",
          description: "Max articles to return (1-30, default 12).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "list_recent_articles",
    description:
      "List recent articles from the user's subscriptions. Use when the user asks for recent updates, unread summaries, starred items, or articles from a specific feed.",
    parameters: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Max articles to return (1-30, default 15).",
        },
        unread_only: {
          type: "boolean",
          description: "Only include unread articles.",
        },
        starred_only: {
          type: "boolean",
          description: "Only include starred articles.",
        },
        feed_id: {
          type: "string",
          description: "Optional feed UUID to filter by.",
        },
      },
    },
  },
  {
    name: "get_article",
    description: "Read the full plain-text content of a specific subscribed article by its UUID.",
    parameters: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Article UUID.",
        },
      },
      required: ["id"],
    },
  },
  {
    name: "mark_articles",
    description: "Mark one or more subscribed articles as read/unread or starred/unstarred.",
    parameters: {
      type: "object",
      properties: {
        ids: {
          type: "array",
          items: { type: "string" },
          description: "List of article UUIDs.",
        },
        read: { type: "boolean", description: "Set read status." },
        starred: { type: "boolean", description: "Set starred status." },
      },
      required: ["ids"],
    },
  },
  {
    name: "get_hot_trending",
    description:
      "Get current rising and cross-platform hot trending topics from the user's hot-list boards.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
];

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(num)));
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export interface ChatToolDeps extends SubscribeDeps {
  getRsshubCatalog: typeof getRsshubCatalog;
  listFeeds: typeof mcpQueries.listFeeds;
  searchArticles: typeof mcpQueries.searchArticles;
  listArticles: typeof mcpQueries.listArticles;
  getArticle: typeof mcpQueries.getArticle;
  markArticles: typeof mcpQueries.markArticles;
  getHotTrending: () => Promise<HotTrending>;
}

const defaultDeps: ChatToolDeps = {
  ...defaultSubscribeDeps,
  getRsshubCatalog,
  listFeeds: mcpQueries.listFeeds,
  searchArticles: mcpQueries.searchArticles,
  listArticles: mcpQueries.listArticles,
  getArticle: mcpQueries.getArticle,
  markArticles: mcpQueries.markArticles,
  getHotTrending,
};

/** The model can fix these arguments itself, so they are not shown as an activity. */
class ToolInputError extends Error {}

/** `value` is what the tool found; `content` is the bounded form the model reads. */
interface ToolRun {
  value: unknown;
  content: unknown;
  isError?: boolean;
}

export function createChatTools(userId: string, deps: ChatToolDeps = defaultDeps): ChatToolRuntime {
  const traces: ChatTrace[] = [];

  async function run(name: string, args: Record<string, unknown>): Promise<ToolRun> {
    switch (name) {
      case "search_rsshub_routes": {
        const query = asString(args.query);
        if (!query) throw new ToolInputError("query 不能为空");
        const value = await searchRsshubRoutes(
          query,
          clampInt(args.limit, 10, 1, 20),
          deps.getRsshubCatalog,
        );
        return { value, content: value };
      }

      case "subscribe_feed": {
        const url = asString(args.url);
        if (!url) throw new ToolInputError("url 不能为空");
        const value = await subscribeReachableFeed(
          userId,
          url,
          asString(args.folder) || undefined,
          deps,
        );
        return { value, content: value, isError: !value.subscribed };
      }

      case "list_feeds": {
        const feeds = await deps.listFeeds(userId);
        return { value: feeds, content: { count: feeds.length, feeds } };
      }

      case "search_articles": {
        const query = asString(args.query);
        if (!query) throw new ToolInputError("query 不能为空");
        const rows = await deps.searchArticles(userId, query, clampInt(args.limit, 12, 1, 30));
        return { value: rows, content: { count: rows.length, articles: rows } };
      }

      case "list_recent_articles": {
        const rows = await deps.listArticles(userId, {
          limit: clampInt(args.limit, 15, 1, 30),
          unread_only: Boolean(args.unread_only) || undefined,
          starred_only: Boolean(args.starred_only) || undefined,
          feed_id: asString(args.feed_id) || undefined,
        });
        return { value: rows, content: { count: rows.length, articles: rows } };
      }

      case "get_article": {
        const id = asString(args.id);
        if (!id) throw new ToolInputError("id 不能为空");
        const article = await deps.getArticle(userId, id);
        if (!article) throw new ToolInputError("未找到该文章");
        const body =
          article.contentText ||
          htmlToText(article.fullContentHtml ?? article.contentHtml ?? "") ||
          article.summary ||
          "";
        return {
          value: article,
          content: { id: article.id, summary: article.summary, text: body.slice(0, 6000) },
        };
      }

      case "mark_articles": {
        const ids = Array.isArray(args.ids)
          ? args.ids.filter((v): v is string => typeof v === "string" && v.length > 0)
          : [];
        if (ids.length === 0) throw new ToolInputError("ids 不能为空");
        const read = typeof args.read === "boolean" ? args.read : undefined;
        const starred = typeof args.starred === "boolean" ? args.starred : undefined;
        if (read === undefined && starred === undefined)
          throw new ToolInputError("请至少指定 read 或 starred");
        const value = await deps.markArticles(userId, ids, read, starred);
        return { value, content: value };
      }

      case "get_hot_trending": {
        const trending = await deps.getHotTrending();
        const rising = trending.rising.slice(0, 12).map((item) => ({
          title: item.title,
          url: item.url,
          source: item.source.name,
          rank: item.rank,
        }));
        const crossPlatform = trending.crossPlatform.slice(0, 8).map((c) => ({
          topic: c.title,
          sources: c.sources.map((s) => s.source.name),
        }));
        const value = { rising, crossPlatform };
        return { value, content: value };
      }

      default:
        throw new ToolInputError(`未知工具: ${name}`);
    }
  }

  return {
    definitions: CHAT_TOOL_DEFINITIONS,
    async execute(name, args) {
      try {
        const { value, content, isError } = await run(name, args);
        traces.push(traceToolCall(name, args, { value }));
        return { content: JSON.stringify(content), ...(isError ? { isError } : {}) };
      } catch (err) {
        const error = err instanceof Error ? err.message : "工具执行失败";
        if (!(err instanceof ToolInputError)) traces.push(traceToolCall(name, args, { error }));
        return { content: JSON.stringify({ error }), isError: true };
      }
    },
    getTrace: () => mergeTraces(traces),
  };
}
