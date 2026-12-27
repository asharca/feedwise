"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { BellRing, Flame } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { TooltipProvider } from "@/components/motion/tooltip";
import { HotBoardsView } from "@/components/hot/hot-boards-view";
import { HotEventsView } from "@/components/hot/hot-events-view";
import { RadarView } from "@/components/hot/radar-view";
import { shallowReplaceUrl } from "@/lib/reader/shallow-nav";

const tabs: Array<{ value: "events" | "boards" | "radar"; label: string }> = [
  { value: "events", label: "热点事件" },
  { value: "boards", label: "各站榜单" },
  { value: "radar", label: "个性化" },
];

function HotPageContent() {
  const params = useSearchParams();
  const value = params.get("tab");
  const tab = value === "boards" || value === "radar" ? value : "events";
  return (
    <TooltipProvider>
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border/60 px-2 sm:gap-3 sm:px-4">
          <Flame
            aria-hidden="true"
            className="hidden size-4 text-orange-600 sm:block dark:text-orange-400"
          />
          <h1 className="sr-only text-base font-semibold sm:not-sr-only">热点</h1>
          <Segmented
            value={tab}
            options={tabs}
            onChange={(next) => shallowReplaceUrl(next === "events" ? "/hot" : `/hot?tab=${next}`)}
            className="max-sm:[&_[role=tab]]:px-2"
            aria-label="热点视图"
          />
          <span className="ml-auto hidden text-xs text-muted-foreground lg:block">
            {tab === "radar"
              ? "根据关注方向和阅读兴趣筛选"
              : "聚合全球热门话题 · 约每 20–30 分钟更新"}
          </span>
          <Link
            href={tab === "events" ? "/hot?settings=rules" : `/hot?tab=${tab}&settings=rules`}
            aria-label="兴趣推送"
            title="设置关注方向、热度门槛和推送时间"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:ml-auto"
          >
            <BellRing aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">兴趣推送</span>
          </Link>
        </header>
        <main className="relative min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto scrollbar-thin">
          <div className="mx-auto min-w-0 max-w-[100rem] p-4 md:p-6">
            {tab === "radar" ? (
              <RadarView batch={params.get("batch")} />
            ) : tab === "boards" ? (
              <HotBoardsView />
            ) : (
              <HotEventsView />
            )}
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}

export default function HotPage() {
  return (
    <Suspense>
      <HotPageContent />
    </Suspense>
  );
}
