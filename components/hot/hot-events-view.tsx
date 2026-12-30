"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Sparkles } from "lucide-react";
import { OptionSelect } from "@/components/ui/option-select";
import { Segmented } from "@/components/ui/segmented";
import {
  HotEventCard,
  HotEventLeadCard,
  HotEventSecondaryCard,
} from "@/components/hot/hot-event-card";
import {
  CATEGORY_OPTIONS,
  selectEvents,
  type EventScope,
  type EventSort,
} from "@/components/hot/hot-filters";
import { HotRising } from "@/components/hot/hot-rising";
import { LoadError } from "@/components/hot/load-error";
import { useHotEvents, type HotCategory } from "@/lib/hooks/use-hot";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { RadarCard, RadarFeed } from "@/lib/radar/types";

const scopes: Array<{ value: EventScope; label: string }> = [
  { value: "all", label: "全部" },
  { value: "global", label: "多地区" },
  { value: "cn", label: "国内" },
  { value: "overseas", label: "海外" },
  { value: "followed", label: "已关注" },
];

const sorts: Array<{ value: EventSort; label: string }> = [
  { value: "score", label: "按热度" },
  { value: "delta", label: "上升最快" },
  { value: "newest", label: "最新出现" },
];

const categories = CATEGORY_OPTIONS.map((option) =>
  option.value === "all" ? { ...option, label: "全部分类" } : option,
);

function radarCardHref(card: RadarCard): string {
  if (card.kind === "article" && card.key.startsWith("article:")) {
    return `/reader?articleId=${encodeURIComponent(card.key.slice(8))}`;
  }
  if (card.kind === "event" && card.key.startsWith("event:")) {
    return `/hot/events/${encodeURIComponent(card.key.slice(6))}`;
  }
  return "/hot?tab=radar";
}

function ForYouStrip() {
  const { data } = useQuery({
    queryKey: queryKeys.hot.radar(),
    queryFn: ({ signal }) => apiFetch<RadarFeed>("/api/radar", { signal }),
    retry: false,
    refetchInterval: 5 * 60 * 1000,
  });
  const preview = useMemo(() => {
    if (!data?.cards.length) return null;
    const active = data.cards.filter((card) => !card.reduced);
    const unread = active.filter((card) => !card.opened);
    const pool = unread.length ? unread : active;
    if (!pool.length) return null;
    const sorted = [...pool].sort((a, b) => {
      const weight = (card: RadarCard) =>
        (card.kind === "event" ? 40 : 0) + (card.rising ? 20 : 0) + Math.min(card.heat, 40);
      return weight(b) - weight(a);
    });
    return { items: sorted.slice(0, 3), unreadCount: unread.length, total: active.length };
  }, [data]);

  if (!preview) return null;
  return (
    <section
      aria-labelledby="for-you-heading"
      className="rounded-2xl border border-primary/20 bg-primary/[0.03] p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles aria-hidden="true" className="size-4 text-primary" />
          <h2 id="for-you-heading" className="text-sm font-semibold">
            与你相关
          </h2>
          <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-primary">
            {preview.unreadCount > 0 ? `${preview.unreadCount} 条未读` : `${preview.total} 条`}
          </span>
        </div>
        <Link
          href="/hot?tab=radar"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          查看全部
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {preview.items.map((card) => (
          <Link
            key={card.key}
            href={radarCardHref(card)}
            className="group flex flex-col justify-between gap-2 rounded-xl border border-border/70 bg-background/90 p-3 transition-colors hover:border-primary/40 hover:bg-background"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground">
                  {card.topic}
                </span>
                {card.kind === "event" && card.reports.length > 1 && (
                  <span>{card.reports.length} 平台</span>
                )}
                {card.rising && (
                  <span className="font-medium text-orange-700 dark:text-orange-400">升温</span>
                )}
              </div>
              <p className="line-clamp-2 text-sm font-medium leading-snug group-hover:text-primary">
                {card.title}
              </p>
            </div>
            {card.insight?.summary && (
              <p className="line-clamp-1 text-xs text-muted-foreground">{card.insight.summary}</p>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}

export function HotEventsView() {
  const [scope, setScope] = useState<EventScope>("all");
  const [category, setCategory] = useState<HotCategory | "all">("all");
  const [sort, setSort] = useState<EventSort>("score");
  const { data, error, isFetching, refetch } = useHotEvents();
  const events = useMemo(
    () => (data ? selectEvents(data.events, { scope, category, sort }) : null),
    [data, scope, category, sort],
  );

  const isDefaultView = scope === "all" && category === "all" && sort === "score";
  const showBriefing = Boolean(events && events.length >= 3);
  const lead = showBriefing ? events![0] : null;
  const secondary = showBriefing ? events!.slice(1, 3) : [];
  const rest = showBriefing ? events!.slice(3) : (events ?? []);

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <section aria-label="热点事件" className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented value={scope} options={scopes} onChange={setScope} aria-label="事件范围" />
          <div className="flex items-center gap-2 sm:ml-auto">
            <OptionSelect
              label="事件分类"
              value={category}
              options={categories}
              onChange={setCategory}
            />
            <OptionSelect label="事件排序" value={sort} options={sorts} onChange={setSort} />
          </div>
        </div>

        {error && (
          <LoadError
            message={`热点加载失败：${error.message}${data ? "，当前显示上次加载的内容。" : ""}`}
            onRetry={() => void refetch()}
          />
        )}

        {!events && isFetching && (
          <div className="space-y-4" role="status" aria-label="正在加载热点事件">
            <div className="h-44 animate-pulse rounded-2xl border bg-muted/40 motion-reduce:animate-none" />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="h-28 animate-pulse rounded-2xl border bg-muted/40 motion-reduce:animate-none" />
              <div className="h-28 animate-pulse rounded-2xl border bg-muted/40 motion-reduce:animate-none" />
            </div>
            <div className="h-80 animate-pulse rounded-2xl border bg-muted/40 motion-reduce:animate-none" />
          </div>
        )}

        {events?.length === 0 && (
          <p className="rounded-2xl border bg-card px-4 py-16 text-center text-sm text-muted-foreground">
            {scope === "followed"
              ? "关注的事件目前都不在榜上。点事件旁的星标即可关注。"
              : data?.events.length
                ? "此筛选下暂无事件"
                : "正在汇总各平台热点，首次运行需要几分钟"}
          </p>
        )}

        {lead && (
          <div className="space-y-3">
            <HotEventLeadCard event={lead} />
            {secondary.length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {secondary.map((event, index) => (
                  <HotEventSecondaryCard key={event.id} event={event} position={index + 2} />
                ))}
              </div>
            )}
          </div>
        )}

        {isDefaultView && <ForYouStrip />}

        {rest.length > 0 && (
          <div className="space-y-2.5">
            {showBriefing && (
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  更多热点事件
                </h2>
                <span className="text-xs tabular-nums text-muted-foreground">
                  共 {events!.length} 件
                </span>
              </div>
            )}
            <ol className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
              {rest.map((event, index) => (
                <HotEventCard
                  key={event.id}
                  event={event}
                  position={(showBriefing ? 4 : 1) + index}
                />
              ))}
            </ol>
          </div>
        )}
      </section>
      <HotRising />
    </div>
  );
}
