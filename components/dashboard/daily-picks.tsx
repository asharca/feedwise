"use client";

import { Check, Newspaper, Star } from "lucide-react";
import { ArticleRow, ArticleThumbnail, articleImageUrl } from "@/components/article/article-row";
import { ResourceError } from "@/components/dashboard/resource-error";
import { CardEnter } from "@/components/motion/card-enter";
import type { PickReason } from "@/lib/db/schema-types";
import { type DailyPick, useDailyPicks } from "@/lib/hooks/use-daily-picks";
import { formatArticleTime } from "@/lib/reader/article-time";
import { getInProgressPercent } from "@/lib/reader/read-progress";
import { cn, htmlToText } from "@/lib/utils";

function reasonText(reason: PickReason): string {
  switch (reason.kind) {
    case "interest":
      return `你常看「${reason.label}」`;
    case "feed":
      return "常读的来源";
    case "hot":
      return `${reason.sources} 个平台在热议`;
    case "important":
      return "重要消息";
    case "explore":
      return "换换口味";
  }
}

function pickNote({ reasons }: DailyPick): string | undefined {
  return reasons.slice(0, 2).map(reasonText).join(" · ") || undefined;
}

function LeadPick({ pick, onSelect }: { pick: DailyPick; onSelect: (id: string) => void }) {
  const excerpt = pick.summary ? htmlToText(pick.summary) : undefined;
  const time = formatArticleTime(pick.publishedAt ?? pick.createdAt);
  const progressPct = getInProgressPercent(pick.readProgress);
  const note = pickNote(pick);
  return (
    <button
      type="button"
      onClick={() => onSelect(pick.id)}
      aria-label={`阅读：${pick.title ?? "无标题"}`}
      className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
    >
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          <span>{pick.feedTitle ?? "未知来源"}</span>
          {time && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{time}</span>
            </>
          )}
          {progressPct !== null && (
            <span
              aria-label={`阅读进度 ${progressPct}%`}
              className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium leading-none tabular-nums text-primary"
            >
              已读 {progressPct}%
            </span>
          )}
          {pick.isStarred && (
            <Star aria-label="已收藏" className="size-3 fill-amber-400 text-amber-400" />
          )}
        </div>
        <h3
          className={cn(
            "mb-2 line-clamp-2 text-lg font-semibold leading-relaxed group-hover:text-primary",
            pick.isRead && "text-muted-foreground",
          )}
        >
          {pick.title ?? "无标题"}
        </h3>
        {excerpt && (
          <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{excerpt}</p>
        )}
        {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
      </div>
      <ArticleThumbnail url={articleImageUrl(pick)} className="size-20 sm:h-32 sm:w-40" />
    </button>
  );
}

interface DailyPicksProps {
  onSelect: (id: string) => void;
  onStar?: (id: string, starred: boolean) => void;
}

/** A selection with an end, unlike the unread list. */
export function DailyPicks({ onSelect, onStar }: DailyPicksProps) {
  const query = useDailyPicks();
  const items = query.data?.items ?? [];
  const read = items.filter((item) => item.isRead).length;

  return (
    <section aria-labelledby="daily-picks-title" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="daily-picks-title" className="flex items-center gap-2 text-sm font-semibold">
          <Newspaper className="size-4 text-primary" aria-hidden="true" />
          今日精选
        </h2>
        {items.length > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">
            已读 {read} / {items.length}
          </span>
        )}
      </div>

      {query.isPending && (
        <div
          role="status"
          aria-label="正在加载今日精选"
          className="flex min-h-40 items-center justify-center"
        >
          <div className="size-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
        </div>
      )}
      {query.isError && !query.data && (
        <ResourceError
          title="今日精选暂不可用"
          message={query.error.message}
          retryLabel="重试加载"
          onRetry={() => void query.refetch()}
        />
      )}
      {query.data && items.length === 0 && (
        <p className="rounded-xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          最近没有新文章。添加订阅源后，每天会从中挑出值得读的。
        </p>
      )}

      {items[0] && (
        <CardEnter>
          <LeadPick pick={items[0]} onSelect={onSelect} />
        </CardEnter>
      )}
      {items.length > 1 && (
        <div className="divide-y divide-border/60">
          {items.slice(1).map((pick) => (
            <ArticleRow
              key={pick.id}
              article={pick}
              note={pickNote(pick)}
              onSelect={onSelect}
              onStar={onStar}
            />
          ))}
        </div>
      )}
      {items.length > 0 && (
        <p className="flex items-center justify-center gap-1.5 py-2 text-xs text-muted-foreground">
          <Check className="size-3.5" aria-hidden="true" />
          {read === items.length ? "今天的精选读完了，明天见" : "今天就这些，挑感兴趣的看就好"}
        </p>
      )}
    </section>
  );
}
