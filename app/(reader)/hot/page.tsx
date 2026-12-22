"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Flame } from "lucide-react";
import { SidebarToggle } from "@/components/layout/sidebar-toggle";
import { Segmented } from "@/components/ui/segmented";
import { TooltipProvider } from "@/components/motion/tooltip";
import { HotBoardsView } from "@/components/hot/hot-boards-view";
import { HotEventsView } from "@/components/hot/hot-events-view";
import { shallowReplaceUrl } from "@/lib/reader/shallow-nav";

const tabs: Array<{ value: "events" | "boards"; label: string }> = [
  { value: "events", label: "热点事件" },
  { value: "boards", label: "各站榜单" },
];

function HotPageContent() {
  const tab = useSearchParams().get("tab") === "boards" ? "boards" : "events";
  return (
    <TooltipProvider>
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border/60 px-4">
          <SidebarToggle className="size-11 md:hidden" />
          <Flame aria-hidden="true" className="size-4 text-orange-600 dark:text-orange-400" />
          <h1 className="text-base font-semibold">热点</h1>
          <Segmented
            value={tab}
            options={tabs}
            onChange={(next) => shallowReplaceUrl(next === "boards" ? "/hot?tab=boards" : "/hot")}
            aria-label="热点视图"
          />
          <span className="ml-auto hidden text-xs text-muted-foreground lg:block">
            聚合全球热门话题 · 约每 20–30 分钟更新
          </span>
        </header>
        <main className="relative min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto scrollbar-thin">
          <div className="mx-auto min-w-0 max-w-[100rem] p-4 md:p-6">
            {tab === "boards" ? <HotBoardsView /> : <HotEventsView />}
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
