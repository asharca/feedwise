"use client";

import { useState } from "react";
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
  const { data, error, isFetching, refetch } = useHotBoards(category);
  const boards = data?.boards.filter(
    ({ source }) => area === "all" || (source.region === "cn") === (area === "cn"),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented value={area} options={areas} onChange={setArea} aria-label="榜单地区" />
          <Segmented
            value={category}
            options={CATEGORY_OPTIONS}
            onChange={setCategory}
            aria-label="榜单分类"
          />
        </div>
        <span aria-live="polite" className="text-xs text-muted-foreground">
          {isFetching ? "正在更新榜单…" : `${boards?.length ?? 0} 个来源`}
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
        <p className="rounded-xl border bg-card px-4 py-16 text-center text-sm text-muted-foreground">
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
