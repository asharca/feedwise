"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ChevronDown, ExternalLink, Flame, Rss, SlidersHorizontal } from "lucide-react";
import { LoadError } from "@/components/hot/load-error";
import { Button } from "@/components/motion/button";
import { Segmented } from "@/components/ui/segmented";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { RadarCard, RadarFeed, Recommendation } from "@/lib/radar/types";
import { dispatchSubscriptionsChanged } from "@/lib/reader/events";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const kindLabels = {
  event: "跨源事件",
  board: "站点榜单",
  article: "订阅文章",
  search: "外部检索",
};
const profileLabels: Record<string, string> = {
  "deep-dive": "技术深度",
  security: "安全漏洞",
};
const sections = [
  ["background", "背景"],
  ["change", "最新变化"],
  ["impact", "可能影响"],
  ["discussion", "社区讨论"],
  ["uncertainty", "尚待确认"],
] as const;

type Action = "open" | "dismiss" | "reduce" | "restore";
type RadarFilter = "all" | "unread" | "focus";

const filterOptions: Array<{ value: RadarFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "unread", label: "未读" },
  { value: "focus", label: "重点" },
];

export function isRadarHighlight(card: RadarCard): boolean {
  return (
    card.kind === "event" ||
    card.rising ||
    card.heat >= 15 ||
    Boolean(card.insight && (card.insight.urgent || card.insight.importance >= 70))
  );
}

function Story({
  card,
  detail,
  prominent,
}: {
  card: RadarCard;
  detail: boolean;
  prominent?: boolean;
}) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(detail);
  const detailsId = useId();
  const { key, reports, insight } = card;
  const articleId = card.kind === "article" && key.startsWith("article:") ? key.slice(8) : null;
  const eventId = card.kind === "event" && key.startsWith("event:") ? key.slice(6) : null;
  const profileLabel = insight?.profile ? profileLabels[insight.profile] : undefined;
  const feedback = useMutation({
    mutationFn: (action: Action) =>
      apiFetch<true>("/api/radar", { method: "POST", json: { key, action } }),
    onSuccess: (_, action) => {
      if (action !== "open") {
        return queryClient.invalidateQueries({ queryKey: queryKeys.hot.radar() });
      }
      queryClient.setQueriesData<RadarFeed>(
        { queryKey: queryKeys.hot.radar() },
        (feed) =>
          feed && {
            ...feed,
            cards: feed.cards.map((item) => (item.key === key ? { ...item, opened: true } : item)),
          },
      );
    },
    onError: (error) => toast.error(`未能记录反馈：${error.message}`),
  });

  const { mutate } = feedback;
  useEffect(() => {
    if (detail && !card.opened) mutate("open");
  }, [detail, card.opened, mutate]);

  function markOpened() {
    if (!card.opened && !feedback.isPending) feedback.mutate("open");
  }

  return (
    <li
      className={cn(
        "min-w-0 [overflow-wrap:anywhere]",
        prominent
          ? "space-y-3 rounded-2xl border border-border bg-card p-5"
          : "space-y-2.5 p-4 transition-opacity",
        card.opened && !detail && "opacity-75 hover:opacity-100",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground">
          {card.topic}
        </span>
        <span>
          {card.kind === "event" && reports.length > 1
            ? `跨 ${reports.length} 平台`
            : kindLabels[card.kind]}
        </span>
        {profileLabel && (
          <span className="rounded-md bg-muted/70 px-1.5 py-0.5 text-foreground/80">
            {profileLabel}
          </span>
        )}
        {card.rising && (
          <span className="font-medium text-orange-700 dark:text-orange-400">热度上升</span>
        )}
        {card.heat >= 15 && (
          <span className="tabular-nums text-foreground/75">热度 {Math.round(card.heat)}</span>
        )}
        <time dateTime={card.updatedAt} className="ml-auto">
          {formatDistanceToNowStrict(card.updatedAt, { locale: zhCN, addSuffix: true })}
        </time>
        {card.opened && <span>已读</span>}
      </div>

      <h2 className={cn("font-semibold leading-snug", prominent ? "text-[17px]" : "text-[15px]")}>
        {articleId ? (
          <Link
            href={`/reader?articleId=${encodeURIComponent(articleId)}`}
            onClick={markOpened}
            className="hover:text-primary hover:underline"
          >
            {card.title}
          </Link>
        ) : eventId ? (
          <Link
            href={`/hot/events/${encodeURIComponent(eventId)}`}
            onClick={markOpened}
            className="hover:text-primary hover:underline"
          >
            {card.title}
          </Link>
        ) : reports[0] ? (
          <a
            href={reports[0].url}
            target="_blank"
            rel="noreferrer"
            onClick={markOpened}
            className="hover:text-primary hover:underline"
          >
            {card.title}
            <ExternalLink
              className="ml-1 inline size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          </a>
        ) : (
          card.title
        )}
      </h2>

      {insight ? (
        <p className={cn("text-sm leading-relaxed text-foreground/90", !expanded && "line-clamp-3")}>
          {insight.summary}
        </p>
      ) : (
        reports[0]?.description && (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {reports[0].description}
          </p>
        )
      )}

      <div className="-mx-2 flex flex-wrap items-center gap-1 pt-0.5">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => {
            if (!expanded) markOpened();
            setExpanded(!expanded);
          }}
        >
          <ChevronDown className={cn("size-3.5", expanded && "rotate-180")} />
          {expanded ? "收起" : insight ? "展开解读" : "查看报道"} · {reports.length} 篇
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          title={`调整「${card.topic}」的推荐频率`}
          disabled={feedback.isPending}
          onClick={() => feedback.mutate(card.reduced ? "restore" : "reduce")}
        >
          {card.reduced ? "撤回减少" : "减少此类"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={feedback.isPending}
          onClick={() => feedback.mutate("dismiss")}
        >
          不感兴趣
        </Button>
      </div>

      {expanded && (
        <div
          id={detailsId}
          className="space-y-3 rounded-xl bg-muted/40 p-3 text-sm leading-relaxed sm:p-4"
        >
          <p className="text-xs text-muted-foreground">
            {insight ? "AI 解读可能有误，请核对引用报道。" : `匹配依据：${card.reason}`}
          </p>
          {insight && (
            <>
              <dl className="space-y-2">
                {sections.map(
                  ([field, label]) =>
                    insight[field] && (
                      <div key={field}>
                        <dt className="font-medium">{label}</dt>
                        <dd>{insight[field]}</dd>
                      </div>
                    ),
                )}
              </dl>
              {insight.related.length > 0 && <p>关联话题 · {insight.related.join("、")}</p>}
            </>
          )}
          <ol aria-label="相关报道" className="space-y-1.5 text-xs">
            {reports.map((report, index) => (
              <li key={report.url}>
                <a
                  href={report.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={markOpened}
                  className="hover:underline"
                >
                  <span className="font-medium">
                    [{index + 1}] {report.source}
                  </span>{" "}
                  · {report.title}
                </a>
                {insight?.citations.includes(index + 1) && (
                  <span className="ml-2 text-muted-foreground">引用</span>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}

function SuggestedFeed({ source }: { source: Recommendation }) {
  const queryClient = useQueryClient();
  const subscribe = useMutation({
    mutationFn: () =>
      apiFetch<{ results: { feedId: string }[] }>("/api/feeds", {
        method: "POST",
        json: { url: source.url },
      }),
    onSuccess: ({ results }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.feeds.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.articles.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      dispatchSubscriptionsChanged(results[0].feedId);
    },
  });
  return (
    <li className="space-y-2 py-3 [overflow-wrap:anywhere]">
      <a
        href={source.url}
        target="_blank"
        rel="noreferrer"
        className="text-sm font-medium hover:underline"
      >
        {source.title}
      </a>
      <p className="text-xs text-muted-foreground">{source.reason}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={subscribe.isPending || subscribe.isSuccess}
        onClick={() => subscribe.mutate()}
      >
        {subscribe.isSuccess ? "已订阅" : subscribe.isPending ? "正在订阅…" : "订阅"}
      </Button>
      {subscribe.isError && (
        <p role="alert" className="text-xs text-destructive">
          {subscribe.error.message}
        </p>
      )}
    </li>
  );
}

export function RadarView({ batch }: { batch?: string | null }) {
  const [filter, setFilter] = useState<RadarFilter>("all");
  const { data, error, isPending, refetch } = useQuery({
    queryKey: batch ? [...queryKeys.hot.radar(), batch] : queryKeys.hot.radar(),
    queryFn: ({ signal }) =>
      apiFetch<RadarFeed>(batch ? `/api/radar?batch=${encodeURIComponent(batch)}` : "/api/radar", {
        signal,
      }),
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const summary = useMemo(() => {
    const cards = data?.cards ?? [];
    const highlights = cards.filter(isRadarHighlight);
    const updates = cards.filter((card) => !isRadarHighlight(card));
    const unread = cards.filter((card) => !card.opened);
    const visible =
      filter === "unread" ? unread : filter === "focus" ? highlights : cards;
    return { cards, highlights, updates, unreadCount: unread.length, visible };
  }, [data, filter]);

  const showTwoTier = !batch && filter === "all" && summary.highlights.length > 0 && summary.updates.length > 0;

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="为你精选" className="min-w-0 space-y-5">
        {batch ? (
          <Link className="inline-flex text-sm text-primary hover:underline" href="/hot?tab=radar">
            ← 返回最新为你精选
          </Link>
        ) : (
          data &&
          data.cards.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Segmented
                value={filter}
                options={filterOptions}
                onChange={setFilter}
                aria-label="筛选为你精选"
              />
              <span className="text-xs tabular-nums text-muted-foreground">
                {summary.highlights.length} 条重点 · {summary.unreadCount} 条未读
              </span>
            </div>
          )
        )}

        {error && (
          <LoadError
            message={`个性化热点加载失败：${error.message}`}
            onRetry={() => void refetch()}
          />
        )}

        {isPending && (
          <div
            role="status"
            aria-label="正在加载个性化热点"
            className="h-72 animate-pulse rounded-2xl border bg-muted/40 motion-reduce:animate-none"
          />
        )}

        {data &&
          (summary.cards.length === 0 ? (
            <div className="space-y-2 rounded-2xl border bg-card px-4 py-16 text-center text-sm">
              <p className="font-medium">暂时没有匹配的热点</p>
              <p className="text-muted-foreground">
                这里会汇总与你的阅读兴趣相关的报道，也可以在「兴趣推送」中填写关注方向。
              </p>
            </div>
          ) : summary.visible.length === 0 ? (
            <div className="space-y-2 rounded-2xl border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
              当前筛选下暂无内容
            </div>
          ) : showTwoTier ? (
            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Flame aria-hidden="true" className="size-3.5 text-orange-600 dark:text-orange-400" />
                  重点关注
                </h2>
                <ol className="space-y-3">
                  {summary.highlights.map((card) => (
                    <Story
                      key={`live-${card.key}`}
                      card={card}
                      detail={false}
                      prominent
                    />
                  ))}
                </ol>
              </div>
              <div className="space-y-2.5">
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  其他相关动态
                </h2>
                <ol className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
                  {summary.updates.map((card) => (
                    <Story key={`live-${card.key}`} card={card} detail={false} />
                  ))}
                </ol>
              </div>
            </div>
          ) : (
            <ol className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
              {summary.visible.map((card) => (
                <Story
                  key={`${batch ?? "live"}-${card.key}`}
                  card={card}
                  detail={!!batch && summary.visible.length === 1}
                />
              ))}
            </ol>
          ))}
      </section>

      <aside className="min-w-0 space-y-4">
        <div className="space-y-2 rounded-2xl border bg-card p-4">
          <Link
            href={`/hot?tab=radar&settings=interests${batch ? `&batch=${encodeURIComponent(batch)}` : ""}`}
            className="inline-flex items-center gap-2 text-sm font-medium hover:underline"
          >
            <SlidersHorizontal className="size-4" />
            设置关注方向与提醒
          </Link>
          <p className="text-xs leading-relaxed text-muted-foreground">
            系统会优先突出多源爆发事件与高价值解读；点「减少此类」会降低对应话题的推荐频率并暂停其即时提醒。
          </p>
        </div>
        {data && data.recommendations.length > 0 && (
          <section className="rounded-2xl border bg-card px-4 pt-4">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <Rss className="size-4" />
              推荐订阅源
            </h2>
            <ul className="divide-y divide-border/60">
              {data.recommendations.map((source) => (
                <SuggestedFeed key={source.url} source={source} />
              ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
