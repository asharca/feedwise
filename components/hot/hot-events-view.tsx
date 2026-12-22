"use client";

import { useMemo, useState } from "react";
import { OptionSelect } from "@/components/ui/option-select";
import { Segmented } from "@/components/ui/segmented";
import { HotEventCard } from "@/components/hot/hot-event-card";
import {
  CATEGORY_OPTIONS,
  selectEvents,
  type EventScope,
  type EventSort,
} from "@/components/hot/hot-filters";
import { HotRising } from "@/components/hot/hot-rising";
import { LoadError } from "@/components/hot/load-error";
import { useHotEvents, type HotCategory } from "@/lib/hooks/use-hot";

const scopes: Array<{ value: EventScope; label: string }> = [
  { value: "all", label: "全部" },
  { value: "global", label: "多地区" },
  { value: "cn", label: "国内" },
  { value: "overseas", label: "海外" },
  { value: "followed", label: "关注" },
];

const sorts: Array<{ value: EventSort; label: string }> = [
  { value: "score", label: "按热度" },
  { value: "delta", label: "按上升" },
  { value: "newest", label: "按时间" },
];

const categories = CATEGORY_OPTIONS.map((option) =>
  option.value === "all" ? { ...option, label: "全部分类" } : option,
);

export function HotEventsView() {
  const [scope, setScope] = useState<EventScope>("all");
  const [category, setCategory] = useState<HotCategory | "all">("all");
  const [sort, setSort] = useState<EventSort>("score");
  const { data, error, isFetching, refetch } = useHotEvents();
  const events = useMemo(
    () => (data ? selectEvents(data.events, { scope, category, sort }) : null),
    [data, scope, category, sort],
  );

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="热点事件" className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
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
          <div
            role="status"
            aria-label="正在加载热点事件"
            className="h-[36rem] animate-pulse rounded-xl border bg-muted/40 motion-reduce:animate-none"
          />
        )}
        {events?.length === 0 && (
          <p className="rounded-xl border bg-card px-4 py-16 text-center text-sm text-muted-foreground">
            {scope === "followed"
              ? "关注的事件目前都不在榜上。点事件旁的星标即可关注。"
              : data?.events.length
                ? "此筛选下暂无事件"
                : "正在汇总各平台热点，首次运行需要几分钟"}
          </p>
        )}
        {events && events.length > 0 && (
          <ol className="divide-y divide-border/60 overflow-hidden rounded-xl border bg-card">
            {events.map((event, index) => (
              <HotEventCard key={event.id} event={event} position={index + 1} />
            ))}
          </ol>
        )}
      </section>
      <HotRising />
    </div>
  );
}
