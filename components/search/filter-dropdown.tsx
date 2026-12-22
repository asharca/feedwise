"use client";

import { X } from "lucide-react";
import { AnimatedDropdown, type AnimatedDropdownItem } from "@/components/motion/animated-dropdown";
import { cn } from "@/lib/utils";

export interface DropdownOption {
  id: string;
  label: string;
}

interface Props {
  label: string;
  align?: "start" | "end";
  /** When set, shows the active option's label inside the chip. */
  activeId?: string;
  options: DropdownOption[];
  loading?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSelect: (id: string | undefined) => void;
}

/** A filter chip backed by beUI's AnimatedDropdown, with an inline clear action. */
export function FilterDropdown({
  label,
  align = "start",
  activeId,
  options,
  loading = false,
  onOpenChange,
  onSelect,
}: Props) {
  const active = activeId ? options.find((o) => o.id === activeId) : undefined;
  const chipLabel = active?.label ?? label;

  const items: AnimatedDropdownItem[] = loading
    ? [
        {
          id: "loading",
          label: "加载中…",
          textValue: "加载中",
          disabled: true,
          onSelect: () => {},
        },
      ]
    : options.length === 0
      ? [
          {
            id: "empty",
            label: "暂无选项",
            textValue: "暂无选项",
            disabled: true,
            onSelect: () => {},
          },
        ]
      : options.map((opt) => ({
          id: opt.id,
          kind: "option" as const,
          value: opt.id,
          label: opt.label,
          textValue: opt.label,
        }));

  return (
    <div
      className={cn(
        "inline-flex h-11 items-stretch md:h-8 overflow-hidden rounded-full border text-xs transition-colors",
        activeId
          ? "border-primary/30 bg-primary/10 text-primary"
          : "border-border bg-background text-muted-foreground hover:border-border-strong hover:text-foreground",
      )}
    >
      <AnimatedDropdown
        ariaLabel={label}
        align={align}
        menuWidth={220}
        value={activeId ?? ""}
        onValueChange={(value) => onSelect(value)}
        onOpenChange={onOpenChange}
        initialFocus="selected"
        indicatorPosition="end"
        triggerClassName="press h-full min-w-0 gap-1 rounded-none border-0 bg-transparent px-2.5 text-xs font-normal text-inherit focus-visible:bg-muted/60 focus-visible:ring-0"
        trigger={<span className="max-w-[120px] truncate">{chipLabel}</span>}
        items={items}
      />
      {activeId && (
        <button
          type="button"
          aria-label={`清除${label}`}
          onClick={() => onSelect(undefined)}
          className="inline-flex w-8 shrink-0 items-center justify-center border-l border-primary/20 outline-none hover:bg-primary/10 focus-visible:bg-muted/60"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}
