import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type * as queries from "@/lib/db/queries/mcp";
import type { getHotBoards } from "@/lib/hot/boards";
import type { HotTrending } from "@/lib/hot/types";
import { CONTENT_VIEWS } from "@/lib/db/schema-types";
import { traceToolCall, type ChatTrace } from "@/lib/ai/chat-trace";
import type { searchRsshubRoutes } from "@/lib/feeds/rsshub";
import type { subscribeReachableFeed } from "@/lib/feeds/subscribe";
import { htmlToText } from "@/lib/utils";

export type ToolQueries = Omit<typeof queries, "userIdForEmail" | "subscribeFeed"> & {
  subscribeFeed: typeof subscribeReachableFeed;
  rsshubRoutes: typeof searchRsshubRoutes;
  hotBoards: typeof getHotBoards;
  hotTrending: () => Promise<HotTrending>;
};
const limit = z.number().int().min(1).max(100).default(20);
const id = z.string().uuid();
const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});
const error = (message: string) => ({
  isError: true,
  content: [{ type: "text" as const, text: message }],
});

const FAILED = "工具执行失败";

/** `onTrace` reports what each call did, for the chat turn the caller's token belongs to. */
export function createToolServer(
  userId: string,
  q: ToolQueries,
  onTrace?: (trace: ChatTrace) => Promise<void>,
) {
  // Never expose underlying database errors (which may contain SQL or bind parameters).
  async function attempt<T>(
    name: string,
    args: Record<string, unknown>,
    work: Promise<T>,
  ): Promise<{ value: T } | { error: string }> {
    const outcome = await work.then(
      (value) => ({ value }),
      (cause: unknown) => {
        console.error("[mcp] Tool failed", cause);
        return { error: FAILED };
      },
    );
    await onTrace?.(traceToolCall(name, args, outcome)).catch((cause: unknown) =>
      console.error("[mcp] Chat trace failed", cause),
    );
    return outcome;
  }
  async function result(name: string, args: Record<string, unknown>, work: Promise<unknown>) {
    const outcome = await attempt(name, args, work);
    return "error" in outcome ? error(outcome.error) : text(outcome.value);
  }
  const server = new McpServer({ name: "feedwise", version: "0.1.0" });
  server.registerTool(
    "search_articles",
    {
      description: "Search articles in your subscriptions.",
      inputSchema: { query: z.string().trim().min(1).max(500), limit },
    },
    (args) => result("search_articles", args, q.searchArticles(userId, args.query, args.limit)),
  );
  server.registerTool(
    "list_articles",
    {
      description: "List your articles, newest first.",
      inputSchema: {
        unread_only: z.boolean().optional(),
        starred_only: z.boolean().optional(),
        feed_id: id.optional(),
        view: z.enum(CONTENT_VIEWS).optional(),
        limit,
      },
    },
    (args) => result("list_articles", args, q.listArticles(userId, args)),
  );
  server.registerTool(
    "get_article",
    { description: "Read a subscribed article as plain text.", inputSchema: { id } },
    async (args) => {
      // A missing article is the model's wrong ID, not a failed tool.
      const article = await q.getArticle(userId, args.id).catch((cause: unknown) => {
        console.error("[mcp] Article lookup failed", cause);
        return undefined;
      });
      if (!article) return error(article === null ? "未找到文章" : FAILED);
      const { fullContentHtml, contentHtml, contentText, ...metadata } = article;
      return result(
        "get_article",
        args,
        Promise.resolve({
          ...metadata,
          content:
            htmlToText(fullContentHtml ?? "") ||
            contentText ||
            htmlToText(contentHtml ?? "") ||
            metadata.summary ||
            "",
        }),
      );
    },
  );
  server.registerTool(
    "mark_articles",
    {
      description: "Change read or starred state for visible articles.",
      inputSchema: {
        ids: z.array(id).min(1).max(100),
        read: z.boolean().optional(),
        starred: z.boolean().optional(),
      },
    },
    (args) =>
      args.read === undefined && args.starred === undefined
        ? error("请指定 read 或 starred")
        : result("mark_articles", args, q.markArticles(userId, args.ids, args.read, args.starred)),
  );
  server.registerTool(
    "list_feeds",
    { description: "List subscribed feeds and folder names.", inputSchema: {} },
    () => result("list_feeds", {}, q.listFeeds(userId)),
  );
  server.registerTool(
    "search_rsshub_routes",
    {
      description:
        "Search RSSHub routes by site, platform or topic (e.g. 'github', 'bilibili'). Use it before subscribing to an RSSHub route to get the exact path and parameters.",
      inputSchema: {
        query: z.string().trim().min(1).max(200),
        limit: z.number().int().min(1).max(20).default(10),
      },
    },
    (args) => result("search_rsshub_routes", args, q.rsshubRoutes(args.query, args.limit)),
  );
  server.registerTool(
    "subscribe_feed",
    {
      description:
        "Subscribe to a public feed URL or an RSSHub path such as '/github/trending/daily/any'. The feed must be reachable; folder is an optional folder name, created when missing.",
      inputSchema: {
        url: z.string().trim().min(1).max(4096),
        folder: z.string().trim().min(1).max(255).optional(),
      },
    },
    async (args) => {
      const outcome = await attempt(
        "subscribe_feed",
        args,
        q.subscribeFeed(userId, args.url, args.folder),
      );
      if ("error" in outcome) return error(outcome.error);
      return { ...text(outcome.value), isError: !outcome.value.subscribed };
    },
  );
  server.registerTool(
    "hot_boards",
    {
      description: "List public hot boards by category.",
      inputSchema: {
        category: z.enum(["all", "news", "tech", "security", "community", "entertainment"]).optional(),
      },
    },
    (args) => result("hot_boards", args, q.hotBoards(args.category)),
  );
  server.registerTool(
    "hot_trending",
    { description: "Show rising and cross-platform trends.", inputSchema: {} },
    () => result("hot_trending", {}, q.hotTrending()),
  );
  server.registerTool(
    "related_coverage",
    {
      description: "Find similar coverage in your other subscriptions.",
      inputSchema: { article_id: id },
    },
    (args) => result("related_coverage", args, q.relatedCoverage(userId, args.article_id)),
  );
  return server;
}
