"use client";

import { Download, FolderPlus, PanelLeft, Plus, Rss, Sparkles, X } from "lucide-react";
import {
  AnimatedSidebarClose,
  AnimatedSidebarHeader,
  AnimatedSidebarTrigger,
  useAnimatedSidebar,
} from "@/components/motion/animated-sidebar";
import { AnimatedDropdown } from "@/components/motion/animated-dropdown";
import { cn } from "@/lib/utils";

export interface SidebarHeaderSectionProps {
  onOpenAiSearch: () => void;
  onOpenAddFeed: () => void;
  onOpenCreateFolder: () => void;
}

const ICON_BUTTON =
  "inline-flex size-8 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function SidebarHeaderSection({
  onOpenAiSearch,
  onOpenAddFeed,
  onOpenCreateFolder,
}: SidebarHeaderSectionProps) {
  const { open, isMobile } = useAnimatedSidebar();
  const compact = !open && !isMobile;

  return (
    <AnimatedSidebarHeader className="gap-3 px-3 pt-3 pb-1">
      <div className={cn("flex items-center gap-2", compact ? "flex-col" : "h-9")}>
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-foreground text-background">
          <Rss className="size-4" />
        </span>
        {!compact && (
          <span className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">
            Feedwise
          </span>
        )}
        {isMobile ? (
          <AnimatedSidebarClose aria-label="关闭侧边栏" className={ICON_BUTTON}>
            <X className="size-4" />
          </AnimatedSidebarClose>
        ) : (
          <AnimatedSidebarTrigger
            aria-label={compact ? "展开侧边栏" : "折叠侧边栏"}
            className={ICON_BUTTON}
          >
            <PanelLeft className="size-[18px]" />
          </AnimatedSidebarTrigger>
        )}
      </div>
      {!compact && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenAiSearch}
            className="press flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-background px-3 text-xs text-muted-foreground outline-none transition-colors hover:border-border-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Sparkles className="size-3.5 shrink-0" />
            <span className="truncate">AI 问答</span>
          </button>
          <AnimatedDropdown
            ariaLabel="添加订阅或文件夹"
            align="end"
            menuWidth={200}
            triggerClassName="press inline-flex size-9 shrink-0 items-center justify-center p-0 [&>svg:last-child]:hidden border-0 bg-transparent rounded-full border border-border bg-background text-muted-foreground outline-none transition-colors hover:border-border-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            trigger={<Plus className="size-4" />}
            items={[
              {
                id: "add-feed",
                label: "添加订阅",
                textValue: "添加订阅",
                icon: <Rss className="size-4" />,
                onSelect: onOpenAddFeed,
              },
              {
                id: "add-folder",
                label: "新建文件夹",
                textValue: "新建文件夹",
                icon: <FolderPlus className="size-4" />,
                onSelect: onOpenCreateFolder,
              },
              { id: "sep", kind: "separator" },
              {
                id: "export",
                label: "导出 OPML",
                textValue: "导出 OPML",
                icon: <Download className="size-4" />,
                onSelect: () => {
                  window.location.href = "/api/opml/export";
                },
              },
            ]}
          />
        </div>
      )}
    </AnimatedSidebarHeader>
  );
}
