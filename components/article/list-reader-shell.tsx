"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { cn } from "@/lib/utils";

interface Props {
  hasActive: boolean;
  list: React.ReactNode;
  reader: React.ReactNode;
  /** Let the list use the full width until an article is opened, e.g. for card grids. */
  wide?: boolean;
  className?: string;
}

const LIST_WIDTH_KEY = "feedwise:list-pane-width";
const DEFAULT_LIST_WIDTH = 400;
const MIN_LIST_WIDTH = 280;
const MAX_LIST_WIDTH = 560;

function clampWidth(value: number): number {
  return Math.max(MIN_LIST_WIDTH, Math.min(MAX_LIST_WIDTH, Math.round(value)));
}

function readStoredListWidth(): number {
  try {
    const raw = Number(localStorage.getItem(LIST_WIDTH_KEY));
    return Number.isFinite(raw) && raw > 0 ? clampWidth(raw) : DEFAULT_LIST_WIDTH;
  } catch {
    return DEFAULT_LIST_WIDTH;
  }
}

/**
 * Shared layout for "list + reader" pages (reader main, history).
 * From `lg` (1024px) up both panes stay put, so opening an article never
 * reflows the list; the divider is draggable.
 */
export function ListReaderShell({ hasActive, list, reader, wide = false, className }: Props) {
  const [listWidth, setListWidth] = useState(DEFAULT_LIST_WIDTH);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; width: number } | null>(null);

  useEffect(() => {
    setListWidth(readStoredListWidth());
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const next = clampWidth(start.width + (event.clientX - start.x));
      setListWidth(next);
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      dragStartRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isDragging]);

  useEffect(() => {
    if (isDragging) return;
    try {
      localStorage.setItem(LIST_WIDTH_KEY, String(listWidth));
    } catch {
      // Ignore unavailable storage.
    }
  }, [isDragging, listWidth]);

  function handleResizeStart(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    dragStartRef.current = { x: event.clientX, width: listWidth };
    setIsDragging(true);
  }

  const split = hasActive || !wide;
  return (
    <div className={cn("flex h-full min-h-0 flex-1 overflow-hidden", className)}>
      <div
        style={{ "--list-width": `${listWidth}px` } as React.CSSProperties}
        className={cn(
          "h-full w-full min-w-0 shrink-0 overflow-hidden",
          split && "lg:w-[var(--list-width)] lg:border-r lg:border-border",
          hasActive && "hidden lg:block",
        )}
      >
        {list}
      </div>

      {split && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整列表宽度"
          title="拖拽调整列表宽度，双击恢复默认"
          onPointerDown={handleResizeStart}
          onDoubleClick={() => setListWidth(DEFAULT_LIST_WIDTH)}
          className={cn(
            "z-20 -mx-0.5 hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center transition-colors hover:bg-primary/25 active:bg-primary/40 lg:flex",
            isDragging && "bg-primary/40",
          )}
        />
      )}

      {hasActive ? (
        <div className="h-full min-h-0 min-w-0 flex-1 overflow-hidden">{reader}</div>
      ) : (
        split && <ReaderPlaceholder />
      )}
    </div>
  );
}

const HINTS = [
  ["J / K", "上下选择"],
  ["Enter", "打开"],
  ["M", "已读"],
  ["S", "收藏"],
] as const;

export function ReaderPlaceholder() {
  return (
    <div className="hidden min-w-0 flex-1 flex-col items-center justify-center gap-4 text-muted-foreground lg:flex">
      <p className="text-sm">选一篇文章开始阅读</p>
      <dl className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs">
        {HINTS.map(([key, label]) => (
          <div key={key} className="flex items-center gap-1.5">
            <dt>
              <kbd className="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-sans text-[11px]">
                {key}
              </kbd>
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
