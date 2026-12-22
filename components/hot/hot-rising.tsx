"use client";

import { TrendingUp } from "lucide-react";
import { RankChange } from "@/components/hot/hot-board-card";
import { useHotTrending } from "@/lib/hooks/use-hot";

const MAX_ITEMS = 12;

/** Single entries climbing their board, including those no other source has picked up. */
export function HotRising() {
  const { data } = useHotTrending();
  if (!data) return null;
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4" aria-labelledby="rising-heading">
      <h2 id="rising-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <TrendingUp aria-hidden="true" className="size-4 text-emerald-700 dark:text-emerald-400" />
        榜单飙升
      </h2>
      {data.rising.length ? (
        <ol className="space-y-3">
          {data.rising.slice(0, MAX_ITEMS).map((item) => (
            <li key={`${item.source.key}:${item.id}`} className="flex items-start gap-2">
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
                <span className="text-[11px] text-muted-foreground">
                  {item.source.name} · 第 {item.rank} 名
                </span>
              </div>
              <RankChange item={item} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">等待下一次榜单更新</p>
      )}
    </section>
  );
}
