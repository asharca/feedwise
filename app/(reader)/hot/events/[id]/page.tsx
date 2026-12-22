"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { format, formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ArrowLeft } from "lucide-react";
import { EventHeatChart } from "@/components/hot/event-heat-chart";
import { EventPushSettings } from "@/components/hot/event-push-settings";
import { FollowButton } from "@/components/hot/follow-button";
import { LoadError } from "@/components/hot/load-error";
import { SidebarToggle } from "@/components/layout/sidebar-toggle";
import { useRecordVisit } from "@/lib/hooks/use-record-visit";
import { useHotEvent, type HotEventDetail } from "@/lib/hooks/use-hot";
import { REGION_LABELS } from "@/lib/hot/regions";

export default function HotEventPage() {
  const { id } = useParams<{ id: string }>();
  const { data: event, error, refetch } = useHotEvent(id);
  useRecordVisit("hotEvent", event?.id);
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border/60 px-4">
        <SidebarToggle className="size-11 md:hidden" />
        <Link
          href="/hot"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          热点
        </Link>
      </header>
      <main className="relative min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto scrollbar-thin">
        <div className="mx-auto min-w-0 max-w-6xl space-y-5 p-4 md:p-6">
          {error && (
            <LoadError message={`加载失败：${error.message}`} onRetry={() => void refetch()} />
          )}
          {event ? (
            <EventContent event={event} />
          ) : (
            !error && (
              <div
                role="status"
                aria-label="正在加载事件"
                className="h-96 animate-pulse rounded-xl border bg-muted/40 motion-reduce:animate-none"
              />
            )
          )}
        </div>
      </main>
    </div>
  );
}

function EventContent({ event }: { event: HotEventDetail }) {
  const regions = [...new Set(event.reports.map((report) => report.source.region))];
  const current = event.reports.filter((report) => report.rank !== null);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-xl font-semibold leading-snug tracking-tight">{event.title}</h1>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{event.score > 0 ? `热度 ${Math.round(event.score)}` : "已降温"}</span>
            <span>{current.length} 个平台在榜</span>
            <span>{regions.map((region) => REGION_LABELS[region]).join(" · ")}</span>
            <time dateTime={event.firstSeenAt}>
              {format(new Date(event.firstSeenAt), "M月d日 HH:mm")} 首次出现
            </time>
          </p>
        </div>
        <FollowButton event={event} followed={event.follow !== null} />
      </div>

      <section aria-labelledby="heat-heading" className="rounded-xl border bg-card p-4">
        <h2 id="heat-heading" className="mb-2 text-sm font-semibold">
          热度走势
        </h2>
        <EventHeatChart points={event.points} />
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="timeline-heading" className="rounded-xl border bg-card p-4">
          <h2 id="timeline-heading" className="mb-4 text-sm font-semibold">
            报道时间线
          </h2>
          <ol className="ml-1.5 space-y-5 border-l border-border pl-5">
            {event.reports.map((report) => (
              <li key={report.id} className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[1.5625rem] top-1.5 size-2.5 rounded-full border-2 border-card ${report.rank === null ? "bg-muted-foreground/50" : "bg-orange-500"}`}
                />
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <time dateTime={report.firstSeenAt} className="tabular-nums">
                    {format(new Date(report.firstSeenAt), "M月d日 HH:mm")}
                  </time>
                  <span className="font-medium text-foreground">{report.source.name}</span>
                  <span>{REGION_LABELS[report.source.region]}</span>
                  <span className="tabular-nums">
                    {report.rank === null
                      ? `已下榜，最高第 ${report.peakRank}`
                      : `第 ${report.rank} 名`}
                  </span>
                </p>
                <a
                  href={report.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="relative mt-1 inline-block rounded-md text-sm leading-6 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {report.title}
                  <span className="sr-only">（在新标签页打开）</span>
                </a>
              </li>
            ))}
          </ol>
        </section>

        <div className="min-w-0 space-y-5">
          {event.follow && (
            <EventPushSettings eventId={event.id} channelIds={event.follow.channelIds} />
          )}
          <section aria-labelledby="articles-heading" className="rounded-xl border bg-card p-4">
            <h2 id="articles-heading" className="mb-3 text-sm font-semibold">
              我的订阅
            </h2>
            {event.articles.length ? (
              <ul className="space-y-3">
                {event.articles.map((article) => (
                  <li key={article.id}>
                    <Link
                      href={`/reader?articleId=${article.id}`}
                      className="line-clamp-2 rounded-md text-sm leading-5 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {article.title}
                    </Link>
                    <span className="text-[11px] text-muted-foreground">
                      {article.feedTitle ?? "未知来源"} ·{" "}
                      {formatDistanceToNow(new Date(article.publishedAt), {
                        addSuffix: true,
                        locale: zhCN,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">你的订阅里还没有相关文章</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
