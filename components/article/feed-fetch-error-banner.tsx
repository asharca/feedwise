"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/motion/button";
import type { Subscription } from "@/components/layout/sidebar/types";
import { cancelManualRefresh, trackManualRefresh } from "@/lib/feeds/pending-refresh";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";

const timeFormat = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatTime(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : timeFormat.format(date);
}

/**
 * Shown above a single feed's article list when its last fetch failed, so the
 * reason is visible without hunting for the sidebar warning icon's tooltip.
 */
export function FeedFetchErrorBanner({ feedId }: { feedId: string }) {
  // Shares the sidebar's subscriptions cache, which SSE events keep fresh.
  const { data: subs } = useQuery({
    queryKey: queryKeys.feeds.list(),
    queryFn: ({ signal }) => apiFetch<Subscription[]>("/api/feeds", { signal }),
  });
  const sub = subs?.find((s) => s.feedId === feedId);
  const label = sub ? sub.title || sub.feedTitle || sub.url : "";

  const retry = useMutation({
    mutationFn: (subscriptionId: string) =>
      apiFetch<unknown>(`/api/feeds/${subscriptionId}/refresh`, { method: "POST" }),
    onMutate: () => trackManualRefresh(feedId, label),
    onError: (err) =>
      cancelManualRefresh(feedId, err instanceof Error ? err.message : "请稍后重试"),
  });

  if (!sub?.lastFetchError) return null;

  const failures = sub.consecutiveFailures ?? 0;
  const lastTried = formatTime(sub.lastFetchedAt);
  const nextTry = formatTime(sub.nextFetchAt);
  const meta = [
    failures > 1 ? `连续失败 ${failures} 次` : null,
    lastTried ? `上次尝试 ${lastTried}` : null,
    nextTry ? `下次自动重试 ${nextTry}` : null,
  ].filter(Boolean);

  return (
    <div
      role="alert"
      className="mx-3 mt-3 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-foreground">该订阅源最近一次抓取失败</p>
        <p className="break-words text-muted-foreground">{sub.lastFetchError}</p>
        {meta.length > 0 && <p className="text-xs text-muted-foreground">{meta.join(" · ")}</p>}
        <p className="truncate text-xs text-muted-foreground/80" title={sub.url}>
          {sub.url}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0"
        disabled={retry.isPending}
        onClick={() => retry.mutate(sub.id)}
      >
        <RefreshCw className="size-3.5" aria-hidden="true" />
        立即重试
      </Button>
    </div>
  );
}
