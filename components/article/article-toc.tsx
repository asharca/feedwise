"use client";

import { useState } from "react";
import { ListTree } from "lucide-react";
import {
  MorphPopover,
  MorphPopoverContent,
  MorphPopoverTrigger,
} from "@/components/motion/popover-morph";
import { Button } from "@/components/motion/button";
import { cn } from "@/lib/utils";

export interface TocHeadingItem {
  id: string;
  text: string;
  level: number;
}

export function ArticleTocPopover({
  items,
  onSelect,
}: {
  items: TocHeadingItem[];
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);

  if (items.length < 3) return null;

  return (
    <MorphPopover open={open} onOpenChange={setOpen}>
      <MorphPopoverTrigger>
        <Button
          variant="ghost"
          size="icon"
          title="文章目录"
          aria-label="文章目录"
          className="max-md:size-11"
        >
          <ListTree className="size-4 text-muted-foreground" />
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent align="end" className="max-h-72 w-64 overflow-y-auto p-2 scrollbar-thin">
        <div className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          文章目录
        </div>
        <nav aria-label="文章目录" className="space-y-0.5">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setOpen(false);
                onSelect(item.id);
              }}
              className={cn(
                "block w-full truncate rounded-lg py-1.5 pr-2 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                item.level <= 1 ? "pl-2 font-medium" : item.level === 2 ? "pl-4" : "pl-7",
              )}
            >
              {item.text}
            </button>
          ))}
        </nav>
      </MorphPopoverContent>
    </MorphPopover>
  );
}
