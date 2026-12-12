import * as mcpQueries from "@/lib/db/queries/mcp";
import { findFeedByUrl, getOrCreateFolder, subscribeFeed } from "@/lib/db/queries/feeds";
import { FeedError, classifyError, humanMessage } from "@/lib/feeds/feed-error";
import { preflightFeed } from "@/lib/feeds/fetcher";
import {
  filterRsshubRoutes,
  getRsshubCatalog,
  resolveRsshubUrl,
} from "@/lib/feeds/rsshub";
import type { HotTrending } from "@/lib/hot/types";
import { computeHotTrending, getHotBoards } from "@/lib/hot/boards";
import { getFeedFetchQueue } from "@/lib/jobs/queue";
import { assertFetchableUrl } from "@/lib/net/safe-fetch";
import { htmlToText } from "@/lib/utils";
import type { LlmToolDefinition } from "@/lib/digest/llm-chat";

const PREFLIGHT_TIMEOUT_MS = 8_000;

export type MutatedDomain = "feeds" | "folders" | "articles";

export interface CitedArticle {
  id: string;
  title: string;
  feedTitle: string;
  url: string | null;
  summary: string;
}

export interface ChatToolActivity {
  name: string;
  label: string;
  status: "ok" | "error";
  detail?: string;
}

export interface ChatToolRuntime {
  definitions: LlmToolDefinition[];
  execute: (name: string, args: Record<string, unknown>) => Promise<{ content: string; isError?: boolean }>;
  getCitedArticles: () => CitedArticle[];
  getActivities: () => ChatToolActivity[];
  getMutatedDomains: () => MutatedDomain[];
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

export interface ChatToolDeps {
  getRsshubCatalog: typeof getRsshubCatalog;
  findFeedByUrl: typeof findFeedByUrl;
  preflightFeed: typeof preflightFeed;
  getOrCreateFolder: typeof getOrCreateFolder;
  subscribeFeed: typeof subscribeFeed;
  enqueueFeedFetch: (feedId: string, url: string) => Promise<void>;
  listFeeds: typeof mcpQueries.listFeeds;
  searchArticles: typeof mcpQueries.searchArticles;
  listArticles: typeof mcpQueries.listArticles;
  getArticle: typeof mcpQueries.getArticle;
  markArticles: typeof mcpQueries.markArticles;
  getHotTrending: () => Promise<HotTrending>;
}

const defaultDeps: ChatToolDeps = {
  getRsshubCatalog,
  findFeedByUrl,
  preflightFeed,
  getOrCreateFolder,
  subscribeFeed,
  enqueueFeedFetch: async (feedId, url) => {
    try {
      await getFeedFetchQueue().add(
        "fetch",
        { feedId, url },
        { jobId: `feed-${feedId}`, attempts: 1, removeOnComplete: true, removeOnFail: true },
      );
    } catch {
      // Non-fatal: subscription is persisted and will be fetched by the scheduler.
    }
  },
  listFeeds: mcpQueries.listFeeds,
  searchArticles: mcpQueries.searchArticles,
  listArticles: mcpQueries.listArticles,
  getArticle: mcpQueries.getArticle,
  markArticles: mcpQueries.markArticles,
  getHotTrending: async () => computeHotTrending(await getHotBoards("all")),
};

export function createChatTools(
  userId: string,
  deps: ChatToolDeps = defaultDeps,
): ChatToolRuntime {
  const citedMap = new Map<string, CitedArticle>();
  const activities: ChatToolActivity[] = [];
  const mutated = new Set<MutatedDomain>();

  function collectArticles(rows: unknown[]) {
    for (const raw of rows) {
      if (!raw || typeof raw !== "object") continue;
      const row = raw as Record<string, unknown>;
      const id = typeof row.id === "string" ? row.id : "";
      if (!id || citedMap.has(id)) continue;
      citedMap.set(id, {
        id,
        title: typeof row.title === "string" && row.title ? row.title : "(无标题)",
        feedTitle: typeof row.feedTitle === "string" ? row.feedTitle : "",
        url: typeof row.url === "string" ? row.url : null,
        summary: typeof row.summary === "string" ? row.summary : "",
      });
    }
  }

  async function execute(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ content: string; isError?: boolean }> {
    try {
      switch (name) {
        case "search_rsshub_routes": {
          const query = asString(args.query);
          if (!query) {
            return { content: JSON.stringify({ error: "query 不能为空" }), isError: true };
          }
          const limit = clampInt(args.limit, 10, 1, 20);
          const catalog = await deps.getRsshubCatalog();
          const matches = filterRsshubRoutes(catalog.routes, query, limit).map((r) => ({
            path: r.path,
            name: r.name,
            namespace: r.namespace,
            example: r.example,
            description: r.description?.slice(0, 240),
            parameters: r.parameters,
            categories: r.categories,
          }));
          activities.push({
            name,
            label: `搜索 RSSHub「${query}」`,
            status: "ok",
            detail: `找到 ${matches.length} 条路由`,
          });
          return {
            content: JSON.stringify({
              baseUrl: catalog.baseUrl,
              totalMatched: matches.length,
              routes: matches,
            }),
          };
        }

        case "subscribe_feed": {
          const rawUrl = asString(args.url);
          if (!rawUrl) {
            return { content: JSON.stringify({ error: "url 不能为空" }), isError: true };
          }
          const folderName = asString(args.folder) || undefined;
          const resolvedUrl = resolveRsshubUrl(rawUrl);
          const safeUrl = assertFetchableUrl(resolvedUrl).href;

          const existing = await deps.findFeedByUrl(safeUrl);
          const alreadyHealthy = Boolean(existing?.lastFetchedAt);
          if (!alreadyHealthy) {
            try {
              await deps.preflightFeed(safeUrl, PREFLIGHT_TIMEOUT_MS);
            } catch (err) {
              const fe = err instanceof FeedError ? err : classifyError(err);
              const msg = humanMessage(fe.code, fe.httpStatus);
              activities.push({
                name,
                label: "添加订阅失败",
                status: "error",
                detail: `${safeUrl}（${msg}）`,
              });
              return {
                content: JSON.stringify({
                  subscribed: false,
                  url: safeUrl,
                  error: msg,
                  errorCode: fe.code,
                }),
                isError: true,
              };
            }
          }

          let folderId: string | undefined;
          if (folderName) {
            const folder = await deps.getOrCreateFolder(userId, folderName);
            folderId = folder.id;
            mutated.add("folders");
          }

          const { feedId, subscriptionId } = await deps.subscribeFeed(userId, safeUrl, folderId);
          await deps.enqueueFeedFetch(feedId, safeUrl);
          mutated.add("feeds");

          activities.push({
            name,
            label: folderName ? `已添加订阅到「${folderName}」` : "已添加订阅",
            status: "ok",
            detail: safeUrl,
          });
          return {
            content: JSON.stringify({
              subscribed: true,
              url: safeUrl,
              feedId,
              subscriptionId,
              folder: folderName ?? null,
            }),
          };
        }

        case "list_feeds": {
          const feeds = await deps.listFeeds(userId);
          activities.push({
            name,
            label: "查看当前订阅列表",
            status: "ok",
            detail: `${feeds.length} 个订阅源`,
          });
          return { content: JSON.stringify({ count: feeds.length, feeds }) };
        }

        case "search_articles": {
          const query = asString(args.query);
          if (!query) {
            return { content: JSON.stringify({ error: "query 不能为空" }), isError: true };
          }
          const limit = clampInt(args.limit, 12, 1, 30);
          const rows = await deps.searchArticles(userId, query, limit);
          collectArticles(rows);
          activities.push({
            name,
            label: `检索文章「${query}」`,
            status: "ok",
            detail: `命中 ${rows.length} 篇`,
          });
          return { content: JSON.stringify({ count: rows.length, articles: rows }) };
        }

        case "list_recent_articles": {
          const limit = clampInt(args.limit, 15, 1, 30);
          const unreadOnly = Boolean(args.unread_only);
          const starredOnly = Boolean(args.starred_only);
          const feedId = asString(args.feed_id) || undefined;
          const rows = await deps.listArticles(userId, {
            limit,
            unread_only: unreadOnly || undefined,
            starred_only: starredOnly || undefined,
            feed_id: feedId,
          });
          collectArticles(rows);
          activities.push({
            name,
            label: unreadOnly ? "查看未读文章" : starredOnly ? "查看加星文章" : "查看近期文章",
            status: "ok",
            detail: `${rows.length} 篇`,
          });
          return { content: JSON.stringify({ count: rows.length, articles: rows }) };
        }

        case "get_article": {
          const id = asString(args.id);
          if (!id) {
            return { content: JSON.stringify({ error: "id 不能为空" }), isError: true };
          }
          const article = await deps.getArticle(userId, id);
          if (!article) {
            return { content: JSON.stringify({ error: "未找到该文章" }), isError: true };
          }
          collectArticles([article]);
          const bodyText =
            article.contentText ||
            htmlToText(article.fullContentHtml ?? article.contentHtml ?? "") ||
            article.summary ||
            "";
          activities.push({
            name,
            label: "阅读文章详情",
            status: "ok",
          });
          return {
            content: JSON.stringify({
              id: article.id,
              summary: article.summary,
              text: bodyText.slice(0, 6000),
            }),
          };
        }

        case "mark_articles": {
          const ids = Array.isArray(args.ids)
            ? args.ids.filter((v): v is string => typeof v === "string" && v.length > 0)
            : [];
          if (ids.length === 0) {
            return { content: JSON.stringify({ error: "ids 不能为空" }), isError: true };
          }
          const read = typeof args.read === "boolean" ? args.read : undefined;
          const starred = typeof args.starred === "boolean" ? args.starred : undefined;
          if (read === undefined && starred === undefined) {
            return {
              content: JSON.stringify({ error: "请至少指定 read 或 starred" }),
              isError: true,
            };
          }
          const res = await deps.markArticles(userId, ids, read, starred);
          mutated.add("articles");
          activities.push({
            name,
            label: read === true ? "标记文章为已读" : starred === true ? "收藏文章" : "更新文章状态",
            status: "ok",
            detail: `已更新 ${res.updated} 篇`,
          });
          return { content: JSON.stringify(res) };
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
          activities.push({
            name,
            label: "查看全网热榜趋势",
            status: "ok",
            detail: `${rising.length} 条上升热点`,
          });
          return { content: JSON.stringify({ rising, crossPlatform }) };
        }

        default:
          return { content: JSON.stringify({ error: `未知工具: ${name}` }), isError: true };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "工具执行失败";
      activities.push({
        name,
        label: `工具 ${name} 失败`,
        status: "error",
        detail: msg,
      });
      return { content: JSON.stringify({ error: msg }), isError: true };
    }
  }

  return {
    definitions: CHAT_TOOL_DEFINITIONS,
    execute,
    getCitedArticles: () => Array.from(citedMap.values()).slice(0, 8),
    getActivities: () => activities,
    getMutatedDomains: () => Array.from(mutated),
  };
}
