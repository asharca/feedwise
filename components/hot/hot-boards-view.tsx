"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { HotBoardCard, HotBoardsSkeleton } from "@/components/hot/hot-board-card";
import { CATEGORY_OPTIONS } from "@/components/hot/hot-filters";
import { LoadError } from "@/components/hot/load-error";
import { useHotBoards, type HotCategory } from "@/lib/hooks/use-hot";

type Area = "all" | "cn" | "overseas";

const areas: Array<{ value: Area; label: string }> = [
  { value: "all", label: "全球" },
  { value: "cn", label: "国内" },
  { value: "overseas", label: "海外" },
];

export function HotBoardsView() {
  const [area, setArea] = useState<Area>("all");
  const [category, setCategory] = useState<HotCategory | "all">("all");
  const [query, setQuery] = useState("");
  const { data, error, isFetching, refetch } = useHotBoards(category);

  const boards = useMemo(() => {
    if (!data) return null;
    const term = query.trim().toLowerCase();
    return data.boards
      .filter(({ source }) => {
        if (area !== "all" && (source.region === "cn") !== (area === "cn")) return false;
        if (term && !source.name.toLowerCase().includes(term) && !source.key.includes(term)) {
          return false;
        }
        return true;
      })
      .toSorted((a, b) => {
        const rank = (status: string, count: number) =>
          status === "ok" && count > 0 ? 0 : count > 0 ? 1 : 2;
        return rank(a.status, a.items.length) - rank(b.status, b.items.length);
      });
  }, [data, area, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={area} options={areas} onChange={setArea} aria-label="榜单地区" />
        <Segmented
          value={category}
          options={CATEGORY_OPTIONS}
          onChange={setCategory}
          aria-label="榜单分类"
        />
        <label className="relative ml-auto flex min-w-44 max-w-64 flex-1 items-center sm:flex-initial">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="筛选来源…"
            aria-label="筛选榜单来源"
            className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-xs outline-none transition-colors placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
          />
        </label>
        <span aria-live="polite" className="text-xs tabular-nums text-muted-foreground">
          {isFetching ? "更新中…" : `${boards?.length ?? 0} 个来源`}
        </span>
      </div>
      {error && (
        <LoadError
          message={`榜单加载失败：${error.message}${data ? "，当前显示上次加载的榜单。" : ""}`}
          onRetry={() => void refetch()}
        />
      )}
      {!boards && isFetching && <HotBoardsSkeleton />}
      {boards?.length === 0 && (
        <p className="rounded-2xl border bg-card px-4 py-16 text-center text-sm text-muted-foreground">
          此筛选下暂无榜单
        </p>
      )}
      {boards && boards.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {boards.map((board) => (
            <HotBoardCard key={board.source.key} board={board} onRefresh={refetch} />
          ))}
        </div>
      )}
    </div>
  );
}
