"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ArrowUpRight, ExternalLink, Newspaper, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { FollowButton } from "@/components/hot/follow-button";
import { extractVulnIds, isSecurityEvent, stripVulnIdPrefix } from "@/components/hot/hot-filters";
import { LoadError } from "@/components/hot/load-error";
import { Sparkline } from "@/components/market/sparkline";
import { Button } from "@/components/motion/button";
import { Segmented } from "@/components/ui/segmented";
import {
  useHotBoards,
  useHotEvents,
  useRefreshHotSource,
  type HotBoard,
  type HotEventSummary,
  type HotItem,
} from "@/lib/hooks/use-hot";
import { cn } from "@/lib/utils";

type SecurityScope = "all" | "kev" | "advisories" | "press";

const scopeOptions: Array<{ value: SecurityScope; label: string }> = [
  { value: "all", label: "全部" },
  { value: "kev", label: "在野利用" },
  { value: "advisories", label: "漏洞通告" },
  { value: "press", label: "安全媒体" },
];

const ADVISORY_KEYS: Record<string, true> = {
  "cisa-kev": true,
  cve: true,
  ghsa: true,
  "oss-security": true,
};
const KEV_KEYS: Record<string, true> = { "cisa-kev": true };
const PRESS_KEYS: Record<string, true> = {
  thehackernews: true,
  bleepingcomputer: true,
};

interface SecurityEntry {
  boardKey: string;
  boardName: string;
  item: HotItem;
  ids: string[];
  headline: string;
}

function eventVulnIds(event: HotEventSummary): string[] {
  const all = new Set<string>();
  for (const id of extractVulnIds(event.title)) all.add(id);
  for (const report of event.sources) {
    for (const id of extractVulnIds(report.title)) all.add(id);
  }
  return [...all];
}

function matchesSearch(term: string, ...parts: Array<string | null | undefined>): boolean {
  if (!term) return true;
  return parts.some((part) => part?.toLowerCase().includes(term));
}

function toEntries(boards: HotBoard[], allowed: Record<string, true>): SecurityEntry[] {
  const list: SecurityEntry[] = [];
  for (const board of boards) {
    if (!allowed[board.source.key]) continue;
    for (const item of board.items) {
      const ids = extractVulnIds(`${item.title} ${item.desc ?? ""}`);
      list.push({
        boardKey: board.source.key,
        boardName: board.source.name,
        item,
        ids,
        headline: ids.length ? stripVulnIdPrefix(item.title) : item.title,
      });
    }
  }
  return list;
}

function SourceSignalBadge({ boardKey, heat }: { boardKey: string; heat: number | null }) {
  if (boardKey === "cisa-kev") {
    return (
      <span className="rounded-md bg-rose-500/12 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
        在野利用
      </span>
    );
  }
  if (boardKey === "ghsa") {
    return (
      <span className="rounded-md bg-orange-500/12 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-orange-700 dark:text-orange-400">
        {heat !== null ? `CVSS ${heat.toFixed(1)}` : "严重"}
      </span>
    );
  }
  if (boardKey === "cve" && heat !== null) {
    return (
      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
        热议 {Math.round(heat)}
      </span>
    );
  }
  if (boardKey === "oss-security") {
    return (
      <span className="rounded-md bg-blue-500/10 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400">
        一线披露
      </span>
    );
  }
  return null;
}

function SecurityLeadCard({ event }: { event: HotEventSummary }) {
  const ids = eventVulnIds(event);
  const headline = ids.length ? stripVulnIdPrefix(event.title) : event.title;
  const delta = Math.round(event.delta);
  return (
    <article className="relative overflow-hidden rounded-2xl border border-rose-500/25 bg-card p-5 transition-colors hover:border-rose-500/45 sm:p-6">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/12 px-2 py-0.5 font-semibold text-rose-700 dark:text-rose-400">
          <ShieldAlert aria-hidden="true" className="size-3.5" />
          漏洞焦点
        </span>
        {ids.slice(0, 3).map((id) => (
          <span
            key={id}
            className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground"
          >
            {id}
          </span>
        ))}
        <span>{event.sources.length} 个平台同步</span>
        <time dateTime={event.firstSeenAt}>
          {formatDistanceToNowStrict(new Date(event.firstSeenAt), {
            addSuffix: true,
            locale: zhCN,
          })}
        </time>
        <div className="ml-auto flex items-center gap-2">
          {delta > 0 && (
            <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
              ↑{delta}
            </span>
          )}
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
          <h2 className="text-lg font-semibold leading-snug tracking-tight sm:text-[20px]">
            <Link
              href={`/hot/events/${event.id}`}
              className="rounded-md after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {headline}
            </Link>
          </h2>
          <ul className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {event.sources.slice(0, 4).map((entry) => (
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
            {event.sources.length > 4 && (
              <li className="px-1.5 text-xs text-muted-foreground">+{event.sources.length - 4}</li>
            )}
          </ul>
        </div>
        {event.trend.length > 1 && (
          <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
            <Sparkline values={event.trend} width={112} height={34} className="text-rose-500" />
            <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground">
              查看时间线
              <ArrowUpRight aria-hidden="true" className="size-3" />
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

function SecurityEventRow({ event, position }: { event: HotEventSummary; position: number }) {
  const ids = eventVulnIds(event);
  const headline = ids.length ? stripVulnIdPrefix(event.title) : event.title;
  const delta = Math.round(event.delta);
  return (
    <li className="relative flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-muted/35">
      <span
        aria-hidden="true"
        className="w-6 shrink-0 pt-0.5 text-center font-mono text-xs font-semibold tabular-nums text-muted-foreground"
      >
        {String(position).padStart(2, "0")}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {ids.slice(0, 2).map((id) => (
            <span
              key={id}
              className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground"
            >
              {id}
            </span>
          ))}
          <h3 className="text-[15px] font-medium leading-6">
            <Link
              href={`/hot/events/${event.id}`}
              className="rounded-md after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {headline}
            </Link>
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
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
          {event.sources.slice(0, 3).map((entry) => (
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
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex min-w-10 flex-col items-end">
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {Math.round(event.score)}
          </span>
          {delta !== 0 && (
            <span
              className={cn(
                "text-[11px] tabular-nums",
                delta > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
              )}
            >
              {delta > 0 ? "↑" : "↓"}
              {Math.abs(delta)}
            </span>
          )}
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

export function HotSecurityView() {
  const [scope, setScope] = useState<SecurityScope>("all");
  const [sourceKey, setSourceKey] = useState<string>("all");
  const [query, setQuery] = useState("");
  const eventsQuery = useHotEvents();
  const boardsQuery = useHotBoards("security");
  const refreshSource = useRefreshHotSource();

  const term = query.trim().toLowerCase();

  const securityEvents = useMemo(() => {
    const raw = eventsQuery.data?.events ?? [];
    return raw.filter((event) => {
      if (!isSecurityEvent(event)) return false;
      return matchesSearch(
        term,
        event.title,
        ...event.sources.flatMap((entry) => [entry.title, entry.source.name]),
      );
    });
  }, [eventsQuery.data, term]);

  const boards = useMemo(() => boardsQuery.data?.boards ?? [], [boardsQuery.data]);
  const kevCount = useMemo(
    () => boards.find((board) => board.source.key === "cisa-kev")?.items.length ?? 0,
    [boards],
  );

  const advisoryEntries = useMemo(() => {
    const allowed = scope === "kev" ? KEV_KEYS : ADVISORY_KEYS;
    const raw = toEntries(boards, allowed);
    return raw
      .filter((entry) => {
        if (scope !== "kev" && sourceKey !== "all" && entry.boardKey !== sourceKey) return false;
        return matchesSearch(term, entry.item.title, entry.item.desc, entry.boardName);
      })
      .toSorted((a, b) => {
        // Keep CISA KEV and top-ranked items high while ordering freshest first within a tier.
        if (a.item.rank !== b.item.rank) return a.item.rank - b.item.rank;
        return b.item.firstSeenAt.localeCompare(a.item.firstSeenAt);
      });
  }, [boards, scope, sourceKey, term]);

  const pressEntries = useMemo(() => {
    return toEntries(boards, PRESS_KEYS)
      .filter((entry) => matchesSearch(term, entry.item.title, entry.item.desc, entry.boardName))
      .toSorted((a, b) => a.item.rank - b.item.rank);
  }, [boards, term]);

  const emptySources = useMemo(
    () => boards.filter((board) => board.items.length === 0),
    [boards],
  );

  const isLoading = !boardsQuery.data && boardsQuery.isFetching;
  const error = boardsQuery.error ?? eventsQuery.error;
  const showEvents = scope === "all" && securityEvents.length > 0;
  const showAdvisories = scope !== "press";
  const showPress = scope === "all" || scope === "press";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={scope}
          options={scopeOptions}
          onChange={(next) => {
            setScope(next);
            setSourceKey("all");
          }}
          aria-label="漏洞情报范围"
        />
        <label className="relative flex min-w-48 max-w-72 flex-1 items-center sm:flex-initial">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索 CVE、组件名…"
            aria-label="搜索漏洞与组件"
            className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-xs outline-none transition-colors placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
          />
        </label>
        <div className="ml-auto flex items-center gap-3 text-xs tabular-nums text-muted-foreground">
          <span>
            {securityEvents.length} 个跨源事件 · {kevCount} 条在野利用
          </span>
          {emptySources.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={refreshSource.isPending}
              onClick={() => {
                for (const board of emptySources) refreshSource.mutate(board.source.key);
                window.setTimeout(() => void boardsQuery.refetch(), 2500);
              }}
            >
              <RefreshCw
                aria-hidden="true"
                className={cn("size-3.5", refreshSource.isPending && "animate-spin")}
              />
              拉取新源
            </Button>
          )}
        </div>
      </div>

      {error && (
        <LoadError
          message={`漏洞热点加载失败：${error.message}`}
          onRetry={() => {
            void eventsQuery.refetch();
            void boardsQuery.refetch();
          }}
        />
      )}

      {isLoading && (
        <div className="space-y-4" role="status" aria-label="正在加载漏洞热点">
          <div className="h-40 animate-pulse rounded-2xl border bg-muted/40 motion-reduce:animate-none" />
          <div className="h-80 animate-pulse rounded-2xl border bg-muted/40 motion-reduce:animate-none" />
        </div>
      )}

      {showEvents && (
        <section aria-label="跨源漏洞焦点" className="space-y-3">
          <SecurityLeadCard event={securityEvents[0]} />
          {securityEvents.length > 1 && (
            <ol className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
              {securityEvents.slice(1).map((event, index) => (
                <SecurityEventRow key={event.id} event={event} position={index + 2} />
              ))}
            </ol>
          )}
        </section>
      )}

      {!isLoading && (
        <div
          className={cn(
            "grid grid-cols-1 items-start gap-6",
            showAdvisories && showPress && "xl:grid-cols-[minmax(0,1fr)_23rem]",
          )}
        >
          {showAdvisories && (
            <section aria-labelledby="vuln-feed-heading" className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <h2
                  id="vuln-feed-heading"
                  className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  <ShieldAlert
                    aria-hidden="true"
                    className="size-3.5 text-rose-600 dark:text-rose-400"
                  />
                  {scope === "kev" ? "CISA 确认在野利用漏洞（KEV）" : "漏洞披露与官方通告"}
                </h2>
                {scope !== "kev" && (
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { key: "all", name: "全部" },
                      { key: "cisa-kev", name: "CISA KEV" },
                      { key: "oss-security", name: "oss-security" },
                      { key: "ghsa", name: "GHSA" },
                      { key: "cve", name: "CVE 热议" },
                    ].map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => setSourceKey(chip.key)}
                        className={cn(
                          "rounded-md px-2 py-1 text-xs transition-colors",
                          sourceKey === chip.key
                            ? "bg-foreground text-background font-medium"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        {chip.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {advisoryEntries.length > 0 ? (
                <ol className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
                  {advisoryEntries.slice(0, 40).map((entry) => (
                    <li
                      key={`${entry.boardKey}:${entry.item.id}`}
                      className="space-y-1.5 px-4 py-3.5 transition-colors hover:bg-muted/30"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground/85">{entry.boardName}</span>
                        <SourceSignalBadge boardKey={entry.boardKey} heat={entry.item.heat} />
                        {entry.ids.slice(0, 2).map((id) => (
                          <span
                            key={id}
                            className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground"
                          >
                            {id}
                          </span>
                        ))}
                        <time dateTime={entry.item.firstSeenAt} className="ml-auto text-[11px]">
                          {formatDistanceToNowStrict(new Date(entry.item.firstSeenAt), {
                            addSuffix: true,
                            locale: zhCN,
                          })}
                        </time>
                      </div>
                      <a
                        href={entry.item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative inline-flex items-baseline gap-1 text-[15px] font-medium leading-snug hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{entry.headline}</span>
                        <ExternalLink
                          aria-hidden="true"
                          className="size-3 shrink-0 text-muted-foreground"
                        />
                        <span className="sr-only">（在新标签页打开）</span>
                      </a>
                      {entry.item.desc && (
                        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {entry.item.desc}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-2xl border bg-card px-4 py-14 text-center text-sm text-muted-foreground">
                  {term ? "没有匹配的漏洞记录" : "正在拉取漏洞通告，请稍后刷新"}
                </p>
              )}
            </section>
          )}

          {showPress && (
            <section
              aria-labelledby="security-press-heading"
              className="min-w-0 rounded-2xl border bg-card p-4"
            >
              <div className="mb-3 flex items-baseline justify-between gap-2">
                <h2
                  id="security-press-heading"
                  className="flex items-center gap-2 text-sm font-semibold"
                >
                  <Newspaper aria-hidden="true" className="size-4 text-muted-foreground" />
                  安全媒体快讯
                </h2>
                <span className="text-[11px] text-muted-foreground">THN · BleepingComputer</span>
              </div>
              {pressEntries.length > 0 ? (
                <ol className="divide-y divide-border/50">
                  {pressEntries.slice(0, 16).map((entry) => (
                    <li
                      key={`${entry.boardKey}:${entry.item.id}`}
                      className="space-y-1 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="font-medium text-foreground/80">{entry.boardName}</span>
                        <span>· #{entry.item.rank}</span>
                        {entry.ids[0] && (
                          <span className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground">
                            {entry.ids[0]}
                          </span>
                        )}
                      </div>
                      <a
                        href={entry.item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative line-clamp-2 block text-sm font-medium leading-snug hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {entry.item.title}
                        <span className="sr-only">（在新标签页打开）</span>
                      </a>
                      {entry.item.desc && (
                        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {entry.item.desc}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {term ? "没有匹配的安全报道" : "等待安全媒体源更新"}
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
