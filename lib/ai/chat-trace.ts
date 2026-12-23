/** What one AI chat turn did, shown next to the reply. No server imports: the UI shares it. */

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

export interface ChatTrace {
  articles: CitedArticle[];
  activities: ChatToolActivity[];
  mutatedDomains: MutatedDomain[];
}

export type ToolOutcome = { value: unknown } | { error: string };

const MAX_CITED_ARTICLES = 8;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

function citedArticles(rows: unknown[]): CitedArticle[] {
  return rows.flatMap((raw) => {
    const row = record(raw);
    const id = text(row.id);
    return id
      ? [
          {
            id,
            title: text(row.title) || "(无标题)",
            feedTitle: text(row.feedTitle),
            url: typeof row.url === "string" ? row.url : null,
            summary: text(row.summary),
          },
        ]
      : [];
  });
}

const RUNNING_LABELS: Record<string, string> = {
  search_rsshub_routes: "正在搜索 RSSHub",
  subscribe_feed: "正在添加订阅",
  list_feeds: "正在查看订阅列表",
  search_articles: "正在检索文章",
  list_articles: "正在查看文章",
  get_article: "正在阅读文章",
  related_coverage: "正在查找相关报道",
  mark_articles: "正在更新文章状态",
  hot_trending: "正在查看热榜趋势",
  hot_boards: "正在查看热榜",
};

/** ToolPlane may run tools of its own, which have no label here. */
export const runningToolLabel = (name: string) => RUNNING_LABELS[name] ?? "正在调用工具";

/**
 * Describe one tool call. The built-in chat tools and the MCP server name two of
 * them differently (`list_recent_articles`, `get_hot_trending`).
 */
export function traceToolCall(
  name: string,
  args: Record<string, unknown>,
  outcome: ToolOutcome,
): ChatTrace {
  const trace = (
    label: string,
    detail?: string,
    extra: Partial<Pick<ChatTrace, "articles" | "mutatedDomains">> = {},
    status: ChatToolActivity["status"] = "ok",
  ): ChatTrace => ({
    articles: [],
    mutatedDomains: [],
    ...extra,
    activities: [{ name, label, status, ...(detail ? { detail } : {}) }],
  });
  if ("error" in outcome) return trace(`工具 ${name} 失败`, outcome.error, {}, "error");
  const { value } = outcome;

  switch (name) {
    case "search_rsshub_routes":
      return trace(
        `搜索 RSSHub「${text(args.query)}」`,
        `找到 ${list(record(value).routes).length} 条路由`,
      );
    case "subscribe_feed": {
      const result = record(value);
      if (result.subscribed !== true)
        return trace("添加订阅失败", `${text(result.url)}（${text(result.error)}）`, {}, "error");
      const folder = text(result.folder);
      return trace(folder ? `已添加订阅到「${folder}」` : "已添加订阅", text(result.url), {
        mutatedDomains: folder ? ["feeds", "folders"] : ["feeds"],
      });
    }
    case "list_feeds":
      return trace("查看当前订阅列表", `${list(value).length} 个订阅源`);
    case "search_articles":
      return trace(`检索文章「${text(args.query)}」`, `命中 ${list(value).length} 篇`, {
        articles: citedArticles(list(value)),
      });
    case "list_articles":
    case "list_recent_articles":
      return trace(
        args.unread_only ? "查看未读文章" : args.starred_only ? "查看加星文章" : "查看近期文章",
        `${list(value).length} 篇`,
        { articles: citedArticles(list(value)) },
      );
    case "get_article":
      return trace("阅读文章详情", undefined, { articles: citedArticles([value]) });
    case "related_coverage":
      return trace("查找相关报道", `${list(value).length} 篇`, {
        articles: citedArticles(list(value)),
      });
    case "mark_articles":
      return trace(
        args.read === true ? "标记文章为已读" : args.starred === true ? "收藏文章" : "更新文章状态",
        `已更新 ${Number(record(value).updated) || 0} 篇`,
        { mutatedDomains: ["articles"] },
      );
    case "hot_trending":
    case "get_hot_trending":
      return trace("查看全网热榜趋势", `${list(record(value).rising).length} 条上升热点`);
    case "hot_boards":
      return trace("查看热榜");
    default:
      return trace(name);
  }
}

export function mergeTraces(traces: ChatTrace[]): ChatTrace {
  const articles = new Map<string, CitedArticle>();
  for (const article of traces.flatMap((trace) => trace.articles))
    if (!articles.has(article.id)) articles.set(article.id, article);
  return {
    articles: [...articles.values()].slice(0, MAX_CITED_ARTICLES),
    activities: traces.flatMap((trace) => trace.activities),
    mutatedDomains: [...new Set(traces.flatMap((trace) => trace.mutatedDomains))],
  };
}
