"use client";

import { TrendingUp } from "lucide-react";
import { RankChange } from "@/components/hot/hot-board-card";
import { useHotTrending } from "@/lib/hooks/use-hot";

const MAX_ITEMS = 10;

/** Single entries climbing their board, including those no other source has picked up. */
export function HotRising() {
  const { data } = useHotTrending();
  if (!data) return null;
  return (
    <section
      className="min-w-0 rounded-2xl border bg-card p-4"
      aria-labelledby="rising-heading"
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="rising-heading" className="flex items-center gap-2 text-sm font-semibold">
          <TrendingUp aria-hidden="true" className="size-4 text-emerald-700 dark:text-emerald-400" />
          正在升温
        </h2>
        <span className="text-[11px] text-muted-foreground">单榜快速飙升</span>
      </div>
      {data.rising.length ? (
        <ol className="divide-y divide-border/50">
          {data.rising.slice(0, MAX_ITEMS).map((item) => (
            <li key={`${item.source.key}:${item.id}`} className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="relative line-clamp-2 rounded-md text-sm leading-5 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.title}
                  <span className="sr-only">（在新标签页打开）</span>
                </a>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {item.source.name} · #{item.rank}
                </span>
              </div>
              <div className="shrink-0 pt-0.5">
                <RankChange item={item} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">等待下一次榜单更新</p>
      )}
    </section>
  );
}
