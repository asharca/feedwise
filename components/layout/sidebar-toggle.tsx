"use client";

import { PanelLeft } from "lucide-react";
import {
  AnimatedSidebarTrigger,
  useOptionalAnimatedSidebar,
} from "@/components/motion/animated-sidebar";
import { cn } from "@/lib/utils";

/** beUI sidebar trigger with the standard panel icon, used in page headers. */
export function SidebarToggle({ className }: { className?: string }) {
  // Rendered outside the reader shell (e.g. isolated previews), there is no sidebar to toggle.
  if (!useOptionalAnimatedSidebar()) return null;
  return (
    <AnimatedSidebarTrigger
      aria-label="切换侧边栏"
      className={cn(
        "size-9 rounded-xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground",
        className,
      )}
    >
      <PanelLeft className="size-[18px]" />
    </AnimatedSidebarTrigger>
  );
}
