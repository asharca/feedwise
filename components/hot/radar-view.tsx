"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ChevronDown, ExternalLink, Rss, SlidersHorizontal } from "lucide-react";
import { LoadError } from "@/components/hot/load-error";
import { Button } from "@/components/motion/button";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { RadarCard, RadarFeed, Recommendation } from "@/lib/radar/types";
import { dispatchSubscriptionsChanged } from "@/lib/reader/events";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const kindLabels = {
  event: "热点事件",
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

function Story({ card, detail }: { card: RadarCard; detail: boolean }) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(detail);
  const detailsId = useId();
  const { key, reports, insight } = card;
  const articleId = card.kind === "article" && key.startsWith("article:") ? key.slice(8) : null;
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
    <li className="min-w-0 space-y-3 p-4 [overflow-wrap:anywhere] sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="rounded-md bg-muted px-2 py-1 font-medium text-foreground">
          {card.topic}
        </span>
        <span>{kindLabels[card.kind]}</span>
        {profileLabel && (
          <span className="rounded-md bg-muted/70 px-1.5 py-0.5 text-foreground/80">
            {profileLabel}
          </span>
        )}
        {card.rising && <span className="text-orange-700 dark:text-orange-400">热度上升</span>}
        <time dateTime={card.updatedAt} className="ml-auto">
          {formatDistanceToNowStrict(card.updatedAt, { locale: zhCN, addSuffix: true })}
        </time>
        {card.opened && <span>已读</span>}
      </div>
      <h2 className="text-base font-semibold leading-snug">
        {articleId ? (
          <Link
            href={`/reader?articleId=${encodeURIComponent(articleId)}`}
            onClick={markOpened}
            className="hover:underline"
          >
            {card.title}
          </Link>
        ) : reports[0] ? (
          <a
            href={reports[0].url}
            target="_blank"
            rel="noreferrer"
            onClick={markOpened}
            className="hover:underline"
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
      <p className="text-xs text-muted-foreground">推荐理由 · {card.reason}</p>
      {insight && <p className="text-sm leading-relaxed">{insight.summary}</p>}
      <div className="-mx-2 flex flex-wrap items-center gap-1">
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
          {insight && (
            <>
              <p className="text-xs text-muted-foreground">AI 解读可能有误，请核对引用报道。</p>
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
  const { data, error, isPending, refetch } = useQuery({
    queryKey: batch ? [...queryKeys.hot.radar(), batch] : queryKeys.hot.radar(),
    queryFn: ({ signal }) =>
      apiFetch<RadarFeed>(batch ? `/api/radar?batch=${encodeURIComponent(batch)}` : "/api/radar", {
        signal,
      }),
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="个性化热点" className="min-w-0 space-y-4">
        {batch && (
          <Link className="text-sm text-primary hover:underline" href="/hot?tab=radar">
            返回最新个性化热点
          </Link>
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
            className="h-72 animate-pulse rounded-xl border bg-muted/40 motion-reduce:animate-none"
          />
        )}
        {data &&
          (data.cards.length ? (
            <ol className="divide-y divide-border/60 rounded-xl border bg-card">
              {data.cards.map((card) => (
                <Story
                  key={`${batch ?? "live"}-${card.key}`}
                  card={card}
                  detail={!!batch && data.cards.length === 1}
                />
              ))}
            </ol>
          ) : (
            <div className="space-y-2 rounded-xl border bg-card px-4 py-16 text-center text-sm">
              <p className="font-medium">暂时没有匹配的热点</p>
              <p className="text-muted-foreground">
                这里会汇总与你的阅读兴趣相关的报道，也可以在「兴趣推送」中填写关注方向。
              </p>
            </div>
          ))}
      </section>
      <aside className="min-w-0 space-y-4">
        <div className="space-y-2 rounded-xl border bg-card p-4">
          <Link
            href={`/hot?tab=radar&settings=interests${batch ? `&batch=${encodeURIComponent(batch)}` : ""}`}
            className="inline-flex items-center gap-2 text-sm font-medium hover:underline"
          >
            <SlidersHorizontal className="size-4" />
            设置个性化热点
          </Link>
          <p className="text-xs leading-relaxed text-muted-foreground">
            关闭即时提醒后仍可在站内查看。点击「不感兴趣」隐藏单条热点，「减少此类」降低该话题的推荐频率并暂停该话题的通知。
          </p>
        </div>
        {data && data.recommendations.length > 0 && (
          <section className="rounded-xl border bg-card px-4 pt-4">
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
