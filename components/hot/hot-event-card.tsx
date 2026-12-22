"use client";

import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { zhCN } from "date-fns/locale";
import { FollowButton } from "@/components/hot/follow-button";
import { eventRegions } from "@/components/hot/hot-filters";
import { Sparkline } from "@/components/market/sparkline";
import type { HotEventSummary } from "@/lib/hooks/use-hot";
import { REGION_LABELS } from "@/lib/hot/regions";
import { cn } from "@/lib/utils";

const MAX_SOURCES = 6;

export function HotEventCard({ event, position }: { event: HotEventSummary; position: number }) {
  const regions = eventRegions(event);
  return (
    <li className="relative flex gap-3 p-4 transition-colors hover:bg-muted/30">
      <span
        aria-hidden="true"
        className={cn(
          "w-6 shrink-0 pt-0.5 text-center text-base font-semibold tabular-nums",
          position <= 3 ? "text-orange-700 dark:text-orange-400" : "text-muted-foreground",
        )}
      >
        {position}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] font-medium leading-6">
          {/* The whole card opens the event; other controls sit above this link. */}
          <Link
            href={`/hot/events/${event.id}`}
            className="rounded-md after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {event.title}
          </Link>
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span
            className={cn(regions.length > 1 && "font-medium text-orange-700 dark:text-orange-400")}
          >
            {regions.map((region) => REGION_LABELS[region]).join(" · ")}
          </span>
          <span>{event.sources.length} 个平台</span>
          <time dateTime={event.firstSeenAt}>
            {formatDistanceToNowStrict(new Date(event.firstSeenAt), {
              addSuffix: true,
              locale: zhCN,
            })}
            出现
          </time>
        </p>
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {event.sources.slice(0, MAX_SOURCES).map((entry) => (
            <li key={entry.source.key}>
              <a
                href={entry.url}
                target="_blank"
                rel="noopener noreferrer"
                title={entry.title}
                className="relative z-10 block rounded-lg border bg-background px-2 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {entry.source.name} <span className="tabular-nums">#{entry.rank}</span>
                <span className="sr-only">：{entry.title}（在新标签页打开）</span>
              </a>
            </li>
          ))}
          {event.sources.length > MAX_SOURCES && (
            <li className="px-1 py-1 text-xs text-muted-foreground">
              另有 {event.sources.length - MAX_SOURCES} 个
            </li>
          )}
        </ul>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <div className="flex items-center gap-1">
          <span className="text-right text-xs text-muted-foreground">
            热度{" "}
            <span className="text-sm font-semibold tabular-nums text-foreground">
              {Math.round(event.score)}
            </span>
          </span>
          <FollowButton
            compact
            event={event}
            followed={event.followed}
            className="relative z-10 -mr-1.5"
          />
        </div>
        {event.trend.length > 1 && (
          <Sparkline
            values={event.trend}
            width={88}
            height={28}
            className="hidden text-orange-500 sm:block"
          />
        )}
        <EventDelta value={event.delta} />
      </div>
    </li>
  );
}

function EventDelta({ value }: { value: number }) {
  const rounded = Math.round(value);
  if (rounded === 0) return null;
  return (
    <span
      aria-label={`近 3 小时热度${rounded > 0 ? "上升" : "下降"} ${Math.abs(rounded)}`}
      className={cn(
        "text-[11px] tabular-nums",
        rounded > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
      )}
    >
      {rounded > 0 ? "↑" : "↓"}
      {Math.abs(rounded)}
    </span>
  );
}
