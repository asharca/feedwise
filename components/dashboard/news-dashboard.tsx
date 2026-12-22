"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { AlertTriangle, BookOpen, CircleDot, Rss, Sparkles, Tag } from "lucide-react";
import { ChartsPanel } from "@/components/dashboard/charts-panel";
import { DailyPicks } from "@/components/dashboard/daily-picks";
import { ResourceError } from "@/components/dashboard/resource-error";
import { HotPreview } from "./hot-preview";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";

interface NewsDashboardProps {
  onSelectArticle: (id: string) => void;
  onStar?: (id: string, starred: boolean) => void;
}

interface Stats {
  subscriptions: number;
  failingFeeds: number;
  unread: number;
  newToday: number;
  readThisWeek: number;
  tags: number;
}

function StatItem({
  icon,
  label,
  value,
  href,
  onNav,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  href?: string;
  onNav?: (href: string) => void;
}) {
  const content = (
    <>
      {icon}
      <span>{label}</span>
      <span className="font-semibold tabular-nums text-foreground">{value}</span>
    </>
  );
  return href ? (
    <button
      type="button"
      onClick={() => onNav?.(href)}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1 text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground"
    >
      {content}
    </button>
  ) : (
    <span className="inline-flex min-h-8 items-center gap-1.5 px-1 text-xs text-muted-foreground">
      {content}
    </span>
  );
}

export function NewsDashboard({ onSelectArticle, onStar }: NewsDashboardProps) {
  const router = useRouter();

  const statsQuery = useQuery({
    queryKey: queryKeys.dashboard.stats({}),
    queryFn: ({ signal }) => apiFetch<Stats>("/api/dashboard/stats", { signal }),
  });

  const stats = statsQuery.data ?? null;
  const statsLoading = statsQuery.isFetching;
  const statsError = statsQuery.error
    ? statsQuery.error instanceof Error
      ? statsQuery.error.message
      : "无法加载阅读统计，请稍后重试"
    : null;

  return (
    <div className="h-full overflow-y-auto scrollbar-thin animate-in fade-in duration-300 ease-[var(--ease-out)] motion-reduce:animate-none">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:px-8">
        {/* Header */}
        <div>
          <h1 className="text-xl font-semibold tracking-tight">今日阅读</h1>
          <p className="mt-1 text-sm text-muted-foreground">每天从订阅里挑出值得读的，读完就好</p>
        </div>

        {/* Stats row */}
        {stats && (
          <section
            aria-label="阅读概览"
            className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border pb-3"
          >
            <StatItem
              icon={<CircleDot className="size-3.5" />}
              label="未读"
              value={stats.unread}
              href="/reader?view=unread"
              onNav={(href) => router.push(href)}
            />
            {stats.newToday > 0 && (
              <StatItem
                icon={<Sparkles className="size-3.5" />}
                label="今日新增"
                value={stats.newToday}
              />
            )}
            {stats.readThisWeek > 0 && (
              <StatItem
                icon={<BookOpen className="size-3.5" />}
                label="本周已读"
                value={stats.readThisWeek}
              />
            )}
            {stats.subscriptions > 0 && (
              <StatItem
                icon={<Rss className="size-3.5" />}
                label="订阅源"
                value={stats.subscriptions}
              />
            )}
            {stats.tags > 0 && (
              <StatItem
                icon={<Tag className="size-3.5" />}
                label="标签"
                value={stats.tags}
                href="/reader/tags"
                onNav={(href) => router.push(href)}
              />
            )}
            {stats.failingFeeds > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-destructive">
                <AlertTriangle className="size-3.5" />
                {stats.failingFeeds} 个订阅源需要关注
              </span>
            )}
          </section>
        )}
        {statsLoading && !stats && (
          <div role="status" aria-label="正在加载阅读统计" className="flex min-h-8 items-center">
            <div className="size-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
          </div>
        )}
        {statsError && !stats && (
          <ResourceError
            title="阅读统计暂不可用"
            message={statsError}
            retryLabel="重试统计"
            onRetry={() => void statsQuery.refetch()}
          />
        )}

        <DailyPicks onSelect={onSelectArticle} onStar={onStar} />

        <HotPreview />

        <ChartsPanel />
      </div>
    </div>
  );
}
