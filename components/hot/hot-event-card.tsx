"use client";

import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ArrowUpRight } from "lucide-react";
import { FollowButton } from "@/components/hot/follow-button";
import { eventRegions } from "@/components/hot/hot-filters";
import { Sparkline } from "@/components/market/sparkline";
import type { HotEventSummary } from "@/lib/hooks/use-hot";
import { REGION_LABELS } from "@/lib/hot/regions";
import { cn } from "@/lib/utils";

const LEAD_SOURCES = 4;
const ROW_SOURCES = 3;

function regionText(event: Pick<HotEventSummary, "sources">) {
  const regions = eventRegions(event);
  return {
    multi: regions.length > 1,
    label: regions
      .slice(0, 3)
      .map((region) => REGION_LABELS[region])
      .join(" · "),
    extra: Math.max(0, regions.length - 3),
  };
}

/** Top focal story card — unmistakable starting point of the Hot page. */
export function HotEventLeadCard({ event }: { event: HotEventSummary }) {
  const region = regionText(event);
  return (
    <article className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 transition-colors hover:border-border-strong sm:p-6">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center rounded-md bg-orange-500/12 px-2 py-0.5 font-semibold text-orange-700 dark:text-orange-400">
          头条焦点
        </span>
        {region.multi && (
          <span className="font-medium text-foreground/80">
            {region.label}
            {region.extra > 0 ? ` 等 ${region.extra + 3} 地` : ""}
          </span>
        )}
        <span>{event.sources.length} 个平台同步</span>
        <time dateTime={event.firstSeenAt}>
          {formatDistanceToNowStrict(new Date(event.firstSeenAt), {
            addSuffix: true,
            locale: zhCN,
          })}
        </time>
        <div className="ml-auto flex items-center gap-2">
          <EventDelta value={event.delta} pill />
          <span className="tabular-nums text-xs text-muted-foreground">
            热度{" "}
            <strong className="text-base font-semibold text-foreground">
              {Math.round(event.score)}
            </strong>
          </span>
          <FollowButton
            compact
            event={event}
            followed={event.followed}
            className="relative z-10 -mr-1.5"
          />
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold leading-snug tracking-tight sm:text-[21px]">
            <Link
              href={`/hot/events/${event.id}`}
              className="rounded-md after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {event.title}
            </Link>
          </h2>
          <ul className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {event.sources.slice(0, LEAD_SOURCES).map((entry) => (
              <li key={entry.source.key}>
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={entry.title}
                  className="relative z-10 inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {entry.source.name}
                  <span className="tabular-nums text-[11px] opacity-75">#{entry.rank}</span>
                  <span className="sr-only">：{entry.title}（在新标签页打开）</span>
                </a>
              </li>
            ))}
            {event.sources.length > LEAD_SOURCES && (
              <li className="px-1.5 text-xs text-muted-foreground">
                +{event.sources.length - LEAD_SOURCES} 个来源
              </li>
            )}
          </ul>
        </div>
        {event.trend.length > 1 && (
          <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
            <Sparkline values={event.trend} width={116} height={36} className="text-orange-500" />
            <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground">
              查看进展时间线
              <ArrowUpRight aria-hidden="true" className="size-3" />
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

/** Secondary focus cards (#2 and #3) sitting directly under the lead story. */
export function HotEventSecondaryCard({
  event,
  position,
}: {
  event: HotEventSummary;
  position: number;
}) {
  const region = regionText(event);
  return (
    <article className="relative flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-border-strong">
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono text-xs font-semibold tabular-nums text-orange-700 dark:text-orange-400">
            0{position}
          </span>
          <span>{event.sources.length} 平台</span>
          {region.multi && (
            <span className="truncate font-medium text-foreground/75">{region.label}</span>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <EventDelta value={event.delta} />
            <span className="text-xs font-semibold tabular-nums text-foreground">
              {Math.round(event.score)}
            </span>
            <FollowButton
              compact
              event={event}
              followed={event.followed}
              className="relative z-10 -mr-2"
            />
          </div>
        </div>
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug">
          <Link
            href={`/hot/events/${event.id}`}
            className="rounded-md after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {event.title}
          </Link>
        </h3>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 truncate">
          {event.sources.slice(0, 2).map((entry) => (
            <a
              key={entry.source.key}
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
              title={entry.title}
              className="relative z-10 truncate hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {entry.source.name} #{entry.rank}
              <span className="sr-only">：{entry.title}（在新标签页打开）</span>
            </a>
          ))}
          {event.sources.length > 2 && <span>+{event.sources.length - 2}</span>}
        </div>
        <time dateTime={event.firstSeenAt} className="shrink-0 text-[11px]">
          {formatDistanceToNowStrict(new Date(event.firstSeenAt), {
            addSuffix: true,
            locale: zhCN,
          })}
        </time>
      </div>
    </article>
  );
}

/** Clean, scannable index row for the full event list. */
export function HotEventCard({ event, position }: { event: HotEventSummary; position: number }) {
  const region = regionText(event);
  return (
    <li className="relative flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-muted/35">
      <span
        aria-hidden="true"
        className={cn(
          "w-6 shrink-0 pt-0.5 text-center font-mono text-xs font-semibold tabular-nums",
          position <= 3 ? "text-orange-700 dark:text-orange-400" : "text-muted-foreground",
        )}
      >
        {String(position).padStart(2, "0")}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] font-medium leading-6">
          {/* The whole row opens the event; inline links sit above this overlay. */}
          <Link
            href={`/hot/events/${event.id}`}
            className="rounded-md after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {event.title}
          </Link>
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {region.multi && (
            <span className="font-medium text-orange-700 dark:text-orange-400">{region.label}</span>
          )}
          <span>{event.sources.length} 平台</span>
          <time dateTime={event.firstSeenAt}>
            {formatDistanceToNowStrict(new Date(event.firstSeenAt), {
              addSuffix: true,
              locale: zhCN,
            })}
          </time>
          <span aria-hidden="true" className="opacity-40">
            ·
          </span>
          {event.sources.slice(0, ROW_SOURCES).map((entry) => (
            <a
              key={entry.source.key}
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
              title={entry.title}
              className="relative z-10 rounded hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {entry.source.name}
              <span className="sr-only">：{entry.title}（在新标签页打开）</span>
            </a>
          ))}
          {event.sources.length > ROW_SOURCES && <span>+{event.sources.length - ROW_SOURCES}</span>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {event.trend.length > 1 && (
          <Sparkline
            values={event.trend}
            width={68}
            height={22}
            className="hidden text-orange-500/80 sm:block"
          />
        )}
        <div className="flex min-w-11 flex-col items-end">
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {Math.round(event.score)}
          </span>
          <EventDelta value={event.delta} />
        </div>
        <FollowButton
          compact
          event={event}
          followed={event.followed}
          className="relative z-10 -mr-1.5"
        />
      </div>
    </li>
  );
}

function EventDelta({ value, pill }: { value: number; pill?: boolean }) {
  const rounded = Math.round(value);
  if (rounded === 0) return null;
  return (
    <span
      aria-label={`近 3 小时热度${rounded > 0 ? "上升" : "下降"} ${Math.abs(rounded)}`}
      className={cn(
        "tabular-nums",
        pill
          ? cn(
              "rounded-md px-1.5 py-0.5 text-[11px] font-medium",
              rounded > 0
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                : "bg-muted text-muted-foreground",
            )
          : cn(
              "text-[11px]",
              rounded > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
            ),
      )}
    >
      {rounded > 0 ? "↑" : "↓"}
      {Math.abs(rounded)}
    </span>
  );
}
